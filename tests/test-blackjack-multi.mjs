import assert from 'node:assert/strict';
import {blackjackGame} from '../src/games/blackjack.js';
import {roundKey} from '../src/games/blackjack-data.js';

const clone=value=>JSON.parse(JSON.stringify(value));
function fixture(count){
 const people=Object.fromEntries(Array.from({length:count},(_,i)=>['p'+i,{name:'Player '+i,online:true,joinedAt:i}]));
 const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:1,createdAt:Date.now()},players:people};
 room.blackjack=blackjackGame.createMatch(room,1);
 let privateState={};let actor='';
 const write=(path,value)=>{const parts=path.split('/');let cur=room;for(const k of parts.slice(0,-1))cur=cur[k]??={};if(value===null)delete cur[parts.at(-1)];else cur[parts.at(-1)]=clone(value);};
 const store={
   async blackjackHostPatch(_code,patch){for(const [key,val] of Object.entries(patch))write(key,val);},
   async blackjackGetPrivate(){return clone(privateState);},
   async blackjackResetPrivate(_code,value){privateState=clone(value);},
   async blackjackSetDealerHand(_code,cards){privateState.dealerHand=clone(cards);},
   async blackjackDraw(_code,id,n){privateState.draws??={};if(!privateState.draws[id]){const start=privateState.position||0;const cards=privateState.shoe.slice(start,start+n);assert.equal(cards.length,n);privateState.position=start+n;privateState.draws[id]={cards,remaining:privateState.shoe.length-privateState.position,at:Date.now()};}return clone(privateState.draws[id]);},
   async blackjackSetReady(_code,m){write(`blackjackReady/${m}/${actor}`,Date.now());},
   async blackjackPlaceBet(_code,key,amount){write(`blackjackBets/${key}/${actor}`,amount);},
   async blackjackSendAction(_code,key,action){assert.equal(room.blackjackActions?.[key]?.[actor],undefined);write(`blackjackActions/${key}/${actor}`,action);}
 };
 const ctx=uid=>({room,uid,code:'BJT123',store});
 const act=async(uid,action,data={})=>{actor=uid;const ok=await blackjackGame.onAction('blackjack-'+action,ctx(uid),data);assert.equal(ok,true,action);};
 const sync=()=>blackjackGame.syncHost(ctx('host'));
 return {room,store,act,sync,privateRef:()=>privateState};
}
async function testCount(n){
 const f=fixture(n);const {room,act,sync}=f;
 assert.equal(room.blackjack.seats.length,n);
 await sync();assert.equal(room.blackjack.privateReady,true);
 for(const uid of room.blackjack.seats)await act(uid,'ready');
 await act('host','open-betting');
 for(let round=1;round<=10;round++){
   assert.equal(room.blackjack.roundNo,round);
   assert.equal(room.blackjack.stage,'betting');
   for(const uid of room.blackjack.seats)await act(uid,'bet',{value:'10'});
   await act('host','deal');
   for(let guard=0;room.blackjack.stage==='player'&&guard<30;guard++){
     const uid=room.blackjack.currentUid;
     await act(uid,'stand');await sync();
   }
   assert.notEqual(room.blackjack.stage,'player','Turn progression did not finish');
   if(room.blackjack.stage==='dealer')await sync();
   assert.equal(room.blackjack.stage,'settlement');
   const hands=room.blackjack.seats.map(uid=>room.blackjack.players[uid].hands);
   assert.equal(hands.length,n);
   assert.ok(hands.every(x=>x[0]&&x[0].result));
   await act('host','next-round');
 }
 assert.equal(room.blackjack.stage,'final');
 console.log(n+' players: 10 rounds, initial sync, betting, reveal, settlement, final PASS');
}
for(const n of [1,2,4,8])await testCount(n);

async function testSplit(){
 const f=fixture(1);const {room,act,sync,privateRef}=f;
 await sync();
 const p=privateRef();p.shoe[0]='S:8';p.shoe[1]='D:5';p.shoe[2]='H:8';p.shoe[3]='C:9';
 await act('p0','ready');await act('host','open-betting');await act('p0','bet',{value:50});await act('host','deal');
 assert.equal(room.blackjack.players.p0.hands[0].cards[0],'S:8');
 assert.equal(room.blackjack.stage,'player');
 await act('p0','split');await sync();
 assert.equal(room.blackjack.players.p0.hands.length,2);
 assert.equal(room.blackjack.players.p0.chips,900);
 while(room.blackjack.stage==='player'){await act('p0','stand');await sync();}
 if(room.blackjack.stage==='dealer')await sync();
 assert.equal(room.blackjack.stage,'settlement');
 console.log('split: 2 hands, double stake, settlement PASS');
}
await testSplit();
