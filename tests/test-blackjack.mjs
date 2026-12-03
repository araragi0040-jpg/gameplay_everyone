import assert from 'node:assert/strict';
import {
  BLACKJACK_DECKS,createShoe,handValue,isNaturalBlackjack,canSplitCards,resolveHand
} from '../src/games/blackjack-data.js';

const shoe=createShoe(BLACKJACK_DECKS);
assert.equal(shoe.length,312,'6 decks should contain 312 cards');
const counts={};
for(const c of shoe)counts[c]=(counts[c]||0)+1;
assert.equal(Object.keys(counts).length,52,'shoe should contain 52 unique card identities');
assert.ok(Object.values(counts).every(n=>n===6),'every physical card identity appears once per deck');

assert.deepEqual(handValue(['S:A','H:K']),{total:21,soft:true,bust:false,acesReduced:0});
assert.equal(handValue(['S:A','H:9','D:A']).total,21,'multiple aces should reduce correctly');
assert.equal(handValue(['S:K','H:Q','D:2']).bust,true,'22 should bust');
assert.equal(isNaturalBlackjack(['S:A','H:K']),true);
assert.equal(isNaturalBlackjack(['S:A','H:K'],true),false,'split 21 is not a natural blackjack');
assert.equal(canSplitCards(['S:8','H:8']),true);
assert.equal(canSplitCards(['S:10','H:K']),false,'v001 splits equal ranks, not merely equal values');

assert.deepEqual(resolveHand(['S:A','H:K'],100,['D:10','C:9']),{result:'blackjack',payout:250,label:'BLACKJACK'});
assert.deepEqual(resolveHand(['S:10','H:9'],100,['D:10','C:9']),{result:'push',payout:100,label:'PUSH'});
assert.deepEqual(resolveHand(['S:10','H:9'],100,['D:K','C:8']),{result:'win',payout:200,label:'WIN'});
assert.deepEqual(resolveHand(['S:K','H:Q','D:2'],100,['D:K','C:8']),{result:'lose',payout:0,label:'BUST'});
assert.deepEqual(resolveHand(['S:10','H:9'],100,['D:K','C:8','H:7']),{result:'win',payout:200,label:'WIN'});

console.log('blackjack data tests: OK');
