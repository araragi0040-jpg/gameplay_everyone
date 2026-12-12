import {makeRepairGame,validateRepairState,advanceRepair} from './repair-engine.js';
import {repairShell,updateRepairUI} from './repair-ui.js';
/** Shared physical phone UI: solo and realtime play mount the same exact renderer. */
export function mountRepairSession(root,{mode='workshop',seed=Date.now(),startedAt=Date.now(),restored=null,playing=true,onChange=()=>{},onFinish=()=>{}}={}){
 if(!root)throw Error('修理工房を表示できません。');
 if(!root.matches('.repair-player'))root.innerHTML=repairShell();
 const view=root.matches('.repair-player')?root:root.querySelector('.repair-player');
 let g=validateRepairState(restored)&&Number(restored.seed)===Number(seed)&&restored.mode===mode?structuredClone(restored):makeRepairGame({mode,seed,startedAt});
 let playable=!!playing,disposed=false,selectedWire=null,gesture=null,ignoreClickUntil=0,lastHint='',sync='',sound=false,audio=null;
 if(playable)g.startedAt=Number(startedAt)||g.startedAt;
 function render(hint=''){
   if(disposed)return;
   if(g.phase==='playing')g.elapsedMs=playable?Math.max(0,Date.now()-g.startedAt):0;
   updateRepairUI(view,g,{hint:!playable?'⏳ 全員の準備完了を待っています…':hint,sync,sound,selected:selectedWire});
   view.classList.toggle('repair-waiting',!playable);
   view.querySelectorAll('[data-repair-pin]').forEach(el=>el.classList.toggle('repair-pin-picked',el.dataset.side==='left'&&Number(el.dataset.repairPin)===selectedWire));
 }
 function beep(kind){if(!sound)return;try{
   const Context=window.AudioContext||window.webkitAudioContext;if(!Context)return;
   audio ||= new Context();if(audio.state==='suspended')void audio.resume();const osc=audio.createOscillator(),gain=audio.createGain();
   osc.type='sine';osc.frequency.setValueAtTime(kind==='bad'?210:kind==='done'?750:460,audio.currentTime);
   osc.frequency.exponentialRampToValueAtTime(kind==='done'?1050:kind==='bad'?140:660,audio.currentTime+.1);
   gain.gain.setValueAtTime(.0001,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.05,audio.currentTime+.02);
   gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.15);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.16);
 }catch{}}
 function act(type,payload,renderNow=true,publish=true){
   if(!playable||g.phase==='clear')return false;
   const result=advanceRepair(g,type,payload);
   if(!result.changed)return false;
   g=result.state;if(type==='wire')selectedWire=null;
   if(renderNow)render();
   beep(result.success===false?'bad':result.stageChanged?'done':'ok');
   if(publish)onChange(g);if(result.finished)onFinish(g);
   return true;
 }
 function eventPin(node){return node?.closest?.('[data-repair-pin]');}
 function eventDirt(node){return node?.closest?.('[data-repair-dirt]');}
 function connect(pin){
   if(!pin||!playable||g.stage!=='fix')return;
   const color=Number(pin.dataset.repairPin);
   if(pin.dataset.side==='left')selectedWire=selectedWire===color?null:color;
   else if(selectedWire!==null){act('wire',{from:selectedWire,to:color});return;}
   else{lastHint='まず左の丸を選んでね';}
   render(lastHint);
 }
 function click(e){
   const el=e.target;
   if(el.closest('[data-repair-sound]')){sound=!sound;render();return;}
   if(!playable||g.phase==='clear'||Date.now()<ignoreClickUntil)return;
   const screw=el.closest('[data-repair-screw]');if(screw){act(g.stage==='open'?'screw':'close',Number(screw.dataset.repairScrew));return;}
   const power=el.closest('[data-repair-power]');if(power){act('test');return;}
   const grime=eventDirt(el);if(grime){act('scrub',Number(grime.dataset.repairDirt));return;}
   const pin=eventPin(el);if(pin){connect(pin);return;}
 }
 function down(e){
   ignoreClickUntil=0; // each fresh gesture cancels suppression of the prior synthetic click
   if(!playable||g.phase==='clear'||(e.pointerType==='mouse'&&e.button!==0))return;
   const dirty=eventDirt(e.target),pin=eventPin(e.target);
   if(dirty&&g.stage==='clean'){
     gesture={type:'scrub',id:e.pointerId,lastX:e.clientX,lastY:e.clientY,lastAt:0,changed:false};
     gesture.changed=act('scrub',Number(dirty.dataset.repairDirt),false,false);
     try{e.target.setPointerCapture(e.pointerId);}catch{}
     e.preventDefault();return;
   }
   if(pin&&pin.dataset.side==='left'&&g.stage==='fix'){
     gesture={type:'wire',id:e.pointerId,from:Number(pin.dataset.repairPin),x:e.clientX,y:e.clientY};
     try{e.target.setPointerCapture(e.pointerId);}catch{}
   }
 }
 function move(e){
   if(!gesture||gesture.id!==e.pointerId||gesture.type!=='scrub'||g.stage!=='clean')return;
   const now=Date.now();if(Math.hypot(e.clientX-gesture.lastX,e.clientY-gesture.lastY)<14||now-gesture.lastAt<35)return;
   gesture.lastAt=now;gesture.lastX=e.clientX;gesture.lastY=e.clientY;
   const element=document.elementFromPoint(e.clientX,e.clientY),dirt=eventDirt(element);
   if(dirt){gesture.changed=act('scrub',Number(dirt.dataset.repairDirt),false,false)||gesture.changed;
     const current=view.querySelector(`[data-repair-dirt="${dirt.dataset.repairDirt}"]`);
     if(current)current.style.opacity=Math.max(.04,1-(g.dirt[Number(dirt.dataset.repairDirt)]||0)*.3).toString();
   }
 }
 function up(e){
   if(!gesture||gesture.id!==e.pointerId)return;
   const a=gesture;gesture=null;ignoreClickUntil=Date.now()+400;
   if(a.type==='scrub'){if(a.changed){render();onChange(g);}return;}
   const target=document.elementFromPoint(e.clientX,e.clientY),pin=eventPin(target);
   const moved=Math.hypot(e.clientX-a.x,e.clientY-a.y)>13;
   if(moved&&pin&&pin.dataset.side==='right'){act('wire',{from:a.from,to:Number(pin.dataset.repairPin)});return;}
   if(!moved){selectedWire=selectedWire===a.from?null:a.from;render();}
 }
 function cancel(e){if(gesture?.id===e.pointerId){const had=gesture.changed;gesture=null;ignoreClickUntil=Date.now()+350;if(had){render();onChange(g);}}}
 view.addEventListener('click',click);view.addEventListener('pointerdown',down);view.addEventListener('pointermove',move);
 view.addEventListener('pointerup',up);view.addEventListener('pointercancel',cancel);
 const ticker=setInterval(()=>{if(disposed||g.phase==='clear'||!playable)return;
   const el=view.querySelector('[data-repair-time]');if(el)el.textContent=(()=>{const n=Math.floor((Date.now()-g.startedAt)/1000);return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;})();
 },1000);
 render();
 return {get state(){return g;},setSync(s){sync=String(s||'');const el=view.querySelector('[data-repair-net]');if(el)el.textContent=sync;},
   setPlaying(on,start){if(!disposed&&on&&!playable){playable=true;g.startedAt=Number(start)||Date.now();render();}},
   refresh(remote){if(!disposed&&validateRepairState(remote)&&Number(remote.seed)===Number(seed)&&remote.seq>g.seq){g=structuredClone(remote);selectedWire=null;render();}},
   destroy(){disposed=true;clearInterval(ticker);view.removeEventListener('click',click);view.removeEventListener('pointerdown',down);view.removeEventListener('pointermove',move);view.removeEventListener('pointerup',up);view.removeEventListener('pointercancel',cancel);if(audio)void audio.close().catch(()=>{});}
 };
}
