import assert from 'node:assert/strict';
import {blackjackGame,blackjackRounds,createBlackjackSecretTapHandler,BLACKJACK_ALL_IN_SENTINEL,BLACKJACK_ALL_IN_LOSS_CHIPS} from '../src/games/blackjack.js';
const copy=x=>JSON.parse(JSON.stringify(x));
function create(n=1,total=3){
 const players=Object.fromEntries(Array.from({length:n},(_,i)=>['p'+i,{name:'P'+i,joinedAt:i+1,online:true}]));
 const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:123,blackjackTotalRounds:total},players};
 room.blackjack=blackjackGame.createMatch(room,123,total);
 let priv={},actor='';const put=(path,val)=>{const parts=path.split('/');let node=room;for(const k of parts.slice(0,-1))node=node[k]??={};if(val===null)delete node[parts.at(-1)];else node[parts.at(-1)]=copy(val);};
 const store={
  async blackjackHostPatch(_,patch){for(const [p,v] of Object.entries(patch))put(p,v);},
  async blackjackGetPrivate(){return copy(priv);},
  async blackjackResetPrivate(_,data){priv=copy(data);},
  async blackjackSetDealerHand(_,cards){priv.dealerHand=copy(cards);},
  async blackjackDraw(_,op,count){priv.draws??={};if(!priv.draws[op]){const cards=priv.shoe.slice(priv.position,priv.position+count);assert.equal(cards.length,count);priv.position+=count;priv.draws[op]={cards,remaining:priv.shoe.length-priv.position};}return copy(priv.draws[op]);},
  async blackjackSetReady(_,key){put(`blackjackReady/${key}/${actor}`,Date.now());},
  async blackjackPlaceBet(_,key,val){put(`blackjackBets/${key}/${actor}`,val);},
  async blackjackSendAction(_,key,val){assert.ok(!room.blackjackActions?.[key]?.[actor]);put(`blackjackActions/${key}/${actor}`,val);}
 };
 const ctx=id=>({room,store,uid:id,code:'TEST'});
 return {room,priv:()=>priv,sync:()=>blackjackGame.syncHost(ctx('host')),act:async(id,verb,value)=>{actor=id;return blackjackGame.onAction('blackjack-'+verb,ctx(id),value===undefined?{}:{value:String(value)});}};
}
async function start(f,cards){await f.sync();if(cards)f.priv().shoe.splice(0,cards.length,...cards);for(const id of f.room.blackjack.seats)await f.act(id,'ready');await f.sync();assert.equal(f.room.blackjack.stage,'betting');}
async function finish(f){await f.sync();for(let i=0;f.room.blackjack.stage==='player'&&i<30;i++){await f.act(f.room.blackjack.currentUid,'stand');await f.sync();}assert.equal(f.room.blackjack.stage,'settlement');}
for(const total of [1,3,10,30]){
 assert.equal(blackjackRounds(total),total);
 const f=create(1,total);await start(f);let rounds=0;
 for(let r=1;r<=total;r++){
  await f.act('p0','bet',10);await f.sync();
  if(f.room.blackjack.stage==='player'){
   const host=blackjackGame.host(f.room);
   assert.match(host,/data-spectator-cards="hidden"/);
   assert.doesNotMatch(host,/DEALER <strong>/);
   assert.doesNotMatch(host,/<div class="bj-hand-foot"><b>/);
  }
  for(let i=0;f.room.blackjack.stage==='player'&&i<20;i++){await f.act('p0','stand');await f.sync();}
  assert.equal(f.room.blackjack.stage,'settlement');
  const host=blackjackGame.host(f.room);
  assert.match(host,/data-spectator-cards="open"/);
  assert.match(host,/DEALER <strong>/);
  f.room.blackjack.settledAt=Date.now()-8000;await f.sync();rounds++;
  assert.equal(f.room.blackjack.stage,r<total?'betting':'final');
 }
 assert.equal(rounds,total);console.log(`PASS round selection, hidden totals, results, auto-finish: ${total}`);
}
{
 const f=create(1,3);await start(f,['S:10','H:10','C:7','D:9']);
 await f.act('p0','bet',BLACKJACK_ALL_IN_SENTINEL);await finish(f);
 const p=f.room.blackjack.players.p0;
 assert.equal(p.bet,1000);assert.equal(p.chips,BLACKJACK_ALL_IN_LOSS_CHIPS);assert.equal(p.roundDelta,-100001000);
 f.room.blackjack.settledAt=Date.now()-8000;await f.sync();assert.equal(f.room.blackjack.stage,'betting');
 await f.act('p0','bet',200);await finish(f);
 assert.equal(f.room.blackjack.players.p0.hands[0].bet,200);assert.ok(f.room.blackjack.players.p0.chips<0);
 console.log('PASS all-in loses -> exact -100M and next round accepts 200 while in debt');
}
{
 const f=create(1,2);await start(f,['S:10','H:8','C:9','D:8']);await f.act('p0','bet',-1);await finish(f);
 assert.equal(f.room.blackjack.players.p0.chips,2000);console.log('PASS all-in win');
}
{
 const f=create(1,2);await start(f,['S:9','H:10','C:8','D:7']);await f.act('p0','bet',-1);await finish(f);
 assert.equal(f.room.blackjack.players.p0.chips,1000);console.log('PASS all-in push');
}
{
 const f=create(1,2);await start(f);f.room.blackjack.players.p0.chips=-80;
 await f.act('p0','bet',-1);await f.sync();
 assert.equal(f.room.blackjack.players.p0.bet,10);console.log('PASS all-in while in debt = 10 chip stake');
}
{
 const f=create(1);await start(f);const handler=createBlackjackSecretTapHandler();let count=0;
 const zone={closest(s){return s.includes('bj-bet-tap-zone')?this:null;}},button={closest(s){return s.includes('bj-bet-tap-zone')?zone:s.includes('button')?this:null;}};
 for(let i=0;i<5;i++)await handler({target:button},f.room,'p0',async()=>count++);
 for(let i=0;i<4;i++)await handler({target:zone},f.room,'p0',async()=>count++);
 assert.equal(count,0);
 await handler({target:zone},f.room,'p0',async()=>{count++;await f.act('p0','bet',-1);});
 assert.equal(count,1);await handler({target:zone},f.room,'p0',async()=>count++);assert.equal(count,1);
 console.log('PASS 5 nonbutton taps secretly enable all-in once');
}
console.log('ALL BLACKJACK V118 TESTS PASSED');
