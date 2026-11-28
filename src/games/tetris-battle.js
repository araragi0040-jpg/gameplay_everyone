import {escapeHtml,getParticipants} from '../utils.js';

export const BATTLE_FORMATS={
  duel:{label:'1対1',min:2,max:2,teams:false},
  free:{label:'個人戦（2〜4人）',min:2,max:4,teams:false},
  team22:{label:'2対2',min:4,max:4,teams:true},
  team21:{label:'2対1',min:3,max:3,teams:true}
};
export function battleGroup(mode,index){
  return mode==='team22'||mode==='team21'?(index<2?'A':'B'):String(index+1);
}
export function battleSeats(room){return Array.isArray(room?.meta?.battleSeats)?room.meta.battleSeats:[];}
export function battleFrameMap(room){return room?.battleFrames?.[room?.meta?.round]||{};}
function formatPoints(n){return Number(n||0).toLocaleString('ja-JP');}
function battleStatus(snapshot){
  if(!snapshot)return '同期待ち';
  return ({syncing:'準備中',playing:'プレイ中',beaming:'ビーム中',cleared:'ステージ移行',allclear:'全ステージクリア',over:'ゲームオーバー'}[snapshot.mode])||'待機中';
}
function score(snapshot,rule){return rule==='endless'?Number(snapshot?.survivalMs||0):Number(snapshot?.totalScore||snapshot?.score||0);}
export function battleRanking(room){
  const seats=battleSeats(room), frames=battleFrameMap(room), rule=room.meta.battleRuleMode||'score',mode=room.meta.battleFormat||'duel';
  const entries=seats.map((uid,i)=>({uid,seat:i,name:room.players?.[uid]?.name||`P${i+1}`,team:battleGroup(mode,i),snapshot:frames[uid],score:score(frames[uid],rule)}));
  const grouped=new Map();
  for(const item of entries){if(!grouped.has(item.team))grouped.set(item.team,[]);grouped.get(item.team).push(item);}
  const rankings=[...grouped].map(([team,people])=>({team,people,average:people.reduce((s,p)=>s+p.score,0)/people.length}));
  rankings.sort((a,b)=>b.average-a.average);
  return {entries,rankings,rule,mode};
}
const labelScore=(n,rule)=>rule==='endless'?`${(n/1000).toFixed(1)} 秒`:`${formatPoints(n)} 点`;
export const tetrisBattleGame={
  id:'tetris_battle',icon:'🏆',title:'テトリス対戦',subtitle:'1対1・最大4人個人戦・2対2・2対1',
  info:'各スマホで独立した盤面を操作。PCには全員のプレイ状況を集約表示します。',
  lobby(room){
    const format=BATTLE_FORMATS[room.meta.battleFormat]?room.meta.battleFormat:'duel';
    const rule=room.meta.battleRuleMode==='endless'?'endless':'score';
    const people=getParticipants(room).slice(0,4);
    const selected=BATTLE_FORMATS[format];
    const settings=room.meta.battleSettings||{};
    return `<div class="tetris-config battle-config">
      <h3>🏆 対戦形式を選ぶ</h3>
      <div class="battle-format-grid">${Object.entries(BATTLE_FORMATS).map(([id,v])=>`<button class="btn ${format===id?'primary':'outline'}" data-action="battle-format" data-format="${id}">${escapeHtml(v.label)}</button>`).join('')}</div>
      <div class="tetris-config-modes"><button class="btn ${rule==='score'?'primary':'outline'}" data-action="battle-rule" data-rule="score">5ステージ・スコア戦</button><button class="btn ${rule==='endless'?'primary':'outline'}" data-action="battle-rule" data-rule="endless">エンドレス・生存時間戦</button></div>
      <p class="small">参加人数：${people.length}人 ／ この形式は${selected.min===selected.max?selected.min+'人':selected.min+'〜'+selected.max+'人'}必要。参加順の先着${selected.max}名を使用します。</p>
      <div class="battle-lobby-seats">${Array.from({length:selected.max},(_,i)=>`<div class="battle-lobby-seat"><b>${selected.teams?'チーム'+battleGroup(format,i):'P'+(i+1)}</b> ${escapeHtml(people[i]?.[1]?.name||'参加待ち')}</div>`).join('')}</div>
      <p class="small">2対1は2人側と1人側の<strong>平均スコア／平均生存時間</strong>を比較し、人数差を調整します。相手への妨害は初期版ではありません。</p>
      <details><summary>プレイヤー別のハンデ・初心者設定</summary><div class="battle-settings-grid">${Array.from({length:selected.max},(_,i)=>`<div class="tetris-config-col"><strong>P${i+1}</strong>${[['noVertical','上下操作禁止'],['limitedRotate','回転は2回まで'],['postMorph','5回に1回変形'],['beginner','ビーム1回']].map(([key,label])=>`<label class="tetris-config-line"><input type="checkbox" data-battle-setting="${key}" data-seat="${i}" ${(settings[i]?.[key]?'checked':'')}/>${escapeHtml(label)}</label>`).join('')}</div>`).join('')}</div></details>
    </div>`;
  },
  host(room){
    const seats=battleSeats(room),phase=room.meta.phase, frames=battleFrameMap(room);
    const {rankings,rule,mode}=battleRanking(room);
    if(phase==='results'){
      const equal=rankings.length>1&&rankings[0].average===rankings[1].average;
      const winner=equal?'引き分け':rankings[0]?(mode.startsWith('team')?'チーム '+rankings[0].team:rankings[0].people[0].name):'結果なし';
      return `<div class="battle-results"><h2>🏁 対戦結果</h2><h3>${escapeHtml(winner)}</h3><div class="battle-rankings">${rankings.map((r,i)=>`<div class="battle-ranking"><b>${i+1}位　${mode.startsWith('team')?'チーム '+r.team:escapeHtml(r.people[0].name)}</b><strong>${labelScore(r.average,rule)}</strong><small>${escapeHtml(r.people.map(p=>p.name).join('・'))}</small></div>`).join('')}</div><p class="small">${mode==='team21'?'2対1はチーム内の平均値で比較しています。':''}「もう1回」で再戦できます。</p></div>`;
    }
    return `<div class="battle-host-view">
      <div class="battle-sync-status" role="status">スマホの同期を確認しています…</div>
      <div class="battle-board-grid count-${seats.length}">${seats.map((uid,i)=>{
        const frame=frames[uid];const team=battleGroup(mode,i);
        return `<div class="battle-board-card" data-battle-card="${escapeHtml(uid)}"><div class="battle-card-header"><span class="battle-team team-${team}">${mode.startsWith('team')?'TEAM '+team:'P'+(i+1)}</span><strong>${escapeHtml(room.players?.[uid]?.name||'プレイヤー')}</strong><small data-battle-status="${escapeHtml(uid)}">${battleStatus(frame)}</small></div>
          <canvas class="battle-canvas" data-battle-board="${escapeHtml(uid)}" width="200" height="400" aria-label="${escapeHtml(room.players?.[uid]?.name)}の盤面"></canvas>
          <div class="battle-card-footer"><strong data-battle-score="${escapeHtml(uid)}">${labelScore(score(frame,rule),rule)}</strong><small data-battle-stage="${escapeHtml(uid)}">${frame?'ステージ '+frame.stage:'準備中'}</small></div></div>`;
      }).join('')}</div>
      <div class="battle-team-summary">${rankings.map(r=>`<div class="battle-team-row"><b>${mode.startsWith('team')?'TEAM '+r.team:escapeHtml(r.people[0]?.name||'')}</b><span>${labelScore(r.average,rule)}</span></div>`).join('')}</div>
      <p class="small">各スマホで自分の盤面を操作します。PC画面には約0.4秒間隔で盤面が反映されます。</p>
    </div>`;
  },
  player(room,uid){
    if(room.meta.phase==='results'){
      const {rankings,rule}=battleRanking(room),me=rankings.find(r=>r.people.some(p=>p.uid===uid));
      return `<div class="battle-phone-results"><h2>🏁 結果発表</h2><h3>${me?'あなたの記録：'+labelScore(me.people.find(p=>p.uid===uid)?.score,rule):'観戦おつかれさまでした！'}</h3><p>次のゲームをお待ちください。</p></div>`;
    }
    const slot=battleSeats(room).indexOf(uid),mode=room.meta.battleFormat||'duel';
    if(slot<0)return '<div class="tetris-spectator"><h2>👀 観戦モード</h2><p>今回の出場枠は埋まっています。PCのスクリーンで観戦できます。</p></div>';
    return `<div class="battle-phone-view"><div class="battle-phone-bar"><b>🏆 P${slot+1} ${mode.startsWith('team')?'TEAM '+battleGroup(mode,slot):''}</b><span class="battle-phone-sync">同期準備中…</span></div><div class="battle-phone-error" hidden></div>
     <iframe id="fouru-battle-player-frame" title="自分のテトリス盤面" src="./src/games/tetris/retro_block_puzzle_v005_battle.html?fouru=battle&rev=0016" loading="eager"></iframe></div>`;
  }
};
