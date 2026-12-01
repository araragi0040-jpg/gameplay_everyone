/** Adds only Ogiri methods to the existing 4U GAMES store. No second Firebase app. */
export function installOgiriStore(store,mode){
  if(store.ogiriSubmit)return store; // idempotent
  if(mode==='firebase'){
    // Existing FirebaseStore sets api/db during async init(), after this plugin is imported.
    const ref=path=>store.R(path);
    store.ogiriSubmit=async (code,key,answer)=>{
      try {
        await store.api.set(ref(`ogiriPrivate/${code}/${key}/answers/${store.uid}`),answer);
      } catch(err){
        throw ogiriStoreError(err,'回答本文の保存');
      }
      try {
        await store.api.set(ref(`rooms/${code}/ogiriSubmitted/${key}/${store.uid}`),true);
      } catch(err){
        throw ogiriStoreError(err,'提出済み状態の更新');
      }
    };
    store.ogiriVote=async (code,key,id)=>{
      try {
        await store.api.set(ref(`ogiriPrivate/${code}/${key}/votes/${store.uid}`),id);
      } catch(err){throw ogiriStoreError(err,'投票先の保存');}
      try {
        await store.api.set(ref(`rooms/${code}/ogiriVoted/${key}/${store.uid}`),true);
      } catch(err){throw ogiriStoreError(err,'投票済み状態の更新');}
    };
    store.ogiriGetAnswers=async(code,key)=>(await store.api.get(ref(`ogiriPrivate/${code}/${key}/answers`))).val()||{};
    store.ogiriGetVotes=async(code,key)=>(await store.api.get(ref(`ogiriPrivate/${code}/${key}/votes`))).val()||{};
    store.ogiriHostPatch=async(code,patch)=>store.api.update(ref(`rooms/${code}`),patch);
  }else{
    const prefix='4u_games_ogiri_private_';
    const load=c=>{try{return JSON.parse(localStorage.getItem(prefix+c)||'{}')}catch{return {};}};
    const save=(c,v)=>localStorage.setItem(prefix+c,JSON.stringify(v));
    const deep=(obj,parts,val)=>{let curr=obj;for(const k of parts.slice(0,-1))curr=curr[k]??={};curr[parts.at(-1)]=val;};
    store.ogiriSubmit=async(c,k,a)=>{const priv=load(c);deep(priv,[k,'answers',store.uid],a);save(c,priv);store.mutate(c,r=>deep(r,['ogiriSubmitted',k,store.uid],true));};
    store.ogiriVote=async(c,k,id)=>{const priv=load(c);deep(priv,[k,'votes',store.uid],id);save(c,priv);store.mutate(c,r=>deep(r,['ogiriVoted',k,store.uid],true));};
    store.ogiriGetAnswers=async(c,k)=>load(c)[k]?.answers||{};
    store.ogiriGetVotes=async(c,k)=>load(c)[k]?.votes||{};
    store.ogiriHostPatch=async(c,patch)=>store.mutate(c,r=>Object.entries(patch).forEach(([key,val])=>deep(r,key.split('/'),val)));
  }
  return store;
}

/** Preserve original Firebase error details while giving actionable UI messages. */
function ogiriStoreError(cause,step){
 const code=String(cause?.code||'');
 const msg=String(cause?.message||cause||'不明なエラー');
 let explanation=msg;
 if(/permission.denied|permission_denied|permission denied/i.test(code+' '+msg)){
   explanation='Firebaseの書き込み権限がありません。Firebase → Realtime Database → ルールで、v001.8同梱の firebase.rules.json 全体が公開されているか確認してください。';
 }else if(/network|unavailable|disconnected|offline/i.test(code+' '+msg)){
   explanation='ネットワーク接続が不安定です。通信状態を確認して、もう一度送信してください。';
 }
 const error=new Error(`${step}に失敗：${explanation}`);
 error.cause=cause;error.code=code;
 return error;
}
export {ogiriStoreError};
