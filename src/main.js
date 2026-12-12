import { store,storeMode } from './store.js';
import { createQrScanner,parseRoomQrPayload } from './qr-scanner.js?v=00120';
import { games,findGame } from './games/index.js?v=00122';
import { escapeHtml,getParticipants,joinLink } from './utils.js';
import {ogiriGame,ogiriUI} from './games/ogiri.js';
import {installOgiriStore} from './games/ogiri-store.js';
import {installEraserStore} from './games/eraser-store.js';
import {installBlackjackStore} from './games/blackjack-store.js?v=00118';
import {blackjackGame,blackjackRounds,createBlackjackSecretTapHandler} from './games/blackjack.js?v=00119';
import {createEraserController} from './eraser-controller.js?v=00112';
import { BATTLE_FORMATS } from './games/tetris-battle.js';
import { createBattleController } from './battle-controller.js';
import {installSortStore} from './games/sort-store.js';
import {createSortController} from './sort-controller.js';
import {installRepairStore} from './games/repair-store.js';
import {createRepairController} from './repair-controller.js';

const app=document.getElementById('app');
const tryBlackjackAllInTap=createBlackjackSecretTapHandler();
const qrScanner=createQrScanner({onRoomCode:openScannedRoom});
installOgiriStore(store,storeMode);
installEraserStore(store,storeMode);
installBlackjackStore(store,storeMode);
installSortStore(store,storeMode);
installRepairStore(store,storeMode);
let ogiriRenderSignature='';
const params=new URLSearchParams(location.search);
const state={code:params.get('room')?.toUpperCase().replace(/[^A-Z2-9]/g,'')||'',hostWanted:params.get('host')==='1', room:null,uid:'',loading:true,error:'',unsubscribe:null,joining:false};

// 4U Tetris remote controller session. The iframe is never recreated on input updates.
const battleController=createBattleController({state,store,hostMeta,reportError:setError});
const eraserController=createEraserController({state,store,hostMeta,reportError:setError});
const sortController=createSortController({state,store,hostMeta,reportError:setError});
const repairController=createRepairController({state,store,hostMeta,reportError:setError});
let renderedKey='';
const processedTetrisCommands=new Set();
const ackPending=[];
let ackTimer=null;
let lastTetrisRound='';
let lastStatusSignature='';
let latestFrameToPublish=null;
let publishingTetrisFrame=false;
let mirrorLastSentKey='';
let mirrorAckRound='';
let tetrisReadyHostRound='';
let tetrisAutoStartingRound='';
async function flushTetrisFrame(){
  if(publishingTetrisFrame)return;
  publishingTetrisFrame=true;
  try{
    while(latestFrameToPublish){
      const f=latestFrameToPublish;latestFrameToPublish=null;
      if(state.room?.meta?.gameId!=='tetris'||state.room?.meta?.round!==f.round)continue;
      await store.publishTetrisFrame(state.code,f.round,f.snapshot);
      // Only the successfully published first snapshot can make the host ready.
      if(state.room?.meta?.phase==='preparing'&&state.room.meta.round===f.round&&tetrisReadyHostRound!==String(f.round)){
        await store.updateMeta(state.code,{tetrisHostReady:true});
        tetrisReadyHostRound=String(f.round);
      }
    }
  }catch(e){console.warn('Tetris frame publishing:',e);}
  finally{publishingTetrisFrame=false;if(latestFrameToPublish)flushTetrisFrame();}
}
function sendMirrorFrame(force=false){
  const frame=document.getElementById('fouru-tetris-mobile-frame');
  if(!frame||!state.room||state.room.meta?.gameId!=='tetris')return;
  const round=Number(state.room.meta.round)||0;
  const snapshot=state.room.live?.[round];
  if(!snapshot||frame.dataset.loaded!=='yes')return;
  const key=round+':'+String(snapshot.sentAt||0);
  if(!force&&mirrorLastSentKey===key)return;
  mirrorLastSentKey=key;
  frame.contentWindow?.postMessage({type:'4u:tetris:mirror',round,snapshot},location.origin);
}

const tetrisValidActions=new Set(['left','right','down','drop','rotate','hold','beam']);
const repeatTimers=new Map();
function stopTetrisRepeat(id){
  const x=repeatTimers.get(id);if(!x)return;
  clearTimeout(x.timeout);clearInterval(x.interval);repeatTimers.delete(id);
  x.el.classList.remove('is-pressed');
}
function stopAllTetrisRepeats(){for(const id of [...repeatTimers.keys()])stopTetrisRepeat(id);}
function queueAck(round,uid,id){
  ackPending.push([round,uid,id]);
  if(ackTimer)return;
  ackTimer=setTimeout(async()=>{
    ackTimer=null;
    const batch=ackPending.splice(0,ackPending.length);
    if(!batch.length)return;
    const byRound=new Map();
    for(const [roundId,uid,id] of batch){
      if(!byRound.has(roundId))byRound.set(roundId,[]);
      byRound.get(roundId).push([uid,id]);
    }
    for(const [roundId,keys] of byRound){
      try{await store.ackTetrisCommands(state.code,roundId,keys);}catch(e){console.warn('tetris command cleanup:',e);}
    }
  },320);
}
function syncTetrisCommands(room){
  if(!room||!state.hostWanted||room.meta?.hostUid!==state.uid||room.meta?.gameId!=='tetris'||room.meta?.phase!=='playing')return;
  const frame=document.getElementById('fouru-tetris-frame');
  if(!frame||frame.dataset.initialized!=='yes'||frame.dataset.started!=='yes')return;
  const round=String(room.meta.round||0);
  if(lastTetrisRound!==round){processedTetrisCommands.clear();lastTetrisRound=round;lastStatusSignature='';}
  const seats=room.meta.tetrisSeats||[];
  const cmds=room.commands?.[round]||{};
  const all=[];
  for(const [uid,items] of Object.entries(cmds)) {
    const seat=seats.indexOf(uid);
    if(seat<0)continue;
    for(const [id,item] of Object.entries(items||{})){
      if(!tetrisValidActions.has(item?.action))continue;
      all.push({uid,id,at:Number(item.at)||0,seat,action:item.action});
    }
  }
  all.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  for(const cmd of all){
    const key=round+'/'+cmd.uid+'/'+cmd.id;
    if(processedTetrisCommands.has(key))continue;
    processedTetrisCommands.add(key);
    frame.contentWindow?.postMessage({type:'4u:tetris:input',round:Number(round),player:cmd.seat,action:cmd.action},location.origin);
    queueAck(round,cmd.uid,cmd.id);
  }
}
function startTetrisFrame(){
  const frame=document.getElementById('fouru-tetris-frame');
  if(!frame||frame.dataset.initialized==='yes'||state.room?.meta?.gameId!=='tetris'||state.room?.meta?.phase!=='preparing')return;
  const meta=state.room.meta;
  frame.dataset.initialized='yes';
  const settings=[meta.tetrisSettings?.[0]||{},meta.tetrisSettings?.[1]||{}];
  frame.contentWindow?.postMessage({type:'4u:tetris:init',round:meta.round,
    playerCount:meta.tetrisSeats?.length===1?1:2,ruleMode:meta.tetrisRuleMode||'score',settings},location.origin);
  syncTetrisCommands(state.room);
}
function tetrisReadyLabel(room){
  const seats=room.meta?.tetrisSeats||[];
  const ready=room.ready?.[room.meta.round]||{};
  const count=seats.filter(uid=>Boolean(ready[uid])&&room.players?.[uid]?.online===true).length;
  const hostReady=room.meta.tetrisHostReady===true;
  if(room.meta.phase==='playing')return '✓ 同期完了・プレイ中';
  const names=seats.filter(uid=>!ready[uid]||room.players?.[uid]?.online!==true).map(uid=>room.players?.[uid]?.name||'プレイヤー');
  const delayed=Date.now()-Number(room.meta.startedAt||Date.now())>15000;
  return `同期準備中：PC ${hostReady?'✓':'…'} ／ スマホ ${count}/${seats.length}${names.length?'（待機：'+names.join('・')+'）':''}${delayed?'　※進まない場合はスマホを再読み込み、PC側で「再同期」を押してください。':''}`;
}
function syncTetrisPhase(room){
 if(room.meta?.gameId!=='tetris'||!['preparing','playing'].includes(room.meta.phase))return;
 if(!state.hostWanted||room.meta.hostUid!==state.uid)return;
 const frame=document.getElementById('fouru-tetris-frame');
 if(room.meta.phase==='playing'){
   if(frame?.dataset.initialized==='yes'&&frame.dataset.started!=='yes'){
     frame.dataset.started='yes';
     frame.contentWindow?.postMessage({type:'4u:tetris:go',round:room.meta.round},location.origin);
   }
   syncTetrisCommands(room);
   return;
 }
 const seats=room.meta.tetrisSeats||[];
 const ready=room.ready?.[room.meta.round]||{};
 if(!seats.length||room.meta.tetrisHostReady!==true||!seats.every(uid=>Boolean(ready[uid])&&room.players?.[uid]?.online===true))return;
 const round=String(room.meta.round);
 if(tetrisAutoStartingRound===round)return;
 tetrisAutoStartingRound=round;
 store.updateMeta(state.code,{phase:'playing'}).catch(err=>{
   tetrisAutoStartingRound='';setError(err);
 });
}
setInterval(()=>{
 const room=state.room;
 if(room?.meta?.gameId==='tetris'&&room.meta.phase==='preparing'){
  document.querySelectorAll('.tetris-sync-status').forEach(el=>el.textContent=tetrisReadyLabel(room));
 }
},2000);
function updateTetrisLive(room){
  const st=room.meta?.tetrisStatus||{};
  document.querySelectorAll('.tetris-live-status').forEach(x=>x.textContent=`${Number(st.score||0)}点 ／ ${Number(st.totalLines||0)}行消去`);
  document.querySelectorAll('.roster').forEach(x=>{
    x.innerHTML=Object.entries(room.players||{}).filter(([,p])=>p.online).map(([,p])=>`<span class="player-chip"><span class="online-dot"></span>${escapeHtml(p.name)}</span>`).join('');
  });
  sendMirrorFrame();
  document.querySelectorAll('.tetris-sync-status').forEach(el=>{
    el.textContent=tetrisReadyLabel(room);
    el.classList.toggle('is-waiting',room.meta.phase==='preparing');
  });
  document.querySelectorAll('.tetris-stage-phase').forEach(el=>{
    el.textContent=room.meta.phase==='playing'?'プレイ中':'接続準備中';
  });
  syncTetrisPhase(room);
  document.querySelectorAll('.room-sub').forEach(x=>x.textContent=`ルーム ${state.code} ・ ${getParticipants(room).length}人参加`);
}
window.addEventListener('message',e=>{
  battleController.onMessage(e);
  const frame=document.getElementById('fouru-tetris-frame');
  if(e.origin!==location.origin)return;
  if(e.data?.type==='4u:tetris:ready'&&frame&&e.source===frame.contentWindow)startTetrisFrame();
  const mobile=document.getElementById('fouru-tetris-mobile-frame');
  if(e.data?.type==='4u:tetris:mirrorReady'&&mobile&&e.source===mobile.contentWindow&&e.origin===location.origin){
    mobile.dataset.loaded='yes';sendMirrorFrame(true);
  }
  if(e.data?.type==='4u:tetris:mirrorApplied'&&mobile&&e.source===mobile.contentWindow&&e.origin===location.origin){
    const round=Number(e.data.round);
    if(round===Number(state.room?.meta?.round)&&state.room?.meta?.gameId==='tetris'&&
       state.room?.meta?.tetrisSeats?.includes(state.uid)&&mirrorAckRound!==String(round)){
      mirrorAckRound=String(round);
      store.setTetrisReady(state.code,round).catch(err=>{
        mirrorAckRound='';console.warn('tetris ready:',err);
        const target=document.querySelector('.tetris-error');
        if(target){target.hidden=false;target.textContent='同期準備エラー：'+(err?.message||err);}
      });
    }
  }
  if(e.data?.type==='4u:tetris:playerInput'&&mobile&&e.source===mobile.contentWindow&&e.origin===location.origin){
    const seat=state.room?.meta?.tetrisSeats?.indexOf(state.uid)??-1;
    if(seat===Number(e.data.seat)&&tetrisValidActions.has(e.data.action))sendTetrisInput(e.data.action);
  }
  if(e.data?.type==='4u:tetris:frame'&&frame&&e.source===frame.contentWindow&&e.origin===location.origin&&state.hostWanted&&state.room?.meta?.hostUid===state.uid&&['preparing','playing'].includes(state.room?.meta?.phase)&&Number(e.data.round)===Number(state.room?.meta?.round)){
    latestFrameToPublish={round:Number(e.data.round),snapshot:e.data.snapshot};flushTetrisFrame();
  }
  if(e.data?.type==='4u:tetris:state'&&frame&&e.source===frame.contentWindow&&Number(e.data.round)===Number(state.room?.meta?.round)){
    const v=e.data.status||{};
    const status={mode:String(v.mode||'ready'),score:Number(v.score)||0,stage:Number(v.stage)||1,
      ruleMode:String(v.ruleMode||'score'),totalLines:Number(v.totalLines)||0,level:Number(v.level)||1};
    const sig=JSON.stringify(status);
    if(lastStatusSignature===sig)return;
    lastStatusSignature=sig;
    store.updateMeta(state.code,{tetrisStatus:status}).catch(console.warn);
  }
});
function tag(text,cls=''){return `<span class="tag ${cls}">${text}</span>`;}
function modeLabel(){return storeMode==='demo'?tag('デモ：スマホ接続不可','demo-tag'):tag('オンライン同期','live-tag');}
function isLocalAddress(){return ['localhost','127.0.0.1','[::1]'].includes(location.hostname);}
function connectNotice(){
 if(storeMode==='demo')return `<div class="notice warning-connection"><strong>⚠ 現在はデモモードです。PCと別のスマホでは部屋を共有できません。</strong><br>Firebaseの接続設定を行い、Vercel等で公開するとQR参加が使えます。設定方法は同梱READMEをご覧ください。</div>`;
 if(isLocalAddress())return `<div class="notice warning-connection"><strong>⚠ 現在のURLは localhost です。</strong><br>このURLをスマホで読み込んでも、PCのサイトにはアクセスできません。スマホ参加にはVercel等の公開URLを使ってください。</div>`;
 return '';
}
function topbar(){return `<header class="topbar"><a class="logo" href="./"><span class="logo-mark">4U</span><span>GAMES</span></a><div class="topbar-right">${modeLabel()}</div></header>`;}
function alert(){return state.error?`<div class="error" role="alert">${escapeHtml(state.error)}</div>`:'';}
function landing(){return `${topbar()}<div class="landing"><div class="eyebrow">KATARIBA GAME NIGHT</div><h1>ゲームも、会話も、<br><span>みんなで楽しもう。</span></h1><p class="lead">PCでゲームを選ぶ。スマホでQRから参加。<br>あとはみんなで遊ぶだけ。</p><button type="button" class="btn primary qr-hero-scan" data-action="scan-qr">📷 QRコードを読み取って参加</button>${connectNotice()}
    <div class="entry-grid"><section class="panel entry-panel"><div class="entry-icon">🖥️</div><h2>ゲームを開催する</h2><p class="muted">プロジェクターにつなぐPCで操作します。</p><button class="btn primary full" data-action="create" ${state.loading?'disabled':''}>＋ 新しい部屋を作る</button></section>
    <section class="panel entry-panel"><div class="entry-icon">🕹️</div><h2>1台でお試しプレイ</h2><p class="muted">スマホ1台で練習。PCもルーム登録も不要です。</p><a class="btn primary full" href="./solo.html">▶ ゲームを試す</a></section><section class="panel entry-panel"><div class="entry-icon">📱</div><h2>スマホから参加する</h2><p class="muted">QRを読み込むか、部屋番号を入力。</p><button class="btn primary full qr-launch" type="button" data-action="scan-qr">▣ QRコードを読み取って参加</button><div class="qr-or"><span>またはルーム番号で参加</span></div><form id="room-form" class="join-inline"><input name="room" maxlength="6" placeholder="部屋番号 例：AB3CD4" autocomplete="off" value="${escapeHtml(state.code)}" required/><button class="btn secondary" type="submit">進む</button></form></section></div>
    <div class="landing-footer">${modeLabel()} <span>ゲームを追加できる共通プラットフォーム v001.22</span></div></div>${alert()}`;}
function joinScreen(){return `${topbar()}<div class="join-wrap"><section class="panel join-panel"><div class="entry-icon">🎮</div><div class="eyebrow">ROOM ${escapeHtml(state.code)}</div><h1>ゲームに参加しよう！</h1><p class="muted">好きなニックネームを入力してください。</p>
    <form id="join-form"><label for="nickname">ニックネーム（16文字まで）</label><input id="nickname" name="nickname" maxlength="16" autocomplete="nickname" placeholder="例：しゅう" value="${escapeHtml(localStorage.getItem('4u_games_name')||'')}" required autofocus/>
    <button class="btn primary full" type="submit">この名前で参加する</button></form><p class="small">アカウント登録は不要です。参加後はゲームが自動で切り替わります。</p><button type="button" class="btn outline full qr-scan-again" data-action="scan-qr">▣ 別のQRコードを読み取る</button><p class="small center"><a href="./solo.html">🕹️ 1台だけでお試しプレイ</a></p></section>${alert()}</div>`;}
function roomHeader(isHost){return `<section class="room-header"><div><span class="eyebrow">${isHost?'HOST SCREEN':'PLAYER SCREEN'}</span><h1>${isHost?'みんなのゲームルーム':'ゲームに参加中'}</h1><div class="room-sub">ルーム <strong>${escapeHtml(state.code)}</strong>　・　${getParticipants(state.room).length}人参加</div></div><div class="room-code">${escapeHtml(state.code)}</div></section>`;}
function roster(){const people=getParticipants(state.room);return `<div class="roster">${people.length?people.map(([uid,p])=>`<span class="player-chip"><span class="online-dot"></span>${escapeHtml(p.name)}</span>`).join(''):'<span class="muted">参加者を待っています…</span>'}</div>`;}
function hostUI(){const room=state.room,meta=room.meta,game=findGame(meta.gameId),isPlaying=meta.phase!=='lobby';
 const link=joinLink(state.code);
 const qr=`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(link)}`;
 const qrUsable=storeMode==='firebase'&&!isLocalAddress();
 return `${topbar()}<div class="host-layout">${roomHeader(true)}${alert()}
 <div class="host-sidebar"><section class="panel"><div class="panel-label">📲 参加はこちら</div>${qrUsable?`<img class="qr-img" alt="参加QRコード" src="${escapeHtml(qr)}" onerror="this.style.display='none'"/><div class="qr-code">${escapeHtml(state.code)}</div><button class="btn outline full" data-action="copy-link">🔗 参加URLをコピー</button><p class="small center">QRが表示されない場合は部屋番号を入力</p>`:`<div class="demo-qr-block"><strong>⚠ スマホ用QRはまだ使えません</strong><p>${storeMode==='demo'?'Firebase未設定のため、PC内の別タブ限定です。':'localhost のURLではスマホから開けません。公開URLでアクセスしてください。'}</p><div class="qr-code">${escapeHtml(state.code)}</div><p class="small">この番号はPCの同じブラウザで試す場合に使えます。</p></div>`}</section>
 <section class="panel"><div class="panel-label">👥 参加メンバー</div>${roster()}</section><section class="panel sidebar-bottom"><button class="btn text danger" data-action="close">ルームを終了する</button></section></div>
 <div class="host-main">${!isPlaying?`<section class="panel"><div class="panel-label">🎲 ゲームを選択</div><div class="game-cards">${games.map(g=>`<button class="game-card ${meta.gameId===g.id?'selected':''}" data-action="choose" data-game="${g.id}"><span class="game-icon">${g.icon}</span><strong>${escapeHtml(g.title)}</strong><span>${escapeHtml(g.subtitle)}</span>${meta.gameId===g.id?'<em>選択中 ✓</em>':''}</button>`).join('')}</div>${game.lobby?.(room)||''}<div class="game-toolbar"><p class="muted">${escapeHtml(game.info)}</p><button class="btn primary" data-action="start">▶ このゲームを開始</button></div></section>`:
 `<section class="panel game-stage"><div class="stage-top"><div><span class="tag tetris-stage-phase">${meta.phase==='playing'?'プレイ中':meta.phase==='preparing'?'接続準備中':'結果表示'}</span> <strong>${escapeHtml(game.title)}</strong></div><div class="host-actions"><button class="btn outline" data-action="lobby">← ゲーム一覧</button>${meta.phase==='playing'?'<button class="btn secondary" data-action="finish">終了・結果表示</button>':''}<button class="btn primary" data-action="restart">${meta.phase==='preparing'?'再同期':'もう1回'}</button></div></div><div class="game-stage-body">${game.host(room)}</div></section>`}</div>
 <footer class="footnote">4U GAMES v001.22 ・ ${storeMode==='demo'?'デモ：同じブラウザの別タブで参加をテストできます':'オンライン：リアルタイム接続中'}</footer></div>`;
}
function playerUI(){const room=state.room,meta=room.meta,game=findGame(meta.gameId),myName=room.players?.[state.uid]?.name||'参加者';
 if(meta.gameId==='tetris'&&['preparing','playing'].includes(meta.phase))return `${topbar()}<div class="tetris-phone-layout">${alert()}<div class="tetris-phone-head"><strong>🧱 ${escapeHtml(game.title)}</strong><span>ROOM ${escapeHtml(state.code)}</span></div>${game.player(room,state.uid)}</div>`;
 if(meta.gameId==='tetris_battle'&&['preparing','playing'].includes(meta.phase))return `${topbar()}<div class="battle-phone-layout">${alert()}${game.player(room,state.uid)}</div>`;
 if(meta.gameId==='shelf_sort'&&['preparing','playing'].includes(meta.phase))return `${topbar()}<div class="sort-phone-layout">${alert()}${game.player(room,state.uid)}</div>`;
 if(meta.gameId==='cozy_repair'&&['preparing','playing'].includes(meta.phase))return `${topbar()}<div class="repair-phone-layout">${alert()}${game.player(room,state.uid)}</div>`;
 if(meta.gameId==='blackjack'&&meta.phase!=='lobby')return `${topbar()}<div class="blackjack-phone-layout">${alert()}${game.player(room,state.uid)}</div>`;
 if(meta.gameId==='eraser_flick'&&['preparing','playing'].includes(meta.phase))return `${topbar()}<div class="eraser-phone-layout">${alert()}${game.player(room,state.uid)}</div>`;
 return `${topbar()}<div class="player-layout">${roomHeader(false)}${alert()}<section class="panel player-panel"><div class="player-welcome">こんにちは、<strong>${escapeHtml(myName)}</strong> さん！</div>
 ${meta.phase==='lobby'?`<div class="wait-box"><div class="wait-emoji">🎲</div><h2>ゲームの開始を待っています</h2><p class="muted">次のゲーム：<strong>${escapeHtml(game.title)}</strong></p><p class="small">PCのホストが開始すると自動で切り替わります。</p></div>`:
 `<div class="player-game">${game.player(room,state.uid)}</div>`}</section>
 <section class="panel mini-members"><div class="panel-label">👥 参加中のメンバー</div>${roster()}</section><footer class="footnote">画面を閉じても、同じ端末なら再参加できます。</footer></div>`;
}
function errorScreen(){return `${topbar()}<div class="join-wrap"><section class="panel join-panel"><div class="entry-icon">💭</div><h1>ルームが見つかりません</h1><p class="muted">${storeMode==='demo'?'デモモードの部屋は作成したPC・ブラウザの中にしか保存されません。スマホでは見つかりません。Firebaseを設定してオンライン公開してください。':'部屋番号が違う、部屋が終了した、またはPCとスマホで異なるFirebaseプロジェクトを使用している可能性があります。'}</p>${alert()}<button class="btn primary full" data-action="scan-qr">▣ 別のQRコードを読み取る</button><a class="btn outline full qr-scan-again" href="./">トップへ戻る</a></section></div>`;}
function render(){
 const meta=state.room?.meta;
 const role=state.hostWanted&&meta?.hostUid===state.uid?'host':'player';
 const activeTetris=meta?.gameId==='tetris'&&['preparing','playing'].includes(meta?.phase);
 const activeBattle=meta?.gameId==='tetris_battle'&&['preparing','playing'].includes(meta?.phase);
 const activeEraser=meta?.gameId==='eraser_flick'&&['preparing','playing'].includes(meta?.phase);
 const activeBlackjack=meta?.gameId==='blackjack'&&meta?.phase!=='lobby';
 const activeSort=meta?.gameId==='shelf_sort'&&['preparing','playing'].includes(meta?.phase);
 const activeRepair=meta?.gameId==='cozy_repair'&&['preparing','playing'].includes(meta?.phase);
 const key=state.code+':'+role+':'+meta?.gameId+':'+((activeTetris||activeBattle||activeEraser||(activeSort&&role==='player')||(activeRepair&&role==='player'))?'active':meta?.phase)+':'+meta?.round;
 const stableTetris=activeTetris;
 const activeOgiri=meta?.gameId==='ogiri'&&meta?.phase==='playing';
 const og=meta?.ogiri||{};
 const questionKey=meta?.round+'_'+og.question;
 const sig=activeOgiri && role==='player'
   ? JSON.stringify([meta.round,og.stage,og.question,og.prompt,Boolean(state.room?.ogiriSubmitted?.[questionKey]?.[state.uid]),Boolean(state.room?.ogiriVoted?.[questionKey]?.[state.uid]),state.error,ogiriUI.getSendError()])
   : '';
 if(activeOgiri && role==='player' && key===renderedKey && ogiriRenderSignature===sig && app.querySelector('.ogiri-player'))return;
 ogiriRenderSignature=sig;
 document.body.classList.toggle('tetris-player-active',activeTetris&&role==='player'&&Boolean(state.room?.players?.[state.uid])&&Boolean(meta?.tetrisSeats?.includes(state.uid)));
 document.body.classList.toggle('battle-player-active',activeBattle&&role==='player'&&Boolean(state.room?.players?.[state.uid])&&Boolean(meta?.battleSeats?.includes(state.uid)));
 document.body.classList.toggle('battle-host-active',activeBattle&&role==='host');
 document.body.classList.toggle('eraser-player-active',activeEraser&&role==='player'&&Boolean(meta?.eraserSeats?.includes(state.uid)));
 document.body.classList.toggle('eraser-host-active',activeEraser&&role==='host');
 document.body.classList.toggle('sort-player-active',activeSort&&role==='player'&&Boolean(meta?.sortSeats?.includes(state.uid)));
 document.body.classList.toggle('repair-player-active',activeRepair&&role==='player'&&Boolean(meta?.repairSeats?.includes(state.uid)));
 document.body.classList.toggle('blackjack-player-active',activeBlackjack&&role==='player'&&Boolean(state.room?.players?.[state.uid]));
 if(stableTetris&&key===renderedKey&&(app.querySelector('.tetris-sync-status')||app.querySelector('.tetris-live-status'))){
   updateTetrisLive(state.room);syncTetrisCommands(state.room);sendMirrorFrame();return;
 }
 if(activeBattle&&key===renderedKey&&(app.querySelector('.battle-host-view')||app.querySelector('.battle-phone-view')||app.querySelector('.tetris-spectator'))){
   battleController.update(state.room);return;
 }
 if(activeEraser&&key===renderedKey&&(app.querySelector('[data-eraser-host]')||app.querySelector('[data-eraser-player]')||app.querySelector('.eraser-spectator'))){
   eraserController.update(state.room);return;
 }
  if(activeSort&&key===renderedKey&&(app.querySelector('[data-sort-host-grid]')||app.querySelector('[data-sort-player]'))){sortController.update(state.room);return;}
  if(!activeSort)sortController.stop();
 if(activeRepair&&key===renderedKey&&(app.querySelector('[data-repair-host-grid]')||app.querySelector('[data-repair-player]'))){repairController.update(state.room);return;}
 if(!activeRepair)repairController.stop();
  if(!stableTetris){stopAllTetrisRepeats();mirrorLastSentKey='';mirrorAckRound='';}
 renderedKey=key;
 if(state.loading){app.innerHTML='<div class="loading-screen"><div class="spinner"></div><p>4U GAMESを準備しています…</p></div>';return;}
 if(!state.code){app.innerHTML=landing();return;}
 if(!state.room){app.innerHTML=state.joining?landing():errorScreen();return;}
 const isHost=state.hostWanted && state.room.meta.hostUid===state.uid;
 const isParticipant=Boolean(state.room.players?.[state.uid]);
 app.innerHTML=isHost?hostUI():isParticipant?playerUI():joinScreen();
  if(stableTetris){updateTetrisLive(state.room);syncTetrisCommands(state.room);sendMirrorFrame();}
  if(activeBattle)battleController.update(state.room);
  if(activeEraser)eraserController.update(state.room);
  if(activeSort)sortController.update(state.room);
  if(activeRepair)repairController.update(state.room);
  if(activeOgiri)ogiriUI.afterRender(app);
  if(activeBlackjack&&role==='host')void blackjackGame.syncHost({room:state.room,store,uid:state.uid,code:state.code});
}

// Firebase may deliver a room update while syncHost is awaiting a write.
// In that window the hostBusy guard intentionally ignores nested callbacks.
// This lightweight fallback checks the *local subscribed snapshot* (no extra
// Firebase read) and resumes pending player actions / dealer turns after 800ms.
setInterval(()=>{
  const room=state.room;
  if(!room||room.meta?.gameId!=='blackjack'||room.meta?.phase!=='playing'||
     !state.hostWanted||room.meta.hostUid!==state.uid||!blackjackGame.needsHostSync(room))return;
  void blackjackGame.syncHost({room,store,uid:state.uid,code:state.code});
},800);

function setError(err){state.error=(err?.message||String(err));console.error(err);render();}
function openScannedRoom(code){
  // The scanner only yields a validated, same-site room code. Never execute QR URLs.
  qrScanner.close();
  state.room=null;state.hostWanted=false;state.error='';state.joining=true;
  state.loading=true;setUrl(code,false);render();subscribe(code);
}
function setUrl(code,host){const u=new URL(location.href);u.search='';u.searchParams.set('room',code);if(host)u.searchParams.set('host','1');history.replaceState({},'',u);}
function subscribe(code){state.unsubscribe?.();state.code=code;
 state.unsubscribe=store.subscribe(code,(room,error)=>{state.room=room;state.joining=false;state.loading=false;if(error)state.error=`通信・権限エラー：${error.message||error}`;render();});}
async function createRoom(){state.error='';state.loading=true;render();try{const code=await store.createRoom();state.hostWanted=true;setUrl(code,true);state.loading=false;subscribe(code);}catch(e){state.loading=false;setError(e);}}
async function joinRoom(name){
 state.error='';state.loading=true;render();try{await store.join(state.code,name);localStorage.setItem('4u_games_name',name);state.loading=false;render();}catch(e){state.loading=false;setError(e);}
}
async function hostMeta(obj){if(state.room?.meta.hostUid!==state.uid)throw Error('ホスト専用の操作です。');await store.updateMeta(state.code,obj);}
function battleNext(meta){
 const mode=BATTLE_FORMATS[meta.battleFormat]?meta.battleFormat:'duel';
 const fmt=BATTLE_FORMATS[mode];
 const online=getParticipants(state.room);
 if(online.length<fmt.min)throw Error(`${fmt.label}には${fmt.min}人のスマホ参加が必要です。現在${online.length}人です。`);
 const seats=online.slice(0,fmt.max).map(([uid])=>uid);
 if(seats.length!==fmt.max&&fmt.min===fmt.max)throw Error(`${fmt.label}には${fmt.max}人の参加が必要です。`);
 return {phase:'preparing',round:(meta.round||0)+1,startedAt:Date.now(),battleSeats:seats,battleFormat:mode,
   battleRuleMode:meta.battleRuleMode||'score'};
}
function eraserNext(meta){
 const count=Math.max(2,Math.min(4,Number(meta.eraserCount)||2));
 const online=getParticipants(state.room);
 if(online.length<count)throw Error(`消しゴム飛ばしは${count}人必要です。現在は${online.length}人です。`);
 return {phase:'preparing',round:(meta.round||0)+1,startedAt:Date.now(),eraserSeats:online.slice(0,count).map(([uid])=>uid),eraserCount:count};
}
async function blackjackNewMatch(meta){
 const people=getParticipants(state.room);
 if(!people.length)throw Error('ブラックジャックはスマホから1人以上の参加が必要です。');
 const round=(Number(meta.round)||0)+1;
 const match=blackjackGame.createMatch(state.room,round,blackjackRounds(meta.blackjackTotalRounds));
 // Atomic multi-location update: match belongs to rooms/<code>/blackjack, NOT meta.blackjack.
 const patch={'meta/phase':'playing','meta/round':round,'meta/startedAt':Date.now(),blackjack:match};
 await store.blackjackHostPatch(state.code,patch);
}
async function runAction(el){
 const action=el.dataset.action,meta=state.room?.meta;
 if(action?.startsWith('blackjack-')&&meta?.gameId==='blackjack'&&meta?.phase!=='lobby'){
   if(el.dataset.pending==='1')return;
   el.dataset.pending='1';el.disabled=true;
   try{
     const ok=await blackjackGame.onAction(action,{room:state.room,store,uid:state.uid,code:state.code},el.dataset);
     if(ok!==true)throw Error('現在その操作は受け付けられません。');
     state.error='';
   }catch(err){state.error=String(err?.message||err);console.error('blackjack:',err);render();}
   finally{el.dataset.pending='';el.disabled=false;}
   return;
 }

 if(action?.startsWith('ogiri-') && meta?.gameId==='ogiri'){
   // Debounce repeated clicks on the same host control until the Firebase write resolves.
   if(el.dataset.pending==='1')return;
   el.dataset.pending='1';el.disabled=true;
   const isSubmit=action==='ogiri-submit';
   const status=el.closest('.ogiri-player')?.querySelector('.ogiri-send-status');
   if(isSubmit){ogiriUI.clearSendError();if(status){status.textContent='送信しています…';status.classList.remove('is-error');}}
   try{
     if(action==='ogiri-cancel')await hostMeta({phase:'lobby'});
     else {
       const performed=await ogiriGame.onAction(action,{room:state.room,store,uid:state.uid,code:state.code},el.dataset);
       if(isSubmit && performed!==true)throw Error('回答受付中ではありません。ホストの画面で現在の問題を確認してください。');
     }
     if(isSubmit){
       state.error='';
       // Show success immediately; the Firebase room subscription then updates the submitted count.
       if(status){status.textContent='✓ 回答を送信しました。';status.classList.remove('is-error');}
     }
     if(action==='ogiri-input-mode'||action==='ogiri-clear'){
       ogiriRenderSignature='';render();
     }
   }catch(err){
     const reason=String(err?.message||err||'送信できませんでした。');
     if(isSubmit){
       // Preserve the current textarea/canvas so that the user can retry safely.
       ogiriUI.setSendError(reason);
       if(status){status.textContent='送信できませんでした：'+reason;status.classList.add('is-error');}
       console.error('ogiri submit:',err);
     }else{
       state.error=reason;ogiriRenderSignature='';render();console.error('ogiri:',err);
     }
   }finally{el.dataset.pending='';el.disabled=false;}
   return;
 }
 switch(action){
  case 'scan-qr':qrScanner.open();break;
  case 'create':await createRoom();break;
  case 'copy-link':{const link=joinLink(state.code);try{await navigator.clipboard.writeText(link);el.textContent='✓ コピーしました';setTimeout(()=>{if(el.isConnected)el.textContent='🔗 参加URLをコピー';},1700);}catch{window.prompt('参加URLをコピーしてください',link);}break;}
  case 'choose':if(meta?.phase==='lobby'&&games.some(g=>g.id===el.dataset.game))await hostMeta({gameId:el.dataset.game});break;
  case 'start':{
    if(meta.gameId==='blackjack'){await blackjackNewMatch(meta);break;}
    if(meta.gameId==='cozy_repair'){
      const people=getParticipants(state.room);if(!people.length)throw Error('スマホから1人以上参加してください。');
      await hostMeta({phase:'preparing',round:(Number(meta.round)||0)+1,startedAt:Date.now(),repairSeats:people.slice(0,8).map(([uid])=>uid),repairSeed:Math.floor(Math.random()*0x7fffffff),repairMode:meta.repairMode==='quick'?'quick':'workshop'});break;
    }
    if(meta.gameId==='shelf_sort'){
      const people=getParticipants(state.room);if(!people.length)throw Error('スマホから1人以上参加してください。');
      const nextRound=(Number(meta.round)||0)+1;
      await hostMeta({phase:'preparing',round:nextRound,startedAt:Date.now(),sortSeats:people.slice(0,8).map(([uid])=>uid),sortSeed:Math.floor(Math.random()*0x7fffffff),sortMode:meta.sortMode==='easy'?'easy':'normal',sortChaos:meta.sortChaos!==false});
      break;
    }
    const next=meta.gameId==='tetris_battle'?battleNext(meta):meta.gameId==='eraser_flick'?eraserNext(meta):{phase:meta.gameId==='tetris'?'preparing':'playing',round:(meta.round||0)+1,startedAt:Date.now()};
    if(meta.gameId==='ogiri')next.ogiri={stage:'config',revealMode:'sequential',question:0,total:5,voting:true,used:[],revealIds:[]};
    if(meta.gameId==='tetris'){
      const people=getParticipants(state.room);
      if(!people.length)throw Error('テトリスを始めるにはスマホから1人以上参加してください。');
      next.tetrisSeats=people.slice(0,2).map(([uid])=>uid);
      next.tetrisHostReady=false;
      next.tetrisStatus={mode:'syncing',score:0,stage:1,totalLines:0,ruleMode:meta.tetrisRuleMode||'score'};
    }
    await hostMeta(next);break;
  }
  case 'finish':
    if(meta.gameId==='blackjack')await store.blackjackHostPatch(state.code,{'meta/phase':'results','blackjack/stage':'final','blackjack/message':'ホストがゲームを終了しました。'});
    else await hostMeta({phase:'results',...(meta.gameId==='ogiri'?{ogiri:{...(meta.ogiri||{}),stage:'final'}}:{})});
    break;
  case 'restart':{
    if(meta.gameId==='blackjack'){await blackjackNewMatch(meta);break;}
    if(meta.gameId==='cozy_repair'){
      const people=getParticipants(state.room);if(!people.length)throw Error('スマホから1人以上参加してください。');
      await hostMeta({phase:'preparing',round:(Number(meta.round)||0)+1,startedAt:Date.now(),repairSeats:people.slice(0,8).map(([uid])=>uid),repairSeed:Math.floor(Math.random()*0x7fffffff),repairMode:meta.repairMode==='quick'?'quick':'workshop'});break;
    }
    if(meta.gameId==='shelf_sort'){
      const people=getParticipants(state.room);if(!people.length)throw Error('スマホから1人以上参加してください。');
      await hostMeta({phase:'preparing',round:(Number(meta.round)||0)+1,startedAt:Date.now(),sortSeats:people.slice(0,8).map(([uid])=>uid),sortSeed:Math.floor(Math.random()*0x7fffffff),sortMode:meta.sortMode==='easy'?'easy':'normal',sortChaos:meta.sortChaos!==false});
      break;
    }
    const next=meta.gameId==='tetris_battle'?battleNext(meta):meta.gameId==='eraser_flick'?eraserNext(meta):{phase:meta.gameId==='tetris'?'preparing':'playing',round:(meta.round||0)+1,startedAt:Date.now()};
    if(meta.gameId==='ogiri')next.ogiri={stage:'config',revealMode:'sequential',question:0,total:5,voting:true,used:[],revealIds:[]};
    if(meta.gameId==='tetris'){
      const online=getParticipants(state.room);
      if(!online.length)throw Error('スマホの参加者がいません。');
      next.tetrisSeats=online.slice(0,2).map(([uid])=>uid);
      next.tetrisHostReady=false;
      next.tetrisStatus={mode:'syncing',score:0,stage:1,totalLines:0};
    }
    await hostMeta(next);break;
  }
  case 'lobby':await hostMeta({phase:'lobby'});break;
  case 'tetris-mode':
    if(meta?.phase==='lobby'&&meta?.gameId==='tetris'&&['score','endless'].includes(el.dataset.mode))
      await hostMeta({tetrisRuleMode:el.dataset.mode});
    break;
  case 'blackjack-rounds':
    if(meta?.phase==='lobby'&&meta?.gameId==='blackjack')await hostMeta({blackjackTotalRounds:blackjackRounds(el.dataset.value)});
    break;
  case 'repair-mode':
    if(meta?.phase==='lobby'&&meta?.gameId==='cozy_repair'&&['quick','workshop'].includes(el.dataset.mode))await hostMeta({repairMode:el.dataset.mode});
    break;
  case 'sort-mode':
    if(meta?.phase==='lobby'&&meta?.gameId==='shelf_sort'&&['easy','normal'].includes(el.dataset.mode))await hostMeta({sortMode:el.dataset.mode});
    break;
  case 'sort-chaos':
    if(meta?.phase==='lobby'&&meta?.gameId==='shelf_sort')await hostMeta({sortChaos:el.dataset.value==='yes'});
    break;
  case 'eraser-count':
    if(meta?.phase==='lobby'&&meta?.gameId==='eraser_flick'&&[2,3,4].includes(Number(el.dataset.count)))
      await hostMeta({eraserCount:Number(el.dataset.count)});
    break;
  case 'eraser-skip':
    if(meta?.phase==='playing'&&meta?.gameId==='eraser_flick')await eraserController.skip();
    break;
  case 'battle-format':
    if(meta?.phase==='lobby'&&meta?.gameId==='tetris_battle'&&BATTLE_FORMATS[el.dataset.format])await hostMeta({battleFormat:el.dataset.format});
    break;
  case 'battle-rule':
    if(meta?.phase==='lobby'&&meta?.gameId==='tetris_battle'&&['score','endless'].includes(el.dataset.rule))await hostMeta({battleRuleMode:el.dataset.rule});
    break;
  case 'tap':
  case 'vote':
    if(meta?.phase==='playing')await findGame(meta.gameId).onAction?.(action,{store,code:state.code,round:meta.round},el.dataset);
    break;
  case 'close':if(confirm('このルームを終了しますか？参加者全員が退出します。')){await store.close(state.code);location.href='./';}break;
  default:if(meta?.phase==='playing')await findGame(meta.gameId).onAction?.(action,{store,code:state.code,round:meta.round},el.dataset);
 }
}
app.addEventListener('input',e=>{if(state.room?.meta?.gameId==='ogiri')ogiriUI.onInput(e.target);});
app.addEventListener('change',e=>{
  const roundInput=e.target.closest('[data-blackjack-rounds]');
  if(roundInput&&state.room?.meta?.gameId==='blackjack'&&state.room?.meta?.phase==='lobby'&&state.room.meta.hostUid===state.uid){
    const n=Number(roundInput.value);
    if(Number.isInteger(n)&&n>=1&&n<=30)hostMeta({blackjackTotalRounds:n}).catch(setError);
    else {state.error='ラウンド数は1〜30の整数で指定してください。';render();}
    return;
  }
  const t=e.target.closest('[data-ogiri-voting]');
  if(t && state.room?.meta?.gameId==='ogiri'){
    ogiriGame.onAction('ogiri-voting',{room:state.room,store,uid:state.uid,code:state.code},{value:String(t.checked)}).catch(setError);
    return;
  }
  const b=e.target.closest('[data-battle-setting]');
  if(b&&state.room?.meta?.gameId==='tetris_battle'&&state.room?.meta?.phase==='lobby'&&state.room?.meta?.hostUid===state.uid){
    const idx=Number(b.dataset.seat), key=b.dataset.battleSetting;
    if(Number.isInteger(idx)&&idx>=0&&idx<4&&['noVertical','limitedRotate','postMorph','beginner'].includes(key)){
      const prev=state.room.meta.battleSettings||{};
      hostMeta({battleSettings:{...prev,[idx]:{...(prev[idx]||{}),[key]:b.checked}}}).catch(setError);
    }
    return;
  }
  const el=e.target.closest('[data-tetris-setting]');
  if(!el||state.room?.meta?.gameId!=='tetris'||state.room?.meta?.phase!=='lobby')return;
  if(state.room.meta.hostUid!==state.uid)return;
  const p=Number(el.dataset.player),k=el.dataset.tetrisSetting;
  if(![0,1].includes(p)||!['noVertical','limitedRotate','postMorph','beginner'].includes(k))return;
  const prev=state.room.meta.tetrisSettings||{};
  hostMeta({tetrisSettings:{...prev,[p]:{...(prev[p]||{}),[k]:el.checked}}}).catch(setError);
});
app.addEventListener('load',e=>{
  if(e.target?.id==='fouru-tetris-frame')startTetrisFrame();
  if(e.target?.id==='fouru-tetris-mobile-frame'){e.target.dataset.loaded='yes';sendMirrorFrame(true);}
  if(e.target?.id==='fouru-battle-player-frame')battleController.onFrameLoad();
},true);
function sendTetrisInput(action){
  if(state.room?.meta?.gameId!=='tetris'||state.room?.meta?.phase!=='playing'||
     !state.room.meta.tetrisSeats?.includes(state.uid)||!tetrisValidActions.has(action))return;
  store.sendTetrisCommand(state.code,state.room.meta.round,action).catch(err=>{
    console.warn('Tetris input denied:',err);
    const target=document.querySelector('.tetris-error');
    if(target){target.hidden=false;target.textContent='操作を送信できません：'+(err?.message||err);}
    else setError(err);
  });
}
app.addEventListener('pointerdown',e=>{
  if(eraserController.onPointerDown(e))return;
  const el=e.target.closest('[data-tetris-action]');
  if(!el||el.disabled)return;
  e.preventDefault();
  const id=e.pointerId;
  stopTetrisRepeat(id);
  el.setPointerCapture?.(id);
  el.classList.add('is-pressed');
  sendTetrisInput(el.dataset.tetrisAction);
  const record={el,timeout:null,interval:null};repeatTimers.set(id,record);
  if(['left','right','down'].includes(el.dataset.tetrisAction)){
    record.timeout=setTimeout(()=>{
      record.interval=setInterval(()=>sendTetrisInput(el.dataset.tetrisAction),135);
    },350);
  }
});
app.addEventListener('pointermove',e=>eraserController.onPointerMove(e));
for(const ev of ['pointerup','pointercancel'])app.addEventListener(ev,e=>eraserController.onPointerEnd(e));
for(const ev of ['pointerup','pointercancel','lostpointercapture'])app.addEventListener(ev,e=>stopTetrisRepeat(e.pointerId));
app.addEventListener('click',e=>{
  const el=e.target.closest('[data-tetris-action]');
  if(el&&e.detail===0&&!el.disabled)sendTetrisInput(el.dataset.tetrisAction);
});
// Use touch/pointer events directly: in some iOS Safari versions a tap on a
// non-button element never bubbles as a `click` to #app.
function handleBlackjackSecretTap(e){
  const room=state.room;
  if(!room||room.meta?.gameId!=='blackjack'||state.hostWanted)return;
  void tryBlackjackAllInTap(e,room,state.uid,async()=>{
    await blackjackGame.onAction('blackjack-bet',{room:state.room,store,uid:state.uid,code:state.code},{value:'-1'});
    state.error='';
  }).catch(setError);
}
for(const name of ['pointerdown','pointermove','pointerup','pointercancel',
                   'touchstart','touchmove','touchend','touchcancel','click']){
  app.addEventListener(name,handleBlackjackSecretTap,{capture:true,passive:true});
}
app.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(!el||el.disabled)return;runAction(el).catch(setError);});
app.addEventListener('submit',e=>{
 if(e.target.id==='room-form'){
  e.preventDefault();const data=new FormData(e.target);const code=String(data.get('room')||'').trim().toUpperCase().replace(/[^A-Z2-9]/g,'');
  if(code.length!==6){state.error='6桁の部屋番号を入力してください。';render();return;}
  openScannedRoom(code);
 }
 if(e.target.id==='join-form'){
  e.preventDefault();const name=String(new FormData(e.target).get('nickname')||'').trim().slice(0,16);
  if(!name){state.error='ニックネームを入力してください。';render();return;}
  joinRoom(name);
 }
});
(async()=>{
 try{state.uid=await store.init();state.loading=false;state.joining=!state.code;
  if(state.code)subscribe(state.code);else render();
 }catch(e){state.loading=false;state.code='';state.error='接続設定を確認してください：'+e.message;render();}
})();
