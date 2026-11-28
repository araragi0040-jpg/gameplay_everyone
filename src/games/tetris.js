import { escapeHtml } from '../utils.js';

const settingsList=[['noVertical','① 上下操作禁止'],['limitedRotate','② 回転は2回まで'],['postMorph','③ 5ブロックに1回変形'],['beginner','初心者ビーム（1回）']];
const seats = room => Array.isArray(room?.meta?.tetrisSeats)?room.meta.tetrisSeats:[];
const safe = v => escapeHtml(v??'');

export const tetrisGame = {
  id:'tetris', icon:'🧱',title:'RETRO BLOCK テトリス',
  subtitle:'スマホ2台で共通盤面を操作（1人でもプレイ可）',
  info:'プレイヤー1・2が同じ盤面で同時操作。3人目以降は観戦できます。',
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
    const slots=seats(room);
    const roster=slots.map((uid,i)=>`<span class="tetris-seat">${i===0?'🟢':'🟠'} P${i+1}: ${safe(room.players?.[uid]?.name||'参加者')}</span>`).join('');
    const st=room.meta?.tetrisStatus||{};
    return `<div class="tetris-host-top">${roster||'参加者がいません'}<span class="tetris-live-status">${Number(st.score||0)}点 / ${Number(st.totalLines||0)}行消去</span></div>
      <iframe id="fouru-tetris-frame" title="RETRO BLOCK 共有盤面" src="./src/games/tetris/retro_block_puzzle_v005_embed.html?fouru=1" loading="eager"></iframe>
      <p class="small">盤面はPC側で処理します。プレイヤーは各自のスマホから操作してください。通信状況によって入力に遅延が生じることがあります。</p>`;
  },
  player(room,uid){
    const slot=seats(room).indexOf(uid);
    const st=room.meta?.tetrisStatus||{};
    const text=`${Number(st.score||0)}点 ／ ${Number(st.totalLines||0)}行消去`;
    if(slot<0)return `<div class="tetris-spectator"><h2>👀 観戦モード</h2><p>今回は先着2人がプレイヤーです。次のゲームから参加できます。</p><p class="tetris-live-status">${text}</p></div>`;
    const cfg=room.meta.tetrisSettings?.[slot]||{};
    const disabled=room.meta.phase!=='playing';
    const control=(a,label,cls='',off=false)=>`<button type="button" class="tetris-control ${cls}" data-tetris-action="${a}" ${disabled||off?'disabled':''}>${label}</button>`;
    return `<div class="tetris-player"><div class="tetris-player-heading"><strong>${slot===0?'🟢':'🟠'} PLAYER ${slot+1}</strong><span class="tetris-live-status">${text}</span></div>
      <div class="tetris-buttons">
        ${control('rotate','⟳ 回転','tetris-rotate')}
        ${control('left','◀ 左','tetris-left')}
        ${control('down','▼ 下','tetris-down',!!cfg.noVertical)}
        ${control('right','右 ▶','tetris-right')}
        ${control('drop','⤓ 一気に落とす','tetris-drop',!!cfg.noVertical)}
        ${control('hold','KEEP','tetris-hold')}
        ${control('beam','⚡ BEAM','tetris-beam',!cfg.beginner)}
      </div>
      <p class="tetris-note">左右・下は長押しで連続操作できます。画面はスクリーンを見ながら操作してください。</p>
    </div>`;
  }
};
