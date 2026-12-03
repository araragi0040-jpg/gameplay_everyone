/**
 * 4U GAMES Blackjack module v001
 * - Shared 6-deck shoe; reshuffle before a round when remaining cards fall below the cut line.
 * - Host is authoritative for shoe/dealer hole card and all chip/hand state.
 * - Player devices only write ready/bet/action requests.
 */
import {
  BLACKJACK_BETS,BLACKJACK_CUT_REMAINING,BLACKJACK_DECKS,BLACKJACK_MIN_BET,
  BLACKJACK_START_CHIPS,BLACKJACK_TOTAL_ROUNDS,canSplitCards,createShoe,handValue,
  isNaturalBlackjack,parseCard,resolveHand,roundKey
} from './blackjack-data.js';

const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=v=>JSON.parse(JSON.stringify(v));
let hostBusy=false;
const inFlightDeals=new Set();
let hostRuntimeError='';
let lastSyncErrorAt=0;
const DEAL_RETRY_WAIT_MS=2500;
const RESULT_REVEAL_MS=7000;
const DISCONNECT_AUTOSTAND_MS=12000;
export const BLACKJACK_ALL_IN_SENTINEL=-1;
export const BLACKJACK_ALL_IN_LOSS_CHIPS=-100000000;
export const BLACKJACK_ROUNDS_MIN=1;
export const BLACKJACK_ROUNDS_MAX=30;
export function blackjackRounds(value){
  const n=Number(value);
  return Number.isInteger(n)&&n>=BLACKJACK_ROUNDS_MIN&&n<=BLACKJACK_ROUNDS_MAX?n:BLACKJACK_TOTAL_ROUNDS;
}
// In debt, "all in" has no positive balance to stake, so it uses the
// minimum wager. A losing ALL-IN still applies the special -100M balance.
function wagerForBet(chips,raw){
  return Number(raw)===BLACKJACK_ALL_IN_SENTINEL
    ? Math.max(BLACKJACK_MIN_BET,Math.floor(Math.max(0,Number(chips)||0)))
    : Number(raw);
}
// Mobile-safe 5-tap secret command. iOS Safari does not always bubble `click`
// from non-interactive elements, so count pointer/touch *ends* instead.
// Keep `click` as a mouse/older-browser fallback and de-duplicate synthesized
// clicks and touch/pointer events belonging to the same physical tap.
export function createBlackjackSecretTapHandler(){
  let token='',taps=0,pending=false,gesture=null,lastPhysical=null;
  const MAX_MOVE=22;
  const MAX_TAP_MS=900;
  function allowed(target){
    return Boolean(target?.closest?.('.bj-bet-tap-zone')) &&
      !target.closest('button,a,input,select,textarea,label,[role="button"],[contenteditable]');
  }
  function point(event){
    const t=event?.changedTouches?.[0]||event?.touches?.[0]||event;
    const x=Number(t?.clientX),y=Number(t?.clientY);
    return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;
  }
  function moved(a,b,threshold=MAX_MOVE){
    return Boolean(a&&b&&Math.hypot(a.x-b.x,a.y-b.y)>threshold);
  }
  return async(event,room,uid,submit)=>{
    const type=event?.type||'click';
    const now=Date.now();
    const pos=point(event);
    if(type==='pointerdown'||type==='touchstart'){
      // Mouse activation is handled via click; don't double-count it.
      if(type==='pointerdown'&&event.pointerType==='mouse')return false;
      if(type==='pointerdown'&&event.isPrimary===false)return false;
      if(type==='touchstart'&&event.touches?.length!==1){gesture=null;return false;}
      gesture=allowed(event.target)?{start:pos,at:now,done:false,moved:false,
        pointerId:type==='pointerdown'?event.pointerId:null}:null;
      return false;
    }
    if(type==='pointercancel'||type==='touchcancel'){
      gesture=null;
      return false;
    }
    if(type==='pointermove'||type==='touchmove'){
      if(gesture&&moved(gesture.start,pos))gesture.moved=true;
      return false;
    }
    if(type==='pointerup'||type==='touchend'){
      if(type==='pointerup'&&(event.pointerType==='mouse'||event.isPrimary===false))return false;
      if(type==='touchend'&&event.touches?.length)return false;
      if(!gesture||gesture.done)return false;
      if(type==='pointerup'&&gesture.pointerId!=null&&gesture.pointerId!==event.pointerId)return false;
      gesture.done=true;
      if(gesture.moved||moved(gesture.start,pos)||now-gesture.at>MAX_TAP_MS||!allowed(event.target))return false;
      lastPhysical={at:now,point:pos};
    }else if(type==='click'){
      if(!allowed(event.target))return false;
      // A touchscreen normally emits a synthetic click after touchend/pointerup.
      // Ignore ONLY that click; the next actual tap has its own down/up pair.
      if(lastPhysical&&now-lastPhysical.at<1000&&(!pos||!lastPhysical.point||!moved(lastPhysical.point,pos,35)))return false;
    }else return false;

    const s=room?.blackjack;
    if(s?.stage!=='betting'||!s.seats?.includes(uid))return false;
    const current=`${s.matchKey}:${s.roundNo}:${uid}`;
    if(current!==token){token=current;taps=0;pending=false;}
    const chosen=Number(room?.blackjackBets?.[roundKey(s.matchKey,s.roundNo)]?.[uid]);
    if(chosen===BLACKJACK_ALL_IN_SENTINEL||pending)return false;
    if(++taps<5)return false;
    taps=0;pending=true;
    try{await submit();return true;}
    finally{pending=false;}
  };
}
// A casual dealer occasionally stands on 16. With a six-deck shoe, roughly
// 40% at 16 + 60% at 17 gives a dealer bust rate around 25% over many rounds.
// Cards are NEVER swapped or forced to bust. A given deal gets a stable rule
// so retries cannot change the outcome.
export function blackjackDealerStopAt(matchKey,roundNo,dealCards){
  let hash=2166136261;
  for(const ch of `${matchKey}:${roundNo}:${dealCards.join('|')}`){hash=Math.imul(hash^ch.charCodeAt(0),16777619);}
  return (hash>>>0)/4294967296 < .40 ? 16 : 17;
}
// Prevent the host's subscription from replaying the same successfully written
// automatic transition while waiting for its matching onValue snapshot.
const recentlyCommitted=new Map();
function automaticKey(s){const hand=currentHand(s);return `${s.matchKey}:${s.roundNo}:${s.stage}:${s.updatedAt||0}:${s.privateReady?1:0}:${s.turnToken||0}:${currentUid(s)}:${s.currentHand||0}:${(hand?.cards||[]).join(',')}`;}
function shouldRetryAuto(s){return (Date.now()-(recentlyCommitted.get(automaticKey(s))||0))>15000;}
function markAuto(key){recentlyCommitted.set(key,Date.now());if(recentlyCommitted.size>50)recentlyCommitted.clear();}

const betIsValid=(room,state,uid,amount)=>{
  const n=Number(amount);
  return activeForBet(room,state,uid)&&(BLACKJACK_BETS.includes(n)||n===BLACKJACK_ALL_IN_SENTINEL);
};
function betParticipants(room,state){
  const bets=betMap(room,state);
  const eligible=state.seats.filter(uid=>activeForBet(room,state,uid));
  const accepted=eligible.filter(uid=>betIsValid(room,state,uid,bets[uid]));
  return {eligible,accepted,skipped:eligible.filter(uid=>!accepted.includes(uid))};
}
function hostStatusError(err){
  const raw=String(err?.message||err||'処理中にエラーが発生しました。');
  hostRuntimeError=raw + (/permission[_ -]?denied|permission_denied/i.test(raw)?'｜Firebase Realtime Databaseのブラックジャック用ルールを確認してください。':'');
  if(typeof document!=='undefined'){
    const el=document.querySelector('.bj-host-runtime-status');
    if(el){
      el.textContent='処理エラー（自動再試行中）：'+hostRuntimeError;el.hidden=false;
    }
  }
}
function clearHostStatus(){
  hostRuntimeError='';lastSyncErrorAt=0;
  if(typeof document!=='undefined'){
    const el=document.querySelector('.bj-host-runtime-status');
    if(el){el.textContent='';el.hidden=true;}
  }
}


function onlineParticipants(room){return Object.entries(room?.players||{}).filter(([,p])=>p?.online).sort((a,b)=>(a[1].joinedAt||0)-(b[1].joinedAt||0));}
function bj(room){return room?.blackjack||null;}
function nameOf(room,uid){return room?.players?.[uid]?.name||'参加者';}
function readyMap(room,state){return room?.blackjackReady?.[String(state.matchKey)]||{};}
function betMap(room,state){return room?.blackjackBets?.[roundKey(state.matchKey,state.roundNo)]||{};}
function actionMap(room,state){return room?.blackjackActions?.[roundKey(state.matchKey,state.roundNo)]||{};}
function currentUid(state){return state?.currentUid||state?.seats?.[state.currentSeat]||'';}
function currentPlayer(state){return state?.players?.[currentUid(state)];}
function currentHand(state){return currentPlayer(state)?.hands?.[state.currentHand]||null;}
function activeForBet(room,state,uid){return Boolean(state.players?.[uid])&&room?.players?.[uid]?.online===true;}
function fmtChips(v){const n=Number(v)||0;return Number.isInteger(n)?n.toLocaleString('ja-JP'):n.toFixed(1);}
function totalLabel(cards){const v=handValue(cards);return v.bust?'BUST':String(v.total);}
function audienceTotalLabel(cards){const v=handValue(cards);return v.bust?`${v.total} BUST`:String(v.total);}
function cardView(card,hidden=false){
  if(hidden)return '<span class="bj-card bj-card-back" aria-label="伏せ札">4U</span>';
  const c=parseCard(card),red=c.suitId==='H'||c.suitId==='D';
  return `<span class="bj-card ${red?'red':''}" aria-label="${h(c.rank+c.symbol)}"><b>${h(c.rank)}</b><i>${h(c.symbol)}</i></span>`;
}
function cardsView(cards=[],hiddenCount=0){return `<div class="bj-cards">${cards.map(c=>cardView(c)).join('')}${Array.from({length:hiddenCount},()=>cardView('',true)).join('')}</div>`;}
// Spectator monitor: first card is face-up, every other card remains a back
// until all players finish and the dealer settles the round. Phone view remains
// unchanged: each participant can inspect their own entire hand.
function spectatorCards(cards=[],reveal=false){
  const list=Array.isArray(cards)?cards:[];
  return `<div class="bj-cards" data-spectator-cards="${reveal?'open':'hidden'}">${list.map((c,i)=>cardView(c,!reveal&&i>0)).join('')}</div>`;
}

function resultLabel(hand){return hand?.label||({blackjack:'BLACKJACK',win:'WIN',push:'PUSH',lose:'LOSE',bust:'BUST'}[hand?.result]||'');}

export function createBlackjackMatch(room,matchKey,roundCount=room?.meta?.blackjackTotalRounds){
  clearHostStatus();recentlyCommitted.clear();
  const seats=onlineParticipants(room).slice(0,8).map(([uid])=>uid);
  const players={};
  for(const uid of seats)players[uid]={chips:BLACKJACK_START_CHIPS,bet:0,hands:[],roundDelta:0,roundStatus:'waiting'};
  return {
    version:1,stage:'syncing',matchKey:String(matchKey),roundNo:0,totalRounds:blackjackRounds(roundCount),
    decks:BLACKJACK_DECKS,cutRemaining:BLACKJACK_CUT_REMAINING,startChips:BLACKJACK_START_CHIPS,
    seats,players,dealer:{cards:[],hiddenCount:0,status:'waiting',total:0},currentSeat:0,currentHand:0,currentUid:'',turnToken:0,
    shoeRemaining:BLACKJACK_DECKS*52,privateReady:false,message:'スマホの同期を待っています。',updatedAt:Date.now()
  };
}

function lobbyView(room){
  const n=blackjackRounds(room?.meta?.blackjackTotalRounds);
  return `<div class="bj-lobby"><div><b>🃏 6デッキ・シュー制</b><span>次のラウンドの前に自動シャッフル</span></div><div><b>💰 1,000チップ</b><span>借金になってもベットを継続可能。最終チップで順位決定</span></div><div><b>🎯 基本ルール</b><span>HIT / STAND / DOUBLE / SPLIT、BJ 3:2、カジュアルディーラー</span></div></div>
  <div class="bj-lobby-rounds"><label for="bj-round-count"><b>ラウンド数（開始前に設定）</b></label><div class="bj-round-presets">${[3,5,10,15,20,30].map(x=>`<button type="button" class="btn ${x===n?'primary':'outline'}" data-action="blackjack-rounds" data-value="${x}">${x} 回</button>`).join('')}</div><label class="bj-round-custom">自由設定（1〜30回） <input id="bj-round-count" type="number" min="1" max="30" step="1" value="${n}" data-blackjack-rounds aria-label="ブラックジャックのラウンド数" /></label></div>`;
}

function hostView(room){
  const s=bj(room);
  if(!s)return '<section class="bj-host"><p>ブラックジャックを準備しています…</p></section>';
  const ready=readyMap(room,s);
  const readySeats=s.seats.filter(uid=>ready[uid]&&room.players?.[uid]?.online===true);
  const missing=s.seats.filter(uid=>!ready[uid]||room.players?.[uid]?.online!==true);
  if(s.stage==='syncing')return `<section class="bj-host"><div class="bj-host-title"><span>♠ CASINO 4U</span><h2>BLACKJACK</h2></div>
    <div class="bj-sync"><strong>端末同期 ${readySeats.length} / ${s.seats.length}</strong><p>${missing.length?`待機：${missing.map(uid=>h(nameOf(room,uid))).join('・')}`:'全員準備OK。自動で始まります。'}</p><small>山札：${s.privateReady?'準備完了 ✓':'準備中…'}</small></div>
    <p class="bj-message">メインモニターの操作は不要です。スマホの「準備OK」で自動開始します。</p>
    <div class="bj-host-runtime-status" role="alert" ${hostRuntimeError?'':'hidden'}>${hostRuntimeError?'処理エラー：'+h(hostRuntimeError):''}</div></section>`;
  if(s.stage==='final')return finalHost(room,s);
  const reveal=s.stage==='settlement';
  const dc=s.dealer?.cards||[];
  const dealerTotal=reveal&&dc.length?audienceTotalLabel(dc):'';
  const current=currentUid(s);
  const bets=betMap(room,s);
  const {eligible,accepted,skipped}=betParticipants(room,s);
  let status='';
  if(s.stage==='betting')status=`ベット確定 ${accepted.length} / ${eligible.length}人　${eligible.length&&accepted.length===eligible.length?'全員のベット確定。自動で配札します。':'スマホでベットを選択すると、全員確定後に自動でカードを配ります。'}`;
  if(s.stage==='player')status=`${h(nameOf(room,current))} さんの手番です。全員の終了後に一斉公開します。`;
  if(s.stage==='dealer')status='全員の操作が完了しました。ディーラーが自動でプレイしています。';
  if(s.stage==='settlement')status=`結果発表！ 約${Math.ceil(RESULT_REVEAL_MS/1000)}秒後に次のラウンドへ自動で進みます。`;
  return `<section class="bj-host"><div class="bj-table-head"><div><span>ROUND ${s.roundNo} / ${s.totalRounds}</span><b>${stageText(s.stage)}</b></div><div class="bj-shoe">🂠 残り ${Number(s.shoeRemaining)||0} 枚</div></div>
    <div class="bj-dealer"><div class="bj-seat-label">DEALER ${reveal?`<strong>${h(dealerTotal)}</strong>`:''}</div>${cardsView(dc,Number(s.dealer?.hiddenCount)||0)}</div>
    <div class="bj-player-grid">${s.seats.map(uid=>hostPlayerCard(room,s,uid,current,bets,reveal)).join('')}</div>
    <div class="bj-auto-status" role="status"><b>${status}</b>${s.stage==='betting'&&skipped.length?`<small>未ベット：${h(skipped.map(uid=>nameOf(room,uid)).join('・'))}</small>`:''}<small>📺 観客画面：1枚目のみ公開／カード合計は結果発表まで非表示</small></div>
    <div class="bj-host-runtime-status" role="alert" ${hostRuntimeError?'':'hidden'}>${hostRuntimeError?'処理エラー（自動再試行中）：'+h(hostRuntimeError):''}</div>
    <p class="bj-message">${h(s.message||'')}</p></section>`;
}

function hostPlayerCard(room,s,uid,current,bets,reveal=false){
  const p=s.players?.[uid]||{};
  const hands=p.hands||[];
  const isTurn=s.stage==='player'&&uid===current;
  const offline=room.players?.[uid]?.online!==true;
  const rawBet=s.stage==='betting'?Number(bets[uid]||0):Number(p.bet||0);
  const bet=s.stage==='betting'&&rawBet===BLACKJACK_ALL_IN_SENTINEL?'ALL-IN':rawBet?fmtChips(rawBet):'-';
  return `<article class="bj-seat ${isTurn?'turn':''} ${offline?'offline':''}"><header><span>${h(nameOf(room,uid))}${offline?'（切断）':''}</span><strong>💰 ${fmtChips(p.chips)}</strong></header>
    <div class="bj-seat-bet">BET ${bet}</div>
    ${hands.length?hands.map((hand,i)=>`<div class="bj-hand ${isTurn&&i===s.currentHand?'active':''}">${hands.length>1?`<small>HAND ${i+1}</small>`:''}${spectatorCards(hand.cards||[],reveal)}<div class="bj-hand-foot">${reveal?`<b>${audienceTotalLabel(hand.cards||[])}</b>`:''}<span class="result ${h(hand.result||'')}">${reveal?h(resultLabel(hand)):''}</span><em>BET ${fmtChips(hand.bet||0)}</em></div></div>`).join(''):`<div class="bj-empty-hand">${p.roundStatus==='sittingOut'?'このラウンドは休み':'待機中'}</div>`}
    ${reveal&&Number(p.roundDelta)?`<div class="bj-delta ${p.roundDelta>0?'plus':'minus'}">${p.roundDelta>0?'+':''}${fmtChips(p.roundDelta)}</div>`:''}</article>`;
}

function finalHost(room,s){
  const ranking=s.seats.map(uid=>({uid,name:nameOf(room,uid),chips:Number(s.players?.[uid]?.chips||0)})).sort((a,b)=>b.chips-a.chips);
  return `<section class="bj-host bj-final"><div class="bj-host-title"><span>🏆 FINAL RESULT</span><h2>BLACKJACK</h2></div><div class="bj-ranking">${ranking.map((x,i)=>`<div><span>${i+1}位　${h(x.name)}</span><strong>💰 ${fmtChips(x.chips)}</strong></div>`).join('')}</div><p>「もう1回」で新しいシューと1,000チップから再戦できます。</p></section>`;
}

function playerView(room,uid){
  const s=bj(room),me=s?.players?.[uid];
  if(!s)return '<section class="bj-phone"><p>ブラックジャックを準備しています…</p></section>';
  if(!s.seats.includes(uid))return `<section class="bj-phone bj-center"><h2>🃏 BLACKJACK</h2><p>このゲーム開始後に参加したため、現在は観戦中です。</p><p>次のゲーム開始時に参加できます。</p></section>`;
  if(s.stage==='final'){
    const ranking=s.seats.map(x=>({uid:x,chips:Number(s.players?.[x]?.chips||0)})).sort((a,b)=>b.chips-a.chips);
    const pos=ranking.findIndex(x=>x.uid===uid)+1;
    return `<section class="bj-phone bj-center"><div class="bj-phone-top"><b>BLACKJACK</b><span>FINAL</span></div><div class="bj-big-result">${pos}位</div><div class="bj-chip-total">💰 ${fmtChips(me?.chips)} chips</div><p>PCの最終ランキングを確認してください。</p></section>`;
  }
  const ready=Boolean(readyMap(room,s)[uid]);
  if(s.stage==='syncing')return `<section class="bj-phone bj-center"><div class="bj-phone-top"><b>BLACKJACK</b><span>SYNC</span></div><div class="bj-suit-mark">♠ ♥ ♦ ♣</div><h2>${ready?'準備OK ✓':'テーブルに接続しました'}</h2><p>${ready?'他の参加者の準備を待っています。':'下のボタンを押すと同期完了です。'}</p><button class="bj-phone-action primary" data-action="blackjack-ready" ${ready?'disabled':''}>${ready?'準備完了':'準備OK'}</button></section>`;
  const key=roundKey(s.matchKey,s.roundNo),bets=betMap(room,s),selected=Number(bets[uid]||0);
  if(s.stage==='betting'){
    if(room.players?.[uid]?.online!==true)return '';
    return `<section class="bj-phone bj-bet-tap-zone"><div class="bj-phone-top"><b>ROUND ${s.roundNo} / ${s.totalRounds}</b><span>💰 ${fmtChips(me.chips)}</span></div><div class="bj-phone-stage"><small>PLACE YOUR BET</small><h2>${selected===BLACKJACK_ALL_IN_SENTINEL?'ALL-IN!':selected?`BET ${fmtChips(selected)}`:'ベットを選択'}</h2><div class="bj-bet-grid">${BLACKJACK_BETS.map(n=>`<button data-action="blackjack-bet" data-value="${n}" class="${selected===n?'selected':''}">${n}</button>`).join('')}</div>${selected===BLACKJACK_ALL_IN_SENTINEL?'<p class="bj-allin-active">🔥 隠しALL-IN発動！ 負けると残高 −1億。</p>':'<p>全員のベットが確定すると、自動でカードが配られます。</p>'}</div></section>`;
  }
  const current=currentUid(s),isTurn=s.stage==='player'&&current===uid,pending=Boolean(actionMap(room,s)[uid]);
  const hands=me.hands||[],active=hands[s.currentHand];
  const canDouble=isTurn&&active&&active.status==='playing'&&active.cards?.length===2&&!pending;
  const canSplit=isTurn&&active&&active.status==='playing'&&active.cards?.length===2&&hands.length===1&&canSplitCards(active.cards)&&!pending;
  return `<section class="bj-phone"><div class="bj-phone-top"><b>ROUND ${s.roundNo} / ${s.totalRounds}</b><span>💰 ${fmtChips(me.chips)}</span></div>
    <div class="bj-phone-dealer"><span>DEALER</span>${cardsView(s.dealer?.cards||[],Number(s.dealer?.hiddenCount)||0)}</div>
    <div class="bj-phone-hands">${hands.length?hands.map((hand,i)=>`<div class="bj-phone-hand ${isTurn&&i===s.currentHand?'active':''}"><div class="bj-phone-hand-title"><span>${hands.length>1?`HAND ${i+1}`:'YOUR HAND'}</span><b>${totalLabel(hand.cards||[])}</b></div>${cardsView(hand.cards||[])}<div class="bj-phone-hand-result">${h(resultLabel(hand))}${hand.bet?`　BET ${fmtChips(hand.bet)}`:''}</div></div>`).join(''):`<div class="bj-phone-wait">${me.roundStatus==='sittingOut'?'このラウンドは休みです':'カードを待っています…'}</div>`}</div>
    <div class="bj-turn-info">${turnMessage(room,s,uid,pending)}</div>
    ${isTurn&&active?.status==='playing'?`<div class="bj-controls"><button data-action="blackjack-hit" ${pending?'disabled':''}>HIT<small>もう1枚</small></button><button data-action="blackjack-stand" ${pending?'disabled':''}>STAND<small>止める</small></button><button data-action="blackjack-double" ${canDouble?'':'disabled'}>DOUBLE<small>倍賭け</small></button><button data-action="blackjack-split" ${canSplit?'':'disabled'}>SPLIT<small>分ける</small></button></div>`:''}
    ${s.stage==='settlement'?`<div class="bj-round-result ${Number(me.roundDelta)>0?'plus':Number(me.roundDelta)<0?'minus':''}">${Number(me.roundDelta)>0?'+':''}${fmtChips(me.roundDelta)} chips</div>`:''}</section>`;
}

function turnMessage(room,s,uid,pending){
  if(s.stage==='dealer')return 'ディーラーがカードを引いています…';
  if(s.stage==='settlement')return '結果発表中です。次のラウンドは自動で始まります。';
  if(s.stage!=='player')return h(s.message||'');
  const current=currentUid(s);
  if(current===uid)return pending?'操作を送信しました…':'あなたの番です';
  return `${h(nameOf(room,current))} さんの番です`;
}

function stageText(stage){return ({betting:'BETTING',player:'PLAYER TURN',dealer:'DEALER TURN',settlement:'RESULT',syncing:'SYNC',final:'FINAL'}[stage]||stage).toUpperCase();}

async function ensurePrivate(ctx,s,force=false){
  const p=await ctx.store.blackjackGetPrivate(ctx.code);
  const remaining=Array.isArray(p.shoe)?p.shoe.length-(Number(p.position)||0):0;
  if(force||p.matchKey!==String(s.matchKey)||!Array.isArray(p.shoe)||remaining<BLACKJACK_CUT_REMAINING){
    const shoe=createShoe(BLACKJACK_DECKS);
    await ctx.store.blackjackResetPrivate(ctx.code,{matchKey:String(s.matchKey),shoe,position:0,dealerHand:[],draws:{},shuffledAt:Date.now()});
    return {remaining:shoe.length,reshuffled:true};
  }
  return {remaining,reshuffled:false};
}

async function openBetting(ctx){
  const s=clone(bj(ctx.room));
  if(!s||s.stage!=='syncing')return;
  const ready=readyMap(ctx.room,s);
  const missing=s.seats.filter(uid=>!ready[uid]||ctx.room.players?.[uid]?.online!==true);
  if(missing.length)throw Error(`未準備：${missing.map(uid=>nameOf(ctx.room,uid)).join('・')}`);
  if(!s.privateReady)throw Error('山札の準備がまだ完了していません。');
  s.stage='betting';s.roundNo=1;s.message='各スマホでベットを選んでください。';s.updatedAt=Date.now();
  resetRoundPlayers(s,ctx.room);
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s});
}

function resetRoundPlayers(s,room){
  for(const uid of s.seats){
    const p=s.players[uid];p.bet=0;p.hands=[];p.roundDelta=0;
    p.allIn=false;p.roundStartChips=Number(p.chips)||0;
    p.roundStatus=room.players?.[uid]?.online===true?'betting':'sittingOut';
  }
  s.dealer={cards:[],hiddenCount:0,status:'waiting',total:0};s.currentSeat=0;s.currentHand=0;s.currentUid='';s.turnToken=(Number(s.turnToken)||0)+1;
}

async function dealRound(ctx){
  const s=clone(bj(ctx.room));
  if(!s||s.stage!=='betting')return;
  const bets=betMap(ctx.room,s);
  const {eligible,accepted,skipped}=betParticipants(ctx.room,s);
  const active=accepted;
  if(!active.length)throw Error('ベット済みの参加者がいません。各スマホでベットを選択してください。');
  // Unbet / disconnected players sit out this round. This avoids a stuck Deal
  // button when one person has not submitted a bet.

  // If the deal's private draw was committed but publishing the public room
  // failed, retry with exactly those cards. Do not reshuffle the shoe mid-round.
  const dealOpId=`${s.matchKey}:deal:${s.roundNo}`;
  const privateBefore=await ctx.store.blackjackGetPrivate(ctx.code);
  const priorDeal=String(privateBefore.matchKey)===String(s.matchKey)&&privateBefore.draws?.[dealOpId];
  const shoe=priorDeal
    ? {remaining:Math.max(0,(privateBefore.shoe?.length||0)-(Number(privateBefore.position)||0)),reshuffled:false}
    : await ensurePrivate(ctx,s,false);
  const draw=await ctx.store.blackjackDraw(ctx.code,dealOpId,active.length*2+2,s.matchKey);
  let i=0;const first={},second={};
  for(const uid of active)first[uid]=draw.cards[i++];
  const dealerUp=draw.cards[i++];
  for(const uid of active)second[uid]=draw.cards[i++];
  const dealerHole=draw.cards[i++];
  await ctx.store.blackjackSetDealerHand(ctx.code,[dealerUp,dealerHole]);
  for(const uid of s.seats){
    const p=s.players[uid];
    if(!active.includes(uid)){p.bet=0;p.hands=[];p.roundStatus='sittingOut';p.allIn=false;continue;}
    const rawBet=Number(bets[uid]);
    const amount=wagerForBet(p.chips,rawBet);
    p.roundStartChips=Number(p.chips)||0;
    p.allIn=rawBet===BLACKJACK_ALL_IN_SENTINEL;
    p.chips-=amount;p.bet=amount;p.roundStatus='playing';
    const cards=[first[uid],second[uid]],natural=isNaturalBlackjack(cards,false);
    p.hands=[{cards,bet:amount,status:natural?'blackjack':'playing',result:'',label:'',payout:0,fromSplit:false}];
  }
  s.dealer={cards:[dealerUp],hiddenCount:1,status:'hidden',total:handValue([dealerUp,dealerHole]).total};s.dealerStandAt=blackjackDealerStopAt(s.matchKey,s.roundNo,draw.cards);s.shoeRemaining=draw.remaining;s.message=(shoe.reshuffled?'新しいシューで配り直しました。':'カードを配りました。')+(skipped.length?` 未ベット ${skipped.length}人は今回見送り。`:'');s.updatedAt=Date.now();
  const dealerNatural=isNaturalBlackjack([dealerUp,dealerHole],false);
  if(dealerNatural){
    await settle(ctx,s,[dealerUp,dealerHole],draw.remaining,'ディーラー BLACKJACK');
    return;
  }
  const pos=findNextPlayable(s,0,0);
  if(!pos){await settle(ctx,s,[dealerUp,dealerHole],draw.remaining,'ナチュラルブラックジャックを判定しました。');return;}
  else{s.stage='player';s.currentSeat=pos.seat;s.currentHand=pos.hand;s.currentUid=s.seats[pos.seat];s.turnToken++;s.turnStartedAt=Date.now();s.message=`${nameOf(ctx.room,s.seats[pos.seat])} さんの番です。`;}
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[`blackjackActions/${roundKey(s.matchKey,s.roundNo)}`]:null});
}

function findNextPlayable(s,startSeat,startHand){
  for(let seat=startSeat;seat<s.seats.length;seat++){
    const hands=s.players?.[s.seats[seat]]?.hands||[];
    const from=seat===startSeat?startHand:0;
    for(let hand=from;hand<hands.length;hand++)if(hands[hand]?.status==='playing')return {seat,hand};
  }
  return null;
}

function advanceTurn(s,room){
  const p=currentPlayer(s),hands=p?.hands||[];
  let next=findNextPlayable(s,s.currentSeat,s.currentHand+1);
  if(!next)next=findNextPlayable(s,s.currentSeat+1,0);
  if(next){s.stage='player';s.currentSeat=next.seat;s.currentHand=next.hand;s.currentUid=s.seats[next.seat];s.turnToken++;s.turnStartedAt=Date.now();s.message=`${nameOf(room,s.seats[next.seat])} さんの番です。`;}
  else{s.stage='dealer';s.turnStartedAt=0;s.currentSeat=0;s.currentHand=0;s.currentUid='';s.turnToken++;s.message='ディーラーのターンです。';}
}

async function processPlayerAction(ctx,s,uid,request){
  const key=roundKey(s.matchKey,s.roundNo),path=`blackjackActions/${key}/${uid}`;
  if(s.stage!=='player'||uid!==currentUid(s)||!request){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
  if(Number(request.turnToken)!==Number(s.turnToken)||Number(request.hand)!==Number(s.currentHand)){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
  const hand=currentHand(s),p=currentPlayer(s);
  if(!hand||hand.status!=='playing'){advanceTurn(s,ctx.room);await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[path]:null});return s.stage==='dealer'?s:null;}
  const type=request.type;
  if(type==='stand')hand.status='stand';
  else if(type==='hit'){
    const draw=await ctx.store.blackjackDraw(ctx.code,request.id,1,s.matchKey);hand.cards.push(draw.cards[0]);s.shoeRemaining=draw.remaining;
    const v=handValue(hand.cards);if(v.bust){hand.status='bust';hand.result='bust';hand.label='BUST';}else if(v.total===21)hand.status='stand';
  }else if(type==='double'){
    if(hand.cards.length!==2){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
    p.chips-=hand.bet;hand.bet*=2;
    const draw=await ctx.store.blackjackDraw(ctx.code,request.id,1,s.matchKey);hand.cards.push(draw.cards[0]);s.shoeRemaining=draw.remaining;
    const v=handValue(hand.cards);hand.status=v.bust?'bust':'stand';if(v.bust){hand.result='bust';hand.label='BUST';}
  }else if(type==='split'){
    if((p.hands||[]).length!==1||!canSplitCards(hand.cards)){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
    p.chips-=hand.bet;
    const splitDraw=await ctx.store.blackjackDraw(ctx.code,request.id,2,s.matchKey);s.shoeRemaining=splitDraw.remaining;
    const ace=parseCard(hand.cards[0]).rank==='A';
    const hands=[
      {cards:[hand.cards[0],splitDraw.cards[0]],bet:hand.bet,status:ace?'stand':'playing',result:'',label:'',payout:0,fromSplit:true},
      {cards:[hand.cards[1],splitDraw.cards[1]],bet:hand.bet,status:ace?'stand':'playing',result:'',label:'',payout:0,fromSplit:true}
    ];
    for(const x of hands)if(!ace&&handValue(x.cards).total===21)x.status='stand';
    p.hands=hands;s.currentHand=0;
  }else{await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
  if(currentHand(s)?.status!=='playing')advanceTurn(s,ctx.room);
  s.updatedAt=Date.now();s.turnStartedAt=Date.now();
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[path]:null});
  // Returning the just-committed stage avoids relying on another onValue event:
  // Firebase may notify the host while syncHost is still busy, so the event
  // handler cannot safely start a second sync in that moment.
  return s.stage==='dealer'?s:null;
}

async function playDealer(ctx,s){
  const priv=await ctx.store.blackjackGetPrivate(ctx.code);
  if(String(priv.matchKey)!==String(s.matchKey))throw Error('ディーラーの山札が別のゲームのものです。新しいルームで開始してください。');
  let dealer=Array.isArray(priv.dealerHand)?[...priv.dealerHand]:[];
  if(dealer.length<2)throw Error('ディーラーの伏せ札を復元できません。');
  // The private shoe is authoritative. On reconnect/retry, it may contain
  // draws that are not yet reflected by the public shoeRemaining counter.
  let remaining=Array.isArray(priv.shoe)
    ? Math.max(0,priv.shoe.length-(Number(priv.position)||0))
    : Number(s.shoeRemaining)||0;
  // Do not consume cards if every player already busted or has a natural BJ.
  // The dealer only needs to reveal the hole card and settle those hands.
  const hasLiveHand=s.seats.some(uid=>(s.players?.[uid]?.hands||[]).some(hand=>{
    const cards=hand.cards||[];
    return !handValue(cards).bust&&!isNaturalBlackjack(cards,Boolean(hand.fromSplit));
  }));
  if(hasLiveHand){
    while(handValue(dealer).total<(s.dealerStandAt===16?16:17)){ // Casual: 40% of rounds stand at 16, else S17.
      // The operation ID depends on the current number of dealer cards, so
      // replaying after a failed network write returns the same card.
      const opId=`${s.matchKey}:dealer:${s.roundNo}:${dealer.length}`;
      const draw=await ctx.store.blackjackDraw(ctx.code,opId,1,s.matchKey);
      dealer.push(draw.cards[0]);remaining=draw.remaining;
      await ctx.store.blackjackSetDealerHand(ctx.code,dealer);
    }
  }
  await settle(ctx,s,dealer,remaining,'ディーラーの勝負が終了しました。');
}

async function settle(ctx,s,dealerCards,remaining,message){
  s.dealer={cards:dealerCards,hiddenCount:0,status:handValue(dealerCards).bust?'bust':'stand',total:handValue(dealerCards).total};s.shoeRemaining=remaining;
  for(const uid of s.seats){
    const p=s.players[uid],before=Number(p.chips)||0;let payout=0,totalBet=0;
    for(const hand of p.hands||[]){
      totalBet+=Number(hand.bet)||0;
      const r=resolveHand(hand.cards||[],Number(hand.bet)||0,dealerCards,{fromSplit:Boolean(hand.fromSplit)});
      hand.result=r.result;hand.label=r.label;hand.payout=r.payout;hand.status=hand.status==='bust'?'bust':'done';payout+=r.payout;
    }
    const roundNet=payout-totalBet;
    // Only a *net-losing* all-in round triggers the special penalty; pushes
    // and winning split hands that offset a loss are not penalized.
    p.chips=p.allIn&&roundNet<0?BLACKJACK_ALL_IN_LOSS_CHIPS:before+payout;
    p.roundDelta=p.chips-(Number(p.roundStartChips)||0);
    p.roundStatus=(p.hands||[]).length?'done':p.roundStatus;
  }
  s.stage='settlement';s.currentUid='';s.message=message;s.turnToken++;s.settledAt=Date.now();s.updatedAt=s.settledAt;
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[`blackjackActions/${roundKey(s.matchKey,s.roundNo)}`]:null});
}

async function nextRound(ctx){
  const s=clone(bj(ctx.room));if(!s||s.stage!=='settlement')return;
  if(s.roundNo>=s.totalRounds){s.stage='final';s.message='ゲーム終了';s.updatedAt=Date.now();await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s});return;}
  s.roundNo++;s.stage='betting';s.settledAt=0;s.message='各スマホでベットを選んでください。';resetRoundPlayers(s,ctx.room);s.updatedAt=Date.now();
  const shoe=await ensurePrivate(ctx,s,false);s.shoeRemaining=shoe.remaining;if(shoe.reshuffled)s.message='シューをシャッフルしました。ベットを選んでください。';
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[`blackjackBets/${roundKey(s.matchKey,s.roundNo)}`]:null,[`blackjackActions/${roundKey(s.matchKey,s.roundNo)}`]:null});
}

function readyToStart(room,s){
  if(!s.privateReady||!s.seats.length)return false;
  const ready=readyMap(room,s);
  const connected=s.seats.filter(uid=>room.players?.[uid]?.online===true);
  return connected.length>0&&connected.every(uid=>Boolean(ready[uid]));
}
function readyToDeal(room,s){
  const {eligible,accepted}=betParticipants(room,s);
  return eligible.length>0&&accepted.length===eligible.length;
}
function offlineStalled(room,s){
  return s.stage==='player'&&currentUid(s)&&room.players?.[currentUid(s)]?.online!==true&&
    Date.now()-Number(s.turnStartedAt||s.updatedAt||Date.now())>=DISCONNECT_AUTOSTAND_MS;
}
async function autoStandOffline(ctx,s){
  const next=clone(s),uid=currentUid(next),hand=currentHand(next);
  if(hand?.status==='playing')hand.status='stand';
  advanceTurn(next,ctx.room);next.updatedAt=Date.now();
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:next,[`blackjackActions/${roundKey(next.matchKey,next.roundNo)}/${uid}`]:null});
  if(next.stage==='dealer')await playDealer(ctx,next);
}
async function syncHost(ctx){
  const s=bj(ctx.room);
  if(!s||ctx.room.meta?.hostUid!==ctx.uid||ctx.room.meta?.gameId!=='blackjack'||ctx.room.meta?.phase!=='playing'||hostBusy)return;
  // Back off after a transient Firebase fault. The host timer calls us again.
  if(lastSyncErrorAt&&Date.now()-lastSyncErrorAt<DEAL_RETRY_WAIT_MS)return;
  if(!shouldRetryAuto(s))return;
  const autoKeyAtStart=automaticKey(s);
  hostBusy=true;
  try{
    if(s.stage==='syncing'){
      if(!s.privateReady){
        const shoe=await ensurePrivate(ctx,s,true);
        await ctx.store.blackjackHostPatch(ctx.code,{'blackjack/privateReady':true,'blackjack/shoeRemaining':shoe.remaining,'blackjack/updatedAt':Date.now()});
        clearHostStatus();markAuto(autoKeyAtStart);return;
      }
      if(readyToStart(ctx.room,s)){
        await openBetting(ctx);clearHostStatus();markAuto(autoKeyAtStart);return;
      }
    }
    if(s.stage==='betting'&&readyToDeal(ctx.room,s)){
      await dealRound(ctx);clearHostStatus();markAuto(autoKeyAtStart);return;
    }
    if(s.stage==='player'){
      const uid=currentUid(s),request=actionMap(ctx.room,s)[uid];
      if(request){
        const dealerStage=await processPlayerAction(ctx,clone(s),uid,request);
        if(dealerStage?.stage==='dealer')await playDealer(ctx,dealerStage);
        clearHostStatus();markAuto(autoKeyAtStart);return;
      }
      if(offlineStalled(ctx.room,s)){
        await autoStandOffline(ctx,s);clearHostStatus();markAuto(autoKeyAtStart);return;
      }
    }
    if(s.stage==='dealer'){
      await playDealer(ctx,clone(s));clearHostStatus();markAuto(autoKeyAtStart);return;
    }
    if(s.stage==='settlement'&&Number(s.settledAt)>0&&Date.now()-Number(s.settledAt)>=RESULT_REVEAL_MS){
      await nextRound(ctx);clearHostStatus();markAuto(autoKeyAtStart);return;
    }
  }catch(err){lastSyncErrorAt=Date.now();hostStatusError(err);console.error('blackjack host sync:',err);}
  finally{hostBusy=false;}
}

async function onAction(action,ctx,data){
  if(!action.startsWith('blackjack-'))return false;
  const s=bj(ctx.room),isHost=ctx.room?.meta?.hostUid===ctx.uid;
  if(!s)throw Error('ブラックジャックの状態がありません。');
  if(action==='blackjack-ready'&&!isHost&&s.stage==='syncing'){await ctx.store.blackjackSetReady(ctx.code,s.matchKey);return true;}
  if(action==='blackjack-bet'&&!isHost&&s.stage==='betting'){
    const amount=Number(data.value),chips=Number(s.players?.[ctx.uid]?.chips||0);
    if(!BLACKJACK_BETS.includes(amount)&&amount!==BLACKJACK_ALL_IN_SENTINEL)throw Error('選択できないベットです。');
    await ctx.store.blackjackPlaceBet(ctx.code,roundKey(s.matchKey,s.roundNo),amount);return true;
  }
  if(['blackjack-hit','blackjack-stand','blackjack-double','blackjack-split'].includes(action)&&!isHost&&s.stage==='player'&&currentUid(s)===ctx.uid){
    const map={'blackjack-hit':'hit','blackjack-stand':'stand','blackjack-double':'double','blackjack-split':'split'};
    await ctx.store.blackjackSendAction(ctx.code,roundKey(s.matchKey,s.roundNo),{id:globalThis.crypto?.randomUUID?.()||`bj-${Date.now()}-${Math.random().toString(36).slice(2,12)}`,type:map[action],hand:s.currentHand,turnToken:s.turnToken,at:Date.now()});return true;
  }
  if(!isHost)return false;
  if(action==='blackjack-open-betting'){await openBetting(ctx);clearHostStatus();return true;}
  if(action==='blackjack-deal'){
    const key=`${ctx.code}:${s.matchKey}:${s.roundNo}`;
    if(inFlightDeals.has(key))throw Error('配札処理中です。操作を重ねずにお待ちください。');
    inFlightDeals.add(key);
    try{await dealRound(ctx);clearHostStatus();}
    catch(err){hostStatusError(err);throw err;}
    finally{inFlightDeals.delete(key);}
    return true;
  }
  if(action==='blackjack-next-round'){await nextRound(ctx);clearHostStatus();return true;}
  if(action==='blackjack-retry-sync'){
    lastSyncErrorAt=0;
    if(s.stage==='betting')return onAction('blackjack-deal',ctx,data);
    await syncHost(ctx);
    if(hostRuntimeError)throw Error(hostRuntimeError);
    return true;
  }
  if(action==='blackjack-skip'&&s.stage==='player'){
    const next=clone(s),hand=currentHand(next);if(hand?.status==='playing')hand.status='stand';advanceTurn(next,ctx.room);next.updatedAt=Date.now();
    await ctx.store.blackjackHostPatch(ctx.code,{blackjack:next,[`blackjackActions/${roundKey(next.matchKey,next.roundNo)}/${currentUid(s)}`]:null});
    // Skipping an offline final player should also advance the dealer now,
    // not wait for another Realtime Database event.
    if(next.stage==='dealer'&&!hostBusy)await syncHost({...ctx,room:{...ctx.room,blackjack:next}});
    return true;
  }
  return false;
}

function needsHostSync(room){
  const s=bj(room);
  if(!s)return false;
  if(s.stage==='syncing')return !s.privateReady||readyToStart(room,s);
  if(s.stage==='betting')return readyToDeal(room,s);
  if(s.stage==='player')return Boolean(actionMap(room,s)[currentUid(s)])||offlineStalled(room,s);
  if(s.stage==='dealer')return true;
  if(s.stage==='settlement')return Boolean(s.settledAt)&&Date.now()-Number(s.settledAt)>=RESULT_REVEAL_MS;
  return false;
}

export const blackjackGame={
  id:'blackjack',icon:'🃏',title:'CASINO ブラックジャック',subtitle:'6デッキ・チップ制／HIT・STAND・DOUBLE・SPLIT',
  info:'スマホでベット・プレイ。配札・ディーラー・次ラウンドは自動。カジュアルディーラー（バースト率約25%目安）。',
  lobby:lobbyView,host:hostView,player:playerView,onAction,createMatch:createBlackjackMatch,syncHost,needsHostSync
};
