import {mountRepairSession} from './games/repair-session.js';
import {repairHostCards} from './games/repair-ui.js';
/** No separate host interaction. Only the host advances phase once seats are ready/done. */
export function createRepairController({state,store,hostMeta,reportError}){
 let activeKey='',session=null,dirty=false,writing=false,hostStartKey='',hostFinishKey='',retry=null;
 const clearRetry=()=>{if(retry)clearTimeout(retry);retry=null;};
 function stop(){clearRetry();session?.destroy();session=null;activeKey='';dirty=false;writing=false;}
 async function flush(key){
  if(writing||!session)return;writing=true;clearRetry();
  try{while(dirty&&activeKey===key&&session){dirty=false;
    const snapshot=structuredClone(session.state);session.setSync('☁ 同期中…');
    try{await store.repairPublish(key.split(':')[0],Number(key.split(':')[1]),snapshot);if(activeKey===key)session?.setSync('✓ 保存済み');}
    catch(err){dirty=true;session?.setSync('⚠ 保存に失敗。自動で再試行します');console.error('repair sync',err);
      if(activeKey===key)retry=setTimeout(()=>{retry=null;void flush(key);},2500);break;}
  }}finally{writing=false;}}
 function update(room){
   if(room?.meta?.gameId!=='cozy_repair'||!['preparing','playing','results'].includes(room.meta.phase)){stop();return;}
   const host=state.hostWanted&&room.meta.hostUid===state.uid;
   if(host){
     if(session)stop();
     const grid=document.querySelector('[data-repair-host-grid]');if(grid)grid.innerHTML=repairHostCards(room);
     const seats=room.meta.repairSeats||[],round=String(room.meta.round),taskKey=state.code+':'+round,boards=room.repairBoards?.[round]||{};
     if(room.meta.phase==='preparing'&&seats.length&&seats.every(uid=>boards[uid]?.version===1)&&hostStartKey!==taskKey){
       hostStartKey=taskKey;hostMeta({phase:'playing',startedAt:Date.now()}).catch(e=>{hostStartKey='';reportError(e);});
     }
     if(room.meta.phase==='playing'&&seats.length&&seats.every(uid=>boards[uid]?.phase==='clear')&&hostFinishKey!==taskKey){
       hostFinishKey=taskKey;hostMeta({phase:'results'}).catch(e=>{hostFinishKey='';reportError(e);});
     }
     return;
   }
   const view=document.querySelector('[data-repair-player]');
   if(!view||!(room.meta.repairSeats||[]).includes(state.uid)){stop();return;}
   const seed=Number(room.meta.repairSeed),mode=room.meta.repairMode==='quick'?'quick':'workshop';
   const key=[state.code,room.meta.round,state.uid,seed,mode].join(':');
   const remote=room.repairBoards?.[room.meta.round]?.[state.uid];
   if(activeKey!==key||!session){stop();activeKey=key;session=mountRepairSession(view,{seed,mode,startedAt:Number(room.meta.startedAt)||Date.now(),restored:remote,playing:room.meta.phase==='playing',onChange:()=>{dirty=true;void flush(key);}});
     if(!remote){dirty=true;void flush(key);}
   }else{session.setPlaying(room.meta.phase==='playing',room.meta.startedAt);session.refresh(remote);}
 }
 return {update,stop};
}
