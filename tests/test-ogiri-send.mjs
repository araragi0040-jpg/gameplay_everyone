import assert from 'node:assert/strict';
import {installOgiriStore,ogiriStoreError} from '../src/games/ogiri-store.js';
import {ogiriGame,ogiriUI} from '../src/games/ogiri.js';

const requests=[];
const store={uid:'guestA',api:{async set(ref,value){requests.push({path:ref,value});}},R:path=>path};
installOgiriStore(store,'firebase');
const a={id:'f82bd155-4c83-4a48-a2df-94efbd75e67f',kind:'text',value:'テスト回答',createdAt:Date.now()};
await store.ogiriSubmit('ROOMAA','6_1',a);
assert.deepEqual(requests.map(x=>x.path),[
 'ogiriPrivate/ROOMAA/6_1/answers/guestA',
 'rooms/ROOMAA/ogiriSubmitted/6_1/guestA']);
assert.equal(requests[1].value,true);

for(const failureStep of [0,1]){
 const requests=[];
 const fake={uid:'guestB',api:{async set(ref,value){requests.push(ref);if(requests.length-1===failureStep){const e=new Error('PERMISSION_DENIED: Permission denied');e.code='PERMISSION_DENIED';throw e;}}},R:path=>path};
 installOgiriStore(fake,'firebase');
 let message='';try{await fake.ogiriSubmit('ROOMAA','6_2',a);}catch(e){message=e.message;}
 assert.match(message,/Firebaseの書き込み権限がありません/);
 assert.match(message,failureStep===0?/回答本文の保存/:/提出済み状態の更新/);
 assert.equal(requests.length,failureStep+1);
}

const room={meta:{hostUid:'HOST',gameId:'ogiri',phase:'playing',round:5,ogiri:{stage:'answering',question:1,total:5,prompt:'お題'}} ,players:{guestA:{name:'ゲスト',online:true}}};
globalThis.sessionStorage={getItem:()=>null,setItem:()=>{}};
ogiriGame.player(room,'guestA');
ogiriUI.onInput({id:'ogiri-text',value:'最初の入力'});
ogiriUI.setSendError('Firebaseの権限が不足しています');
const before=ogiriGame.player(room,'guestA');
assert.match(before,/最初の入力/);
assert.match(before,/Firebaseの権限が不足しています/);
ogiriUI.clearSendError();
assert.equal(ogiriUI.getSendError(),'');
const after=ogiriGame.player(room,'guestA');
assert.match(after,/最初の入力/);
console.log('PASS: Firebase answer paths, success flag, 2 permission denial stages, draft and visible error preservation');
