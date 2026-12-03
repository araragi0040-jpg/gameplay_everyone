/** 4U GAMES eraser flick engine. Pure, deterministic (no DOM/Firebase). */
export const BOARD={width:720,height:920,radius:37,dragMax:155,minDrag:15};
/** Balance constants. All randomization is calculated on the host at FIRE time. */
export const ERASER_TUNING=Object.freeze({
  launchBase:350,       // base speed for precise weak shots
  launchRange:2250,     // 100% sends the shooter off the desk on open paths
  launchCurve:2.5,    // mid-power remains controllable; top end is dangerous
  strengthJitterMin:.045,
  strengthJitterMax:.16, // up to +/-16% of speed at full pull
  angleJitterMinDeg:1,
  angleJitterMaxDeg:8,   // up to +/-8 degrees at full pull
  physicsMaxStep:16,    // substep movement (px) so fast shots cannot tunnel through other erasers
});
export const ERASER_COLORS=['#3bcbd0','#ffad55','#ba92ff','#73da91'];
const presets={
  2:[[240,300],[480,620]],
  3:[[210,250],[510,250],[360,650]],
  4:[[210,280],[510,280],[210,640],[510,640]],
};
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const length=(x,y)=>Math.hypot(x,y);
export function initialEraserMatch(uids,round=1){
  if(!Array.isArray(uids)||uids.length<2||uids.length>4||new Set(uids).size!==uids.length)throw Error('消しゴム飛ばしは2〜4人で対戦します。');
  const erasers=uids.map((uid,i)=>({uid,x:presets[uids.length][i][0],y:presets[uids.length][i][1],vx:0,vy:0,angle:(i%2)*0.18,alive:true}));
  return {round,phase:'ready',erasers,turnUid:uids[0],turnToken:0,shots:0,restTicks:0,moveTicks:0,winnerUid:'',tie:false,seq:0,at:Date.now()};
}
export function isValidShot(shot){
  if(!shot||typeof shot!=='object')return false;
  const {dx,dy,power,turnToken}=shot;
  return Number.isFinite(dx)&&Number.isFinite(dy)&&Number.isFinite(power)&&Number.isInteger(turnToken)&&
    Math.abs(dx)<=1.001&&Math.abs(dy)<=1.001&&power>=0.08&&power<=1&&Math.abs(length(dx,dy)-1)<0.06&&turnToken>=0;
}
export function fireEraser(match,uid,shot,rng=Math.random){
  if(match.phase!=='ready'||match.turnUid!==uid||match.turnToken!==shot?.turnToken||!isValidShot(shot))return false;
  const disk=match.erasers.find(p=>p.uid===uid&&p.alive);
  if(!disk)return false;
  // The phone sends only the player's intention. The authoritative host samples
  // the actual power and aim exactly once, preventing a phone from choosing its
  // own lucky result or a duplicated Firebase command from changing the shot.
  const power=shot.power;
  const jitter=ERASER_TUNING.strengthJitterMin+
    (ERASER_TUNING.strengthJitterMax-ERASER_TUNING.strengthJitterMin)*power;
  const angleRange=(ERASER_TUNING.angleJitterMinDeg+
    (ERASER_TUNING.angleJitterMaxDeg-ERASER_TUNING.angleJitterMinDeg)*power)*Math.PI/180;
  const strengthRandom=Math.min(1,Math.max(0,Number(rng())));
  const directionRandom=Math.min(1,Math.max(0,Number(rng())));
  const strengthMultiplier=1+(strengthRandom*2-1)*jitter;
  const angleOffset=(directionRandom*2-1)*angleRange;
  const nominalSpeed=ERASER_TUNING.launchBase+
    ERASER_TUNING.launchRange*Math.pow(power,ERASER_TUNING.launchCurve);
  const speed=nominalSpeed*strengthMultiplier;
  const angle=Math.atan2(shot.dy,shot.dx)+angleOffset;
  disk.vx=Math.cos(angle)*speed;disk.vy=Math.sin(angle)*speed;
  match.lastShot={uid,requestedPower:power,actualSpeed:+speed.toFixed(1),angleOffsetDeg:+(angleOffset*180/Math.PI).toFixed(2)};
  match.phase='moving';match.restTicks=0;match.moveTicks=0;match.shots++;match.turnToken++;
  return true;
}
function alive(match){return match.erasers.filter(p=>p.alive);}
function endOrNext(match){
  const living=alive(match);
  if(living.length<=1){match.phase='over';match.winnerUid=living[0]?.uid||'';match.tie=living.length===0;match.turnUid='';return;}
  const uids=match.erasers.map(e=>e.uid),last=uids.indexOf(match.turnUid);
  for(let i=1;i<=uids.length;i++){
    const next=match.erasers[(last+i)%uids.length];
    if(next.alive){match.turnUid=next.uid;match.phase='ready';return;}
  }
  match.phase='over';match.tie=true;match.turnUid='';
}
/** Progress an authoritative host simulation. Fixed dt gives stable collisions. */
export function advanceEraserMatch(match,dt=1/60){
  if(match.phase!=='moving')return match;
  dt=clamp(dt,1/240,1/30);
  match.moveTicks++;
  const R=BOARD.radius;
  // Fast launches require smaller collision steps. Without this, a piece moving
  // 40+ px/frame could skip through another eraser between two frames.
  const vmax=Math.max(0,...match.erasers.filter(p=>p.alive).map(p=>length(p.vx,p.vy)));
  const substeps=Math.min(12,Math.max(1,Math.ceil(vmax*dt/ERASER_TUNING.physicsMaxStep)));
  const subdt=dt/substeps;
  const decay=Math.pow(.957,subdt*60);
  for(let step=0;step<substeps;step++){
    for(const p of match.erasers){
      if(!p.alive)continue;
      p.x+=p.vx*subdt;p.y+=p.vy*subdt;
      p.angle+=clamp(p.vx*subdt/260,-0.065,0.065);
      if(p.x < -R||p.x>BOARD.width+R||p.y < -R||p.y>BOARD.height+R){
        p.alive=false;p.vx=0;p.vy=0;
      }
    }
    for(let i=0;i<match.erasers.length;i++)for(let j=i+1;j<match.erasers.length;j++){
      const a=match.erasers[i],b=match.erasers[j];if(!a.alive||!b.alive)continue;
      let dx=b.x-a.x,dy=b.y-a.y,dist=length(dx,dy);
      const diameter=R*2;
      if(dist>=diameter)continue;
      if(dist<0.00001){dx=1;dy=0;dist=1;}
      const nx=dx/dist,ny=dy/dist,overlap=diameter-dist;
      a.x-=nx*overlap*.5;b.x+=nx*overlap*.5;
      a.y-=ny*overlap*.5;b.y+=ny*overlap*.5;
      const separating=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
      if(separating<0){
        const impulse=-(1+.76)*separating/2;
        a.vx-=impulse*nx;a.vy-=impulse*ny;
        b.vx+=impulse*nx;b.vy+=impulse*ny;
      }
    }
    for(const p of match.erasers){
      if(!p.alive)continue;
      p.vx*=decay;p.vy*=decay;
      if(length(p.vx,p.vy)<6){p.vx=0;p.vy=0;}
    }
  }
  const moving=alive(match).some(p=>length(p.vx,p.vy)>8);
  match.restTicks=moving?0:match.restTicks+1;
  if(match.restTicks>=16||match.moveTicks>=900){
    for(const p of match.erasers){p.vx=0;p.vy=0;}
    endOrNext(match);match.restTicks=0;match.moveTicks=0;
  }
  return match;
}
export function aimFromDrag(px,py,downX,downY,upX,upY){
  // finger goes backwards; arrow and eraser fire in the opposite direction
  const rawX=upX-downX,rawY=upY-downY;
  const drag=length(rawX,rawY);
  if(drag<BOARD.minDrag)return null;
  const normalized=Math.min(1,drag/BOARD.dragMax);
  return {dx:-rawX/drag,dy:-rawY/drag,power:+normalized.toFixed(4),fromX:px,fromY:py};
}
export function describeMatch(match,players={}){
  if(!match)return '準備中';
  if(match.phase==='over')return match.tie?'引き分け':`優勝：${players[match.winnerUid]?.name||'プレイヤー'}`;
  if(match.phase==='moving')return '消しゴムが動いています';
  return `${players[match.turnUid]?.name||'プレイヤー'}の番`;
}
