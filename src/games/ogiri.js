/**
 * 4U GAMES 大喜利プラグイン v001
 * 既存のrooms/<code>を使う。新規ルーム作成・QR管理・匿名認証をしない。
 * 回答本文/票は ogiriPrivate に隔離し、hostの操作時のみ公開する。
 */
import {generatePrompt} from './ogiri-prompts.js';

const h = v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KINDS = ['text','draw'];
const draft = {roundKey:'',mode:'text',text:'',drawing:'',sending:false,error:'',canvas:null,pointer:null,painted:false};
const og = room=>({stage:'config',revealMode:'sequential',question:0,total:5,voting:true,used:[],...room?.meta?.ogiri});
const questionKey = room=>`${room.meta.round}_${og(room).question}`; // global match + question number
const answers = room=>room?.ogiriPublic?.[questionKey(room)]?.answers||{};
const submissions = room=>room?.ogiriSubmitted?.[questionKey(room)]||{};
const voters = room=>room?.ogiriVoted?.[questionKey(room)]||{};
const limit = n=>Math.max(1,Math.min(10,Number(n)||5));
const count = arr=>Object.keys(arr||{}).length;
const idRand=()=>crypto.randomUUID();
function participantList(room){return Object.entries(room?.players||{}).filter(([,v])=>v?.online).sort((a,b)=>(a[1].joinedAt||0)-(b[1].joinedAt||0));}
function answerCard(answer,showName,includeVotes=false,counts={}){
  if(!answer)return '';
  const safeId=h(answer.id);
  const content=answer.kind==='draw'&&/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(answer.value)
    ?`<img src="${h(answer.value)}" class="ogiri-drawing" alt="手書き回答"/>`
    :`<div class="ogiri-answer-text">${h(answer.value)}</div>`;
  return `<article class="ogiri-answer-card" data-answer-id="${safeId}">${showName&&answer.name?`<span class="ogiri-answer-name">${h(answer.name)}</span>`:''}${content}${includeVotes?`<div class="ogiri-vote-count">${Number(counts[answer.id]||0)}票</div>`:''}</article>`;
}
function hostView(room){
 const m=og(room), round=questionKey(room), list=participantList(room), submitted=submissions(room), revealed=answers(room);
 const revealedList=Object.values(revealed).sort((a,b)=>(a.revealIndex||0)-(b.revealIndex||0));
 const answered=list.filter(([uid])=>submitted[uid]).length;
 const progress=`<div class="ogiri-progress">第 ${m.question||1} / ${limit(m.total)} 問</div>`;
 if(m.stage==='config')return `<section class="ogiri-host"><div class="ogiri-top">🎤 語り場 大喜利</div><h2>ゲームの設定</h2>
  <p>参加しているスマホは、そのままゲームへ参加できます。</p>
  <div class="ogiri-setting"><b>発表方法</b><div class="ogiri-buttons">
    <button class="btn ${m.revealMode==='sequential'?'primary':'outline'}" data-action="ogiri-mode" data-value="sequential">1人ずつ発表</button>
    <button class="btn ${m.revealMode==='all'?'primary':'outline'}" data-action="ogiri-mode" data-value="all">匿名で一斉公開</button></div></div>
  <div class="ogiri-setting"><b>問題数</b><div class="ogiri-buttons">${[3,5,10].map(n=>`<button class="btn ${m.total===n?'primary':'outline'}" data-action="ogiri-total" data-value="${n}">${n}問</button>`).join('')}</div></div>
  <label class="ogiri-setting ogiri-check"><input type="checkbox" data-ogiri-voting ${m.voting?'checked':''}/> 投票でポイントを競う</label>
  <p class="ogiri-help">お題は内蔵データから自動作成（AI API料金なし）。1問ごとに締切と発表を進行します。</p>
  <button class="btn primary ogiri-big" data-action="ogiri-begin">▶ 開始</button></section>`;
 if(m.stage==='final'){
  const ranking=Object.entries(room.ogiriScores||{}).map(([uid,points])=>({name:room.players?.[uid]?.name||'参加者',points:Number(points)||0})).sort((a,b)=>b.points-a.points);
  return `<section class="ogiri-host"><div class="ogiri-top">🎤 語り場 大喜利</div><h2>🏆 最終結果</h2><div class="ogiri-rankings">${ranking.map((x,i)=>`<div><b>${i+1}位　${h(x.name)}</b><strong>${x.points} pt</strong></div>`).join('')||'<p>得点なしで終了しました。</p>'}</div><p class="ogiri-help">次はPC上部の「ゲーム一覧」から切り替えられます。</p></section>`;
 }
 const currentPrompt=`<div class="ogiri-topic"><span>${progress}</span><h2>${h(m.prompt||'お題準備中')}</h2></div>`;
 const countBlock=`<div class="ogiri-status">回答済み ${answered} / ${list.length} 人　${list.filter(([uid])=>!submitted[uid]).map(([,p])=>h(p.name)).join('・')||'全員提出済み'}</div>`;
 if(m.stage==='answering')return `<section class="ogiri-host"><div class="ogiri-top">✍️ 回答募集中</div>${currentPrompt}${countBlock}
  <div class="ogiri-buttons"><button class="btn outline" data-action="ogiri-refresh-topic" ${answered?'disabled':''}>別のお題に変更</button><button class="btn primary ogiri-big" data-action="ogiri-close" ${answered?'':'disabled'}>回答を締め切って発表へ</button></div></section>`;
 if(m.stage==='reveal')return `<section class="ogiri-host"><div class="ogiri-top">🎉 回答発表</div>${currentPrompt}
   <div class="ogiri-revealed ${m.revealMode==='sequential'?'ogiri-single':''}">${revealedList.length?(m.revealMode==='sequential'?revealedList.slice(-1):revealedList).map(a=>answerCard(a,m.revealMode==='sequential')).join(''):'<p class="ogiri-placeholder">次の回答を公開してください</p>'}</div>
   <p class="ogiri-help">公開：${revealedList.length} / ${(m.revealIds||[]).length} 人</p><div class="ogiri-buttons">
   ${m.revealMode==='sequential'&&revealedList.length<(m.revealIds||[]).length?'<button class="btn primary ogiri-big" data-action="ogiri-show-next">次の回答を表示</button>':''}${m.revealMode==='all'&&revealedList.length<(m.revealIds||[]).length?'<button class="btn primary ogiri-big" data-action="ogiri-show-all">全員分を公開する</button>':''}
   ${revealedList.length===(m.revealIds||[]).length?`<button class="btn primary ogiri-big" data-action="ogiri-after-reveal">${m.voting?'投票へ進む':'次の問題へ'}</button>`:''}</div></section>`;
 if(m.stage==='voting')return `<section class="ogiri-host"><div class="ogiri-top">🗳️ 投票中</div>${currentPrompt}<div class="ogiri-revealed">${revealedList.map(a=>answerCard(a,m.revealMode==='sequential')).join('')}</div>
 <p class="ogiri-status">投票済み：${count(voters)} 人</p><button class="btn primary ogiri-big" data-action="ogiri-count-votes">集計する</button></section>`;
 if(m.stage==='review')return `<section class="ogiri-host"><div class="ogiri-top">🏅 この問題の結果</div>${currentPrompt}<div class="ogiri-revealed">${revealedList.map(a=>answerCard(a,m.revealMode==='sequential',true,room.ogiriVoteCounts?.[questionKey(room)]||{})).join('')}</div>
  <button class="btn primary ogiri-big" data-action="ogiri-next">${m.question>=m.total?'最終ランキング':'次の問題へ'}</button></section>`;
 return `<section class="ogiri-host">同期中…</section>`;
}
function playerView(room,uid){
 const m=og(room), round=room.meta.round, rKey=`${round}:${m.question}:${uid}`, meSubmitted=Boolean(submissions(room)[uid]);
 if(draft.roundKey!==rKey){draft.roundKey=rKey;draft.mode='text';draft.text='';draft.drawing='';draft.error='';draft.painted=false;}
 if(m.stage==='config')return `<div class="ogiri-player"><h2>🎤 大喜利</h2><p>PCで開始するまでお待ちください。</p></div>`;
 if(m.stage==='final')return `<div class="ogiri-player"><h2>🏆 終了！</h2><p>最終結果をスクリーンで確認してください。</p></div>`;
 if(m.stage==='answering'){
  return `<div class="ogiri-player"><div class="ogiri-topic ogiri-topic-mobile"><span>第 ${m.question} / ${m.total} 問</span><h2>${h(m.prompt)}</h2></div>
  <div class="ogiri-buttons"><button class="btn ${draft.mode==='text'?'primary':'outline'}" data-action="ogiri-input-mode" data-value="text">文字入力</button><button class="btn ${draft.mode==='draw'?'primary':'outline'}" data-action="ogiri-input-mode" data-value="draw">手書き</button></div>
  ${draft.mode==='text'?`<textarea id="ogiri-text" maxlength="180" placeholder="面白い回答を入力しよう！" rows="5">${h(draft.text)}</textarea>`:
   `<canvas id="ogiri-canvas" width="720" height="380" aria-label="手書き回答欄"></canvas><button class="btn outline" data-action="ogiri-clear">手書きを消す</button>`}
  ${meSubmitted?'<p class="ogiri-success">回答を送信済みです。締切までは再送信できます。</p>':''}
  ${draft.error?`<p class="ogiri-error" role="alert">${h(draft.error)}</p>`:''}
  <div class="ogiri-send-status" role="status" aria-live="polite">${draft.sending?'送信しています…':''}</div>
  <button class="btn primary ogiri-big" data-action="ogiri-submit" ${draft.sending?'disabled':''}>${meSubmitted?'回答を更新する':'回答を送信'}</button>
  <p class="ogiri-help">回答は発表まで他の参加者には公開されません。</p></div>`;
 }
 if(m.stage==='voting'){
  const entries=Object.values(answers(room)).sort((a,b)=>(a.revealIndex||0)-(b.revealIndex||0));
  const myself=sessionStorage.getItem(`ogiri-answer-${room.meta.hostUid}-${questionKey(room)}-${uid}`)||'';
  const voted=Boolean(voters(room)[uid]);
  return `<div class="ogiri-player"><h2>🗳️ 一番面白かった回答は？</h2><p>自分以外の回答に1票を投じてください。</p>
  <div class="ogiri-vote-list">${entries.filter(a=>a.id!==myself).map(a=>`<button class="ogiri-vote-option" data-action="ogiri-vote" data-value="${h(a.id)}">${a.kind==='draw'?`<img src="${h(a.value)}" alt="手書きの回答"/>`:`<span>${h(a.value)}</span>`}</button>`).join('')||'<p>投票できる回答がありません。</p>'}</div>
  ${voted?'<p class="ogiri-success">投票済みです（締切まで変更可能）</p>':''}</div>`;
 }
 return `<div class="ogiri-player"><h2>🎉 ${m.stage==='reveal'?'スクリーンで発表中':'集計中'}</h2><p>手元のスマホはそのままで大丈夫です。</p></div>`;
}
const outGame={
 id:'ogiri',icon:'🎤',title:'語り場 大喜利',subtitle:'文字・手書き回答／順番発表・匿名一斉公開',
 info:'各スマホで回答し、ホストの操作でプロジェクターへ公開。5問＋投票集計に対応。',
 host:hostView,player:playerView,
 async onAction(action,ctx,data){
  const {room,store,uid,code}=ctx;const m=og(room);const isHost=room.meta.hostUid===uid;
  if(!action.startsWith('ogiri-'))return false;
  const change=async patch=>store.updateMeta(code,{ogiri:{...m,...patch}});
  const nextQuestion=async()=>{
    const prompt=generatePrompt(m.used||[]);
    await change({stage:'answering',question:(m.question||0)+1,prompt,used:[...(m.used||[]),prompt],revealIds:[]});
  };
  if(action==='ogiri-input-mode'){draft.mode=data.value==='draw'?'draw':'text';return true;}
  if(action==='ogiri-clear'){draft.drawing='';draft.painted=false;return true;}
  if(action==='ogiri-submit'&&m.stage==='answering'&&!isHost){
    const kind=draft.mode;const value=kind==='draw'?makeDrawing():draft.text.trim();
    if(!value||kind==='draw'&&!draft.painted)throw Error('回答を入力してください。');
    if(value.length>85000)throw Error('画像が大きすぎます。もう少し小さく描いてください。');
    draft.error='';draft.sending=true;
    try{
      const answerIdKey=`ogiri-answer-${room.meta.hostUid}-${questionKey(room)}-${uid}`;
      const id=sessionStorage.getItem(answerIdKey)||idRand();
      await store.ogiriSubmit(code,questionKey(room),{id,kind,value,createdAt:Date.now()});
      sessionStorage.setItem(answerIdKey,id);
    }finally{draft.sending=false;}
    return true;
  }
  if(action==='ogiri-vote'&&m.stage==='voting'&&!isHost){
    const id=data.value;
    const published=answers(room)[id];if(!published)throw Error('選択された回答は公開されていません。');
    const own=sessionStorage.getItem(`ogiri-answer-${room.meta.hostUid}-${questionKey(room)}-${uid}`);
    if(own===id)throw Error('自分の回答には投票できません。');
    await store.ogiriVote(code,questionKey(room),id);return true;
  }
  if(!isHost)return false;
  if(action==='ogiri-mode'&&m.stage==='config'&&['all','sequential'].includes(data.value))await change({revealMode:data.value});
  else if(action==='ogiri-total'&&m.stage==='config')await change({total:limit(data.value)});
  else if(action==='ogiri-voting'&&m.stage==='config')await change({voting:data.value==='true'});
  else if(action==='ogiri-begin'&&m.stage==='config'){
    // Reset prior match scores before generating the first prompt.
    await store.ogiriHostPatch(code,{'ogiriScores':null});
    await nextQuestion();
  }
  else if(action==='ogiri-refresh-topic'&&m.stage==='answering'&&!count(submissions(room))){
    const p=generatePrompt(m.used);await change({prompt:p,used:[...m.used,p]});
  }
  else if(action==='ogiri-close'&&m.stage==='answering'){
    const privateA=await store.ogiriGetAnswers(code,questionKey(room));
    const arr=Object.values(privateA||{});if(!arr.length)throw Error('まだ回答がありません。');
    const shuffled=arr.map(a=>a.id);
    for(let i=shuffled.length-1;i>0;i--){const r=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[shuffled[i],shuffled[r]]=[shuffled[r],shuffled[i]];}
    // Do not reveal all responses on close: wait for host's explicit show-all action.
    await change({stage:'reveal',revealIds:shuffled});
  }
  else if(action==='ogiri-show-all'&&m.stage==='reveal'&&m.revealMode==='all'){
    const privateA=await store.ogiriGetAnswers(code,questionKey(room));
    await publishAnswers(store,code,room,m.revealIds||[],privateA,undefined,false);
  }
  else if(action==='ogiri-show-next'&&m.stage==='reveal'&&m.revealMode==='sequential'){
    const privateA=await store.ogiriGetAnswers(code,questionKey(room));
    const publicA=answers(room);
    const id=(m.revealIds||[]).find(id=>!publicA[id]);
    if(id)await publishAnswers(store,code,room,[id],privateA,(m.revealIds||[]).indexOf(id),true);
  }
  else if(action==='ogiri-after-reveal'&&m.stage==='reveal'&&count(answers(room))>0){
    if(count(answers(room))<(m.revealIds||[]).length)throw Error('すべての回答を公開してください。');
    if(m.voting)await change({stage:'voting'});else await change({stage:'review'});
  }
  else if(action==='ogiri-count-votes'&&m.stage==='voting'){
    const [privateA,privateV]=await Promise.all([store.ogiriGetAnswers(code,questionKey(room)),store.ogiriGetVotes(code,questionKey(room))]);
    const ownership=Object.fromEntries(Object.entries(privateA||{}).map(([owner,a])=>[a.id,owner]));
    const counts={},scores={...(room.ogiriScores||{})};
    for(const a of Object.values(answers(room)))counts[a.id]=0;
    for(const [voter,target] of Object.entries(privateV||{})){
      const owner=ownership[target];if(!owner||owner===voter||counts[target]===undefined)continue;
      counts[target]++;scores[owner]=(scores[owner]||0)+1;
    }
    // Prevent a second vote-count click from applying the same votes twice.
    if(room.ogiriVoteCounts?.[questionKey(room)])return true;
    await store.ogiriHostPatch(code,{[`ogiriScores`]:scores,[`ogiriVoteCounts/${questionKey(room)}`]:counts,
      'meta/ogiri':{...m,stage:'review'}});
  }
  else if(action==='ogiri-next'&&m.stage==='review'){
    if(m.question>=m.total)await change({stage:'final'});
    else await nextQuestion();
  }
  return true;
 }
};
async function publishAnswers(store,code,room,ids,privateAnswers,atIndex,showNames){
 const original=Object.entries(privateAnswers||{});
 const updates={};
 for(const [i,id] of ids.entries()){
  const found=original.find(([,a])=>a.id===id);if(!found)continue;
  const [uid,a]=found;
  updates[`ogiriPublic/${questionKey(room)}/answers/${id}`]={id,kind:a.kind,value:a.value,revealIndex:atIndex??i,...(showNames?{name:room.players?.[uid]?.name||'参加者'}:{})};
 }
 if(Object.keys(updates).length)await store.ogiriHostPatch(code,updates);
}
function makeDrawing(){
 const c=document.querySelector('#ogiri-canvas');if(!c)return draft.drawing;
 draft.drawing=c.toDataURL('image/jpeg',0.68);return draft.drawing;
}
function initOgiriCanvas(root=document){
 const canvas=root.querySelector('#ogiri-canvas');if(!canvas||canvas.dataset.inited)return;
 canvas.dataset.inited='1';const context=canvas.getContext('2d');
 function reset(){context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);}
 reset();
 if(draft.drawing){const img=new Image();img.onload=()=>context.drawImage(img,0,0,canvas.width,canvas.height);img.src=draft.drawing;}
 const pt=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
 let last=null;
 canvas.addEventListener('pointerdown',e=>{e.preventDefault();canvas.setPointerCapture(e.pointerId);last=pt(e);context.fillStyle='#1d3553';context.beginPath();context.arc(last.x,last.y,4,0,7);context.fill();draft.painted=true;});
 canvas.addEventListener('pointermove',e=>{if(!last)return;e.preventDefault();const now=pt(e);context.strokeStyle='#1d3553';context.lineWidth=7;context.lineCap='round';context.beginPath();context.moveTo(last.x,last.y);context.lineTo(now.x,now.y);context.stroke();last=now;});
 function up(){if(last){last=null;draft.drawing=canvas.toDataURL('image/jpeg',0.68);}}
 canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('lostpointercapture',up);
}
function afterRender(app){initOgiriCanvas(app);}
function onInput(el){if(el.id==='ogiri-text')draft.text=el.value;}
export const ogiriGame=outGame;
export const ogiriUI={
 afterRender,onInput,
 setSendError(message){draft.error=String(message||'送信に失敗しました。');draft.sending=false;},
 clearSendError(){draft.error='';},
 getSendError(){return draft.error;}
};
