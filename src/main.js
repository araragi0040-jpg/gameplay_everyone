import { store,storeMode } from './store.js';
import { games,findGame } from './games/index.js';
import { escapeHtml,getParticipants,joinLink } from './utils.js';

const app=document.getElementById('app');
const params=new URLSearchParams(location.search);
const state={code:params.get('room')?.toUpperCase().replace(/[^A-Z2-9]/g,'')||'',hostWanted:params.get('host')==='1', room:null,uid:'',loading:true,error:'',unsubscribe:null,joining:false};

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
function landing(){return `${topbar()}<div class="landing"><div class="eyebrow">KATARIBA GAME NIGHT</div><h1>ゲームも、会話も、<br><span>みんなで楽しもう。</span></h1><p class="lead">PCでゲームを選ぶ。スマホでQRから参加。<br>あとはみんなで遊ぶだけ。</p>${connectNotice()}
    <div class="entry-grid"><section class="panel entry-panel"><div class="entry-icon">🖥️</div><h2>ゲームを開催する</h2><p class="muted">プロジェクターにつなぐPCで操作します。</p><button class="btn primary full" data-action="create" ${state.loading?'disabled':''}>＋ 新しい部屋を作る</button></section>
    <section class="panel entry-panel"><div class="entry-icon">📱</div><h2>スマホから参加する</h2><p class="muted">QRを読み込むか、部屋番号を入力。</p><form id="room-form" class="join-inline"><input name="room" maxlength="6" placeholder="部屋番号 例：AB3CD4" autocomplete="off" value="${escapeHtml(state.code)}" required/><button class="btn secondary" type="submit">進む</button></form></section></div>
    <div class="landing-footer">${modeLabel()} <span>ゲームを追加できる共通プラットフォーム v001.1</span></div></div>${alert()}`;}
function joinScreen(){return `${topbar()}<div class="join-wrap"><section class="panel join-panel"><div class="entry-icon">🎮</div><div class="eyebrow">ROOM ${escapeHtml(state.code)}</div><h1>ゲームに参加しよう！</h1><p class="muted">好きなニックネームを入力してください。</p>
    <form id="join-form"><label for="nickname">ニックネーム（16文字まで）</label><input id="nickname" name="nickname" maxlength="16" autocomplete="nickname" placeholder="例：しゅう" value="${escapeHtml(localStorage.getItem('4u_games_name')||'')}" required autofocus/>
    <button class="btn primary full" type="submit">この名前で参加する</button></form><p class="small">アカウント登録は不要です。参加後はゲームが自動で切り替わります。</p></section>${alert()}</div>`;}
function roomHeader(isHost){return `<section class="room-header"><div><span class="eyebrow">${isHost?'HOST SCREEN':'PLAYER SCREEN'}</span><h1>${isHost?'みんなのゲームルーム':'ゲームに参加中'}</h1><div class="room-sub">ルーム <strong>${escapeHtml(state.code)}</strong>　・　${getParticipants(state.room).length}人参加</div></div><div class="room-code">${escapeHtml(state.code)}</div></section>`;}
function roster(){const people=getParticipants(state.room);return `<div class="roster">${people.length?people.map(([uid,p])=>`<span class="player-chip"><span class="online-dot"></span>${escapeHtml(p.name)}</span>`).join(''):'<span class="muted">参加者を待っています…</span>'}</div>`;}
function hostUI(){const room=state.room,meta=room.meta,game=findGame(meta.gameId),isPlaying=meta.phase!=='lobby';
 const link=joinLink(state.code);
 const qr=`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(link)}`;
 const qrUsable=storeMode==='firebase'&&!isLocalAddress();
 return `${topbar()}<div class="host-layout">${roomHeader(true)}${alert()}
 <div class="host-sidebar"><section class="panel"><div class="panel-label">📲 参加はこちら</div>${qrUsable?`<img class="qr-img" alt="参加QRコード" src="${escapeHtml(qr)}" onerror="this.style.display='none'"/><div class="qr-code">${escapeHtml(state.code)}</div><button class="btn outline full" data-action="copy-link">🔗 参加URLをコピー</button><p class="small center">QRが表示されない場合は部屋番号を入力</p>`:`<div class="demo-qr-block"><strong>⚠ スマホ用QRはまだ使えません</strong><p>${storeMode==='demo'?'Firebase未設定のため、PC内の別タブ限定です。':'localhost のURLではスマホから開けません。公開URLでアクセスしてください。'}</p><div class="qr-code">${escapeHtml(state.code)}</div><p class="small">この番号はPCの同じブラウザで試す場合に使えます。</p></div>`}</section>
 <section class="panel"><div class="panel-label">👥 参加メンバー</div>${roster()}</section><section class="panel sidebar-bottom"><button class="btn text danger" data-action="close">ルームを終了する</button></section></div>
 <div class="host-main">${!isPlaying?`<section class="panel"><div class="panel-label">🎲 ゲームを選択</div><div class="game-cards">${games.map(g=>`<button class="game-card ${meta.gameId===g.id?'selected':''}" data-action="choose" data-game="${g.id}"><span class="game-icon">${g.icon}</span><strong>${escapeHtml(g.title)}</strong><span>${escapeHtml(g.subtitle)}</span>${meta.gameId===g.id?'<em>選択中 ✓</em>':''}</button>`).join('')}</div><div class="game-toolbar"><p class="muted">${escapeHtml(game.info)}</p><button class="btn primary" data-action="start">▶ このゲームを開始</button></div></section>`:
 `<section class="panel game-stage"><div class="stage-top"><div>${tag(meta.phase==='playing'?'プレイ中':'結果表示',meta.phase==='playing'?'live-tag':'')} <strong>${escapeHtml(game.title)}</strong></div><div class="host-actions"><button class="btn outline" data-action="lobby">← ゲーム一覧</button>${meta.phase==='playing'?'<button class="btn secondary" data-action="finish">終了・結果表示</button>':''}<button class="btn primary" data-action="restart">もう1回</button></div></div><div class="game-stage-body">${game.host(room)}</div></section>`}</div>
 <footer class="footnote">4U GAMES v001.1 ・ ${storeMode==='demo'?'デモ：同じブラウザの別タブで参加をテストできます':'オンライン：リアルタイム接続中'}</footer></div>`;
}
function playerUI(){const room=state.room,meta=room.meta,game=findGame(meta.gameId),myName=room.players?.[state.uid]?.name||'参加者';
 return `${topbar()}<div class="player-layout">${roomHeader(false)}${alert()}<section class="panel player-panel"><div class="player-welcome">こんにちは、<strong>${escapeHtml(myName)}</strong> さん！</div>
 ${meta.phase==='lobby'?`<div class="wait-box"><div class="wait-emoji">🎲</div><h2>ゲームの開始を待っています</h2><p class="muted">次のゲーム：<strong>${escapeHtml(game.title)}</strong></p><p class="small">PCのホストが開始すると自動で切り替わります。</p></div>`:
 `<div class="player-game">${game.player(room,state.uid)}</div>`}</section>
 <section class="panel mini-members"><div class="panel-label">👥 参加中のメンバー</div>${roster()}</section><footer class="footnote">画面を閉じても、同じ端末なら再参加できます。</footer></div>`;
}
function errorScreen(){return `${topbar()}<div class="join-wrap"><section class="panel join-panel"><div class="entry-icon">💭</div><h1>ルームが見つかりません</h1><p class="muted">${storeMode==='demo'?'デモモードの部屋は作成したPC・ブラウザの中にしか保存されません。スマホでは見つかりません。Firebaseを設定してオンライン公開してください。':'部屋番号が違う、部屋が終了した、またはPCとスマホで異なるFirebaseプロジェクトを使用している可能性があります。'}</p>${alert()}<a class="btn primary full" href="./">トップへ戻る</a></section></div>`;}
function render(){
 if(state.loading){app.innerHTML='<div class="loading-screen"><div class="spinner"></div><p>4U GAMESを準備しています…</p></div>';return;}
 if(!state.code){app.innerHTML=landing();return;}
 if(!state.room){app.innerHTML=state.joining?landing():errorScreen();return;}
 const isHost=state.hostWanted && state.room.meta.hostUid===state.uid;
 const isParticipant=Boolean(state.room.players?.[state.uid]);
 app.innerHTML=isHost?hostUI():isParticipant?playerUI():joinScreen();
}
function setError(err){state.error=(err?.message||String(err));console.error(err);render();}
function setUrl(code,host){const u=new URL(location.href);u.search='';u.searchParams.set('room',code);if(host)u.searchParams.set('host','1');history.replaceState({},'',u);}
function subscribe(code){state.unsubscribe?.();state.code=code;
 state.unsubscribe=store.subscribe(code,(room,error)=>{state.room=room;state.joining=false;if(error)state.error=`通信・権限エラー：${error.message||error}`;render();});}
async function createRoom(){state.error='';state.loading=true;render();try{const code=await store.createRoom();state.hostWanted=true;setUrl(code,true);state.loading=false;subscribe(code);}catch(e){state.loading=false;setError(e);}}
async function joinRoom(name){
 state.error='';state.loading=true;render();try{await store.join(state.code,name);localStorage.setItem('4u_games_name',name);state.loading=false;render();}catch(e){state.loading=false;setError(e);}
}
async function hostMeta(obj){if(state.room?.meta.hostUid!==state.uid)throw Error('ホスト専用の操作です。');await store.updateMeta(state.code,obj);}
async function runAction(el){
 const action=el.dataset.action,meta=state.room?.meta;
 switch(action){
  case 'create':await createRoom();break;
  case 'copy-link':{const link=joinLink(state.code);try{await navigator.clipboard.writeText(link);el.textContent='✓ コピーしました';setTimeout(()=>{if(el.isConnected)el.textContent='🔗 参加URLをコピー';},1700);}catch{window.prompt('参加URLをコピーしてください',link);}break;}
  case 'choose':if(meta?.phase==='lobby'&&games.some(g=>g.id===el.dataset.game))await hostMeta({gameId:el.dataset.game});break;
  case 'start':await hostMeta({phase:'playing',round:(meta.round||0)+1,startedAt:Date.now()});break;
  case 'finish':await hostMeta({phase:'results'});break;
  case 'restart':await hostMeta({phase:'playing',round:(meta.round||0)+1,startedAt:Date.now()});break;
  case 'lobby':await hostMeta({phase:'lobby'});break;
  case 'tap':
  case 'vote':
    if(meta?.phase==='playing')await findGame(meta.gameId).onAction?.(action,{store,code:state.code,round:meta.round},el.dataset);
    break;
  case 'close':if(confirm('このルームを終了しますか？参加者全員が退出します。')){await store.close(state.code);location.href='./';}break;
  default:if(meta?.phase==='playing')await findGame(meta.gameId).onAction?.(action,{store,code:state.code,round:meta.round},el.dataset);
 }
}
app.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(!el||el.disabled)return;runAction(el).catch(setError);});
app.addEventListener('submit',e=>{
 if(e.target.id==='room-form'){
  e.preventDefault();const data=new FormData(e.target);const code=String(data.get('room')||'').trim().toUpperCase().replace(/[^A-Z2-9]/g,'');
  if(code.length!==6){state.error='6桁の部屋番号を入力してください。';render();return;}
  setUrl(code,false);state.code=code;state.hostWanted=false;state.error='';subscribe(code);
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
