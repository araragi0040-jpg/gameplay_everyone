/** Multiplayer save: one snapshot per player, per match. No extra Firebase app. */
export function installSortStore(store,mode){
 if(store.sortPublish)return store;
 if(mode==='firebase'){
   store.sortPublish=async(code,round,snapshot)=>{
     if(!Number.isInteger(Number(round))||Number(round)<1)throw Error('ゲーム番号が不正です。');
     await store.api.set(store.R(`rooms/${code}/sortBoards/${round}/${store.uid}`),snapshot);
   };
 }else{
   store.sortPublish=async(code,round,snapshot)=>store.mutate(code,r=>{
     r.sortBoards ||= {};r.sortBoards[round] ||= {};r.sortBoards[round][store.uid]=snapshot;
   });
 }
 return store;
}
