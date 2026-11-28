import { escapeHtml, getParticipants } from '../utils.js';

const choices = [
  { label: '🍖 焼肉', value: 'meat' },
  { label: '🍣 寿司', value: 'sushi' },
  { label: '🍗 唐揚げ', value: 'chicken' },
  { label: '🍕 ピザ', value: 'pizza' }
];
export const voteGame = {
  id: 'vote',
  icon: '🗳️',
  title: 'みんなの投票',
  subtitle: 'スマホから選択、PCでリアルタイム集計',
  info: 'このサンプルは「途中で選び直しOK」の公開集計型です。匿名・非公開投票は今後の実装です。',
  host(room) {
    const players = getParticipants(room);
    const inputs = room.inputs?.[room.meta.round] || {};
    const choicesMap = Object.fromEntries(choices.map(c=>[c.value,0]));
    players.forEach(([uid])=>{const v=inputs[uid]?.choice;if(v in choicesMap) choicesMap[v]++;});
    const votes = Object.values(choicesMap).reduce((a,b)=>a+b,0);
    return `<div class="game-overline">🗳️ LIVE VOTE</div><h2 class="display-title">いま食べたいものは？</h2>
      <p class="muted">各自のスマホで選ぼう！　${votes} / ${players.length} 人が回答</p>
      <div class="vote-results">${choices.map(c=>`<div class="vote-result">
        <div class="vote-result-head"><strong>${escapeHtml(c.label)}</strong><strong>${choicesMap[c.value]}票</strong></div>
        <div class="meter"><span style="width:${votes?Math.round(100*choicesMap[c.value]/votes):0}%"></span></div>
      </div>`).join('')}</div>`;
  },
  async onAction(action, ctx, data) {
    if (action !== 'vote' || !choices.some(c => c.value === data.choice)) return;
    await ctx.store.setInput(ctx.code, ctx.round, {choice: data.choice});
  },
  player(room, uid) {
    const chosen = room.inputs?.[room.meta.round]?.[uid]?.choice;
    return `<div class="game-overline">🗳️ LIVE VOTE</div><h2>いま食べたいものは？</h2>
      <p class="muted">1つ選んでタップ！ 投票は変更できます。</p>
      <div class="vote-options">${choices.map(c=>`<button class="vote-option ${chosen===c.value?'chosen':''}" data-action="vote" data-choice="${c.value}" ${room.meta.phase==='playing'?'':'disabled'}>${c.label}${chosen===c.value?' ✓':''}</button>`).join('')}</div>
      ${chosen?'<div class="notice success">投票済み！ PCの集計が更新されています。</div>':''}`;
  }
};
