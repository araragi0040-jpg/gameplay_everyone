import {SORT_ITEMS,SORT_OPTIONS,validateSortState} from './sort-engine.js';
const iconMap=Object.fromEntries(SORT_ITEMS.map(item=>[item.id,item]));
export const htmlEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmtTime=ms=>{const s=Math.floor(Math.max(0,Number(ms)||0)/1000);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
function symbol(c){return c==='-'?'':`<span class="sort-symbol" aria-hidden="true">${iconMap[c]?.emoji||'🎁'}</span>`;}
export function renderSortShelves(game,{interactive=true,selected=null,mini=false}={}){
  const board=game?.board||[];
  return `<div class="sort-shelves ${mini?'sort-mini':''} ${game?.mode==='easy'?'sort-easy':''}" role="group" aria-label="収納棚">${board.map((row,s)=>`<div class="sort-shelf ${s===game.lastCleared?'sort-cleared':''}" data-sort-shelf="${s}" aria-label="棚 ${s+1}"><div class="sort-shelf-items">${[...row].map((c,p)=>`<${interactive?'button':'span'} ${interactive?'type="button"':''} class="sort-slot ${c==='-'?'sort-empty':'sort-full'} ${selected&&selected[0]===s&&selected[1]===p?'sort-selected':''}" ${interactive?`data-sort-cell="${s},${p}" aria-label="${htmlEscape(iconMap[c]?.name||'空きマス')} 棚${s+1}の${p+1}番目"`:''}>${symbol(c)}</${interactive?'button':'span'}>`).join('')}</div><div class="sort-plank"></div></div>`).join('')}</div>`;
}
export function renderSortPlayerShell(){return `<section class="sort-player" data-sort-player="1" aria-label="おかたづけパズル"><div class="sort-game-top"><div><b>🧺 おかたづけ大作戦</b><small data-sort-level>ふつう</small></div><div class="sort-counter"><strong data-sort-remaining>27</strong><span>のこり</span></div><div class="sort-timer" data-sort-time>00:00</div></div><div class="sort-progress-track"><span data-sort-progress></span></div><div class="sort-board" data-sort-board aria-label="タップして3つ揃えよう"></div><div class="sort-toast" data-sort-toast role="status">同じマークを同じ棚に3つ集めよう！</div><div class="sort-actions"><span data-sort-tip>商品をタップ → 空きマスをタップ</span><button type="button" class="sort-shuffle" data-sort-shuffle>🧹 整理し直す ×2</button></div><p class="sort-net" data-sort-net role="status"></p></section>`;}
export function updateSortPlayer(root,game,selected=null,{message='',sync=''}={}){
  if(!root||!game||!validateSortState(game))return;
  const board=root.querySelector('[data-sort-board]');if(board)board.innerHTML=renderSortShelves(game,{selected});
  const opt=SORT_OPTIONS[game.mode];root.querySelector('[data-sort-level]').textContent=opt.label+(game.chaos?' / ハプニングあり':' / のんびり');
  root.querySelector('[data-sort-remaining]').textContent=game.total-game.cleared;
  root.querySelector('[data-sort-progress]').style.width=(game.cleared/game.total*100)+'%';
  root.querySelector('[data-sort-time]').textContent=fmtTime(game.elapsedMs);
  const toast=root.querySelector('[data-sort-toast]');toast.textContent=message||game.lastEvent||'同じマークを同じ棚に3つ集めよう！';toast.classList.toggle('sort-happening',/地震|赤ちゃん/.test(message||game.lastEvent));
  root.classList.toggle('sort-shaking',/地震/.test(message||game.lastEvent));
  root.classList.toggle('sort-baby',/赤ちゃん/.test(message||game.lastEvent));
  const shuffle=root.querySelector('[data-sort-shuffle]');shuffle.disabled=game.rescues<=0||game.phase==='clear';shuffle.textContent=`🧹 整理し直す ×${game.rescues}`;
  const tip=root.querySelector('[data-sort-tip]');tip.textContent=game.phase==='clear'?`🎉 ${fmtTime(game.elapsedMs)} / ${game.moves}手でクリア！`:
   selected?'空いているマスをタップ！ 同じ商品を3つ揃えよう':'商品をタップ → 空きマスをタップ';
  root.querySelector('[data-sort-net]').textContent=sync;
  root.classList.toggle('sort-finished',game.phase==='clear');
}
export function renderSortMini(game){if(!game||!validateSortState(game))return `<div class="sort-mini-placeholder">📦<small>準備中…</small></div>`;return renderSortShelves(game,{interactive:false,mini:true});}
