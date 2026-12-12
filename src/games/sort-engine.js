/** 4U GAMES - Shelf Sort: pure, deterministic mechanics shared by solo/multiplayer. */
export const SORT_ITEMS = [
  {id:'A',emoji:'🍓',name:'いちご'}, {id:'B',emoji:'🧸',name:'くま'},
  {id:'C',emoji:'🧃',name:'ジュース'}, {id:'D',emoji:'🍪',name:'クッキー'},
  {id:'E',emoji:'⚽',name:'ボール'}, {id:'F',emoji:'🧴',name:'ボトル'},
  {id:'G',emoji:'🍋',name:'レモン'}, {id:'H',emoji:'📚',name:'本'},
  {id:'I',emoji:'🥫',name:'缶詰'}
];
export const SORT_OPTIONS = {easy:{groups:6,shelves:9,label:'やさしい'},normal:{groups:9,shelves:12,label:'ふつう'}};
export function makeRng(seed){let a=Number(seed)>>>0;return ()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
function shuffle(list,rng){for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]];}return list;}
const occupied=(board)=>board.join('').split('').filter(c=>c!=='-').length;
function fillBoard(symbols,shelves,rng){
  let draft;
  // Ensure no free triple is already formed at the start.
  for(let attempt=0;attempt<100;attempt++){
    const a=shuffle([...symbols],rng); draft=Array.from({length:shelves},(_,i)=>i*3<a.length?a.slice(i*3,i*3+3).join(''):'---');
    if(draft.every(row=>row.length!==3||row[0]!==row[1]||row[1]!==row[2]))break;
  }
  return draft;
}
export function createSortGame({seed=Date.now(),mode='normal',chaos=true,startedAt=Date.now()}={}){
  const opt=SORT_OPTIONS[mode]||SORT_OPTIONS.normal,rng=makeRng(seed);
  const items=SORT_ITEMS.slice(0,opt.groups).flatMap(item=>[item.id,item.id,item.id]);
  return {version:1,seed:Number(seed)>>>0,mode:SORT_OPTIONS[mode]?mode:'normal',chaos:!!chaos,
    board:fillBoard(items,opt.shelves,rng),total:items.length,cleared:0,moves:0,events:0,
    nextEventAt:chaos?(5+Math.floor(rng()*3)):999999,startedAt,elapsedMs:0,phase:'playing',
    lastEvent:'',lastCleared:-1,rescues:2,seq:0};
}
export function validateSortState(g){
  if(!g||g.version!==1||!SORT_OPTIONS[g.mode]||!Array.isArray(g.board)||g.board.length!==SORT_OPTIONS[g.mode].shelves)return false;
  if(!g.board.every(r=>typeof r==='string'&&r.length===3&&/^[A-I-]{3}$/.test(r)))return false;
  const n=occupied(g.board),total=Number(g.total),cleared=Number(g.cleared);
  return Number.isInteger(total)&&total===SORT_OPTIONS[g.mode].groups*3&&Number.isInteger(cleared)&&cleared>=0&&cleared<=total&&n+cleared===total&&['playing','clear'].includes(g.phase);
}
function clearedTriples(g){
  let count=0;g.board=g.board.map((r,i)=>{
    if(r[0]!=='-'&&r[0]===r[1]&&r[1]===r[2]){g.lastCleared=i;count++;return '---';}return r;
  });
  if(count)g.cleared+=3*count;
  return count;
}
function mixSymbols(g,rng,onlySwap=false){
  const spots=[];g.board.forEach((r,s)=>[...r].forEach((c,p)=>{if(c!=='-')spots.push({s,p,c});}));
  if(spots.length<2)return;
  const picks=spots.map(x=>x.c);
  if(onlySwap){
    const count=Math.min(spots.length,2+Math.floor(rng()*3));
    for(let k=0;k<count;k++){
      const a=Math.floor(rng()*spots.length);
      const candidates=spots.map((spot,i)=>i).filter(i=>i!==a&&spots[i].s!==spots[a].s&&picks[i]!==picks[a]);
      if(candidates.length){const b=candidates[Math.floor(rng()*candidates.length)];[picks[a],picks[b]]=[picks[b],picks[a]];}
    }
  }else shuffle(picks,rng);
  const rows=g.board.map(r=>r.split(''));
  spots.forEach((x,i)=>{rows[x.s][x.p]=picks[i];});g.board=rows.map(r=>r.join(''));
  return clearedTriples(g);
}
export function moveSortItem(game,source,target,now=Date.now()){
  if(!validateSortState(game)||game.phase!=='playing')return {state:game,changed:false};
  if(!Array.isArray(source)||!Array.isArray(target)||source.length!==2||target.length!==2)return {state:game,changed:false};
  const [ss,sp]=source.map(Number),[ts,tp]=target.map(Number);
  if(![ss,sp,ts,tp].every(Number.isInteger)||ss<0||ss>=game.board.length||ts<0||ts>=game.board.length||sp<0||sp>2||tp<0||tp>2||ss===ts)return {state:game,changed:false};
  if(game.board[ss][sp]==='-'||game.board[ts][tp]!=='-')return {state:game,changed:false};
  const g={...game,board:[...game.board]};
  const symbol=g.board[ss][sp];g.board[ss]=g.board[ss].slice(0,sp)+'-'+g.board[ss].slice(sp+1);
  g.board[ts]=g.board[ts].slice(0,tp)+symbol+g.board[ts].slice(tp+1);
  g.moves++;g.seq++;g.lastCleared=-1;g.lastEvent='';
  const matches=clearedTriples(g);if(matches)g.lastEvent=`✨ ${matches*3}個そろえて片付けた！`;
  if(g.chaos&&g.cleared<g.total&&g.total-g.cleared>=6&&g.moves>=g.nextEventAt){
    const rng=makeRng(g.seed+g.moves*104729+g.events*13);
    const quake=g.events%2===0;
    mixSymbols(g,rng,!quake);
    g.events++;g.nextEventAt=g.moves+6+Math.floor(rng()*4);
    g.lastEvent=quake?'🌎 地震！ 棚の商品がぐちゃぐちゃ！':'👶 赤ちゃんが大暴れ！ 商品を入れ替えた！';
  }
  g.elapsedMs=Math.max(0,now-g.startedAt);
  if(g.cleared>=g.total){g.phase='clear';g.cleared=g.total;g.lastEvent='🎉 全部片付いた！ CLEAR!';}
  return {state:g,changed:true,matches};
}
export function rescueSortGame(game,now=Date.now()){
  if(!validateSortState(game)||game.phase!=='playing'||game.rescues<=0)return {state:game,changed:false};
  const g={...game,board:[...game.board],rescues:game.rescues-1,seq:game.seq+1,events:game.events+1};
  const rng=makeRng(g.seed+g.moves*4099+g.events*9001+g.rescues);mixSymbols(g,rng);
  g.lastEvent='🧹 片付け直した！ 棚の商品をシャッフル';
  g.elapsedMs=Math.max(0,now-g.startedAt);
  if(g.cleared===g.total){g.phase='clear';g.lastEvent='🎉 全部片付いた！ CLEAR!';}
  return {state:g,changed:true};
}
export function rankSortPlayers(room){
  const players=room.meta?.sortSeats||[],round=String(room.meta?.round||0);
  return players.map((uid,i)=>({uid,idx:i,name:room.players?.[uid]?.name||`P${i+1}`,snap:room.sortBoards?.[round]?.[uid]})).sort((a,b)=>{
    const x=a.snap,y=b.snap,xa=x?.phase==='clear',ya=y?.phase==='clear';
    if(xa!==ya)return xa?-1:1;
    if(xa)return (x.elapsedMs||0)-(y.elapsedMs||0)||(x.moves||0)-(y.moves||0);
    return (y?.cleared||0)-(x?.cleared||0)||(x?.moves||0)-(y?.moves||0);
  });
}
