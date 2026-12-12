import assert from 'node:assert/strict';
import {createSortGame,moveSortItem,rescueSortGame,validateSortState,rankSortPlayers} from '../src/games/sort-engine.js';
function solve(seed,mode,chaos){
 let game=createSortGame({seed,mode,chaos,startedAt:1000});
 assert.equal(validateSortState(game),true);
 assert.equal(game.board.filter(r=>r==='---').length,3);
 assert.equal(game.board.length,mode==='normal'?12:9);
 let turns=0,sawQuake=false,sawBaby=false;
 while(game.phase!=='clear'&&turns<800){
  const sym=game.board.join('').split('').find(c=>c!=='-');assert.ok(sym);
  const empty=game.board.findIndex(r=>r==='---');assert.ok(empty>=0);
  const sources=[];game.board.forEach((r,s)=>[...r].forEach((c,p)=>{if(c===sym)sources.push([s,p]);}));assert.equal(sources.length,3);
  for(let p=0;p<3&&game.phase!=='clear';p++){
    // a happenning can change the board in the middle of collecting a symbol
    const from=[];game.board.forEach((r,s)=>[...r].forEach((c,i)=>{if(c===sym&&s!==empty)from.push([s,i]);}));
    if(!from.length)break;
    const to=game.board[empty].indexOf('-');if(to<0)break;
    const next=moveSortItem(game,from[0],[empty,to],1000+turns*1000);
    assert.equal(next.changed,true);game=next.state;turns++;
    assert.equal(validateSortState(game),true,`seed ${seed} turn ${turns}`);
    sawQuake ||= game.lastEvent.includes('地震');sawBaby ||= game.lastEvent.includes('赤ちゃん');
    if(game.events>0&&game.lastEvent.includes('ハプニング'))throw Error('unexpected');
    if(game.lastEvent.includes('地震')||game.lastEvent.includes('赤ちゃん'))break;
  }
 }
 assert.equal(game.phase,'clear',`${mode} seed ${seed} chaos ${chaos}: not clear in ${turns} moves`);
 assert.equal(game.cleared,game.total);
 assert.equal(game.board.every(r=>r==='---'),true);
 return {turns,events:game.events,sawQuake,sawBaby};
}
for(const mode of ['easy','normal'])for(const chaos of [false,true]){
 let max=0,totalEvents=0,earth=false,baby=false;
 for(let seed=1;seed<=50;seed++){
  const r=solve(seed,mode,chaos);max=Math.max(max,r.turns);totalEvents+=r.events;earth ||= r.sawQuake; baby ||= r.sawBaby;
 }
 assert.ok(!chaos||(earth&&baby));console.log('PASS',mode,chaos?'events':'calm','50 seeds; max moves:',max,'events:',totalEvents);
}
{
 const a=createSortGame({seed:7,mode:'normal',chaos:true});
 const b=rescueSortGame(a);assert.equal(b.changed,true);assert.equal(b.state.rescues,1);assert.equal(validateSortState(b.state),true);
 const c=rescueSortGame(b.state);assert.equal(c.state.rescues,0);
 assert.equal(rescueSortGame(c.state).changed,false);
 const invalid=moveSortItem(a,[0,0],[0,1]);assert.equal(invalid.changed,false);
 const room={meta:{round:5,sortSeats:['x','y','z']},players:{x:{name:'X'},y:{name:'Y'},z:{name:'Z'}},sortBoards:{5:{x:{phase:'clear',elapsedMs:40000,moves:22},y:{phase:'playing',cleared:15,moves:8},z:{phase:'clear',elapsedMs:30000,moves:23}}}};
 assert.deepEqual(rankSortPlayers(room).map(x=>x.uid),['z','x','y']);
 console.log('PASS rescues, invalid moves, rankings');
}
