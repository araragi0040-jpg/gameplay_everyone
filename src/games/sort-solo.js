import {mountSortSession} from './sort-session.js';
import {SORT_OPTIONS} from './sort-engine.js';
export function mountSortSolo(root){
  root.innerHTML=`<div class="sort-solo"><div class="sort-solo-tools"><label>難易度 <select data-sort-solo-mode><option value="easy">やさしい</option><option value="normal" selected>ふつう</option></select></label><label class="sort-solo-chaos"><input type="checkbox" checked data-sort-solo-chaos/> 🌎👶 ハプニング</label><button type="button" data-sort-reset>↻ 再挑戦</button></div><div data-sort-solo-game></div></div>`;
  let session=null;
  function reset(){session?.destroy();const mode=root.querySelector('[data-sort-solo-mode]').value,chaos=root.querySelector('[data-sort-solo-chaos]').checked;
    const gameRoot=root.querySelector('[data-sort-solo-game]');gameRoot.innerHTML='';
    session=mountSortSession(gameRoot,{seed:Math.floor(Math.random()*0xffffffff),mode,chaos,startedAt:Date.now()});
  }
  const onClick=e=>{if(e.target.closest('[data-sort-reset]'))reset();};
  const onChange=e=>{if(e.target.matches('[data-sort-solo-mode],[data-sort-solo-chaos]'))reset();};
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);
  reset();return ()=>{session?.destroy();root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);};
}
