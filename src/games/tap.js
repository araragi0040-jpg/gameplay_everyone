import { escapeHtml, getParticipants } from '../utils.js';

export const tapGame = {
  id: 'tap',
  icon: '⚡',
  title: '連打チャレンジ',
  subtitle: 'スマホのボタンでスコアを競う通信テスト',
  info: 'タップするたび、みんなの画面に数字がリアルタイム反映されます。',
  host(room) {
    const online = getParticipants(room);
    const inputs = room.inputs?.[room.meta.round] || {};
    const ranks = online.map(([uid, p]) => ({ uid, name: p.name, taps: inputs[uid]?.taps || 0 }))
      .sort((a,b)=>b.taps-a.taps);
    const max = Math.max(1,...ranks.map(r=>r.taps));
    return `<div class="game-overline">⚡ TAP CHALLENGE</div>
      <h2 class="display-title">みんなで連打バトル！</h2>
      <p class="muted">スマホの「タップ！」を押すとスコアが更新されます。</p>
      <div class="score-grid">${ranks.length ? ranks.map((p,i)=>`<div class="score-card">
        <div class="score-position">${i===0?'👑 ':''}${i+1}位</div>
        <div class="score-name">${escapeHtml(p.name)}</div>
        <div class="score-number">${p.taps}<small> pt</small></div>
        <div class="meter"><span style="width:${Math.round(100*p.taps/max)}%"></span></div>
      </div>`).join('') : '<div class="empty">参加者を待っています</div>'}</div>`;
  },
  async onAction(action, ctx) {
    if (action !== 'tap') return;
    await ctx.store.incrementInput(ctx.code, ctx.round, 'taps');
  },
  player(room, uid) {
    const value = room.inputs?.[room.meta.round]?.[uid]?.taps || 0;
    return `<div class="game-overline">⚡ TAP CHALLENGE</div><h2>連打チャレンジ</h2>
      <p class="muted">あなたのスコア</p><div class="tap-score">${value}<small> pt</small></div>
      ${room.meta.phase==='playing' ? '<button class="tap-button" data-action="tap">タップ！<span>⚡</span></button>' : '<div class="notice">ラウンド終了！ PCの結果を見てね。</div>'}`;
  }
};
