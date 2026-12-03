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
    store.blackjackDraw=async(code,opId,count)=>{
      count=Math.max(1,Math.min(24,Number(count)||1));
      const tx=await store.api.runTransaction(ref(`blackjackPrivate/${code}`),current=>{
        if(!current||!Array.isArray(current.shoe))return undefined;
        current.draws ||= {};
        if(current.draws[opId])return current;
        const pos=Number(current.position)||0;
        const cards=current.shoe.slice(pos,pos+count);
        if(cards.length!==count)return undefined;
        current.position=pos+count;
        current.draws[opId]={cards,remaining:current.shoe.length-current.position,at:Date.now()};
        return current;
      },{applyLocally:false});
      if(!tx.committed)throw Error('山札からカードを取得できませんでした。次ラウンド前に再シャッフルしてください。');
      const draw=tx.snapshot.val()?.draws?.[opId];
      if(!draw?.cards?.length)throw Error('カード取得結果が見つかりません。');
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
