import assert from 'node:assert/strict';
import {blackjackGame} from '../src/games/blackjack.js';
import {roundKey} from '../src/games/blackjack-data.js';
const copy=x=>JSON.parse(JSON.stringify(x));
function fixture(count,failDraw=false){
  const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:1,createdAt:Date.now()},players:Object.fromEntries(Array.from({length:count},(_,i)=>[`p${i+1}`,{online:true,name:`人${i+1}`,joinedAt:i+1}]))};
  room.blackjack=blackjackGame.createMatch(room,1);
  let privateState={};let actor='';let drawFailure=failDraw;
  const write=(k,v)=>{const parts=k.split('/');let cur=room;for(const key of parts.slice(0,-1))cur=cur[key]??={};if(v===null)delete cur[parts.at(-1)];else cur[parts.at(-1)]=copy(v);};
  const store={
    async blackjackHostPatch(_code,p){for(const [k,v] of Object.entries(p))write(k,v);},
    async blackjackGetPrivate(){return copy(privateState);},
    async blackjackResetPrivate(_code,v){privateState=copy(v);},
    async blackjackSetDealerHand(_code,cards){privateState.dealerHand=copy(cards);},
    async blackjackDraw(_code,key,n){
      if(drawFailure){drawFailure=false;throw Error('permission_denied: Firebase blackjackPrivate');}
      privateState.draws??={};if(!privateState.draws[key]){const pos=privateState.position||0, cards=privateState.shoe.slice(pos,pos+n);assert.equal(cards.length,n);privateState.position=pos+n;privateState.draws[key]={cards,remaining:privateState.shoe.length-pos-n};}return copy(privateState.draws[key]);
    },
    async blackjackSetReady(_code,m){write(`blackjackReady/${m}/${actor}`,Date.now());},
    async blackjackPlaceBet(_code,key,amount){write(`blackjackBets/${key}/${actor}`,amount);},
    async blackjackSendAction(_code,key,req){write(`blackjackActions/${key}/${actor}`,req);},
  };
  const ctx=uid=>({room,store,code:'TESTAB',uid});
  const act=async(uid,act,data={})=>{actor=uid;const out=await blackjackGame.onAction('blackjack-'+act,ctx(uid),data);assert.equal(out,true);};
  return {room,store,ctx,act};
}
async function prepare(n,betCount){
  const f=fixture(n); await blackjackGame.syncHost(f.ctx('host'));
  for(const uid of f.room.blackjack.seats)await f.act(uid,'ready');
  await f.act('host','open-betting');
  for(const uid of f.room.blackjack.seats.slice(0,betCount))await f.act(uid,'bet',{value:'50'});
  return f;
}
for(const n of [1,2,3,4,8]){
  for(const bettors of [1,n]){
    const f=await prepare(n,bettors),html=blackjackGame.host(f.room);
    assert.doesNotMatch(html,/data-action="blackjack-deal"/,'Host screen is spectator-only');
    assert.match(html,/ベット確定/);
    if(bettors<n){assert.match(html,/未ベット/);}
    await f.act('host','deal');
    assert.notEqual(f.room.blackjack.stage,'betting');
    for(const uid of f.room.blackjack.seats.slice(bettors))assert.equal(f.room.blackjack.players[uid].roundStatus,'sittingOut');
    for(const uid of f.room.blackjack.seats.slice(0,bettors))assert.ok(f.room.blackjack.players[uid].hands.length>0);
    console.log(`${n} players, ${bettors} bettors: deal PASS`);
  }
}
const z=await prepare(2,0); assert.equal(blackjackGame.needsHostSync(z.room),false);assert.doesNotMatch(blackjackGame.host(z.room),/data-action="blackjack-deal"/);console.log('zero bets: no automatic deal and spectator guidance PASS');
const t=await prepare(2,1);
let failed=false;
// simulate transactional error just once, preserving bets and stage for retry
const real=t.store.blackjackDraw;t.store.blackjackDraw=async(...args)=>{if(!failed){failed=true;throw Error('permission_denied: blackjackPrivate');}return real(...args);};
await assert.rejects(t.act('host','deal'),/permission_denied/);
assert.equal(t.room.blackjack.stage,'betting');assert.match(blackjackGame.host(t.room),/処理エラー/);
await t.act('host','deal');assert.notEqual(t.room.blackjack.stage,'betting');
console.log('temporary Firebase error visible + retry PASS');
