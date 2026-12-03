/**
 * 4U GAMES Blackjack one-device adapter.
 * Uses the *same* blackjackGame.player() markup, CSS and rules as multiplayer.
 * Room/host/player/store are simulated strictly in memory; no Firebase, localStorage,
 * or second copy of blackjack gameplay logic is used.
 */
import {blackjackGame} from './blackjack.js?v=00114';
import {roundKey} from './blackjack-data.js';

const HOST='bj-local-host';
const YOU='bj-local-player';
const CODE='LOCAL';
const copy=o=>JSON.parse(JSON.stringify(o));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

export function mountBlackjackSolo(root){
  let room={},privateData={},disposed=false,working=false,clicking=false,error='';
  let lastHTML='',timer=0;
  const setAt=(object,path,value)=>{
    const parts=path.split('/');let node=object;
    for(const key of parts.slice(0,-1))node=node[key]??={};
    const last=parts.at(-1);
    if(value===null)delete node[last];else node[last]=copy(value);
  };
  const store={
    async blackjackHostPatch(_code,patch){for(const [path,value] of Object.entries(patch))setAt(room,path,value);},
    async blackjackGetPrivate(){return copy(privateData);},
    async blackjackResetPrivate(_code,value){privateData=copy(value);},
    async blackjackSetDealerHand(_code,cards){privateData.dealerHand=copy(cards);},
    async blackjackDraw(_code,opId,count){
      privateData.draws??={};
      if(!privateData.draws[opId]){
        const position=Number(privateData.position)||0;
        const cards=privateData.shoe?.slice(position,position+count)||[];
        if(cards.length!==count)throw Error('山札が足りません。再戦してください。');
        privateData.position=position+count;
        privateData.draws[opId]={cards,remaining:privateData.shoe.length-privateData.position,at:Date.now()};
      }
      return copy(privateData.draws[opId]);
    },
    async blackjackSetReady(_code,match){setAt(room,`blackjackReady/${match}/${YOU}`,Date.now());},
    async blackjackPlaceBet(_code,key,amount){setAt(room,`blackjackBets/${key}/${YOU}`,Number(amount));},
    async blackjackSendAction(_code,key,payload){
      if(room.blackjackActions?.[key]?.[YOU])throw Error('操作を処理中です。');
      setAt(room,`blackjackActions/${key}/${YOU}`,payload);
    }
  };
  const ctxHost=()=>({room,store,uid:HOST,code:CODE});
  const ctxPlayer=()=>({room,store,uid:YOU,code:CODE});
  function initialize(){
    privateData={};error='';
    room={meta:{hostUid:HOST,gameId:'blackjack',phase:'playing',round:Date.now()},players:{[YOU]:{name:'あなた',joinedAt:1,online:true}}};
    room.blackjack=blackjackGame.createMatch(room,room.meta.round);
    lastHTML='';draw();
  }
  function draw(){
    if(disposed)return;
    const s=room.blackjack;
    const display=s?.stage==='settlement'||s?.stage==='final';
    const other=s?.stage==='syncing'?'準備中':s?.stage==='betting'?'ベット選択':s?.stage==='player'?'プレイ中':s?.stage==='dealer'?'ディーラー':'結果表示';
    const next=s?.stage==='settlement'?'<button class="solo-bj-next" type="button" data-solo-bj="next">次のラウンドへ ›</button>':s?.stage==='final'?'<button class="solo-bj-next" type="button" data-solo-bj="reset">最初からプレイ ›</button>':'';
    const html=`<div class="solo-bj-tools"><span>🃏 ${esc(other)} <small>${s?.stage==='syncing'?'':'ROUNDS '+(s?.roundNo||1)+'/10'}</small></span>${next}</div>
      ${error?`<div class="solo-bj-error" role="alert">${esc(error)}</div>`:''}
      <div class="blackjack-phone-layout">${blackjackGame.player(room,YOU)}</div>`;
    if(html!==lastHTML){lastHTML=html;root.innerHTML=html;}
  }
  async function pulse(){
    if(disposed||working||clicking)return;
    working=true;
    try{
      await blackjackGame.syncHost(ctxHost());
      const s=room.blackjack;
      if(s.stage==='syncing'&&s.privateReady){
        if(!room.blackjackReady?.[s.matchKey]?.[YOU])await blackjackGame.onAction('blackjack-ready',ctxPlayer(),{});
        if(room.blackjackReady?.[s.matchKey]?.[YOU])await blackjackGame.onAction('blackjack-open-betting',ctxHost(),{});
      } else if(s.stage==='betting'){
        const bet=room.blackjackBets?.[roundKey(s.matchKey,s.roundNo)]?.[YOU];
        if(bet)await blackjackGame.onAction('blackjack-deal',ctxHost(),{});
      }
      if(room.blackjack?.stage==='dealer')await blackjackGame.syncHost(ctxHost());
    }catch(e){error=e.message||String(e);console.error('Blackjack solo:',e);}
    finally{working=false;draw();}
  }
  async function onClick(e){
    const el=e.target.closest('button[data-action],button[data-solo-bj]');
    if(!el||disposed||clicking||el.disabled)return;
    const solo=el.dataset.soloBj;
    if(solo==='reset'){initialize();void pulse();return;}
    const action=solo==='next'?'blackjack-next-round':el.dataset.action;
    if(!action?.startsWith('blackjack-'))return;
    clicking=true;el.disabled=true;error='';
    try{
      const c=solo==='next'?ctxHost():ctxPlayer();
      const accepted=await blackjackGame.onAction(action,c,el.dataset);
      if(accepted!==true)throw Error('現在はその操作を受け付けられません。');
    }catch(e){error=e.message||String(e);console.error(e);}
    finally{clicking=false;draw();void pulse();}
  }
  root.addEventListener('click',onClick);
  initialize();void pulse();
  timer=setInterval(pulse,150);
  return ()=>{disposed=true;clearInterval(timer);root.removeEventListener('click',onClick);};
}
