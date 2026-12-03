import assert from 'node:assert/strict';
import {createBlackjackSecretTapHandler} from '../src/games/blackjack.js';
const room={blackjack:{stage:'betting',matchKey:'M',roundNo:1,seats:['u']},blackjackBets:{}};
const zone={closest(sel){if(sel.includes('.bj-bet-tap-zone'))return this;return null;}};
const button={closest(sel){if(sel.includes('.bj-bet-tap-zone'))return zone;if(sel.includes('button'))return this;return null;}};
const point=(type,tar=zone,x=70,y=60,opts={})=>({type,target:tar,pointerId:1,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,detail:1,...opts});
const touch=(type,tar=zone,x=70,y=60,opts={})=>({type,target:tar,changedTouches:[{clientX:x,clientY:y}],touches:type==='touchend'?[]:[{clientX:x,clientY:y}],...opts});
function fresh(){return createBlackjackSecretTapHandler();}
async function fire(tap,event,onSubmit){return tap(event,room,'u',onSubmit);}
function reset(){room.blackjack.roundNo++;}
{
 const tap=fresh();let hits=0;const submit=async()=>{hits++;};
 // Mouse click compatibility, exact 5 activations.
 for(let i=0;i<4;i++)await fire(tap,point('click'),submit);
 assert.equal(hits,0);await fire(tap,point('click'),submit);assert.equal(hits,1);
 // Same round resets nothing, new round needs another five taps.
 reset();for(let i=0;i<4;i++)await fire(tap,point('click'),submit);assert.equal(hits,1);
 await fire(tap,point('click'),submit);assert.equal(hits,2);
 console.log('PASS click fallback, 5 taps and next-round reset');
}
reset();
{
 const tap=fresh();let hits=0;const submit=async()=>{hits++;};
 for(let i=0;i<5;i++){
  await fire(tap,point('pointerdown'),submit);
  await fire(tap,point('touchstart',{...zone},70,60),submit);
  await fire(tap,point('pointerup'),submit);
  await fire(tap,touch('touchend'),submit);
  await fire(tap,point('click'),submit);
  assert.equal(hits,i===4?1:0,'one physical tap must count only once');
 }
 console.log('PASS pointer + touch + synthesized click de-duped');
}
reset();
{
 const tap=fresh();let hits=0;const submit=async()=>{hits++;};
 for(let i=0;i<5;i++){
  await fire(tap,touch('touchstart'),submit);
  await fire(tap,touch('touchend'),submit);
  await fire(tap,point('click'),submit);
 }
 assert.equal(hits,1);console.log('PASS legacy Safari touchend + click fallback de-duped');
}
reset();
{
 const tap=fresh();let hits=0;const submit=async()=>{hits++;};
 // Button taps must not count, even if their pointerup enters green area.
 for(let i=0;i<8;i++){
  await fire(tap,point('pointerdown',button),submit);
  await fire(tap,point('pointerup',zone),submit);
  await fire(tap,point('click',button),submit);
 }
 assert.equal(hits,0);
 // Gesture moving away and then back is never a tap.
 await fire(tap,point('pointerdown'),submit);
 await fire(tap,point('pointermove',zone,120,130),submit);
 await fire(tap,point('pointerup'),submit);
 await fire(tap,point('click',button),submit);
 for(let i=0;i<4;i++){
  await fire(tap,point('pointerdown'),submit);
  await fire(tap,point('pointerup'),submit);
  await fire(tap,point('click'),submit);
 }
 assert.equal(hits,0);await fire(tap,point('pointerdown'),submit);await fire(tap,point('pointerup'),submit);assert.equal(hits,1);
 console.log('PASS buttons and drags ignored');
}
reset();
{
 const tap=fresh();let hits=0;const submit=async()=>{hits++;};
 // A submitted ALL-IN should not be sent twice on later taps.
 const key=`M_${room.blackjack.roundNo}`;
 for(let i=0;i<5;i++){
  await fire(tap,point('pointerdown'),submit);
  await fire(tap,point('pointerup'),async()=>{hits++;room.blackjackBets[key]={u:-1};});
  await fire(tap,point('click'),submit);
 }
 for(let i=0;i<5;i++){
  await fire(tap,point('pointerdown'),submit);await fire(tap,point('pointerup'),submit);await fire(tap,point('click'),submit);
 }
 assert.equal(hits,1);console.log('PASS repeated taps after ALL-IN do not resubmit');
}
console.log('ALL BLACKJACK ALL-IN MOBILE v001.19 TESTS PASSED');
