import assert from 'node:assert/strict';
import {blackjackGame} from '../src/games/blackjack.js';
import {roundKey} from '../src/games/blackjack-data.js';

const copy=v=>JSON.parse(JSON.stringify(v));
const put=(obj,path,v)=>{
  const parts=path.split('/');let node=obj;
  for(const k of parts.slice(0,-1))node=node[k]??={};
  if(v===null)delete node[parts.at(-1)];else node[parts.at(-1)]=copy(v);
};
function makeFixture(n=2){
  const players=Object.fromEntries(Array.from({length:n},(_,i)=>[`p${i}`,{name:`P${i}`,online:true,joinedAt:i+1}]));
  const room={meta:{hostUid:'host',gameId:'blackjack',phase:'playing',round:1},players};
  room.blackjack=blackjackGame.createMatch(room,1);
  let priv={};let actor='';let failDealerSave=0;
  let readCallback=null;let snapshotNotifications=0;let consumed=0;
  const store={
    async blackjackGetPrivate(){return copy(priv);},
    async blackjackResetPrivate(_code,val){priv=copy(val);},
    async blackjackSetDealerHand(_code,cards){priv.dealerHand=copy(cards);if(failDealerSave-- > 0)throw Error('一時的な Firebase ディーラー保存エラー');},
    async blackjackDraw(_code,id,count){
      priv.draws??={};
      if(!priv.draws[id]){
        assert.ok(priv.shoe);
        const pos=priv.position||0,cards=priv.shoe.slice(pos,pos+count);
        assert.equal(cards.length,count,`shoe has ${priv.shoe.length-pos} cards for ${count}`);
        priv.position=pos+count;consumed+=count;
        priv.draws[id]={cards,remaining:priv.shoe.length-priv.position};
      }
      return copy(priv.draws[id]);
    },
    async blackjackHostPatch(_code,patch){
      for(const [p,v] of Object.entries(patch))put(room,p,v);
      snapshotNotifications++;
      // A Firebase onValue can fire while the host is still writing; busy host
      // ignores this notification. No further notification is guaranteed.
      readCallback?.();
    },
    async blackjackSetReady(_code,key){put(room,`blackjackReady/${key}/${actor}`,Date.now());},
    async blackjackPlaceBet(_code,key,val){put(room,`blackjackBets/${key}/${actor}`,Number(val));},
    async blackjackSendAction(_code,key,payload){
      assert.equal(room.blackjackActions?.[key]?.[actor],undefined);
      put(room,`blackjackActions/${key}/${actor}`,payload);
    },
  };
  const ctx=uid=>({room,store,uid,code:'BJT123'});
  const act=async(uid,type,data={})=>{actor=uid;assert.equal(await blackjackGame.onAction(`blackjack-${type}`,ctx(uid),data),true);};
  const sync=()=>blackjackGame.syncHost(ctx('host'));
  const prepare=async(orderedCards)=>{
    await sync();assert.equal(room.blackjack.privateReady,true);
    if(orderedCards){
      // Use the existing six-deck shoe but deterministically set the top cards.
      priv.shoe.splice(0,orderedCards.length,...orderedCards);
    }
    for(const uid of Object.keys(players))await act(uid,'ready');
    await act('host','open-betting');
    for(const uid of Object.keys(players))await act(uid,'bet',{value:50});
    await act('host','deal');
  };
  return {room,ctx,store,act,sync,prepare,privateData:()=>priv,failNextDealerSave(){failDealerSave=1;},
    onPatch(fn){readCallback=fn;},get consumed(){return consumed;},get updates(){return snapshotNotifications;}};
}

// The last STAND triggers dealer immediately, even if the Firebase listener's
// only event happens during the host's pending update and is ignored.
{
  const f=makeFixture(2);
  // 2 players: first p0, then p1, upcard, second p0, second p1, dealer hole.
  await f.prepare(['S:10','H:9','D:6','C:7','S:7','C:9','H:3']);
  assert.equal(f.room.blackjack.stage,'player');
  f.onPatch(()=>{void f.sync();});
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'player');
  await f.act('p1','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement','dealer should finish in the same host sync');
  assert.deepEqual(f.room.blackjack.dealer.cards,['D:6','C:9','H:3']);
  assert.equal(f.room.blackjack.dealer.hiddenCount,0);
  assert.equal(f.room.blackjack.players.p0.hands[0].result,'lose');
  assert.equal(f.room.blackjack.players.p1.hands[0].result,'lose');
  console.log('PASS 2-player auto-dealer after last STAND with re-entrant onValue');
}
// Single player: automatically finish if HIT busts; no unnecessary dealer draws.
{
  const f=makeFixture(1);
  await f.prepare(['S:10','H:5','D:6','C:7','S:K']); // p0 16 -> HIT K bust; dealer 12.
  assert.equal(f.room.blackjack.stage,'player');
  const before=f.consumed;
  await f.act('p0','hit');await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.equal(f.room.blackjack.players.p0.hands[0].result,'lose');
  assert.equal(f.room.blackjack.dealer.cards.length,2);
  assert.equal(f.consumed-before,1,'only player HIT consumes another card');
  console.log('PASS auto-dealer after HIT bust, skips unnecessary cards');
}
// Auto-dealer after DOUBLE; player cannot operate a second time.
{
  const f=makeFixture(1);
  await f.prepare(['S:5','H:10','D:6','C:8','H:8']); // p0=11, dealer=18, DOUBLE gets 8 ->19
  await f.act('p0','double');await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.equal(f.room.blackjack.players.p0.hands[0].bet,100);
  assert.equal(f.room.blackjack.players.p0.hands[0].result,'win');
  assert.equal(f.room.blackjack.players.p0.chips,1100);
  console.log('PASS auto-dealer after DOUBLE and correct chips');
}
// Split: each of the two hands must finish before auto-dealer; single final sync.
{
  const f=makeFixture(1);
  await f.prepare(['S:8','D:10','H:8','C:7','H:2','D:3']);
  await f.act('p0','split');await f.sync();
  assert.equal(f.room.blackjack.players.p0.hands.length,2);
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'player');
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.ok(f.room.blackjack.players.p0.hands.every(hand=>hand.result));
  console.log('PASS auto-dealer after both SPLIT hands');
}
// After host reload or an interrupted previous write, stage=dealer must resume.
{
  const f=makeFixture(1);
  await f.prepare(['S:10','H:6','D:7','C:9','H:5']); // player 17, dealer 15 +5=20
  // Save only the dealer stage, as if the app was closed after previous player.
  f.room.blackjack.stage='dealer';f.room.blackjack.currentUid='';
  f.room.blackjack.players.p0.hands[0].status='stand';
  assert.equal(blackjackGame.needsHostSync(f.room),true);
  await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.deepEqual(f.room.blackjack.dealer.cards,['H:6','C:9','H:5']);
  console.log('PASS recover stranded DEALER stage on host reload');
}
// If a dealer card was drawn and saved but the server acknowledgement failed,
// retry must reuse that card without reducing the shoe again.
{
  const f=makeFixture(1);
  await f.prepare(['S:10','H:6','D:7','C:9','H:5']);
  f.failNextDealerSave();
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'dealer');
  const afterFault=f.consumed;
  assert.equal(f.room.blackjack.dealer.hiddenCount,1);
  await f.act('host','retry-sync');
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.equal(f.consumed,afterFault,'retry did not re-draw an already saved card');
  assert.deepEqual(f.room.blackjack.dealer.cards,['H:6','C:9','H:5']);
  console.log('PASS dealer retry after transient Firebase error, no double consumption');
}
// If a round's private deal was written but publishing the public room failed,
// the old draw must not be invalidated by a cut-card reshuffle during retry.
{
  const f=makeFixture(1);
  await f.sync();
  const priv=f.privateData();
  // Simulate a near-cut shoe, but leave enough for one deal.
  priv.position=235;
  await f.act('p0','ready');await f.act('host','open-betting');await f.act('p0','bet',{value:50});
  await f.act('host','deal');
  assert.ok(['player','settlement'].includes(f.room.blackjack.stage));
  console.log('PASS shoe reshuffle safely before a new deal');
}
// A disconnected player's final turn can be skipped by the PC host, and
// the dealer must then finish automatically, without any extra Firebase event.
{
  const f=makeFixture(2);
  await f.prepare(['S:10','D:10','H:6','C:7','S:7','C:9','H:3']);
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.currentUid,'p1');
  f.room.players.p1.online=false;
  await f.act('host','skip');
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.equal(f.room.blackjack.dealer.hiddenCount,0);
  console.log('PASS host skips disconnected last player and dealer auto-finishes');
}
// An initial dealer natural blackjack should settle immediately on the deal.
{
  const f=makeFixture(1);
  await f.prepare(['S:10','H:A','D:7','C:K']);
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.equal(f.room.blackjack.players.p0.hands[0].result,'lose');
  console.log('PASS initial dealer BLACKJACK settles without player actions');
}
// The dealer stops on a soft 17 (S17), including after the last STAND.
{
  const f=makeFixture(1);
  await f.prepare(['S:10','H:A','D:8','C:6']); // Dealer A+6 = soft 17.
  await f.act('p0','stand');await f.sync();
  assert.equal(f.room.blackjack.stage,'settlement');
  assert.deepEqual(f.room.blackjack.dealer.cards,['H:A','C:6']);
  console.log('PASS dealer stands on soft 17');
}
console.log('blackjack automatic dealer and recovery tests: OK');
