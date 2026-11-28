import {battleSeats,battleFrameMap,battleRanking} from './games/tetris-battle.js';

const formatPoint=(num,rule)=>rule==='endless'?`${(Number(num||0)/1000).toFixed(1)} 秒`:`${Number(num||0).toLocaleString('ja-JP')} 点`;
const finished=m=>['over','allclear'].includes(m);
const RETRY_MS=1000;
const RETRY_READY_MS=2000;
const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// The phone iframe must confirm init and GO; posting to a loading iframe loses messages.
// All handshake messages are idempotent and retried while the parent page stays open.
export function createBattleController({state,store,hostMeta,reportError}){
  let currentFrame=null, currentRound='';
  let bridgeReady=false, initializedRound='', readyWrittenRound='', startedRound='';
  let readyWriteInFlight=false, lastReadyAttempt=0, reconnectErrorShown=false, loadingErrorShown=false;
  let lastInitSent=0, lastGoSent=0;
  let hostAutoRound='',hostFinishRound='';
  let publishing=false,queued=null;

  function frameElement(){return document.getElementById('fouru-battle-player-frame');}
  function reportPhoneError(msg){
    const target=document.querySelector('.battle-phone-error');
    if(target){target.hidden=false;target.textContent=msg;}
    console.warn('4U battle:',msg);
  }
  function clearPhoneError(){const target=document.querySelector('.battle-phone-error');if(target){target.hidden=true;target.textContent='';}}
  function resetPhone(frame,round){
    if(currentFrame===frame&&currentRound===round)return;
    currentFrame=frame;currentRound=round;
    bridgeReady=false;initializedRound='';readyWrittenRound='';startedRound='';
    readyWriteInFlight=false;lastReadyAttempt=0;lastInitSent=0;lastGoSent=0;queued=null;reconnectErrorShown=false;loadingErrorShown=false;
  }
  function phoneState(){
    const room=state.room,meta=room?.meta,frame=frameElement();
    if(!frame||meta?.gameId!=='tetris_battle'||!['preparing','playing'].includes(meta.phase)||!battleSeats(room).includes(state.uid))return null;
    const round=String(meta.round);
    resetPhone(frame,round);
    return {room,meta,frame,round};
  }
  function sendInit(now){
    const s=phoneState();if(!s||!bridgeReady||initializedRound===s.round||s.meta.phase!=='preparing'||now-lastInitSent<RETRY_MS)return;
    lastInitSent=now;
    const seat=battleSeats(s.room).indexOf(state.uid);
    s.frame.contentWindow?.postMessage({type:'4u:battle:init',round:Number(s.round),ruleMode:s.meta.battleRuleMode||'score',settings:s.meta.battleSettings?.[seat]||{}},location.origin);
  }
  function sendGo(now){
    const s=phoneState();if(!s||!bridgeReady||initializedRound!==s.round||startedRound===s.round||s.meta.phase!=='playing'||now-lastGoSent<RETRY_MS)return;
    lastGoSent=now;
    s.frame.contentWindow?.postMessage({type:'4u:battle:go',round:Number(s.round)},location.origin);
  }
  function publishReady(now){
    const s=phoneState();
    if(!s||s.meta.phase!=='preparing'||initializedRound!==s.round||readyWrittenRound===s.round||readyWriteInFlight||now-lastReadyAttempt<RETRY_READY_MS)return;
    const {round}=s;
    readyWriteInFlight=true;lastReadyAttempt=now;
    store.setBattleReady(state.code,Number(round)).then(()=>{
      // Ignore late replies after the iframe or round has changed.
      if(currentRound===round&&currentFrame===s.frame){readyWrittenRound=round;clearPhoneError();}
    }).catch(err=>reportPhoneError('Firebaseへの準備完了送信に失敗：'+(err?.message||err)))
      .finally(()=>{readyWriteInFlight=false;});
  }
  function tick(now=Date.now()){
    const s=phoneState();if(!s)return;
    if(s.meta.phase==='preparing'){
      if(!bridgeReady && !loadingErrorShown && now-Number(s.meta.startedAt||now)>12000){
        loadingErrorShown=true;
        reportPhoneError('テトリス画面の読み込みが完了しません。ページを再読み込みし、それでも進まなければPCで「再同期」を押してください。');
      }
      sendInit(now);
      publishReady(now);
    }else if(s.meta.phase==='playing'){
      if(initializedRound!==s.round){
        // We cannot reconstruct the original bag/board after a page reload mid-match.
        if(bridgeReady&&!reconnectErrorShown){reconnectErrorShown=true;reportPhoneError('試合中に再読み込みされました。PC側で「もう1回」を押してください。');}
      }else sendGo(now);
    }
  }
  // Retry even when RTDB emits no changes (e.g. when an init message was lost).
  const retryTimer=window.setInterval(()=>tick(),500);
  // Let the browser manage the timer lifetime; pagehide can occur with bfcache.

  async function flush(){
    if(publishing)return;publishing=true;
    try{
      while(queued){
        const req=queued;queued=null;
        const meta=state.room?.meta;
        if(meta?.gameId!=='tetris_battle'||meta.phase!=='playing'||Number(meta.round)!==req.round||!battleSeats(state.room).includes(state.uid))continue;
        await store.publishBattleFrame(state.code,req.round,req.frame);
      }
    }catch(e){console.warn('Battle frame publish:',e);reportPhoneError('盤面送信エラー：'+(e?.message||e));}
    finally{publishing=false;if(queued)flush();}
  }
  function onMessage(e){
    const frame=frameElement();
    if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin||!e.data||typeof e.data!=='object')return;
    const s=phoneState();if(!s)return;
    const msg=e.data;
    if(msg.type==='4u:battle:ready'){
      // A new READY after a completed handshake usually indicates iframe reload.
      // Replaying a live match without saved RNG/board state would corrupt results.
      if(s.meta.phase==='playing'&&startedRound===s.round){
        initializedRound='';startedRound='';
        reportPhoneError('試合中にゲーム画面が再読込されました。PCで「もう1回」を押してください。');
        reconnectErrorShown=true;
      }
      bridgeReady=true;
      tick();return;
    }
    if(Number(msg.round)!==Number(s.round))return;
    if(msg.type==='4u:battle:initialized'){
      if(s.meta.phase!=='preparing')return;
      initializedRound=s.round;
      clearPhoneError();
      tick();return;
    }
    if(msg.type==='4u:battle:started'){
      if(s.meta.phase==='playing'){
        startedRound=s.round;clearPhoneError();
      }
      return;
    }
    if(msg.type==='4u:battle:frame'&&s.meta.phase==='playing'&&msg.frame&&Array.isArray(msg.frame.board)){
      // Receiving a live frame is additional confirmation that GO reached the iframe.
      startedRound=s.round;
      queued={round:Number(s.round),frame:msg.frame};flush();
    }
  }
  function onFrameLoad(){
    // Browser `load` can also fire for a 404, so only the child's `ready` message
    // proves that the Tetris JavaScript bridge is available.
    const s=phoneState();if(s)tick();
  }
  function canvasRender(canvas,snapshot){
    const context=canvas.getContext('2d');if(!context)return;
    const width=canvas.width,height=canvas.height,cols=10,rows=20,cell=width/cols;
    context.fillStyle='#0a182c';context.fillRect(0,0,width,height);
    context.strokeStyle='#253b58';context.lineWidth=0.65;
    for(let x=0;x<=cols;x++){context.beginPath();context.moveTo(x*cell,0);context.lineTo(x*cell,height);context.stroke();}
    for(let y=0;y<=rows;y++){context.beginPath();context.moveTo(0,y*cell);context.lineTo(width,y*cell);context.stroke();}
    if(!snapshot){context.textAlign='center';context.fillStyle='#bcd1ed';context.font='bold 17px sans-serif';context.fillText('SYNC...',width/2,height/2);return;}
    const tile=(x,y,color)=>{
      if(x<0||x>=cols||y<0||y>=rows||typeof color!=='string'||!/^#[a-fA-F0-9]{6}$/.test(color))return;
      context.fillStyle=color;context.fillRect(x*cell+1,y*cell+1,cell-2,cell-2);
      context.fillStyle='#ffffff70';context.fillRect(x*cell+3,y*cell+3,cell-6,3);
    };
    for(let y=0;y<Math.min(rows,snapshot.board?.length||0);y++)for(let x=0;x<Math.min(cols,snapshot.board[y]?.length||0);x++){
      const color=snapshot.board[y][x];if(color&&color!==0)tile(x,y,color);
    }
    const a=snapshot.active;
    if(a&&Array.isArray(a.matrix))for(let y=0;y<a.matrix.length;y++)for(let x=0;x<(a.matrix[y]?.length||0);x++){
      if(a.matrix[y][x])tile(Number(a.x)+x,Number(a.y)+y,a.color);
    }
  }
  function update(room){
    const meta=room?.meta;
    if(meta?.gameId!=='tetris_battle')return;
    const seats=battleSeats(room),round=String(meta.round),frames=battleFrameMap(room),ready=room.battleReady?.[meta.round]||{};
    if(meta.phase==='preparing'){
      const everyone=seats.length>0&&seats.every(uid=>Boolean(ready[uid])&&room.players?.[uid]?.online===true);
      const count=seats.filter(uid=>Boolean(ready[uid])&&room.players?.[uid]?.online===true).length;
      const waiting=seats.map((uid,i)=>({uid,i,name:room.players?.[uid]?.name||`P${i+1}`}))
        .filter(p=>!ready[p.uid]||room.players?.[p.uid]?.online!==true)
        .map(p=>`${p.name}：${room.players?.[p.uid]?.online===true?'準備中':'接続切れ'}`);
      const status=`同期準備中 ${count}/${seats.length}人${waiting.length?' ／ '+waiting.join('、'):' ／ 全員準備完了'}`;
      document.querySelectorAll('.battle-sync-status,.battle-phone-sync').forEach(e=>{e.textContent=status;});
      if(state.hostWanted&&meta.hostUid===state.uid&&everyone&&hostAutoRound!==round){
        hostAutoRound=round;
        hostMeta({phase:'playing'}).catch(e=>{hostAutoRound='';reportError(e);});
      }
    }
    if(meta.phase==='playing'){
      document.querySelectorAll('.battle-sync-status,.battle-phone-sync').forEach(e=>e.textContent='▶ プレイ中');
    }
    if(!state.hostWanted)tick();
    if(state.hostWanted&&meta.hostUid===state.uid){
      const {rankings,rule,mode}=battleRanking(room);
      for(const uid of seats){
        const canvas=document.querySelector(`[data-battle-board="${CSS.escape(uid)}"]`);
        if(canvas)canvasRender(canvas,frames[uid]);
        const score=document.querySelector(`[data-battle-score="${CSS.escape(uid)}"]`);
        if(score)score.textContent=formatPoint(rule==='endless'?frames[uid]?.survivalMs:frames[uid]?.totalScore,rule);
        const label=document.querySelector(`[data-battle-status="${CSS.escape(uid)}"]`);
        if(label)label.textContent=({syncing:'同期中',playing:'プレイ中',beaming:'演出中',cleared:'次のステージへ',over:'ゲームオーバー',allclear:'全ステージクリア'}[frames[uid]?.mode])||'準備中';
        const stage=document.querySelector(`[data-battle-stage="${CSS.escape(uid)}"]`);
        if(stage)stage.textContent=frames[uid]?'STAGE '+frames[uid].stage+' / '+frames[uid].totalLines+'行':'盤面待機中';
      }
      const team=document.querySelector('.battle-team-summary');
      if(team)team.innerHTML=rankings.map(r=>`<div class="battle-team-row"><b>${mode.startsWith('team')?'TEAM '+r.team:escapeText(r.people[0]?.name||'')}</b><span>${formatPoint(r.average,rule)}</span></div>`).join('');
      if(meta.phase==='playing'&&seats.length&&seats.every(uid=>finished(frames[uid]?.mode))&&hostFinishRound!==round){
        hostFinishRound=round;
        hostMeta({phase:'results'}).catch(e=>{hostFinishRound='';reportError(e);});
      }
    }
  }
  function onNewRound(){
    currentFrame=null;currentRound='';bridgeReady=false;initializedRound='';readyWrittenRound='';startedRound='';
    readyWriteInFlight=false;lastReadyAttempt=0;lastInitSent=0;lastGoSent=0;queued=null;reconnectErrorShown=false;loadingErrorShown=false;
  }
  return {onMessage,onFrameLoad,update,onNewRound};
}
