/** 4U GAMES – 小さな修理工房. Pure rules reused by solo and multiplayer. */
export const REPAIR_DEVICES = [
  {id:'clock',name:'目覚まし時計',emoji:'⏰',detail:'古い時計をピカピカにして、配線をつなぎ直そう',tone:'#eaa978'},
  {id:'console',name:'携帯ゲーム機',emoji:'🎮',detail:'汚れた画面を磨いて、ボタンの回路を直そう',tone:'#8cadce'},
  {id:'toaster',name:'トースター',emoji:'🍞',detail:'こびりついた汚れを落として、タイマーを修理しよう',tone:'#b3c59c'}
];
export const REPAIR_MODES={quick:{name:'1台だけ',jobs:1},workshop:{name:'3台まとめて',jobs:3}};
export const REPAIR_STAGE_ORDER=['open','clean','fix','close','test'];
export const REPAIR_STAGES={open:'分解',clean:'おそうじ',fix:'配線修理',close:'組み立て',test:'動作確認',finished:'完成'};
export const REPAIR_COLORS=['rose','mint','gold'];
export const REPAIR_SCREWS=4;
export const REPAIR_DIRT=6;
export const REPAIR_WIPES=3;
export const REPAIR_WIRES=3;
export const REPAIR_STEPS_PER_JOB=REPAIR_SCREWS+REPAIR_DIRT*REPAIR_WIPES+REPAIR_WIRES+REPAIR_SCREWS+1;
export const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
export function makeRepairGame({mode='workshop',seed=Date.now(),startedAt=Date.now()}={}){
 const m=REPAIR_MODES[mode]?mode:'workshop';
 const normalized=Number(seed)>>>0;
 const ids=m==='quick'?[REPAIR_DEVICES[normalized%3].id]:REPAIR_DEVICES.map(x=>x.id);
 return {version:1,mode:m,seed:normalized,jobs:ids,jobIndex:0,stage:'open',phase:'playing',
  screws:Array(4).fill(0),dirt:Array(REPAIR_DIRT).fill(0),wires:Array(3).fill(0),closed:Array(4).fill(0),mistakes:0,actions:0,seq:0,
  startedAt:Number(startedAt)||Date.now(),elapsedMs:0,lastEvent:'🪛 ネジをタップして外そう',score:0};
}
function validMask(a,max){return Array.isArray(a)&&a.length===max&&a.every(x=>x===0||x===1);}
const counted=a=>a.reduce((n,x)=>n+x,0);
export function validateRepairState(s){return !!(s&&s.version===1&&REPAIR_MODES[s.mode]&&Array.isArray(s.jobs)&&s.jobs.length===REPAIR_MODES[s.mode].jobs&&s.jobs.every(id=>REPAIR_DEVICES.some(d=>d.id===id))&&Number.isInteger(s.jobIndex)&&s.jobIndex>=0&&s.jobIndex<s.jobs.length&&[...REPAIR_STAGE_ORDER,'finished'].includes(s.stage)&&['playing','clear'].includes(s.phase)&&validMask(s.screws,4)&&Array.isArray(s.dirt)&&s.dirt.length===6&&s.dirt.every(x=>Number.isInteger(x)&&x>=0&&x<=3)&&validMask(s.wires,3)&&validMask(s.closed,4)&&Number.isInteger(s.actions)&&s.actions>=0&&Number.isInteger(s.seq)&&s.seq>=0&&Number.isFinite(Number(s.startedAt))&&Number.isFinite(Number(s.elapsedMs))&&Number.isFinite(Number(s.score))&&Number.isInteger(s.mistakes)&&s.mistakes>=0);}
export function currentRepairDevice(g){return REPAIR_DEVICES.find(x=>x.id===g.jobs[g.jobIndex])||REPAIR_DEVICES[0];}
export function repairProgress(g){
 if(!validateRepairState(g))return 0;
 if(g.phase==='clear')return 100;
 const done=g.jobIndex*REPAIR_STEPS_PER_JOB+
  (g.stage==='open'?counted(g.screws):0)+
  (['clean','fix','close','test'].includes(g.stage)?4:0)+
  (g.stage==='clean'?g.dirt.reduce((a,b)=>a+b,0):0)+
  (['fix','close','test'].includes(g.stage)?18:0)+
  (g.stage==='fix'?counted(g.wires):0)+
  (['close','test'].includes(g.stage)?3:0)+
  (g.stage==='close'?counted(g.closed):0)+
  (g.stage==='test'?4:0);
 return clamp(Math.round(done/(g.jobs.length*REPAIR_STEPS_PER_JOB)*100),0,100);
}
export function advanceRepair(game,type,payload=null,at=Date.now()){
 if(!validateRepairState(game)||game.phase!=='playing')return {state:game,changed:false};
 const g={...game,screws:[...game.screws],dirt:[...game.dirt],wires:[...game.wires],closed:[...game.closed]};
 let changed=false,success=true,previousStage=g.stage;
 const idx=Number(payload);
 if(type==='screw'&&g.stage==='open'&&Number.isInteger(idx)&&idx>=0&&idx<4&&!g.screws[idx]){
   g.screws[idx]=1;changed=true;g.lastEvent=`🪛 ネジを外した！ ${counted(g.screws)}/4`;
   if(counted(g.screws)===4){g.stage='clean';g.lastEvent='🧽 こすって汚れを落とそう！';}
 }else if(type==='scrub'&&g.stage==='clean'&&Number.isInteger(idx)&&idx>=0&&idx<6&&g.dirt[idx]<3){
   g.dirt[idx]++;changed=true;g.lastEvent='✨ 汚れが落ちてきた！';
   if(g.dirt.every(x=>x===3)){g.stage='fix';g.lastEvent='🔌 同じ色の端子をつなごう';}
 }else if(type==='wire'&&g.stage==='fix'&&payload&&Number.isInteger(Number(payload.from))&&Number.isInteger(Number(payload.to))){
   const from=Number(payload.from),to=Number(payload.to);
   if(from>=0&&from<3&&to>=0&&to<3&&!g.wires[from]){
     changed=true;if(from===to){g.wires[from]=1;g.lastEvent=`⚡ 配線がつながった！ ${counted(g.wires)}/3`;
       if(counted(g.wires)===3){g.stage='close';g.lastEvent='🔧 ネジを締めて元通りにしよう';}
     }else{g.mistakes++;success=false;g.lastEvent='🔄 端子の色が違うよ。もう一度！';}
   }
 }else if(type==='close'&&g.stage==='close'&&Number.isInteger(idx)&&idx>=0&&idx<4&&!g.closed[idx]){
   g.closed[idx]=1;changed=true;g.lastEvent=`🔧 ネジを締めた！ ${counted(g.closed)}/4`;
   if(counted(g.closed)===4){g.stage='test';g.lastEvent='⏻ 電源を入れて動作確認しよう！';}
 }else if(type==='test'&&g.stage==='test'){
   changed=true;
   if(g.jobIndex+1>=g.jobs.length){g.phase='clear';g.stage='finished';g.lastEvent='🎉 全ての修理が完了！';}
   else {g.jobIndex++;g.stage='open';g.screws=Array(4).fill(0);g.dirt=Array(REPAIR_DIRT).fill(0);g.wires=Array(3).fill(0);g.closed=Array(4).fill(0);g.lastEvent='📦 次のお客様の修理品が届いた！';}
 }
 if(!changed)return {state:game,changed:false};
 g.actions++;g.seq++;
 g.elapsedMs=Math.max(0,Number(at)-g.startedAt);
 if(g.phase==='clear')g.score=Math.max(100,Math.round(1000*g.jobs.length-(g.elapsedMs/1000)*3-g.mistakes*15));
 return {state:g,changed:true,success,stageChanged:previousStage!==g.stage,finished:g.phase==='clear'};
}
export function rankRepairPlayers(room){const seats=room.meta?.repairSeats||[],round=String(room.meta?.round||0);
 return seats.map((uid,i)=>({uid,name:room.players?.[uid]?.name||`P${i+1}`,snap:room.repairBoards?.[round]?.[uid]})).sort((a,b)=>{
  const x=a.snap,y=b.snap,xc=x?.phase==='clear',yc=y?.phase==='clear';
  if(xc!==yc)return xc?-1:1;
  if(xc)return Number(x.elapsedMs)-Number(y.elapsedMs)||Number(y.score)-Number(x.score);
  return repairProgress(y)-repairProgress(x)||Number(x?.elapsedMs||0)-Number(y?.elapsedMs||0);
 });
}
