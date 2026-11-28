import { escapeHtml } from '../utils.js';

const settingsList=[['noVertical','① 上下操作禁止'],['limitedRotate','② 回転は2回まで'],['postMorph','③ 5ブロックに1回変形'],['beginner','初心者ビーム（1回）']];
const seats = room => Array.isArray(room?.meta?.tetrisSeats)?room.meta.tetrisSeats:[];
const safe = v => escapeHtml(v??'');

export const tetrisGame = {
  id:'tetris', icon:'🧱',title:'RETRO BLOCK テトリス',
  subtitle:'スマホに元のゲーム画面／PCには共有盤面',
  info:'スマホで自分の盤面を見ながら操作。PCは2人の共有盤面を大きく映します。',
  lobby(room){
    const meta=room.meta;
    const mode=meta.tetrisRuleMode==='endless'?'endless':'score';
    const configs=meta.tetrisSettings||{};
    const btn=(m,t)=>`<button type="button" class="btn ${mode===m?'primary':'outline'}" data-action="tetris-mode" data-mode="${m}">${t}</button>`;
    const pane=idx=>{
      const cfg=configs[idx]||{};
      return `<div class="tetris-config-col"><strong>PLAYER ${idx+1}</strong>${settingsList.map(([key,label])=>`<label class="tetris-config-line"><input type="checkbox" data-tetris-setting="${key}" data-player="${idx}" ${cfg[key]?'checked':''}/>${label}</label>`).join('')}</div>`;
    };
    return `<div class="tetris-config"><h3>🕹 テトリスのルール</h3>
      <p class="muted">設定してから「このゲームを開始」を押してください。人数は開始時に自動判定します。</p>
      <div class="tetris-config-modes">${btn('score','5ステージ制')}${btn('endless','エンドレス')}</div>
      <div class="tetris-config-grid">${pane(0)}${pane(1)}</div>
      <p class="small">プレイヤー枠は参加順で決まり、ゲーム開始時に固定されます。途中参加者は次のラウンドから参加できます。</p>
    </div>`;
  },
  host(room){
    if(room.meta.phase==='results'){
      const st=room.live?.[room.meta.round]||room.meta.tetrisStatus||{};
      return `<div class="tetris-results"><h2>🏁 テトリス終了</h2><p>スコア <strong>${Number(st.score||0).toLocaleString('ja-JP')}</strong> 点</p><p>消去ライン ${Number(st.totalLines||0)} 行</p><p class="small">「もう1回」で再戦、「ゲーム一覧」で次のゲームを選べます。</p></div>`;
    }
    const slots=seats(room);
    const roster=slots.map((uid,i)=>`<span class="tetris-seat">${i===0?'🟢':'🟠'} P${i+1}: ${safe(room.players?.[uid]?.name||'参加者')}</span>`).join('');
    const st=room.meta?.tetrisStatus||{};
    return `<div class="tetris-host-top">${roster||'参加者がいません'}<span class="tetris-live-status">${Number(st.score||0)}点 / ${Number(st.totalLines||0)}行消去</span></div>
      <div class="tetris-sync-status is-waiting" role="status">PCとスマホの同期準備中…</div>
      <iframe id="fouru-tetris-frame" title="RETRO BLOCK 共有盤面" src="./src/games/tetris/retro_block_puzzle_v005_embed.html?fouru=1" loading="eager"></iframe>
      <p class="small">PCが正しい盤面を計算し、全スマホにも同じ盤面を反映します。プレイヤーは各自のスマホ画面で盤面を見ながら操作できます。</p>`;
  },
  player(room,uid){
    if(room.meta.phase==='results'){
      const st=room.live?.[room.meta.round]||room.meta.tetrisStatus||{};
      return `<div class="tetris-results"><h2>🏁 おつかれさまでした！</h2><p>チーム得点 <strong>${Number(st.score||0).toLocaleString('ja-JP')}</strong> 点</p><p>消去ライン ${Number(st.totalLines||0)} 行</p><p class="muted">次のゲームをお待ちください。</p></div>`;
    }
    const slot=seats(room).indexOf(uid);
    const st=room.meta?.tetrisStatus||{};
    const text=`${Number(st.score||0)}点 ／ ${Number(st.totalLines||0)}行消去`;
    if(slot<0)return `<div class="tetris-spectator"><h2>👀 観戦モード</h2><p>今回は先着2人がプレイヤーです。次のゲームから参加できます。</p><p class="tetris-live-status">${text}</p></div>`;
    return `<div class="tetris-mobile-game">
      <div class="tetris-mobile-info"><strong>${slot===0?'🟢':'🟠'} PLAYER ${slot+1}：${safe(room.players?.[uid]?.name||'プレイヤー')}</strong><span class="tetris-sync-status" role="status">同期準備中…</span></div>
      <div class="tetris-error" role="alert" hidden></div>
      <iframe class="fouru-tetris-mirror" id="fouru-tetris-mobile-frame" title="スマホ版 RETRO BLOCK" loading="eager"
        src="./src/games/tetris/retro_block_puzzle_v005_embed.html?fouru=mirror&seat=${slot}"></iframe>
      <p class="tetris-note">自分のスマホに元のゲーム画面を表示しています。盤面はPCと同期します。操作に少し遅延が出る場合があります。</p>
    </div>`;
  }
};
