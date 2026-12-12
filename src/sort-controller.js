import {mountSortSession} from './games/sort-session.js';
import {renderSortHostCards} from './games/sort.js';
export function createSortController({state,store,hostMeta,reportError}){
 let activeKey='',session=null,writing=false,dirty=false,hostFinishKey='',hostStartKey='';
 function stop(){session?.destroy();session=null;activeKey='';dirty=false;writing=false;}
 async function flush(key){
   if(writing||!session)return;
   writing=true;
   try{
     while(dirty&&activeKey===key&&session){
       dirty=false;
       const snap=JSON.parse(JSON.stringify(session.state));
       session.setSync('☁️ 同期中…');
       try{await store.sortPublish(state.code,Number(state.room.meta.round),snap);session?.setSync('✓ 保存しました');}
       catch(e){dirty=true;session?.setSync('⚠ 同期できません：'+(e?.message||e)+'。次の操作で再送します。');console.warn('sort sync',e);break;}
     }
   }finally{writing=false;}
 }
 function update(room){
   if(room?.meta?.gameId!=='shelf_sort'||!['preparing','playing','results'].includes(room.meta.phase)){stop();return;}
   const isHost=state.hostWanted&&room.meta.hostUid===state.uid;
   if(isHost){
     if(session)stop();
     const grid=document.querySelector('[data-sort-host-grid]');if(grid)grid.innerHTML=renderSortHostCards(room);
     const seats=room.meta.sortSeats||[],round=String(room.meta.round),snapshots=room.sortBoards?.[round]||{};
     if(room.meta.phase==='preparing'&&seats.length&&seats.every(id=>snapshots[id]?.version===1)&&hostStartKey!==round){
       hostStartKey=round;hostMeta({phase:'playing',startedAt:Date.now()}).catch(e=>{hostStartKey='';reportError(e);});
     }
     if(room.meta.phase==='playing'&&seats.length&&seats.every(id=>snapshots[id]?.phase==='clear')&&hostFinishKey!==round){
       hostFinishKey=round;hostMeta({phase:'results'}).catch(e=>{hostFinishKey='';reportError(e);});
     }
     return;
   }
   const root=document.querySelector('[data-sort-player]');
   if(!root){stop();return;}
   const seat=(room.meta.sortSeats||[]).includes(state.uid);if(!seat){stop();return;}
   const seed=Number(room.meta.sortSeed),mode=room.meta.sortMode||'normal',chaos=room.meta.sortChaos!==false;
   const key=[state.code,room.meta.round,state.uid,seed,mode,chaos].join(':');
   const remote=room.sortBoards?.[room.meta.round]?.[state.uid];
   if(activeKey!==key||!session){stop();activeKey=key;session=mountSortSession(root,{seed,mode,chaos,startedAt:Number(room.meta.startedAt)||Date.now(),restored:remote,playing:room.meta.phase==='playing',onChange:()=>{dirty=true;void flush(key);}});
     if(!remote){dirty=true;void flush(key);}
   }else{session.setPlaying(room.meta.phase==='playing',room.meta.startedAt);session.refresh(remote);}
 }
 return {update,stop};
}
