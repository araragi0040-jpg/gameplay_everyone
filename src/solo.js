/* 4U GAMES v001.11 — one-device, local-only test and solo practice hub.
 * Does not initialize Firebase, create a room, or mutate global multiplayer data.
 * New games add an adapter in SOLO_GAMES with mount(container) => cleanup() .
 */
import {generatePrompt} from './games/ogiri-prompts.js';
import {BOARD, ERASER_COLORS, initialEraserMatch, fireEraser, advanceEraserMatch, aimFromDrag, describeMatch} from './games/eraser-engine.js?v=00110';

const app=document.getElementById('solo-app');
const encode=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let cleanup=()=>{},activeGame='';
const SOLO_GAMES=[
 {id:'tap',icon:'⚡',title:'連打チャレンジ',subtitle:'20秒スコアアタック',mount:mountTap},
 {id:'vote',icon:'🗳️',title:'みんなの投票',subtitle:'1人で投票・結果表示のテスト',mount:mountVote},
 {id:'ogiri',icon:'🎤',title:'語り場 大喜利',subtitle:'お題→文字・手書き→発表',mount:mountOgiri},
 {id:'eraser_flick',icon:'🧽',title:'消しゴム飛ばし',subtitle:'仮想相手と対戦（最大4人配置）',mount:mountEraser},
 {id:'tetris_battle',icon:'🏆',title:'テトリス対戦',subtitle:'自分の盤面を1人で練習',mount:mountTetris},
 {id:'tetris',icon:'🧱',title:'RETRO BLOCK テトリス',subtitle:'1人用の盤面・操作を確認',mount:mountTetris}
];
function header(game){return `<header class="solo-header"><button class="solo-back" data-nav="home">〈 ゲーム一覧</button><strong>${encode(game.icon)} ${encode(game.title)}</strong><button class="solo-restart" data-nav="restart">↻</button></header>`;}
function showHome(){cleanup();cleanup=()=>{};activeGame='';document.body.classList.remove('solo-in-game','solo-immersive');app.innerHTML=`<div class="solo-home">
  <div class="solo-brand">4U GAMES <span>ONE DEVICE</span></div><h1>1台でお試しプレイ</h1>
  <p>PCや別のスマホは不要。ゲームの操作やルールを手元だけで確認できます。</p>
  <div class="solo-banner">📱 ルーム作成なし　／　Firebase通信なし　／　練習記録は保存されません</div>
  <div class="solo-grid">${SOLO_GAMES.map(g=>`<button class="solo-game-card" data-start="${g.id}"><span class="solo-game-icon">${g.icon}</span><span><strong>${encode(g.title)}</strong><small>${encode(g.subtitle)}</small></span><b>›</b></button>`).join('')}</div>
  <p class="solo-small">複数人対戦の通信試験は、従来どおりPCと複数のスマホが必要です。ここでは1人操作とゲーム進行の確認ができます。</p><a href="./" class="solo-link">通常の4U GAMESに戻る</a>
 </div>`;}
function startGame(id){const game=SOLO_GAMES.find(g=>g.id===id);if(!game)return;cleanup();cleanup=()=>{};activeGame=id;document.body.classList.add('solo-in-game');document.body.classList.toggle('solo-immersive',['tetris','tetris_battle','eraser_flick'].includes(id));app.innerHTML=header(game)+'<main class="solo-content" id="solo-play"></main>';try{cleanup=game.mount(document.getElementById('solo-play'))||(()=>{});}catch(err){document.getElementById('solo-play').innerHTML=`<div class="solo-message solo-error">開始できませんでした：${encode(err.message)}</div>`;console.error(err);}}
app.addEventListener('click',e=>{const start=e.target.closest('[data-start]');if(start){startGame(start.dataset.start);return;}const nav=e.target.closest('[data-nav]');if(nav){if(nav.dataset.nav==='home')showHome();else if(nav.dataset.nav==='restart')startGame(activeGame);}});
window.addEventListener('pagehide',()=>cleanup());

function mountTap(root){let taps=0,remaining=20,started=false,finished=false,timer=null;
 root.innerHTML=`<section class="solo-card solo-tap-card"><div class="solo-label">20秒間の1人チャレンジ</div><h2>⚡ 連打チャレンジ</h2><div class="solo-tap-value" id="solo-taps">0</div><p class="solo-muted">残り <strong id="solo-tap-time">20</strong> 秒</p><button id="solo-tap-button" class="solo-tap-button">タップ！<span>⚡</span></button><div class="solo-message" id="solo-tap-note">最初のタップでカウント開始</div></section>`;
 const b=root.querySelector('#solo-tap-button'),count=root.querySelector('#solo-taps'),time=root.querySelector('#solo-tap-time'),note=root.querySelector('#solo-tap-note');
 b.addEventListener('click',()=>{if(finished)return;if(!started){started=true;note.textContent='連打中！';timer=setInterval(()=>{remaining--;time.textContent=remaining;if(remaining<=0){clearInterval(timer);timer=null;finished=true;b.disabled=true;note.textContent=`終了！ ${taps}点獲得`; }},1000);}count.textContent=++taps;});
 return ()=>clearInterval(timer);
}
function mountVote(root){const opts=[['🍖','焼肉'],['🍣','寿司'],['🍗','唐揚げ'],['🍕','ピザ']];let chosen=-1;
 root.innerHTML=`<section class="solo-card"><div class="solo-label">投票画面・集計画面のテスト</div><h2>🗳️ 今日食べたいものは？</h2><p class="solo-muted">好きなものを選ぶと、その場で集計を確認できます。</p><div class="solo-options">${opts.map(([emoji,name],i)=>`<button class="solo-choice" data-choice="${i}">${emoji} ${name}</button>`).join('')}</div><div id="solo-vote-results" class="solo-results"></div></section>`;
 root.addEventListener('click',e=>{const b=e.target.closest('[data-choice]');if(!b)return;chosen=Number(b.dataset.choice);root.querySelectorAll('[data-choice]').forEach(x=>x.classList.toggle('selected',Number(x.dataset.choice)===chosen));root.querySelector('#solo-vote-results').innerHTML='<h3>投票結果（1票）</h3>'+opts.map(([emoji,name],i)=>`<div class="solo-vote-row"><span>${emoji} ${name}</span><strong>${i===chosen?'1票':'0票'}</strong></div>`).join('');});
}

function mountOgiri(root){let history=[],question=0,mode='text',draft='',drawing='',painted=false,submitted=0,context=null,down=false;
 const total=5;
 function resetCanvas(){const c=root.querySelector('#solo-ogiri-canvas');if(!c)return;context=c.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,c.width,c.height);if(drawing){const i=new Image();i.onload=()=>context.drawImage(i,0,0,c.width,c.height);i.src=drawing;}c.addEventListener('pointerdown',paintStart);c.addEventListener('pointermove',paintMove);for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,paintEnd);}
 function xy(e,c){const rect=c.getBoundingClientRect();return [(e.clientX-rect.left)*c.width/rect.width,(e.clientY-rect.top)*c.height/rect.height];}
 let last=null;
 function paintStart(e){e.preventDefault();const c=e.currentTarget;c.setPointerCapture(e.pointerId);last=xy(e,c);context.beginPath();context.arc(...last,4,0,2*Math.PI);context.fillStyle='#142e4b';context.fill();painted=true;}
 function paintMove(e){if(!last)return;e.preventDefault();const p=xy(e,e.currentTarget);context.beginPath();context.moveTo(...last);context.lineTo(...p);context.strokeStyle='#142e4b';context.lineWidth=7;context.lineCap='round';context.stroke();last=p;}
 function paintEnd(){if(!last)return;last=null;const c=root.querySelector('#solo-ogiri-canvas');if(c)drawing=c.toDataURL('image/jpeg',.65);}
 function showQuestion(){if(question===total){root.innerHTML=`<section class="solo-card"><div class="solo-label">テスト終了</div><h2>🎉 全${total}問完了！</h2><p>回答を${submitted}件作成しました。</p><button class="solo-main-button" data-local="restart-ogiri">最初から</button></section>`;return;}
  const prompt=generatePrompt(history);history.push(prompt);question++;draft='';drawing='';painted=false;mode='text';renderPrompt();}
 function renderPrompt(){root.innerHTML=`<section class="solo-card solo-ogiri-card"><div class="solo-label">第 ${question} / ${total} 問</div><h2 id="solo-topic">${encode(history.at(-1))}</h2><div class="solo-switch"><button data-local="ogiri-text" class="${mode==='text'?'selected':''}">文字入力</button><button data-local="ogiri-draw" class="${mode==='draw'?'selected':''}">手書き</button></div>
  <div class="solo-input-area">${mode==='text'?`<textarea id="solo-ogiri-text" maxlength="180" rows="5" placeholder="思いついた回答を書こう！">${encode(draft)}</textarea>`:`<canvas id="solo-ogiri-canvas" width="700" height="370" aria-label="手書き回答欄"></canvas><button data-local="ogiri-clear" class="solo-small-button">🧽 消す</button>`}</div>
  <p id="solo-ogiri-error" class="solo-warning" role="status"></p><button class="solo-main-button" data-local="ogiri-reveal">回答を発表する</button><p class="solo-small">練習モードのため、回答の公開と進行操作を同じスマホで行います。</p></section>`;if(mode==='draw')resetCanvas();}
 function reveal(){if(mode==='text'){draft=root.querySelector('#solo-ogiri-text')?.value?.trim()||'';if(!draft){root.querySelector('#solo-ogiri-error').textContent='回答を入力してください。';return;}}else if(!painted){root.querySelector('#solo-ogiri-error').textContent='指で回答を描いてください。';return;}
 submitted++;if(mode==='draw')drawing=root.querySelector('#solo-ogiri-canvas').toDataURL('image/jpeg',.65);
 root.innerHTML=`<section class="solo-card"><div class="solo-label">回答発表</div><h2>${encode(history.at(-1))}</h2><div class="solo-revealed">${mode==='text'?encode(draft):`<img src="${drawing}" alt="手書きの回答"/>`}</div><p class="solo-muted">匿名一斉発表では、複数人の回答がここに並ぶ想定です。</p><button data-local="ogiri-next" class="solo-main-button">${question<total?'次のお題へ':'結果を見る'}</button></section>`;}
 root.addEventListener('input',e=>{if(e.target.id==='solo-ogiri-text')draft=e.target.value;});
 root.addEventListener('click',e=>{const action=e.target.closest('[data-local]')?.dataset.local;
 if(action==='ogiri-text'||action==='ogiri-draw'){if(mode==='text')draft=root.querySelector('#solo-ogiri-text')?.value||draft;mode=action.slice(6);renderPrompt();}
 if(action==='ogiri-clear'){drawing='';painted=false;renderPrompt();}
 if(action==='ogiri-reveal')reveal();
 if(action==='ogiri-next')showQuestion();
 if(action==='restart-ogiri'){history=[];question=0;submitted=0;showQuestion();}
 });showQuestion();
}

function mountEraser(root){const seats=['you','bot1','bot2','bot3'];let number=2,match,raf=0,last=0,pointer=null,bottimer=null,endAt=0;
 root.innerHTML=`<div class="solo-eraser"><div class="solo-eraser-status" id="solo-eraser-status">引っ張って消しゴムを飛ばそう</div><div class="solo-eraser-row"><span>相手：</span><select id="solo-eraser-count"><option value="2">1人（2人戦）</option><option value="3">2人（3人戦）</option><option value="4">3人（4人戦）</option></select><strong id="solo-eraser-power">0%</strong></div><canvas id="solo-eraser-board" width="720" height="920" aria-label="消しゴム飛ばし練習盤面"></canvas><p class="solo-eraser-hint">自分の番に画面を逆方向へ引っ張って離します。100%は自分も落ちる強さ！</p><button class="solo-small-button" id="solo-eraser-reset">↻ この対戦をやり直す</button></div>`;
 const canvas=root.querySelector('#solo-eraser-board'),status=root.querySelector('#solo-eraser-status'),powerLabel=root.querySelector('#solo-eraser-power');
 function reset(){number=Number(root.querySelector('#solo-eraser-count').value);match=initialEraserMatch(seats.slice(0,number),1);pointer=null;endAt=0;last=0;clearTimeout(bottimer);setMessage();}
 function setMessage(){status.textContent=match.phase==='over'?(match.tie?'引き分け':match.winnerUid==='you'?'🏆 あなたの勝ち！':'💥 ゲームオーバー'):(match.phase==='moving'?'飛んでいます…':match.turnUid==='you'?'あなたの番：引っ張って狙おう':'🤖 相手の番');}
 function botShot(){if(!match||match.phase!=='ready'||match.turnUid==='you')return;const shooter=match.erasers.find(x=>x.uid===match.turnUid);const opponent=match.erasers.find(x=>x.uid==='you'&&x.alive)||match.erasers.find(x=>x.alive&&x.uid!==match.turnUid);if(!opponent)return;const diffX=opponent.x-shooter.x+(Math.random()-.5)*180,diffY=opponent.y-shooter.y+(Math.random()-.5)*180,len=Math.hypot(diffX,diffY)||1;fireEraser(match,shooter.uid,{dx:diffX/len,dy:diffY/len,power:.3+Math.random()*.45,turnToken:match.turnToken});setMessage();}
 function point(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*BOARD.width,y:(e.clientY-r.top)/r.height*BOARD.height};}
 function down(e){if(match.phase!=='ready'||match.turnUid!=='you')return;e.preventDefault();const p=point(e);pointer={id:e.pointerId,x:p.x,y:p.y,dx:0,dy:0};canvas.setPointerCapture(e.pointerId);}
 function move(e){if(!pointer||pointer.id!==e.pointerId)return;e.preventDefault();const p=point(e);let dx=p.x-pointer.x,dy=p.y-pointer.y;const mag=Math.hypot(dx,dy);if(mag>BOARD.dragMax){dx*=BOARD.dragMax/mag;dy*=BOARD.dragMax/mag;}pointer.dx=dx;pointer.dy=dy;powerLabel.textContent=Math.round(Math.min(1,Math.hypot(dx,dy)/BOARD.dragMax)*100)+'%';}
 function up(e){if(!pointer||pointer.id!==e.pointerId)return;move(e);const p=pointer;pointer=null;powerLabel.textContent='0%';if(e.type==='pointercancel')return;const aim=aimFromDrag(0,0,0,0,p.dx,p.dy);if(aim)fireEraser(match,'you',{dx:aim.dx,dy:aim.dy,power:aim.power,turnToken:match.turnToken});setMessage();}
 function draw(){const ctx=canvas.getContext('2d'),W=BOARD.width,H=BOARD.height;ctx.fillStyle='#eee9da';ctx.fillRect(0,0,W,H);ctx.fillStyle='#c49e68';ctx.fillRect(0,0,W,14);ctx.fillRect(0,H-14,W,14);ctx.fillRect(0,0,14,H);ctx.fillRect(W-14,0,14,H);
 ctx.strokeStyle='#ded5bd';ctx.lineWidth=1;for(let x=55;x<W;x+=55){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(let y=55;y<H;y+=55){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
 if(!match)return;
 for(let i=0;i<match.erasers.length;i++){const p=match.erasers[i];if(!p.alive)continue;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle||0);ctx.fillStyle=ERASER_COLORS[i];ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.beginPath();ctx.roundRect(-44,-25,88,50,10);ctx.fill();ctx.stroke();ctx.fillStyle='#17243b';ctx.font='bold 22px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(i===0?'YOU':'BOT',0,2);ctx.restore();if(match.phase==='ready'&&p.uid===match.turnUid){ctx.strokeStyle='#e49c14';ctx.lineWidth=6;ctx.setLineDash([10,10]);ctx.beginPath();ctx.arc(p.x,p.y,62,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}}
 if(pointer&&match.phase==='ready'){const me=match.erasers[0],mag=Math.hypot(pointer.dx,pointer.dy);if(mag>3){const nx=-pointer.dx/mag,ny=-pointer.dy/mag,dist=80+260*Math.min(1,mag/BOARD.dragMax);ctx.strokeStyle='#0c928c';ctx.lineWidth=11;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(me.x,me.y);ctx.lineTo(me.x+nx*dist,me.y+ny*dist);ctx.stroke();ctx.fillStyle='#0c928c';ctx.beginPath();ctx.arc(me.x+nx*dist,me.y+ny*dist,14,0,Math.PI*2);ctx.fill();}}}
 function tick(ts){if(!match)return;if(match.phase==='moving'){for(let n=0;n<3;n++)advanceEraserMatch(match,1/180);if(match.phase!=='moving'){setMessage();}}
 if(match.phase==='ready'&&match.turnUid!=='you'&&!bottimer){bottimer=setTimeout(()=>{bottimer=null;botShot();},850);}if(match.phase==='over'&&!endAt){endAt=Date.now();setMessage();}draw();raf=requestAnimationFrame(tick);}
 canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
 root.querySelector('#solo-eraser-count').addEventListener('change',reset);root.querySelector('#solo-eraser-reset').addEventListener('click',reset);
 reset();raf=requestAnimationFrame(tick);return ()=>{cancelAnimationFrame(raf);clearTimeout(bottimer);};
}

function mountTetris(root){let round=String(Date.now());let frame,ready=false,inited=false,started=false,last=0,interval=null;
 root.innerHTML='<section class="solo-tetris"><div class="solo-tetris-bar"><span class="solo-tetris-badge" id="solo-tetris-status">ゲームを読み込んでいます…</span><select id="solo-tetris-rule" aria-label="テトリスのルール"><option value="score">5ステージ</option><option value="endless">エンドレス</option></select></div><iframe id="solo-tetris-iframe" title="テトリス1人プレイ" src="./src/games/tetris/retro_block_puzzle_v005_battle.html?fouru=battle&solo=1&v=00111" loading="eager"></iframe></section>';
 frame=root.querySelector('#solo-tetris-iframe');
 const status=root.querySelector('#solo-tetris-status');
 function send(type){frame.contentWindow?.postMessage({type,round:Number(round),...(type==='4u:battle:init'?{ruleMode:root.querySelector('#solo-tetris-rule').value,settings:{}}:{})},location.origin);}
 function message(e){if(e.source!==frame.contentWindow||e.origin!==location.origin||!e.data||typeof e.data!=='object')return;
  if(e.data.type==='4u:battle:ready'){ready=true;status.textContent='ゲームを準備中…';last=0;}
  if(Number(e.data.round)!==Number(round))return;
  if(e.data.type==='4u:battle:initialized'){inited=true;status.textContent='開始準備OK';last=0;}
  if(e.data.type==='4u:battle:started'){started=true;status.textContent='▶ プレイ中';}
  if(e.data.type==='4u:battle:frame'&&e.data.frame){started=true;const f=e.data.frame;status.textContent=f.mode==='over'?'ゲームオーバー — ↻でもう1回':`STAGE ${f.stage||1}　/　${Number(f.totalScore||0).toLocaleString('ja-JP')}点`;}
 }
 window.addEventListener('message',message);
 root.querySelector('#solo-tetris-rule').addEventListener('change',()=>{round=String(Date.now()+1);ready=true;inited=false;started=false;last=0;status.textContent='新しいルールで準備中…';});
 interval=setInterval(()=>{const now=Date.now();if(now-last<1000)return;last=now;if(ready&&!inited)send('4u:battle:init');else if(inited&&!started)send('4u:battle:go');},250);
 return ()=>{clearInterval(interval);window.removeEventListener('message',message);};
}
showHome();
