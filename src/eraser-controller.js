import {BOARD,ERASER_COLORS,initialEraserMatch,fireEraser,advanceEraserMatch,aimFromDrag,describeMatch} from './games/eraser-engine.js?v=00110';

/** Owns canvas input and the authoritative physics running on the room host. */
export function createEraserController({state,store,hostMeta,reportError}){
  let activeRound='',hostSim=null,creating=false,hostStartSent='',hostEndSent='';
  let readySent='',readySending=false,displaySim=null,displaySeq=-1,displayAt=0;
  let hostPublishedSeq=-1,lastPublish=0,publishBusy=false,publishPending=null;
  let ackBusy=false,acked=new Set();
  let pointer=null,shotPending=false,shotToken=-1,shotAt=0,lastStep=0,accumulator=0;
  let scheduled=false,lastRetryTick=0;
  const active=()=>state.room?.meta?.gameId==='eraser_flick'&&['preparing','playing'].includes(state.room.meta.phase);
  const isHost=()=>state.hostWanted&&state.room?.meta?.hostUid===state.uid;
  const snapshot=()=>state.room?.eraserSnapshots?.[state.room?.meta?.round];
  const byId=uid=>state.room?.players?.[uid]?.name||'参加者';
  const error=msg=>{
    const el=document.querySelector('.eraser-error');if(el){el.textContent=String(msg);el.hidden=false;}
    else console.warn('eraser:',msg);
  };
  const clearError=()=>{const el=document.querySelector('.eraser-error');if(el){el.textContent='';el.hidden=true;}};
  const reset=round=>{
    activeRound=round;hostSim=null;creating=false;hostStartSent='';hostEndSent='';
    readySent='';readySending=false;displaySim=null;displaySeq=-1;displayAt=0;
    hostPublishedSeq=-1;lastPublish=0;publishBusy=false;publishPending=null;
    ackBusy=false;acked.clear();pointer=null;shotPending=false;shotToken=-1;shotAt=0;accumulator=0;lastStep=0;lastRetryTick=0;
  };
  function saveHostSnapshot(){
    if(!hostSim||!state.code)return;
    hostSim.seq++;
    hostSim.at=Date.now();
    publishPending={round:hostSim.round,code:state.code,snapshot:structuredClone(hostSim)};
    publish().catch(reportError);
  }
  async function publish(){
    if(publishBusy)return;
    publishBusy=true;
    try{
      while(publishPending){
        const pending=publishPending;publishPending=null;
        if(!active()||state.room.meta.round!==pending.round||!isHost())continue;
        await store.eraserSnapshot(pending.code,pending.round,pending.snapshot);
        hostPublishedSeq=pending.snapshot.seq;
      }
    }catch(e){
      console.warn('eraser snapshot write:',e);error('盤面の同期に失敗：'+(e?.message||e));
      // Allow fresh initialization on the next retry when the initial save fails.
      if(hostSim?.shots===0&&state.room?.meta?.phase==='preparing'&&!snapshot()){creating=false;hostSim=null;}
    }
    finally{publishBusy=false;if(publishPending)publish().catch(reportError);}
  }
  function update(room){
    if(room?.meta?.gameId!=='eraser_flick')return;
    const meta=room.meta,round=String(meta.round);
    if(activeRound!==round)reset(round);
    const current=room.eraserSnapshots?.[round];
    if(isHost()&&['preparing','playing'].includes(meta.phase)){
      if(current&&!hostSim)hostSim=structuredClone(current);
      if(!current&&!creating&&Array.isArray(meta.eraserSeats)&&meta.eraserSeats.length>=2){
        creating=true;
        hostSim=initialEraserMatch(meta.eraserSeats,meta.round);
        saveHostSnapshot();
      }
      if(meta.phase==='preparing'){
        const seats=meta.eraserSeats||[],ready=room.eraserReady?.[round]||{};
        const complete=seats.length>=2&&seats.every(uid=>Boolean(ready[uid])&&room.players?.[uid]?.online===true);
        if(complete&&current&&!hostStartSent){
          hostStartSent=round;
          hostMeta({phase:'playing'}).catch(e=>{hostStartSent='';reportError(e);});
        }
      }
      if(meta.phase==='playing'){
        // Shot updates are processed only on the current host; phones never simulate authoritative movement.
        receiveShots(room);
        if(hostSim?.phase==='over'&&hostEndSent!==round){
          // Wait for the final frame to reach the database before results are shown.
          if(current?.phase==='over'&&current.seq>=hostSim.seq){
            hostEndSent=round;hostMeta({phase:'results'}).catch(e=>{hostEndSent='';reportError(e);});
          }
        }
      }
    }
    if(!isHost()&&meta.phase==='preparing'&&(meta.eraserSeats||[]).includes(state.uid)&&!readySending&&readySent!==round){
      const el=document.querySelector('[data-eraser-player]');
      if(el){
        readySending=true;
        store.eraserReady(state.code,meta.round).then(()=>{if(activeRound===round)readySent=round;clearError();})
          .catch(e=>error('準備完了の送信に失敗：'+(e?.message||e))).finally(()=>{readySending=false;});
      }
    }
    if(!isHost()&&current){
      if(Number(current.seq)>displaySeq){
        displaySim=structuredClone(current);displaySeq=current.seq;displayAt=performance.now();
      }
      if(shotPending&&(current.phase==='moving'||current.turnToken!==shotToken||current.turnUid!==state.uid)){
        shotPending=false;clearError();
      }
    }
    updateLabels(room);
    launchLoop();
  }
  function updateLabels(room){
    const meta=room.meta,round=meta.round,seen=room.eraserReady?.[round]||{},seats=meta.eraserSeats||[];
    const count=seats.filter(uid=>seen[uid]&&room.players?.[uid]?.online).length;
    const snap=isHost()?hostSim:snapshot();
    const waiting=seats.filter(uid=>!seen[uid]||room.players?.[uid]?.online!==true).map(uid=>room.players?.[uid]?.name||'参加者');
    const label=meta.phase==='preparing'?`同期準備中：${count}/${seats.length}人${waiting.length?'（待機：'+waiting.join('・')+'）':''}`:
      describeMatch(snap,room.players);
    for(const el of document.querySelectorAll('.eraser-host-label,.eraser-phone-status'))el.textContent=label;
    const rounds=document.querySelector('.eraser-round-count');if(rounds)rounds.textContent=meta.phase==='preparing'?`${count}/${seats.length}人 準備完了`:`ショット ${snap?.shots||0} 回`;
    document.querySelectorAll('[data-eraser-seat]').forEach(el=>{
      const uid=seats[Number(el.dataset.eraserSeat)],p=snap?.erasers.find(p=>p.uid===uid);
      el.classList.toggle('is-turn',meta.phase==='playing'&&snap?.turnUid===uid&&snap?.phase==='ready');
      el.classList.toggle('is-out',p?.alive===false);
      const msg=el.querySelector('small');if(msg)msg.textContent=p?.alive===false?'脱落':seen[uid]?'準備OK':'同期中';
    });
  }
  function receiveShots(room){
    if(!hostSim||hostSim.phase!=='ready')return;
    const round=room.meta.round,items=room.eraserShots?.[round]||{};
    const shots=[];
    for(const [uid,cmds] of Object.entries(items))for(const [id,cmd] of Object.entries(cmds||{})){
      if(acked.has(`${round}/${uid}/${id}`))continue;
      shots.push({uid,id,cmd});
    }
    shots.sort((a,b)=>Number(a.cmd.at||0)-Number(b.cmd.at||0)||a.id.localeCompare(b.id));
    if(!shots.length||ackBusy)return;
    // Old commands for completed turns are harmless; delete all currently observed commands.
    const toAck=shots.map(x=>[x.uid,x.id]);
    const chosen=shots.find(x=>x.uid===hostSim.turnUid&&fireEraser(hostSim,x.uid,x.cmd));
    for(const [uid,id] of toAck)acked.add(`${round}/${uid}/${id}`);
    ackBusy=true;
    store.eraserAck(state.code,round,toAck).catch(e=>{
      for(const [uid,id] of toAck)acked.delete(`${round}/${uid}/${id}`);
      error('操作キューの整理失敗：'+(e?.message||e));
    }).finally(()=>{ackBusy=false;});
    if(chosen){saveHostSnapshot();lastPublish=performance.now();}
  }
  async function skip(){
    if(!isHost()||state.room?.meta?.phase!=='playing'||hostSim?.phase!=='ready')return;
    const living=hostSim.erasers.filter(p=>p.alive);
    if(living.length<2)return;
    const idx=hostSim.erasers.findIndex(p=>p.uid===hostSim.turnUid);
    for(let i=1;i<=hostSim.erasers.length;i++){
      const next=hostSim.erasers[(idx+i)%hostSim.erasers.length];
      if(next.alive){hostSim.turnUid=next.uid;hostSim.turnToken++;saveHostSnapshot();return;}
    }
  }
  function launchLoop(){
    if(scheduled)return;
    scheduled=true;
    requestAnimationFrame(loop);
  }
  function loop(timestamp){
    if(!active()){
      scheduled=false;lastStep=0;return;
    }
    const room=state.room,meta=room.meta;
    if(meta.phase==='preparing'&&timestamp-lastRetryTick>1800){
      lastRetryTick=timestamp;
      update(room); // recover if the initial ready or snapshot write was lost
    }
    if(isHost()&&meta.phase==='playing'&&hostSim?.phase==='moving'){
      const delta=lastStep?Math.min(.1,(timestamp-lastStep)/1000):1/60;
      accumulator+=delta;
      let cycles=0;
      while(accumulator>=1/60&&cycles++<8){advanceEraserMatch(hostSim,1/60);accumulator-=1/60;}
      if(timestamp-lastPublish>160||hostSim.phase!=='moving'){
        saveHostSnapshot();lastPublish=timestamp;
      }
    }
    lastStep=timestamp;
    const canvas=document.querySelector('[data-eraser-canvas]');
    if(canvas){
      const model=isHost()?hostSim:displaySim||snapshot();
      // The phone may extrapolate a freshly received motion frame for smoother viewing.
      let visual=model;
      if(!isHost()&&model?.phase==='moving'&&displayAt){
        visual=structuredClone(model);
        const frames=Math.min(9,Math.floor((timestamp-displayAt)/16.66));
        for(let i=0;i<frames;i++)advanceEraserMatch(visual,1/60);
      }
      draw(canvas,visual,meta,room.players||{},pointer);
    }
    if(shotPending&&Date.now()-shotAt>12000){shotPending=false;error('発射の反映を確認できません。接続を確認してもう一度お試しください。');}
    requestAnimationFrame(loop);
  }
  function circle(ctx,x,y,r,color){ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();}
  function draw(canvas,match,meta,players,aim){
    const ctx=canvas.getContext('2d');if(!ctx)return;
    const W=BOARD.width,H=BOARD.height;
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle='#ede9d9';ctx.fillRect(0,0,W,H);
    // Crisp tabletop, with ruler-like markings and a visible drop-off rim.
    ctx.fillStyle='#c8ab82';ctx.fillRect(0,0,W,19);ctx.fillRect(0,H-19,W,19);
    ctx.fillStyle='#c8ab82';ctx.fillRect(0,0,19,H);ctx.fillRect(W-19,0,19,H);
    ctx.strokeStyle='rgba(137,102,52,.09)';ctx.lineWidth=1;
    for(let y=47;y<H-30;y+=38){ctx.beginPath();ctx.moveTo(24,y);ctx.lineTo(W-24,y);ctx.stroke();}
    ctx.strokeStyle='rgba(92,69,43,.16)';ctx.lineWidth=4;ctx.setLineDash([13,16]);
    ctx.strokeRect(22,22,W-44,H-44);ctx.setLineDash([]);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='800 30px system-ui, sans-serif';ctx.fillStyle='rgba(104,86,56,.15)';ctx.fillText('ERASER BATTLE',W/2,H/2);
    if(!match){ctx.fillStyle='#75624a';ctx.font='700 28px system-ui';ctx.fillText('盤面の同期を待っています…',W/2,H*.7);return;}
    for(let i=0;i<match.erasers.length;i++){
      const p=match.erasers[i];if(!p.alive)continue;
      const active=meta.phase==='playing'&&match.phase==='ready'&&p.uid===match.turnUid;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle||0);
      ctx.fillStyle='rgba(55,48,33,.2)';ctx.fillRect(-47,-24+9,94,57);
      ctx.fillStyle=ERASER_COLORS[i];ctx.strokeStyle='#fff';ctx.lineWidth=5;
      ctx.beginPath();ctx.roundRect(-46,-26,92,52,10);ctx.fill();ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,.34)';ctx.fillRect(-42,-21,84,12);
      ctx.fillStyle='#182c3d';ctx.font='800 20px system-ui';ctx.fillText('P'+(i+1),0,3);
      if(active){ctx.strokeStyle='#ffbf44';ctx.lineWidth=6;ctx.setLineDash([5,10]);ctx.beginPath();ctx.arc(0,0,66,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
      ctx.restore();
    }
    if(aim&&aim.uid===match.turnUid&&match.phase==='ready'&&meta.phase==='playing'){
      const p=match.erasers.find(x=>x.uid===aim.uid&&x.alive);
      if(p){
        const drag=Math.hypot(aim.dx,aim.dy),ratio=Math.min(1,drag/BOARD.dragMax),
          nx=-aim.dx/Math.max(1,drag),ny=-aim.dy/Math.max(1,drag);
        ctx.strokeStyle='#0f8876';ctx.lineWidth=12;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+nx*(90+ratio*260),p.y+ny*(90+ratio*260));ctx.stroke();
        const tipX=p.x+nx*(90+ratio*260),tipY=p.y+ny*(90+ratio*260);
        ctx.fillStyle='#0f8876';ctx.beginPath();ctx.moveTo(tipX+nx*19,tipY+ny*19);
        ctx.lineTo(tipX-nx*18-ny*16,tipY-ny*18+nx*16);ctx.lineTo(tipX-nx*18+ny*16,tipY-ny*18-nx*16);ctx.closePath();ctx.fill();
        ctx.strokeStyle='rgba(55,79,97,.5)';ctx.lineWidth=4;ctx.setLineDash([7,9]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+aim.dx,p.y+aim.dy);ctx.stroke();ctx.setLineDash([]);
      }
    }
    if(meta.phase==='preparing'){
      ctx.fillStyle='rgba(17,28,43,.52)';ctx.fillRect(0,H-85,W,85);
      ctx.fillStyle='#fff';ctx.font='700 23px system-ui';ctx.fillText('全員の準備がそろうと開始します',W/2,H-43);
    }
  }
  function pointOnBoard(canvas,e){
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)/r.width*BOARD.width,y:(e.clientY-r.top)/r.height*BOARD.height};
  }
  function onPointerDown(e){
    if(e.target?.dataset?.eraserCanvas!=='player'||pointer||shotPending)return false;
    const room=state.room,match=snapshot();
    if(!room||room.meta.gameId!=='eraser_flick'||room.meta.phase!=='playing'||match?.phase!=='ready'||match.turnUid!==state.uid)return false;
    const self=match.erasers?.find(p=>p.uid===state.uid&&p.alive);if(!self)return false;
    e.preventDefault();clearError();
    const start=pointOnBoard(e.target,e);
    pointer={id:e.pointerId,uid:state.uid,startX:start.x,startY:start.y,dx:0,dy:0,canvas:e.target};
    e.target.setPointerCapture?.(e.pointerId);return true;
  }
  function onPointerMove(e){
    if(!pointer||pointer.id!==e.pointerId)return false;
    e.preventDefault();const at=pointOnBoard(pointer.canvas,e);
    let dx=at.x-pointer.startX,dy=at.y-pointer.startY;
    const n=Math.hypot(dx,dy);if(n>BOARD.dragMax){dx*=BOARD.dragMax/n;dy*=BOARD.dragMax/n;}
    pointer.dx=dx;pointer.dy=dy;
    const power=Math.round(Math.min(1,Math.hypot(dx,dy)/BOARD.dragMax)*100);
    const label=document.querySelector('[data-eraser-power]');if(label)label.textContent=power+'%';
    const fill=document.querySelector('[data-eraser-power-fill]');if(fill)fill.style.width=power+'%';
    return true;
  }
  function onPointerEnd(e){
    if(!pointer||pointer.id!==e.pointerId)return false;
    e.preventDefault();const gesture=pointer;onPointerMove(e);pointer=null;
    const result=aimFromDrag(0,0,0,0,gesture.dx,gesture.dy);
    const label=document.querySelector('[data-eraser-power]');if(label)label.textContent='0%';
    const fill=document.querySelector('[data-eraser-power-fill]');if(fill)fill.style.width='0%';
    if(e.type==='pointercancel'||!result)return true;
    const room=state.room,match=snapshot();
    if(room?.meta?.phase!=='playing'||match?.phase!=='ready'||match?.turnUid!==state.uid)return true;
    shotPending=true;shotToken=match.turnToken;shotAt=Date.now();
    store.eraserShoot(state.code,room.meta.round,{dx:result.dx,dy:result.dy,power:result.power,turnToken:match.turnToken})
      .catch(err=>{shotPending=false;error('発射を送信できません：'+(err?.message||err));});
    return true;
  }
  return {update,onPointerDown,onPointerMove,onPointerEnd,skip};
}
