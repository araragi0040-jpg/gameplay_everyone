import {mountRepairSession} from './repair-session.js';
export function mountRepairSolo(root){
 root.innerHTML=`<section class="repair-solo"><div class="repair-solo-tools"><label>おしごと <select data-repair-solo-mode><option value="quick">1台だけ</option><option value="workshop" selected>3台まとめて</option></select></label><button type="button" data-repair-restart>↻ 最初から</button></div><div class="repair-solo-mount" data-repair-mount></div></section>`;
 let session=null;
 const restart=()=>{session?.destroy();const mode=root.querySelector('[data-repair-solo-mode]').value;
   const mount=root.querySelector('[data-repair-mount]');mount.innerHTML='';session=mountRepairSession(mount,{mode,seed:Math.floor(Math.random()*0x7fffffff),startedAt:Date.now()});};
 const onClick=e=>{if(e.target.closest('[data-repair-restart]'))restart();};
 const onChange=e=>{if(e.target.matches('[data-repair-solo-mode]'))restart();};
 root.addEventListener('click',onClick);root.addEventListener('change',onChange);restart();
 return ()=>{session?.destroy();root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);};
}
