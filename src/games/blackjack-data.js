/** 4U GAMES Blackjack shared rules/data — no Firebase access here. */
export const BLACKJACK_DECKS = 6;
export const BLACKJACK_START_CHIPS = 1000;
export const BLACKJACK_TOTAL_ROUNDS = 10;
export const BLACKJACK_CUT_REMAINING = 78; // 6-deck shoe: reshuffle before next round around 75% penetration.
export const BLACKJACK_MIN_BET = 10;
export const BLACKJACK_BETS = [10, 50, 100, 200];

export const SUITS = [
  {id:'S',symbol:'♠',name:'spades'},
  {id:'H',symbol:'♥',name:'hearts'},
  {id:'D',symbol:'♦',name:'diamonds'},
  {id:'C',symbol:'♣',name:'clubs'}
];
export const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];

export function createShoe(decks=BLACKJACK_DECKS){
  const cards=[];
  for(let d=0;d<decks;d++)for(const suit of SUITS)for(const rank of RANKS)cards.push(`${suit.id}:${rank}`);
  shuffle(cards);
  return cards;
}

export function shuffle(array){
  for(let i=array.length-1;i>0;i--){
    const j=randomInt(i+1);
    [array[i],array[j]]=[array[j],array[i]];
  }
  return array;
}

function randomInt(max){
  if(max<=1)return 0;
  const c=globalThis.crypto;
  if(!c?.getRandomValues)return Math.floor(Math.random()*max);
  // Rejection sampling avoids modulo bias while retaining browser-only simplicity.
  const limit=Math.floor(0x100000000/max)*max;
  const buf=new Uint32Array(1);
  do{c.getRandomValues(buf);}while(buf[0]>=limit);
  return buf[0]%max;
}

export function parseCard(card){
  const [suitId,rank]=String(card||'').split(':');
  const suit=SUITS.find(x=>x.id===suitId)||SUITS[0];
  return {suitId:suit.id,symbol:suit.symbol,name:suit.name,rank:RANKS.includes(rank)?rank:'?'};
}

export function rankValue(rank){
  if(rank==='A')return 11;
  if(['K','Q','J'].includes(rank))return 10;
  return Number(rank)||0;
}

export function handValue(cards=[]){
  let total=0,aces=0;
  for(const card of cards){
    const {rank}=parseCard(card);
    total+=rankValue(rank);
    if(rank==='A')aces++;
  }
  let reduced=0;
  while(total>21&&aces>0){total-=10;aces--;reduced++;}
  return {total,soft:aces>0,bust:total>21,acesReduced:reduced};
}

export function isNaturalBlackjack(cards=[],fromSplit=false){
  return !fromSplit&&cards.length===2&&handValue(cards).total===21;
}

export function canSplitCards(cards=[]){
  if(cards.length!==2)return false;
  return parseCard(cards[0]).rank===parseCard(cards[1]).rank;
}

/** Returns result and total payout when the wager has already been deducted from chips. */
export function resolveHand(cards,bet,dealerCards,{fromSplit=false}={}){
  const player=handValue(cards);
  const dealer=handValue(dealerCards);
  const natural=isNaturalBlackjack(cards,fromSplit);
  const dealerNatural=isNaturalBlackjack(dealerCards,false);
  if(player.bust)return {result:'lose',payout:0,label:'BUST'};
  if(natural&&dealerNatural)return {result:'push',payout:bet,label:'PUSH'};
  if(natural)return {result:'blackjack',payout:bet*2.5,label:'BLACKJACK'};
  if(dealerNatural)return {result:'lose',payout:0,label:'LOSE'};
  if(dealer.bust)return {result:'win',payout:bet*2,label:'WIN'};
  if(player.total>dealer.total)return {result:'win',payout:bet*2,label:'WIN'};
  if(player.total<dealer.total)return {result:'lose',payout:0,label:'LOSE'};
  return {result:'push',payout:bet,label:'PUSH'};
}

export function roundKey(matchKey,roundNo){return `${matchKey}_${roundNo}`;}
