import assert from 'node:assert/strict';
import {installBlackjackStore} from '../src/games/blackjack-store.js';
import {blackjackGame} from '../src/games/blackjack.js';
import {roundKey} from '../src/games/blackjack-data.js';

const copy=x=>x===undefined?undefined:structuredClone(x);
function fakeFirebase(count){
  const players=Object.fromEntries(Array.from({length:count},(_,i)=>[`p${i+1}`,{name:`Player ${i+1}`,online:true,joinedAt:i+1}]));
  const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:51,createdAt:Date.now()},players};
  room.blackjack=blackjackGame.createMatch(room,51);
  const code='TEST01';
  const db={rooms:{[code]:room},blackjackPrivate:{}};
  const split=p=>p.split('/').filter(Boolean);
  const read=p=>split(p).reduce((obj,key)=>obj?.[key],db);
  const setAt=(p,v)=>{
    const bits=split(p); let obj=db;
    for(const x of bits.slice(0,-1))obj=obj[x]??={};
    const tail=bits.at(-1);
    if(v===null||v===undefined)delete obj[tail];else obj[tail]=copy(v);
  };
  const stats={initialNulls:0,serverRetries:0,transactions:0};
  const api={
    async get(path){return {val:()=>copy(read(path))??null};},
    async set(path,v){setAt(path,v);},
    async update(path,patch){for(const [p,v] of Object.entries(patch))setAt(`${path}/${p}`,v);},
    async runTransaction(path,updater){
      stats.transactions++;
      const original=copy(read(path))??null;
      // Mimics a fresh RTDB client: initial transaction updater sees null,
      // even though get() and server data exist. This is the reported failure.
      stats.initialNulls++;
      let proposal=updater(null);
      if(proposal===undefined)return {committed:false,snapshot:{val:()=>copy(read(path))??null}};
      if(original!==null){
        stats.serverRetries++;
        proposal=updater(copy(original));
        if(proposal===undefined)return {committed:false,snapshot:{val:()=>copy(read(path))??null}};
      }
      setAt(path,proposal);
      return {committed:true,snapshot:{val:()=>copy(read(path))}};
    }
  };
  const store={api,R:p=>p,uid:'host'};
  installBlackjackStore(store,'firebase');
  return {room,store,stats,db,api,code};
}
async function checkGame(players){
  const f=fakeFirebase(players),{room,store,stats,code}=f;
  const ctx=(uid)=>({room,uid,store,code});
  const action=async (uid,name,data={})=>{store.uid=uid;const ok=await blackjackGame.onAction('blackjack-'+name,ctx(uid),data);assert.equal(ok,true,`action ${name}`);};
  store.uid='host';await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.privateReady,true);
  for(const uid of room.blackjack.seats)await action(uid,'ready');
  await action('host','open-betting');
  for(let round=1;round<=10;round++){
    assert.equal(room.blackjack.roundNo,round);
    for(const uid of room.blackjack.seats)await action(uid,'bet',{value:10});
    const posBefore=f.db.blackjackPrivate[code].position;
    await action('host','deal');
    assert.ok(['player','settlement'].includes(room.blackjack.stage));
    const privateNow=f.db.blackjackPrivate[code];
    const dealt=privateNow.draws[`${room.blackjack.matchKey}:deal:${round}`];
    assert.equal(dealt.cards.length,players*2+2);
    assert.equal(privateNow.position-posBefore,players*2+2);
    const repeated=await store.blackjackDraw(code,`${room.blackjack.matchKey}:deal:${round}`,players*2+2,room.blackjack.matchKey);
    assert.deepEqual(repeated.cards,dealt.cards);
    assert.equal(privateNow.position, f.db.blackjackPrivate[code].position);
    for(let guard=0;room.blackjack.stage==='player'&&guard<40;guard++){
      const uid=room.blackjack.currentUid;
      await action(uid,'stand');store.uid='host';await blackjackGame.syncHost(ctx('host'));
    }
    if(room.blackjack.stage==='dealer'){store.uid='host';await blackjackGame.syncHost(ctx('host'));}
    assert.equal(room.blackjack.stage,'settlement');
    await action('host','next-round');
  }
  assert.equal(room.blackjack.stage,'final');
  assert.ok(stats.initialNulls>=10);
  assert.ok(stats.serverRetries>=10);
  console.log(`PASS ${players} players, 10 rounds, Firebase first-null transaction, retries, dealer, leaderboard`);
}

// Demonstrate old implementation failed: returning undefined on first null cancels.
{
  const f=fakeFirebase(2);
  const initial={matchKey:'51',shoe:['S:2','H:2','D:2','C:2'],position:0,draws:{}};
  await f.store.blackjackResetPrivate(f.code,initial);
  const previousPos=initial.position;
  const previousOld=await f.api.runTransaction(`blackjackPrivate/${f.code}`,c=>{
    if(!c||!Array.isArray(c.shoe))return undefined;
    c.position+=1;return c;
  });
  assert.equal(previousOld.committed,false);
  assert.equal(f.db.blackjackPrivate[f.code].position,previousPos);
  const fixed=await f.store.blackjackDraw(f.code,'test-draw',1,'51');
  assert.equal(fixed.cards.length,1);
  assert.equal(f.db.blackjackPrivate[f.code].position,1);
  const again=await f.store.blackjackDraw(f.code,'test-draw',1,'51');
  assert.deepEqual(again.cards,fixed.cards);
  assert.equal(f.db.blackjackPrivate[f.code].position,1);
  await assert.rejects(()=>f.store.blackjackDraw(f.code,'other',1,'52'),/別のゲーム/);
  console.log('PASS exact screenshot failure reproduction + fix + idempotency + match isolation');
}

for(const n of [1,2,4,8])await checkGame(n);

// Ensure visible "retry" button actually repeats the DEAL in betting state.
{
  const f=fakeFirebase(2),{room,store,code}=f;
  const ctx=uid=>({room,store,uid,code});
  store.uid='host';await blackjackGame.syncHost(ctx('host'));
  for(const uid of room.blackjack.seats){store.uid=uid;await blackjackGame.onAction('blackjack-ready',ctx(uid),{});}
  await blackjackGame.onAction('blackjack-open-betting',ctx('host'),{});
  for(const uid of room.blackjack.seats){store.uid=uid;await blackjackGame.onAction('blackjack-bet',ctx(uid),{value:10});}
  store.uid='host';const ok=await blackjackGame.onAction('blackjack-retry-sync',ctx('host'),{});
  assert.equal(ok,true);
  assert.notEqual(room.blackjack.stage,'betting');
  console.log('PASS retry in betting actually deals cards');
}

async function prepareSingleForAction(shoeCards){
  const f=fakeFirebase(1),{room,store,code,db}=f;
  const ctx=uid=>({room,store,uid,code});
  const act=async(uid,name,extra={})=>{store.uid=uid;const r=await blackjackGame.onAction('blackjack-'+name,ctx(uid),extra);assert.equal(r,true);};
  store.uid='host';await blackjackGame.syncHost(ctx('host'));
  const priv=db.blackjackPrivate[code];
  shoeCards.forEach((card,index)=>{priv.shoe[index]=card;});
  await act('p1','ready');await act('host','open-betting');await act('p1','bet',{value:50});await act('host','deal');
  assert.equal(room.blackjack.stage,'player');
  return {f,room,store,ctx,act};
}
{
  const {room,store,ctx,act,f}=await prepareSingleForAction(['S:5','H:9','D:6','C:7','H:4']);
  await act('p1','hit');store.uid='host';await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.players.p1.hands[0].cards.length,3);
  assert.equal(room.blackjack.players.p1.hands[0].cards[2],'H:4');
  await act('p1','stand');store.uid='host';await blackjackGame.syncHost(ctx('host'));
  if(room.blackjack.stage==='dealer')await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.stage,'settlement');
  console.log('PASS Firebase cold-cache HIT then STAND, turn, settlement');
}
{
  const {room,store,ctx,act,f}=await prepareSingleForAction(['S:5','H:9','D:6','C:7','H:3']);
  await act('p1','double');store.uid='host';await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.players.p1.hands[0].cards.length,3);
  assert.equal(room.blackjack.players.p1.hands[0].bet,100);
  assert.equal(room.blackjack.players.p1.chips,900+(room.blackjack.stage==='settlement'?(room.blackjack.players.p1.hands[0].payout||0):0));
  if(room.blackjack.stage==='dealer')await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.stage,'settlement');
  console.log('PASS Firebase cold-cache DOUBLE, chip accounting, settlement');
}
{
  const {room,store,ctx,act,f}=await prepareSingleForAction(['S:8','H:9','D:8','C:7','H:2','D:3']);
  await act('p1','split');store.uid='host';await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.players.p1.hands.length,2);
  assert.equal(room.blackjack.players.p1.chips,900);
  assert.equal(room.blackjack.players.p1.hands[0].cards[1],'H:2');
  assert.equal(room.blackjack.players.p1.hands[1].cards[1],'D:3');
  for(let guard=0;room.blackjack.stage==='player'&&guard<4;guard++){
    await act('p1','stand');store.uid='host';await blackjackGame.syncHost(ctx('host'));
  }
  if(room.blackjack.stage==='dealer')await blackjackGame.syncHost(ctx('host'));
  assert.equal(room.blackjack.stage,'settlement');
  console.log('PASS Firebase cold-cache SPLIT, two hands, chips, settlement');
}
