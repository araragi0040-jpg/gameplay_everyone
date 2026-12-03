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
const betIsValid=(room,state,uid,amount)=>{
  const n=Number(amount);
  return activeForBet(room,state,uid)&&BLACKJACK_BETS.includes(n)&&n<=Number(state.players?.[uid]?.chips||0);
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
      el.textContent='処理エラー：'+hostRuntimeError+'　';
      const button=document.createElement('button');button.type='button';button.className='btn outline';
      button.dataset.action='blackjack-retry-sync';button.textContent='再試行';
      el.append(button);el.hidden=false;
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
function activeForBet(room,state,uid){return Number(state.players?.[uid]?.chips||0)>=BLACKJACK_MIN_BET&&room?.players?.[uid]?.online===true;}
function fmtChips(v){const n=Number(v)||0;return Number.isInteger(n)?n.toLocaleString('ja-JP'):n.toFixed(1);}
function totalLabel(cards){const v=handValue(cards);return v.bust?'BUST':String(v.total);}
function cardView(card,hidden=false){
  if(hidden)return '<span class="bj-card bj-card-back" aria-label="伏せ札">4U</span>';
  const c=parseCard(card),red=c.suitId==='H'||c.suitId==='D';
  return `<span class="bj-card ${red?'red':''}" aria-label="${h(c.rank+c.symbol)}"><b>${h(c.rank)}</b><i>${h(c.symbol)}</i></span>`;
}
function cardsView(cards=[],hiddenCount=0){return `<div class="bj-cards">${cards.map(c=>cardView(c)).join('')}${Array.from({length:hiddenCount},()=>cardView('',true)).join('')}</div>`;}
function resultLabel(hand){return hand?.label||({blackjack:'BLACKJACK',win:'WIN',push:'PUSH',lose:'LOSE',bust:'BUST'}[hand?.result]||'');}

export function createBlackjackMatch(room,matchKey){
  clearHostStatus();
  const seats=onlineParticipants(room).slice(0,8).map(([uid])=>uid);
  const players={};
  for(const uid of seats)players[uid]={chips:BLACKJACK_START_CHIPS,bet:0,hands:[],roundDelta:0,roundStatus:'waiting'};
  return {
    version:1,stage:'syncing',matchKey:String(matchKey),roundNo:0,totalRounds:BLACKJACK_TOTAL_ROUNDS,
    decks:BLACKJACK_DECKS,cutRemaining:BLACKJACK_CUT_REMAINING,startChips:BLACKJACK_START_CHIPS,
    seats,players,dealer:{cards:[],hiddenCount:0,status:'waiting'},currentSeat:0,currentHand:0,currentUid:'',turnToken:0,
    shoeRemaining:BLACKJACK_DECKS*52,privateReady:false,message:'スマホの同期を待っています。',updatedAt:Date.now()
  };
}

function lobbyView(){
  return `<div class="bj-lobby"><div><b>🃏 6デッキ・シュー制</b><span>残り約25%で次ラウンド前に自動シャッフル</span></div><div><b>💰 1,000チップ</b><span>10ラウンド終了時の所持チップで順位決定</span></div><div><b>🎯 基本ルール</b><span>HIT / STAND / DOUBLE / SPLIT、BJ 3:2、S17</span></div></div>`;
}

function hostView(room){
  const s=bj(room);
  if(!s)return '<section class="bj-host"><p>ブラックジャックを準備しています…</p></section>';
  const ready=readyMap(room,s);
  const readySeats=s.seats.filter(uid=>ready[uid]&&room.players?.[uid]?.online===true);
  const missing=s.seats.filter(uid=>!ready[uid]||room.players?.[uid]?.online!==true);
  if(s.stage==='syncing')return `<section class="bj-host"><div class="bj-host-title"><span>♠ CASINO 4U</span><h2>BLACKJACK</h2></div>
    <div class="bj-sync"><strong>端末同期 ${readySeats.length} / ${s.seats.length}</strong><p>${missing.length?`待機：${missing.map(uid=>h(nameOf(room,uid))).join('・')}`:'全員の準備が完了しました。'}</p><small>山札：${s.privateReady?'準備完了 ✓':'準備中…'}</small></div>
    <button class="btn primary bj-host-mainbtn" data-action="blackjack-open-betting" ${readySeats.length===s.seats.length&&s.seats.length&&s.privateReady?'':'disabled'}>テーブルを開始</button>
    <div class="bj-host-runtime-status" role="alert" ${hostRuntimeError?'':'hidden'}>${hostRuntimeError?'処理エラー：'+h(hostRuntimeError)+'　<button class="btn outline" data-action="blackjack-retry-sync">再試行</button>':''}</div></section>`;
  if(s.stage==='final')return finalHost(room,s);
  const dealerCards=s.dealer?.cards||[];
  const dealerTotal=s.dealer?.hiddenCount?`${dealerCards.length?totalLabel(dealerCards):'-'} + ?`:dealerCards.length?totalLabel(dealerCards):'-';
  const current=currentUid(s);
  const bets=betMap(room,s);
  const {eligible,accepted,skipped}=betParticipants(room,s);
  const mayDeal=accepted.length>0;
  const skipNames=skipped.map(uid=>nameOf(room,uid));
  const runtimeMessage=hostRuntimeError?`処理エラー：${h(hostRuntimeError)}`:'';

  return `<section class="bj-host"><div class="bj-table-head"><div><span>ROUND ${s.roundNo} / ${s.totalRounds}</span><b>${stageText(s.stage)}</b></div><div class="bj-shoe">🂠 残り ${Number(s.shoeRemaining)||0} 枚</div></div>
    <div class="bj-dealer"><div class="bj-seat-label">DEALER <strong>${dealerTotal}</strong></div>${cardsView(dealerCards,Number(s.dealer?.hiddenCount)||0)}</div>
    <div class="bj-player-grid">${s.seats.map(uid=>hostPlayerCard(room,s,uid,current,bets)).join('')}</div>
    ${s.stage==='betting'?`<div class="bj-host-controls"><div><b>ベット確定 ${accepted.length} / ${eligible.length}人</b><small>${!mayDeal?(eligible.length?'少なくとも1人のスマホでベットを選んでください。選択済みなのに反映されない場合はFirebaseルールを確認してください。':'参加者がオフライン、またはベット可能なチップがありません。接続状態を確認してください。'):skipNames.length?'未ベット：'+h(skipNames.join('・'))+'（配札すると今回は見送り）':'全員のベットがそろいました。'} ${s.seats.some(uid=>room.players?.[uid]?.online!==true)?'切断中の参加者もこのラウンドは見送りになります。':''}</small></div><button class="btn primary bj-host-mainbtn" data-action="blackjack-deal" ${mayDeal?'':'disabled'}>${skipNames.length?'ベット済みの人にカードを配る':'カードを配る'}</button></div>`:''}
    <div class="bj-host-runtime-status" role="alert" ${runtimeMessage?'':'hidden'}>${runtimeMessage}${runtimeMessage?'　<button class="btn outline" data-action="blackjack-retry-sync">再試行</button>':''}</div>
    ${s.stage==='player'&&current&&room.players?.[current]?.online!==true?`<div class="bj-host-controls warning"><div><b>${h(nameOf(room,current))} さんが切断中</b><small>復帰を待つか、この手をスタンド扱いにして進行できます。</small></div><button class="btn secondary" data-action="blackjack-skip">スタンド扱いで進める</button></div>`:''}
    ${s.stage==='dealer'?`<div class="bj-host-controls"><div><b>ディーラーが自動でプレイしています</b><small>全員の操作完了後、自動で追加カードを引き、勝敗とチップを精算します。進まない場合は再試行できます。</small></div><button class="btn secondary" data-action="blackjack-retry-sync">ディーラーの進行を再試行</button></div>`:''}
    ${s.stage==='settlement'?`<div class="bj-host-controls"><div><b>ラウンド結果</b><small>各スマホにも結果が表示されています。</small></div><button class="btn primary bj-host-mainbtn" data-action="blackjack-next-round">${s.roundNo>=s.totalRounds?'最終結果へ':'次のラウンド'}</button></div>`:''}
    <p class="bj-message">${h(s.message||'')}</p></section>`;
}

function hostPlayerCard(room,s,uid,current,bets){
  const p=s.players?.[uid]||{};
  const hands=p.hands||[];
  const isTurn=s.stage==='player'&&uid===current;
  const offline=room.players?.[uid]?.online!==true;
  const bet=s.stage==='betting'?Number(bets[uid]||0):Number(p.bet||0);
  return `<article class="bj-seat ${isTurn?'turn':''} ${offline?'offline':''}"><header><span>${h(nameOf(room,uid))}${offline?'（切断）':''}</span><strong>💰 ${fmtChips(p.chips)}</strong></header>
    <div class="bj-seat-bet">BET ${bet?fmtChips(bet):'-'}</div>
    ${hands.length?hands.map((hand,i)=>`<div class="bj-hand ${isTurn&&i===s.currentHand?'active':''}">${hands.length>1?`<small>HAND ${i+1}</small>`:''}${cardsView(hand.cards||[])}<div class="bj-hand-foot"><b>${totalLabel(hand.cards||[])}</b><span class="result ${h(hand.result||'')}">${h(resultLabel(hand))}</span><em>BET ${fmtChips(hand.bet||0)}</em></div></div>`).join(''):`<div class="bj-empty-hand">${p.roundStatus==='eliminated'?'チップ不足':p.roundStatus==='sittingOut'?'このラウンドは休み':'待機中'}</div>`}
    ${Number(p.roundDelta)?`<div class="bj-delta ${p.roundDelta>0?'plus':'minus'}">${p.roundDelta>0?'+':''}${fmtChips(p.roundDelta)}</div>`:''}</article>`;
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
    if(Number(me.chips)<BLACKJACK_MIN_BET)return `<section class="bj-phone bj-center"><div class="bj-phone-top"><b>ROUND ${s.roundNo}</b><span>💰 ${fmtChips(me.chips)}</span></div><h2>チップ不足</h2><p>最低ベット${BLACKJACK_MIN_BET}チップ未満のため、このラウンドは観戦です。</p></section>`;
    if(room.players?.[uid]?.online!==true)return '';
    return `<section class="bj-phone"><div class="bj-phone-top"><b>ROUND ${s.roundNo} / ${s.totalRounds}</b><span>💰 ${fmtChips(me.chips)}</span></div><div class="bj-phone-stage"><small>PLACE YOUR BET</small><h2>${selected?`BET ${fmtChips(selected)}`:'ベットを選択'}</h2><div class="bj-bet-grid">${BLACKJACK_BETS.map(n=>`<button data-action="blackjack-bet" data-value="${n}" class="${selected===n?'selected':''}" ${n>Number(me.chips)?'disabled':''}>${n}</button>`).join('')}</div><p>PCホストが全員のベットを確認するとカードが配られます。</p></div></section>`;
  }
  const current=currentUid(s),isTurn=s.stage==='player'&&current===uid,pending=Boolean(actionMap(room,s)[uid]);
  const hands=me.hands||[],active=hands[s.currentHand];
  const canDouble=isTurn&&active&&active.status==='playing'&&active.cards?.length===2&&Number(me.chips)>=Number(active.bet)&&!pending;
  const canSplit=isTurn&&active&&active.status==='playing'&&active.cards?.length===2&&hands.length===1&&canSplitCards(active.cards)&&Number(me.chips)>=Number(active.bet)&&!pending;
  return `<section class="bj-phone"><div class="bj-phone-top"><b>ROUND ${s.roundNo} / ${s.totalRounds}</b><span>💰 ${fmtChips(me.chips)}</span></div>
    <div class="bj-phone-dealer"><span>DEALER</span>${cardsView(s.dealer?.cards||[],Number(s.dealer?.hiddenCount)||0)}</div>
    <div class="bj-phone-hands">${hands.length?hands.map((hand,i)=>`<div class="bj-phone-hand ${isTurn&&i===s.currentHand?'active':''}"><div class="bj-phone-hand-title"><span>${hands.length>1?`HAND ${i+1}`:'YOUR HAND'}</span><b>${totalLabel(hand.cards||[])}</b></div>${cardsView(hand.cards||[])}<div class="bj-phone-hand-result">${h(resultLabel(hand))}${hand.bet?`　BET ${fmtChips(hand.bet)}`:''}</div></div>`).join(''):`<div class="bj-phone-wait">${me.roundStatus==='sittingOut'?'このラウンドは休みです':'カードを待っています…'}</div>`}</div>
    <div class="bj-turn-info">${turnMessage(room,s,uid,pending)}</div>
    ${isTurn&&active?.status==='playing'?`<div class="bj-controls"><button data-action="blackjack-hit" ${pending?'disabled':''}>HIT<small>もう1枚</small></button><button data-action="blackjack-stand" ${pending?'disabled':''}>STAND<small>止める</small></button><button data-action="blackjack-double" ${canDouble?'':'disabled'}>DOUBLE<small>倍賭け</small></button><button data-action="blackjack-split" ${canSplit?'':'disabled'}>SPLIT<small>分ける</small></button></div>`:''}
    ${s.stage==='settlement'?`<div class="bj-round-result ${Number(me.roundDelta)>0?'plus':Number(me.roundDelta)<0?'minus':''}">${Number(me.roundDelta)>0?'+':''}${fmtChips(me.roundDelta)} chips</div>`:''}</section>`;
}

function turnMessage(room,s,uid,pending){
  if(s.stage==='dealer')return 'ディーラーがカードを引いています…';
  if(s.stage==='settlement')return 'ラウンド終了。PCで次のラウンドへ進みます。';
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
    p.roundStatus=Number(p.chips)<BLACKJACK_MIN_BET?'eliminated':room.players?.[uid]?.online===true?'betting':'sittingOut';
  }
  s.dealer={cards:[],hiddenCount:0,status:'waiting'};s.currentSeat=0;s.currentHand=0;s.currentUid='';s.turnToken=(Number(s.turnToken)||0)+1;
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
    if(!active.includes(uid)){p.bet=0;p.hands=[];p.roundStatus=Number(p.chips)<BLACKJACK_MIN_BET?'eliminated':'sittingOut';continue;}
    const amount=Number(bets[uid]);p.chips-=amount;p.bet=amount;p.roundStatus='playing';
    const cards=[first[uid],second[uid]],natural=isNaturalBlackjack(cards,false);
    p.hands=[{cards,bet:amount,status:natural?'blackjack':'playing',result:'',label:'',payout:0,fromSplit:false}];
  }
  s.dealer={cards:[dealerUp],hiddenCount:1,status:'hidden'};s.shoeRemaining=draw.remaining;s.message=(shoe.reshuffled?'新しいシューで配り直しました。':'カードを配りました。')+(skipped.length?` 未ベット ${skipped.length}人は今回見送り。`:'');s.updatedAt=Date.now();
  const dealerNatural=isNaturalBlackjack([dealerUp,dealerHole],false);
  if(dealerNatural){
    await settle(ctx,s,[dealerUp,dealerHole],draw.remaining,'ディーラー BLACKJACK');
    return;
  }
  const pos=findNextPlayable(s,0,0);
  if(!pos){await settle(ctx,s,[dealerUp,dealerHole],draw.remaining,'ナチュラルブラックジャックを判定しました。');return;}
  else{s.stage='player';s.currentSeat=pos.seat;s.currentHand=pos.hand;s.currentUid=s.seats[pos.seat];s.turnToken++;s.message=`${nameOf(ctx.room,s.seats[pos.seat])} さんの番です。`;}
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
  if(next){s.stage='player';s.currentSeat=next.seat;s.currentHand=next.hand;s.currentUid=s.seats[next.seat];s.turnToken++;s.message=`${nameOf(room,s.seats[next.seat])} さんの番です。`;}
  else{s.stage='dealer';s.currentSeat=0;s.currentHand=0;s.currentUid='';s.turnToken++;s.message='ディーラーのターンです。';}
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
    if(hand.cards.length!==2||Number(p.chips)<Number(hand.bet)){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
    p.chips-=hand.bet;hand.bet*=2;
    const draw=await ctx.store.blackjackDraw(ctx.code,request.id,1,s.matchKey);hand.cards.push(draw.cards[0]);s.shoeRemaining=draw.remaining;
    const v=handValue(hand.cards);hand.status=v.bust?'bust':'stand';if(v.bust){hand.result='bust';hand.label='BUST';}
  }else if(type==='split'){
    if((p.hands||[]).length!==1||!canSplitCards(hand.cards)||Number(p.chips)<Number(hand.bet)){await ctx.store.blackjackHostPatch(ctx.code,{[path]:null});return;}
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
  s.updatedAt=Date.now();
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
    while(handValue(dealer).total<17){ // S17: also stand on soft 17.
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
  s.dealer={cards:dealerCards,hiddenCount:0,status:handValue(dealerCards).bust?'bust':'stand'};s.shoeRemaining=remaining;
  for(const uid of s.seats){
    const p=s.players[uid],before=Number(p.chips)||0;let payout=0,totalBet=0;
    for(const hand of p.hands||[]){
      totalBet+=Number(hand.bet)||0;
      const r=resolveHand(hand.cards||[],Number(hand.bet)||0,dealerCards,{fromSplit:Boolean(hand.fromSplit)});
      hand.result=r.result;hand.label=r.label;hand.payout=r.payout;hand.status=hand.status==='bust'?'bust':'done';payout+=r.payout;
    }
    p.chips=before+payout;p.roundDelta=payout-totalBet;p.roundStatus=(p.hands||[]).length?'done':p.roundStatus;
  }
  s.stage='settlement';s.currentUid='';s.message=message;s.turnToken++;s.updatedAt=Date.now();
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[`blackjackActions/${roundKey(s.matchKey,s.roundNo)}`]:null});
}

async function nextRound(ctx){
  const s=clone(bj(ctx.room));if(!s||s.stage!=='settlement')return;
  const canContinue=s.seats.some(uid=>Number(s.players?.[uid]?.chips||0)>=BLACKJACK_MIN_BET);
  if(s.roundNo>=s.totalRounds||!canContinue){s.stage='final';s.message='ゲーム終了';s.updatedAt=Date.now();await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s});return;}
  s.roundNo++;s.stage='betting';s.message='各スマホでベットを選んでください。';resetRoundPlayers(s,ctx.room);s.updatedAt=Date.now();
  const shoe=await ensurePrivate(ctx,s,false);s.shoeRemaining=shoe.remaining;if(shoe.reshuffled)s.message='シューをシャッフルしました。ベットを選んでください。';
  await ctx.store.blackjackHostPatch(ctx.code,{blackjack:s,[`blackjackBets/${roundKey(s.matchKey,s.roundNo)}`]:null,[`blackjackActions/${roundKey(s.matchKey,s.roundNo)}`]:null});
}

async function syncHost(ctx){
  const s=bj(ctx.room);if(!s||ctx.room.meta?.hostUid!==ctx.uid||ctx.room.meta?.gameId!=='blackjack'||ctx.room.meta?.phase!=='playing'||hostBusy)return;
  // Back off following errors so repeated room renders do not flood Firebase.
  if(lastSyncErrorAt && Date.now()-lastSyncErrorAt<DEAL_RETRY_WAIT_MS)return;
  hostBusy=true;
  try{
    if(s.stage==='syncing'&&!s.privateReady){const shoe=await ensurePrivate(ctx,s,true);await ctx.store.blackjackHostPatch(ctx.code,{'blackjack/privateReady':true,'blackjack/shoeRemaining':shoe.remaining,'blackjack/updatedAt':Date.now()});clearHostStatus();return;}
    if(s.stage==='dealer'){await playDealer(ctx,clone(s));clearHostStatus();return;}
    if(s.stage==='player'){
      const uid=currentUid(s),request=actionMap(ctx.room,s)[uid];
      if(request){
        const dealerStage=await processPlayerAction(ctx,clone(s),uid,request);
        // Critical: the last player's STAND/HIT/DOUBLE/SPLIT must complete
        // the dealer automatically within this same host task.
        if(dealerStage?.stage==='dealer')await playDealer(ctx,dealerStage);
        clearHostStatus();
      }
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
    if(!BLACKJACK_BETS.includes(amount)||amount>chips)throw Error('選択できないベットです。');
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
  if(s.stage==='dealer'||(s.stage==='syncing'&&!s.privateReady))return true;
  if(s.stage==='player')return Boolean(actionMap(room,s)[currentUid(s)]);
  return false;
}

export const blackjackGame={
  id:'blackjack',icon:'🃏',title:'CASINO ブラックジャック',subtitle:'6デッキ・チップ制／HIT・STAND・DOUBLE・SPLIT',
  info:'全員が同じディーラーと勝負。1,000チップ開始、10ラウンド終了時の所持チップで順位を競います。',
  lobby:lobbyView,host:hostView,player:playerView,onAction,createMatch:createBlackjackMatch,syncHost,needsHostSync
};
