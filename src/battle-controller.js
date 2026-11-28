import {battleSeats,battleFrameMap,battleRanking} from './games/tetris-battle.js';

const formatPoint=(num,rule)=>rule==='endless'?`${(Number(num||0)/1000).toFixed(1)} 秒`:`${Number(num||0).toLocaleString('ja-JP')} 点`;
const finished=m=>['over','allclear'].includes(m);
export function createBattleController({state,store,hostMeta,reportError}){
  let playerInitializedRound='',playerReadyRound='',playerStartedRound='';
  let hostAutoRound='',hostFinishRound='';
  let publishing=false,queued=null;
  function frameElement(){return document.getElementById('fouru-battle-player-frame');}
  function reportPhoneError(msg){const target=document.querySelector('.battle-phone-error');if(target){target.hidden=false;target.textContent=msg;}}
  async function flush(){
    if(publishing)return;publishing=true;
    try{
      while(queued){
        const req=queued;queued=null;
        const meta=state.room?.meta;
        if(meta?.gameId!=='tetris_battle'||meta.phase!=='playing'||Number(meta.round)!==req.round||!battleSeats(state.room).includes(state.uid))continue;
        await store.publishBattleFrame(state.code,req.round,req.frame);
      }
    }catch(e){console.warn('Battle frame publish:',e);reportPhoneError('盤面の送信に失敗しました：'+e.message);}
    finally{publishing=false;if(queued)flush();}
  }
  function onMessage(e){
    const frame=frameElement();
    if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin||!e.data||typeof e.data!=='object')return;
    const msg=e.data,meta=state.room?.meta;
    if(meta?.gameId!=='tetris_battle'||!battleSeats(state.room).includes(state.uid))return;
    const round=Number(meta.round)||0;
    if(msg.type==='4u:battle:ready'){
      if(frame.dataset.initialized!=='yes'&&meta.phase==='preparing')initPhone();
      return;
    }
    if(Number(msg.round)!==round)return;
    if(msg.type==='4u:battle:initialized' && meta.phase==='preparing'){
      if(playerReadyRound===String(round))return;
      playerReadyRound=String(round);
      store.setBattleReady(state.code,round).catch(e=>{playerReadyRound='';reportPhoneError('準備完了の送信エラー：'+e.message);});
    }
    if(msg.type==='4u:battle:frame' && meta.phase==='playing' && msg.frame && Array.isArray(msg.frame.board)){
      queued={round,frame:msg.frame};flush();
    }
  }
  function initPhone(){
    const frame=frameElement(),meta=state.room?.meta;
    if(!frame||meta?.gameId!=='tetris_battle'||meta.phase!=='preparing')return;
    const seat=battleSeats(state.room).indexOf(state.uid);
    if(seat<0)return;
    const round=String(meta.round);
    if(playerInitializedRound===round)return;
    frame.dataset.initialized='yes';playerInitializedRound=round;
    frame.contentWindow?.postMessage({type:'4u:battle:init',round:Number(round),ruleMode:meta.battleRuleMode||'score',settings:meta.battleSettings?.[seat]||{}},location.origin);
  }
  function onFrameLoad(){const frame=frameElement();if(frame&&frame.dataset.initialized!=='yes')initPhone();}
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
      document.querySelectorAll('.battle-sync-status,.battle-phone-sync').forEach(e=>{
        e.textContent=`同期準備中：${count}/${seats.length}人${everyone?' ✓ 全員準備完了':' （全員そろうまで開始しません）'}`;
      });
      if(state.hostWanted&&meta.hostUid===state.uid&&everyone&&hostAutoRound!==round){
        hostAutoRound=round;
        hostMeta({phase:'playing'}).catch(e=>{hostAutoRound='';reportError(e);});
      }
      if(!state.hostWanted){const frame=frameElement();if(frame&&frame.dataset.initialized!=='yes')initPhone();}
    }
    if(meta.phase==='playing'){
      document.querySelectorAll('.battle-sync-status,.battle-phone-sync').forEach(e=>e.textContent='▶ プレイ中');
      if(!state.hostWanted){
        const frame=frameElement();
        if(frame&&playerStartedRound!==round){playerStartedRound=round;frame.contentWindow?.postMessage({type:'4u:battle:go',round:Number(round)},location.origin);}
      }
    }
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
      if(team){team.innerHTML=rankings.map(r=>`<div class="battle-team-row"><b>${mode.startsWith('team')?'TEAM '+r.team:escapeText(r.people[0]?.name||'')}</b><span>${formatPoint(r.average,rule)}</span></div>`).join('');}
      if(meta.phase==='playing'&&seats.length&&seats.every(uid=>finished(frames[uid]?.mode))&&hostFinishRound!==round){
        hostFinishRound=round;
        hostMeta({phase:'results'}).catch(e=>{hostFinishRound='';reportError(e);});
      }
    }
  }
  function escapeText(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function onNewRound(){playerInitializedRound='';playerReadyRound='';playerStartedRound='';queued=null;}
  return {onMessage,onFrameLoad,update,onNewRound};
}
