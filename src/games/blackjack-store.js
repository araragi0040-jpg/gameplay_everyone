/** Adds only Blackjack methods to the existing 4U GAMES store. No second Firebase app. */
export function installBlackjackStore(store,mode){
  if(store.blackjackSetReady)return store; // idempotent
  if(mode==='firebase'){
    const ref=path=>store.R(path);
    store.blackjackSetReady=async(code,matchKey)=>{
      await store.api.set(ref(`rooms/${code}/blackjackReady/${matchKey}/${store.uid}`),Date.now());
    };
    store.blackjackPlaceBet=async(code,key,amount)=>{
      await store.api.set(ref(`rooms/${code}/blackjackBets/${key}/${store.uid}`),Number(amount));
    };
    store.blackjackSendAction=async(code,key,payload)=>{
      const target=ref(`rooms/${code}/blackjackActions/${key}/${store.uid}`);
      const tx=await store.api.runTransaction(target,current=>current===null?payload:undefined,{applyLocally:false});
      if(!tx.committed)throw Error('前の操作を処理中です。少し待ってからもう一度押してください。');
    };
    store.blackjackHostPatch=async(code,patch)=>store.api.update(ref(`rooms/${code}`),patch);
    store.blackjackGetPrivate=async code=>(await store.api.get(ref(`blackjackPrivate/${code}`))).val()||{};
    store.blackjackResetPrivate=async(code,value)=>store.api.set(ref(`blackjackPrivate/${code}`),value);
    store.blackjackSetDealerHand=async(code,cards)=>store.api.set(ref(`blackjackPrivate/${code}/dealerHand`),cards);
    // Firebase invokes a transaction updater with null before the server value
    // has populated its local cache. An unconditional "return undefined" here
    // silently cancels the transaction even when a full shoe exists remotely.
    // Fetch the host-only shoe first, and use it as an optimistic bootstrap for
    // that first null callback. Firebase rejects a stale hash and reruns the
    // updater against the authoritative server value before committing.
    store.blackjackDraw=async(code,opId,count,expectedMatchKey)=>{
      count=Number(count);
      if(!Number.isInteger(count)||count<1||count>24)throw Error('配札枚数が不正です。');
      if(typeof opId!=='string'||!opId||/[.#$\[\]\/]/.test(opId))throw Error('配札操作IDが不正です。');
      const target=ref(`blackjackPrivate/${code}`);
      const before=(await store.api.get(target)).val();
      if(!before||!Array.isArray(before.shoe)||!before.shoe.length){
        throw Error('山札データを読み込めません。ホスト側の山札初期化を確認してください。');
      }
      if(expectedMatchKey!=null&&String(before.matchKey)!==String(expectedMatchKey)){
        throw Error('別のゲームの山札になっています。ゲームを開き直してください。');
      }
      const previous=before.draws?.[opId];
      if(previous){
        if(!Array.isArray(previous.cards)||previous.cards.length!==count)throw Error('配札履歴の枚数が一致しません。');
        return previous; // Retry after a successful Firebase write: do not draw twice.
      }
      const pos=Number(before.position);
      if(!Number.isInteger(pos)||pos<0||pos+count>before.shoe.length){
        throw Error('山札の残り枚数が不足しています。次のラウンドで再シャッフルしてください。');
      }
      // A local cache miss is distinct from an empty server-side shoe.
      // The transaction's server-side compare/retry protects concurrent updates.
      const tx=await store.api.runTransaction(target,current=>{
        const state=current===null?JSON.parse(JSON.stringify(before)):current;
        if(!state||!Array.isArray(state.shoe))return undefined;
        if(expectedMatchKey!=null&&String(state.matchKey)!==String(expectedMatchKey))return undefined;
        state.draws ||= {};
        if(state.draws[opId])return state;
        const start=Number(state.position);
        if(!Number.isInteger(start)||start<0||start+count>state.shoe.length)return undefined;
        const cards=state.shoe.slice(start,start+count);
        state.position=start+count;
        state.draws[opId]={cards,remaining:state.shoe.length-state.position,at:Date.now()};
        return state;
      },{applyLocally:false});
      // The first null callback no longer aborts. Any remaining rejection is
      // an actual change / missing shoe; describe it instead of generic shuffle.
      if(!tx.committed){
        const latest=(await store.api.get(target)).val();
        if(latest?.draws?.[opId]?.cards?.length===count)return latest.draws[opId];
        if(!latest||!Array.isArray(latest.shoe))throw Error('山札データが削除されました。ゲームを開き直してください。');
        if(expectedMatchKey!=null&&String(latest.matchKey)!==String(expectedMatchKey))throw Error('別のゲームの山札になっています。ゲームを開き直してください。');
        throw Error('山札の配札を確定できませんでした。通信状態をご確認ください。');
      }
      const draw=tx.snapshot.val()?.draws?.[opId];
      if(!Array.isArray(draw?.cards)||draw.cards.length!==count)throw Error('カード取得結果が不正です。');
      return draw;
    };
  }else{
    const prefix='4u_games_blackjack_private_';
    const load=c=>{try{return JSON.parse(localStorage.getItem(prefix+c)||'{}')}catch{return {};}};
    const save=(c,v)=>localStorage.setItem(prefix+c,JSON.stringify(v));
    const deep=(obj,parts,val)=>{
      let curr=obj;
      for(const k of parts.slice(0,-1))curr=curr[k]??={};
      const last=parts.at(-1);
      if(val===null)delete curr[last];else curr[last]=val;
    };
    store.blackjackSetReady=async(c,m)=>store.mutate(c,r=>deep(r,['blackjackReady',String(m),store.uid],Date.now()));
    store.blackjackPlaceBet=async(c,k,a)=>store.mutate(c,r=>deep(r,['blackjackBets',k,store.uid],Number(a)));
    store.blackjackSendAction=async(c,k,p)=>store.mutate(c,r=>{
      const existing=r.blackjackActions?.[k]?.[store.uid];
      if(existing)throw Error('前の操作を処理中です。');
      deep(r,['blackjackActions',k,store.uid],p);
    });
    store.blackjackHostPatch=async(c,patch)=>store.mutate(c,r=>Object.entries(patch).forEach(([key,val])=>deep(r,key.split('/'),val)));
    store.blackjackGetPrivate=async c=>load(c);
    store.blackjackResetPrivate=async(c,v)=>save(c,v);
    store.blackjackSetDealerHand=async(c,cards)=>{const p=load(c);p.dealerHand=cards;save(c,p);};
    store.blackjackDraw=async(c,opId,count)=>{
      const p=load(c);p.draws ||= {};
      if(!p.draws[opId]){
        const pos=Number(p.position)||0,cards=(p.shoe||[]).slice(pos,pos+count);
        if(cards.length!==count)throw Error('山札の残り枚数が不足しています。');
        p.position=pos+count;p.draws[opId]={cards,remaining:p.shoe.length-p.position,at:Date.now()};save(c,p);
      }
      return p.draws[opId];
    };
  }
  return store;
}
