import {escapeHtml,getParticipants} from '../utils.js';
import {describeMatch} from './eraser-engine.js?v=00110';
export const eraserGame={
  id:'eraser_flick',icon:'🧽',title:'消しゴム飛ばし',subtitle:'ひっぱって飛ばす！2〜4人対戦',
  info:'消しゴムを逆方向に引いて離すだけ。ぶつけて机から落とし、最後まで残った人が勝ち！',
  lobby(room){
    const selected=Math.max(2,Math.min(4,Number(room.meta.eraserCount)||2));
    const participants=getParticipants(room);
    return `<div class="eraser-lobby"><h3>🧽 消しゴム飛ばし</h3>
      <p>自分の消しゴムを引っ張って離すと、指で引いた方向と<strong>逆方向</strong>に飛びます。<strong>100%は自分も落ちるほど強力！</strong>発射方向・強さには少しランダムなブレがあります。最後の1人になるまで対戦！</p>
      <div class="eraser-select"><strong>対戦人数</strong>${[2,3,4].map(n=>`<button class="btn ${n===selected?'primary':'outline'}" data-action="eraser-count" data-count="${n}">${n}人</button>`).join('')}</div>
      <p class="small">現在${participants.length}人参加中。先着${selected}人が出場します。スマホ側は1画面固定です。</p>
      <div class="eraser-lobby-hint">📱 指で引く → 🎯 矢印で狙う → 👆 離して発射 → 💥 相手を落とす</div>
      </div>`;
  },
  host(room){
    const m=room.meta,snap=room.eraserSnapshots?.[m.round],uids=m.eraserSeats||[];
    const ready=room.eraserReady?.[m.round]||{};
    if(m.phase==='results'){
      return `<section class="eraser-results"><div class="eraser-trophy">🏆</div><h2>ゲーム終了！</h2><div class="eraser-winner">${escapeHtml(snap?.phase==='over'?describeMatch(snap,room.players):'ホストが対戦を終了しました')}</div>
      <p>ショット回数：${Number(snap?.shots||0)} 回</p><div class="eraser-results-roster">${uids.map((id,i)=>`<span>${['🩵','🧡','💜','💚'][i]} ${escapeHtml(room.players?.[id]?.name||`P${i+1}`)}${snap?.winnerUid===id?' 👑':''}</span>`).join('')}</div></section>`;
    }
    return `<section class="eraser-host" data-eraser-host="1"><div class="eraser-host-top">
       <div class="eraser-turn eraser-host-label" role="status">${m.phase==='preparing'?'同期準備中…':escapeHtml(describeMatch(snap,room.players))}</div>
       <div class="eraser-round-count">${m.phase==='preparing'?'準備中 '+uids.filter(id=>ready[id]&&room.players?.[id]?.online).length+'/'+uids.length:'ショット '+Number(snap?.shots||0)+' 回'}</div></div>
       <div class="eraser-main-layout"><canvas data-eraser-canvas="host" class="eraser-canvas eraser-canvas-host" width="720" height="920" aria-label="全員の消しゴム盤面"></canvas>
       <div class="eraser-side"><h3>参加者</h3><div class="eraser-roster">${uids.map((uid,i)=>`<div class="eraser-seat" data-eraser-seat="${i}"><span class="eraser-seat-icon">${['🩵','🧡','💜','💚'][i]}</span><strong>${escapeHtml(room.players?.[uid]?.name||'参加者')}</strong><small>${ready[uid]?'準備OK':'準備中'}</small></div>`).join('')}</div>
       <p class="eraser-guide">動きが止まると次の人の番です。落ちた消しゴムは復活しません。</p><button class="btn outline eraser-skip" data-action="eraser-skip">⏭ この手番をスキップ</button></div></div></section>`;
  },
  player(room,uid){
    const m=room.meta,snap=room.eraserSnapshots?.[m.round],seat=m.eraserSeats?.indexOf(uid)??-1;
    if(m.phase==='results')return `<section class="eraser-phone-results"><h2>🏁 対戦終了</h2><h3>${escapeHtml(snap?.phase==='over'?describeMatch(snap,room.players):'ゲーム終了')}</h3><p>次のゲームをお待ちください。</p></section>`;
    if(seat<0)return `<div class="eraser-spectator"><h2>👀 観戦中</h2><p>このゲームは出場者${m.eraserSeats?.length||0}人で進行中です。PC画面をご覧ください。</p></div>`;
    return `<div class="eraser-player" data-eraser-player="1"><div class="eraser-player-top"><b>${['🩵','🧡','💜','💚'][seat]} PLAYER ${seat+1}</b><span class="eraser-phone-status" role="status">${m.phase==='preparing'?'同期準備中':escapeHtml(describeMatch(snap,room.players))}</span></div>
      <div class="eraser-canvas-wrap"><canvas data-eraser-canvas="player" class="eraser-canvas eraser-canvas-player" width="720" height="920" aria-label="消しゴム飛ばしの操作盤面"></canvas></div>
      <div class="eraser-player-bottom"><div class="eraser-power-label">引っぱりパワー <strong data-eraser-power="1">0%</strong></div><div class="eraser-power"><span data-eraser-power-fill="1"></span></div>
       <div class="eraser-hint">100%は飛びすぎ注意！ 発射時に強さ・方向が少しブレます。</div>
       <p class="eraser-error" hidden role="alert"></p></div></div>`;
  }
};
