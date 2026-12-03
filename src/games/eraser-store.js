/** Adds only eraser-specific methods onto an existing store instance. */
export function installEraserStore(store,mode){
  if(store.eraserReady)return store;
  if(mode==='firebase'){
    store.eraserReady=async(code,round)=>{
      await store.api.set(store.R(`rooms/${code}/eraserReady/${round}/${store.uid}`),Date.now());
    };
    store.eraserShoot=async(code,round,shot)=>{
      const path=store.api.push(store.R(`rooms/${code}/eraserShots/${round}/${store.uid}`));
      await store.api.set(path,{dx:shot.dx,dy:shot.dy,power:shot.power,turnToken:shot.turnToken,at:Date.now()});
    };
    store.eraserSnapshot=async(code,round,snap)=>{
      await store.api.set(store.R(`rooms/${code}/eraserSnapshots/${round}`),snap);
    };
    store.eraserAck=async(code,round,items)=>{
      if(!items.length)return;
      await store.api.update(store.R(`rooms/${code}/eraserShots/${round}`),Object.fromEntries(items.map(([uid,id])=>[`${uid}/${id}`,null])));
    };
  }else{
    store.eraserReady=async(code,round)=>store.mutate(code,r=>{
      r.eraserReady||={};r.eraserReady[round]||={};r.eraserReady[round][store.uid]=Date.now();
    });
    store.eraserShoot=async(code,round,shot)=>store.mutate(code,r=>{
      r.eraserShots||={};r.eraserShots[round]||={};r.eraserShots[round][store.uid]||={};
      r.eraserShots[round][store.uid][crypto.randomUUID()]={dx:shot.dx,dy:shot.dy,power:shot.power,turnToken:shot.turnToken,at:Date.now()};
    });
    store.eraserSnapshot=async(code,round,snap)=>store.mutate(code,r=>{
      r.eraserSnapshots||={};r.eraserSnapshots[round]=snap;
    });
    store.eraserAck=async(code,round,items)=>store.mutate(code,r=>{
      for(const [uid,id] of items)delete r.eraserShots?.[round]?.[uid]?.[id];
    });
  }
  return store;
}
