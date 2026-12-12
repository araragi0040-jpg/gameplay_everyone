import {REPAIR_MODES,rankRepairPlayers,repairProgress} from './repair-engine.js';
import {repairShell,repairHostCards,repairLeaderboard,repairTime} from './repair-ui.js';
export const repairGame={
 id:'cozy_repair',icon:'🛠️',title:'ちいさな修理工房',subtitle:'こすって磨いて、分解・修理！',
 info:'時計・ゲーム機・トースターを分解、おそうじ、配線修理、組み立て！スマホ1台でもみんなでも遊べる、癒やしの修理ゲーム。',
 lobby(room){const mode=room.meta?.repairMode==='quick'?'quick':'workshop';return `<div class="repair-lobby"><h3>🛠️ ちいさな修理工房</h3><p>ネジを外す → スワイプで磨く → 色の配線をつなぐ → 組み立て → 動作確認。全工程が終わったら修理完了！</p><div class="repair-lobby-select"><b>修理する数</b>${Object.entries(REPAIR_MODES).map(([id,o])=>`<button class="btn ${mode===id?'primary':'outline'}" data-action="repair-mode" data-mode="${id}">${o.name}</button>`).join('')}</div><p class="small">PCは進行を見るだけ。最大8人が自分のスマホで同時に修理を競います。難しい操作はありません。</p></div>`;},
 host(room){return `<section class="repair-host"><div class="repair-host-intro"><div><h2>🛠️ ちいさな修理工房</h2><p>ぴかぴかに直せるのはだれ？</p></div><strong>${room.meta.phase==='preparing'?'⏳ 全員の準備待ち':room.meta.phase==='results'?'🏆 結果発表':'🔧 みんなで修理中'}</strong></div>${room.meta.phase==='results'?`<div class="repair-ranks">${repairLeaderboard(room)}</div>`:''}<div class="repair-host-grid" data-repair-host-grid>${repairHostCards(room)}</div></section>`;},
 player(room,uid){if(room.meta.phase==='results')return `<section class="repair-player-results"><h2>🏆 修理コンテスト結果</h2>${repairLeaderboard(room)}</section>`;
  if(!(room.meta.repairSeats||[]).includes(uid))return '<div class="repair-player-results">👀 観戦中です。メイン画面で修理のようすを見てね。</div>';
  return repairShell();}
};
