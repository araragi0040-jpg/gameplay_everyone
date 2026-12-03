import assert from 'node:assert/strict';
import {blackjackGame,createBlackjackMatch} from '../src/games/blackjack.js';
import {roundKey} from '../src/games/blackjack-data.js';

const room={
  meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:1,createdAt:Date.now()},
  players:{
    p1:{name:'P1',online:true,joinedAt:1},
    p2:{name:'P2',online:true,joinedAt:2}
  }
};
room.blackjack=createBlackjackMatch(room,1);
let priv={};
const deep=(obj,parts,val)=>{let cur=obj;for(const k of parts.slice(0,-1))cur=cur[k]??={};const last=parts.at(-1);if(val===null)delete cur[last];else cur[last]=val;};
const store={
  async blackjackHostPatch(code,patch){for(const [k,v] of Object.entries(patch))deep(room,k.split('/'),structuredClone(v));},
  async blackjackGetPrivate(){return structuredClone(priv);},
  async blackjackResetPrivate(code,v){priv=structuredClone(v);},
  async blackjackSetDealerHand(code,cards){priv.dealerHand=structuredClone(cards);},
  async blackjackDraw(code,opId,count){
    priv.draws??={};
    if(!priv.draws[opId]){const pos=Number(priv.position)||0;const cards=priv.shoe.slice(pos,pos+count);assert.equal(cards.length,count);priv.position=pos+count;priv.draws[opId]={cards,remaining:priv.shoe.length-priv.position,at:Date.now()};}
    return structuredClone(priv.draws[opId]);
  },
  async blackjackSetReady(code,m){room.blackjackReady??={};room.blackjackReady[m]??={};room.blackjackReady[m][this.actor]=Date.now();},
  async blackjackPlaceBet(code,key,amount){room.blackjackBets??={};room.blackjackBets[key]??={};room.blackjackBets[key][this.actor]=amount;},
  async blackjackSendAction(code,key,payload){room.blackjackActions??={};room.blackjackActions[key]??={};assert.equal(room.blackjackActions[key][this.actor],undefined);room.blackjackActions[key][this.actor]=structuredClone(payload);},
  actor:''
};
const ctx=uid=>({room,store,uid,code:'ABC123'});

await blackjackGame.syncHost(ctx('host'));
assert.equal(room.blackjack.privateReady,true);
assert.equal(priv.shoe.length,312);

store.actor='p1';await blackjackGame.onAction('blackjack-ready',ctx('p1'),{});
store.actor='p2';await blackjackGame.onAction('blackjack-ready',ctx('p2'),{});
await blackjackGame.onAction('blackjack-open-betting',ctx('host'),{});
assert.equal(room.blackjack.stage,'betting');
assert.equal(room.blackjack.roundNo,1);

store.actor='p1';await blackjackGame.onAction('blackjack-bet',ctx('p1'),{value:'50'});
store.actor='p2';await blackjackGame.onAction('blackjack-bet',ctx('p2'),{value:'100'});
assert.equal(room.blackjackBets[roundKey('1',1)].p1,50);
await blackjackGame.onAction('blackjack-deal',ctx('host'),{});
assert.ok(['player','settlement'].includes(room.blackjack.stage));
assert.equal(room.blackjack.players.p1.chips,950);
assert.equal(room.blackjack.players.p2.chips,900);

let guard=0;
while(room.blackjack.stage==='player'&&guard++<10){
  const uid=room.blackjack.currentUid;
  store.actor=uid;
  await blackjackGame.onAction('blackjack-stand',ctx(uid),{});
  await blackjackGame.syncHost(ctx('host'));
}
if(room.blackjack.stage==='dealer')await blackjackGame.syncHost(ctx('host'));
assert.equal(room.blackjack.stage,'settlement');
assert.equal(room.blackjack.dealer.hiddenCount,0);
assert.ok(room.blackjack.players.p1.hands[0].result);
assert.ok(room.blackjack.players.p2.hands[0].result);

await blackjackGame.onAction('blackjack-next-round',ctx('host'),{});
assert.equal(room.blackjack.stage,'betting');
assert.equal(room.blackjack.roundNo,2);
assert.equal(room.blackjack.players.p1.hands.length,0);

console.log('blackjack flow tests: OK');
