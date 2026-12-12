import {createSortGame,moveSortItem,rescueSortGame,validateSortState} from './sort-engine.js';
import {renderSortPlayerShell,updateSortPlayer} from './sort-ui.js';
/** One interactive shelf board; the same DOM, input, and rules in solo and multiplayer. */
export function mountSortSession(root,{seed,mode='normal',chaos=true,startedAt=Date.now(),restored=null,playing=true,onChange=()=>{},onFinish=()=>{}}={}){
 if(!root)throw Error('ゲーム画面がありません。');
 if(!root.matches('.sort-player'))root.innerHTML=renderSortPlayerShell();
 const screen=root.matches('.sort-player')?root:root.querySelector('.sort-player');
 let g=validateSortState(restored)&&Number(restored.seed)===Number(seed)&&restored.mode===mode&&restored.chaos===Boolean(chaos)?{...restored,board:[...restored.board]}:createSortGame({seed,mode,chaos,startedAt});
 let selected=null,removed=false,press=null,ignoreClickUntil=0,sync='',playable=Boolean(playing);
 if(playable)g.startedAt=Number(startedAt)||g.startedAt;
 function show(message=''){
   if(removed)return;
   g.elapsedMs=g.phase==='clear'?g.elapsedMs:playable?Math.max(0,Date.now()-g.startedAt):0;
   updateSortPlayer(screen,g,selected,{message:playable?message:'⏳ 全員の準備完了を待っています…',sync});
   screen.classList.toggle('sort-syncing',!playable);
 }
 function setSync(value){sync=value;const el=screen.querySelector('[data-sort-net]');if(el)el.textContent=value;}
 function move(source,target){
   const res=moveSortItem(g,source,target);if(!res.changed){selected=null;show();return false;}
   g=res.state;selected=null;show();onChange(g);if(g.phase==='clear')onFinish(g);return true;
 }
 function choose(cell){
   if(!cell||!playable||g.phase==='clear')return;
   const [s,p]=cell.map(Number),c=g.board?.[s]?.[p];if(c==null)return;
   if(c!=='-'){
     if(selected&&selected[0]===s&&selected[1]===p){selected=null;show();return;}
     if(selected&&selected[0]!==s){ // Occupied target selects it rather than silently swapping.
       selected=[s,p];show('別の商品を選択しました');return;
     }
     selected=[s,p];show();return;
   }
   if(!selected){show('先に移動する商品を選んでね');return;}
   move(selected,[s,p]);
 }
 function parseCell(el){const c=el?.closest?.('[data-sort-cell]');if(!c||!screen.contains(c))return null;return c.dataset.sortCell.split(',').map(Number);}
 function click(e){
   const shuffle=e.target.closest('[data-sort-shuffle]');
   if(shuffle&&screen.contains(shuffle)){
     if(shuffle.disabled||!playable)return;const res=rescueSortGame(g);if(res.changed){g=res.state;selected=null;show();onChange(g);if(g.phase==='clear')onFinish(g);}return;
   }
   const cell=parseCell(e.target);if(!cell)return;
   if(Date.now()<ignoreClickUntil)return;
   choose(cell);
 }
 function down(e){const cell=parseCell(e.target);if(!cell||e.button>0||!playable||g.phase!=='playing')return;
   press={cell,x:e.clientX,y:e.clientY,id:e.pointerId};
 }
 function up(e){if(!press||press.id!==e.pointerId)return;
   const p=press;press=null;
   if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<15)return;
   ignoreClickUntil=Date.now()+360;
   const dest=document.elementFromPoint(e.clientX,e.clientY),to=parseCell(dest);
   if(to){if(!move(p.cell,to)){show('空きマスに移動してね');}}else show('棚の中にドロップしてね');
 }
 function cancel(){press=null;}
 screen.addEventListener('click',click);screen.addEventListener('pointerdown',down);screen.addEventListener('pointerup',up);screen.addEventListener('pointercancel',cancel);
 const timer=setInterval(()=>{
   if(removed||!playable||g.phase==='clear')return;
   g.elapsedMs=Math.max(0,Date.now()-g.startedAt);
   const el=screen.querySelector('[data-sort-time]');if(el)el.textContent=`${String(Math.floor(g.elapsedMs/60000)).padStart(2,'0')}:${String(Math.floor(g.elapsedMs/1000)%60).padStart(2,'0')}`;
 },1000);
 show();
 return {
   get state(){return g;},
   setSync,
   setPlaying(on,start){if(!removed&&on&&!playable){playable=true;g.startedAt=Number(start)||Date.now();g.elapsedMs=Math.max(0,Date.now()-g.startedAt);show();}},
   refresh(remote){if(!removed&&validateSortState(remote)&&Number(remote.seed)===Number(seed)&&remote.seq>g.seq){g={...remote,board:[...remote.board]};selected=null;show();}},
   destroy(){removed=true;clearInterval(timer);screen.removeEventListener('click',click);screen.removeEventListener('pointerdown',down);screen.removeEventListener('pointerup',up);screen.removeEventListener('pointercancel',cancel);}
 };
}
