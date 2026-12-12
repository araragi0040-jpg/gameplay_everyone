/** Per-player repair snapshots using the existing authenticated 4U Firebase store. */
export function installRepairStore(store,mode){
 if(store.repairPublish)return store;
 if(mode==='firebase'){
  store.repairPublish=async(code,round,snapshot)=>{
   if(!Number.isInteger(Number(round))||Number(round)<1)throw Error('ラウンド番号が不正です');
   return store.api.set(store.R(`rooms/${code}/repairBoards/${round}/${store.uid}`),snapshot);
  };
 }else{
  store.repairPublish=async(code,round,snapshot)=>store.mutate(code,r=>{
   r.repairBoards ||= {};r.repairBoards[round] ||= {};r.repairBoards[round][store.uid]=snapshot;
  });
 }
 return store;
}
