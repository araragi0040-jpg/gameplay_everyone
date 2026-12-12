import {SORT_OPTIONS,rankSortPlayers} from './sort-engine.js';
import {htmlEscape,fmtTime,renderSortMini,renderSortPlayerShell} from './sort-ui.js';
export const sortGame={
  id:'shelf_sort',icon:'🧺',title:'おかたづけ大作戦',subtitle:'同じマークを3つ揃えて棚を空っぽに！',
  info:'棚の商品を空きマスへ移し、同じマーク3つで消去。途中で地震や赤ちゃんのいたずらも！先に全部片付けた人が勝ち。',
  lobby(room){const mode=SORT_OPTIONS[room.meta?.sortMode]?room.meta.sortMode:'normal',chaos=room.meta?.sortChaos!==false;
    return `<section class="sort-lobby"><h3>🧺 おかたづけ大作戦</h3><p>同じマークを同じ棚に3つ集めると消えます。空きマスを使って整理し、全部片付けたらクリア！</p><div class="sort-lobby-row"><strong>むずかしさ</strong>${Object.entries(SORT_OPTIONS).map(([id,o])=>`<button class="btn ${mode===id?'primary':'outline'}" data-action="sort-mode" data-mode="${id}">${o.label}（${o.groups}種類）</button>`).join('')}</div><div class="sort-lobby-row"><strong>ハプニング</strong><button class="btn ${chaos?'primary':'outline'}" data-action="sort-chaos" data-value="yes">🌎👶 あり</button><button class="btn ${!chaos?'primary':'outline'}" data-action="sort-chaos" data-value="no">なし</button></div><p class="small">同じ問題を全員で同時スタート！ 一番早く全てを片付けた人が優勝です。PCは全員の棚と進捗を表示します。</p></section>`;
  },
  host(room){return `<section class="sort-host"><div class="sort-host-heading"><div><h2>🧺 おかたづけ大作戦</h2><p>商品を3つ揃えると消える！ハプニングに負けずに片付けよう</p></div><strong>${room.meta?.phase==='results'?'🏆 結果発表':room.meta?.phase==='preparing'?'⏳ 全員の準備待ち':'🏃 片付け競争中'}</strong></div><div class="sort-host-grid" data-sort-host-grid>${renderSortHostCards(room)}</div></section>`;},
  player(room,uid){if(room.meta.phase==='results'){const all=rankSortPlayers(room);return `<section class="sort-spectator"><h2>🏆 おかたづけ結果</h2>${all.map((p,i)=>`<p>${i+1}位 ${htmlEscape(p.name)} — ${p.snap?.phase==='clear'?`CLEAR ${fmtTime(p.snap.elapsedMs)}`:`残り${p.snap?Number(p.snap.total)-Number(p.snap.cleared):'未開始'}個`}</p>`).join('')}</section>`;}if(!(room.meta.sortSeats||[]).includes(uid))return '<div class="sort-spectator">👀 観戦中です。PCでみんなの整理状況を見てね。</div>';return renderSortPlayerShell();}
};
export function renderSortHostCards(room){
 const ranks=rankSortPlayers(room);return ranks.length?ranks.map((p,i)=>{const g=p.snap,ready=g?.phase==='clear';
   return `<article class="sort-host-card ${ready?'sort-host-done':''}"><header><strong>${ready?'🏆 ':''}${htmlEscape(p.name)}</strong><small>${ready?`CLEAR ${fmtTime(g.elapsedMs)}`:`${g?`${g.total-g.cleared}個のこり`:'待機中'}`}</small></header>${renderSortMini(g)}<div class="sort-host-foot"><div class="sort-host-bar"><span style="width:${g?g.cleared/g.total*100:0}%"></span></div><span>${ready?'🎉 ゴール！':g?.lastEvent&&/地震|赤ちゃん/.test(g.lastEvent)?htmlEscape(g.lastEvent):`移動 ${Number(g?.moves||0)}回`}</span></div></article>`;
 }).join(''):'<p>スマホ参加を待っています…</p>';
}
