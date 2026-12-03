import assert from 'node:assert/strict';
import {blackjackGame,blackjackDealerStopAt} from '../src/games/blackjack.js';
import {BLACKJACK_TOTAL_ROUNDS,BLACKJACK_DECKS,roundKey,handValue} from '../src/games/blackjack-data.js';

const copy=v=>JSON.parse(JSON.stringify(v));
function fixture(n){
 const people=Object.fromEntries(Array.from({length:n},(_,i)=>[`p${i}`,{name:`P${i}`,online:true,joinedAt:i+1}]));
 const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:1},players:people};
 room.blackjack=blackjackGame.createMatch(room,1);
 let priv={},actor='';let draws=0;
 const setPath=(path,v)=>{const parts=path.split('/');let node=room;for(const x of parts.slice(0,-1))node=node[x]??={};if(v===null)delete node[parts.at(-1)];else node[parts.at(-1)]=copy(v);};
 const store={
  async blackjackHostPatch(_c,patch){for(const [k,v] of Object.entries(patch))setPath(k,v);},
  async blackjackGetPrivate(){return copy(priv);},
  async blackjackResetPrivate(_c,v){priv=copy(v);},
  async blackjackSetDealerHand(_c,v){priv.dealerHand=copy(v);},
  async blackjackDraw(_c,id,count){
   priv.draws??={};if(!priv.draws[id]){
    const cards=priv.shoe.slice(priv.position,priv.position+count);
    assert.equal(cards.length,count);
    priv.position+=count;draws+=count;
    priv.draws[id]={cards,remaining:priv.shoe.length-priv.position};
   }
   return copy(priv.draws[id]);
  },
  async blackjackSetReady(_c,key){setPath(`blackjackReady/${key}/${actor}`,Date.now());},
  async blackjackPlaceBet(_c,key,value){setPath(`blackjackBets/${key}/${actor}`,value);},
  async blackjackSendAction(_c,key,payload){
   assert.equal(room.blackjackActions?.[key]?.[actor],undefined,'action must be consumed before next one');
   setPath(`blackjackActions/${key}/${actor}`,payload);
  }
 };
 const ctx=id=>({room,store,uid:id,code:'TESTAUTO'});
 const act=async(id,action,data={})=>{actor=id;const result=await blackjackGame.onAction('blackjack-'+action,ctx(id),data);assert.equal(result,true,`${id} ${action}`);};
 const sync=()=>blackjackGame.syncHost(ctx('host'));
 return {room,act,sync,store,privateRef:()=>priv,getDraws:()=>draws};
}

for(const n of [1,2,4,8]){
 const f=fixture(n), {room,act,sync}=f;
 assert.equal(blackjackGame.needsHostSync(room),true,'initial shoe auto initialization');
 await sync();assert.equal(room.blackjack.privateReady,true);
 assert.equal(room.blackjack.stage,'syncing');
 for(let i=0;i<n;i++)await act(`p${i}`,'ready');
 assert.equal(blackjackGame.needsHostSync(room),true,'all ready triggers auto table start');
 await sync();assert.equal(room.blackjack.stage,'betting');
 assert.doesNotMatch(blackjackGame.host(room),/data-action="blackjack-(?:deal|next-round|open-betting|retry-sync|skip)"/,'host remains monitor');
 for(let round=1;round<=BLACKJACK_TOTAL_ROUNDS;round++){
  assert.equal(room.blackjack.stage,'betting');
  assert.equal(room.blackjack.roundNo,round);
  for(let i=0;i<n-1;i++)await act(`p${i}`,'bet',{value:10});
  if(n>1){assert.equal(blackjackGame.needsHostSync(room),false,'must wait for all active bets');await sync();assert.equal(room.blackjack.stage,'betting');}
  await act(`p${n-1}`,'bet',{value:10});
  assert.equal(blackjackGame.needsHostSync(room),true);
  await sync();assert.ok(['player','settlement'].includes(room.blackjack.stage),'automatic deal');
  if(round===1){
   const c=room.blackjack.players.p0.hands[0]?.cards||[];
   if(c.length>1 && room.blackjack.stage==='player'){
    const h=blackjackGame.host(room);
    assert.match(h,/data-spectator-cards="hidden"/);
    assert.match(h,/bj-card-back/);
    assert.ok(h.includes(`>${handValue(c).total}<`)||h.includes(`>${handValue(c).total} BUST<`),'numeric total shown to spectators');
    assert.ok(h.includes(`DEALER <strong>${room.blackjack.dealer.total}</strong>`),'dealer hidden numeric total shown');
    const phone=blackjackGame.player(room,'p0');
    assert.ok(phone.includes(c[1].split(':')[1]),'player sees their own second card');
   }
  }
  for(let i=0;room.blackjack.stage==='player'&&i<120;i++){
   const uid=room.blackjack.currentUid;
   await act(uid,'stand');await sync();
  }
  assert.equal(room.blackjack.stage,'settlement','dealer auto-finishes and settles');
  const html=blackjackGame.host(room);
  assert.ok(html.includes('data-spectator-cards="open"'),'spectator hands open after all turns');
  assert.doesNotMatch(html,/data-action="blackjack-next-round"/);
  assert.ok(!blackjackGame.needsHostSync(room),'settlement should hold for results');
  room.blackjack.settledAt=Date.now()-8000;
  assert.equal(blackjackGame.needsHostSync(room),true,'result-display timeout triggers next');
  await sync();
  if(round!==BLACKJACK_TOTAL_ROUNDS){
   assert.equal(room.blackjack.stage,'betting','auto next round');
  }else assert.equal(room.blackjack.stage,'final','automatic final leaderboard');
 }
 console.log(`PASS ${n}p: auto start, auto deal, hidden hand, dealer, 10 rounds, auto next, final`);
}

// Casual policy test: 40% of rounds stand on 16 and 60% stand at 17.
// The cards remain from a normal random shoe; only the dealer stop rule varies.
let states=345172;
function rand(){states=Math.imul(states,1664525)+1013904223|0;return (states>>>0)/4294967296;}
const source=[];
for(let d=0;d<BLACKJACK_DECKS;d++)for(const suit of ['S','H','D','C'])for(const rank of ['A','2','3','4','5','6','7','8','9','10','J','Q','K'])source.push(`${suit}:${rank}`);
let bursts=0,stop16=0;
for(let t=0;t<17000;t++){
 const picks=[];
 for(let j=0;j<18;j++)picks.push(source[Math.floor(rand()*source.length)]);
 const dealer=[picks[0],picks[1]];
 const threshold=blackjackDealerStopAt(`session${t}`,t%10,picks.slice(0,5));
 if(threshold===16)stop16++;
 let index=2;
 while(handValue(dealer).total<threshold){dealer.push(picks[index++]);}
 if(handValue(dealer).bust)bursts++;
}
const bustRate=bursts/17000,stopRate=stop16/17000;
assert.ok(bustRate>.225&&bustRate<.275,`dealer bust rate should be approximately 25%, got ${bustRate}`);
assert.ok(stopRate>.37&&stopRate<.43,`16-stand chance should be ~40%, got ${stopRate}`);
console.log(`PASS casual dealer statistical check: ${Math.round(bustRate*1000)/10}% bust, ${Math.round(stopRate*1000)/10}% 16-stand`);

// If a phone disconnects during its turn, the unattended PC continues after a grace period.
{
 const f=fixture(2);await f.sync();
 f.privateRef().shoe.splice(0,6,'S:10','H:9','D:10','C:7','H:6','C:7');
 for(const id of ['p0','p1'])await f.act(id,'ready');await f.sync();
 for(const id of ['p0','p1'])await f.act(id,'bet',{value:10});await f.sync();
 assert.equal(f.room.blackjack.stage,'player');
 await f.act('p0','stand');await f.sync();assert.equal(f.room.blackjack.currentUid,'p1');
 f.room.players.p1.online=false;f.room.blackjack.turnStartedAt=Date.now()-13000;
 assert.equal(blackjackGame.needsHostSync(f.room),true);
 await f.sync();assert.equal(f.room.blackjack.stage,'settlement');
 console.log('PASS unattended host skips disconnected player after grace period');
}
// An automatic deal retries an intermittent Firebase draw failure without any host button.
{
 const f=fixture(1);await f.sync();await f.act('p0','ready');await f.sync();await f.act('p0','bet',{value:10});
 const draw=f.store.blackjackDraw;let fail=true;
 f.store.blackjackDraw=async(...args)=>{if(fail){fail=false;throw Error('テスト用通信エラー');}return draw(...args);};
 await f.sync();assert.equal(f.room.blackjack.stage,'betting');
 await new Promise(resolve=>setTimeout(resolve,2600));
 await f.sync();assert.notEqual(f.room.blackjack.stage,'betting');
 assert.equal(f.privateRef().draws[`${f.room.blackjack.matchKey}:deal:1`].cards.length,4);
 console.log('PASS automatic recovery from temporary Firebase failure');
}
