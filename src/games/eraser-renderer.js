/** Shared, pixel-identical tabletop/eraser/aim rendering for multiplayer and solo. */
import {BOARD,ERASER_COLORS} from './eraser-engine.js?v=00110';
export function renderEraserBoard(canvas,match,meta,players,aim){
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const W=BOARD.width,H=BOARD.height;
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle='#ede9d9';ctx.fillRect(0,0,W,H);
  // Crisp tabletop, with ruler-like markings and a visible drop-off rim.
  ctx.fillStyle='#c8ab82';ctx.fillRect(0,0,W,19);ctx.fillRect(0,H-19,W,19);
  ctx.fillStyle='#c8ab82';ctx.fillRect(0,0,19,H);ctx.fillRect(W-19,0,19,H);
  ctx.strokeStyle='rgba(137,102,52,.09)';ctx.lineWidth=1;
  for(let y=47;y<H-30;y+=38){ctx.beginPath();ctx.moveTo(24,y);ctx.lineTo(W-24,y);ctx.stroke();}
  ctx.strokeStyle='rgba(92,69,43,.16)';ctx.lineWidth=4;ctx.setLineDash([13,16]);
  ctx.strokeRect(22,22,W-44,H-44);ctx.setLineDash([]);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='800 30px system-ui, sans-serif';ctx.fillStyle='rgba(104,86,56,.15)';ctx.fillText('ERASER BATTLE',W/2,H/2);
  if(!match){ctx.fillStyle='#75624a';ctx.font='700 28px system-ui';ctx.fillText('盤面の同期を待っています…',W/2,H*.7);return;}
  for(let i=0;i<match.erasers.length;i++){
    const p=match.erasers[i];if(!p.alive)continue;
    const active=meta.phase==='playing'&&match.phase==='ready'&&p.uid===match.turnUid;
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle||0);
    ctx.fillStyle='rgba(55,48,33,.2)';ctx.fillRect(-47,-24+9,94,57);
    ctx.fillStyle=ERASER_COLORS[i];ctx.strokeStyle='#fff';ctx.lineWidth=5;
    ctx.beginPath();ctx.roundRect(-46,-26,92,52,10);ctx.fill();ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.34)';ctx.fillRect(-42,-21,84,12);
    ctx.fillStyle='#182c3d';ctx.font='800 20px system-ui';ctx.fillText('P'+(i+1),0,3);
    if(active){ctx.strokeStyle='#ffbf44';ctx.lineWidth=6;ctx.setLineDash([5,10]);ctx.beginPath();ctx.arc(0,0,66,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
    ctx.restore();
  }
  if(aim&&aim.uid===match.turnUid&&match.phase==='ready'&&meta.phase==='playing'){
    const p=match.erasers.find(x=>x.uid===aim.uid&&x.alive);
    if(p){
      const drag=Math.hypot(aim.dx,aim.dy),ratio=Math.min(1,drag/BOARD.dragMax),
        nx=-aim.dx/Math.max(1,drag),ny=-aim.dy/Math.max(1,drag);
      ctx.strokeStyle='#0f8876';ctx.lineWidth=12;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+nx*(90+ratio*260),p.y+ny*(90+ratio*260));ctx.stroke();
      const tipX=p.x+nx*(90+ratio*260),tipY=p.y+ny*(90+ratio*260);
      ctx.fillStyle='#0f8876';ctx.beginPath();ctx.moveTo(tipX+nx*19,tipY+ny*19);
      ctx.lineTo(tipX-nx*18-ny*16,tipY-ny*18+nx*16);ctx.lineTo(tipX-nx*18+ny*16,tipY-ny*18-nx*16);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(55,79,97,.5)';ctx.lineWidth=4;ctx.setLineDash([7,9]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+aim.dx,p.y+aim.dy);ctx.stroke();ctx.setLineDash([]);
    }
  }
  if(meta.phase==='preparing'){
    ctx.fillStyle='rgba(17,28,43,.52)';ctx.fillRect(0,H-85,W,85);
    ctx.fillStyle='#fff';ctx.font='700 23px system-ui';ctx.fillText('全員の準備がそろうと開始します',W/2,H-43);
  }
}
