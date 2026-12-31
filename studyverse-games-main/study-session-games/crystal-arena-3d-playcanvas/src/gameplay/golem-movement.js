import {CORE_RADIUS,distance} from './arena-layout.js';
// Passive, non-attacking magical constructs. All timers are simulation time.
export const GOLEM_RULES=Object.freeze({hits:5,range:3.4,cooldown:.26,patrolSpeed:1.15,fleeSpeed:2.1,fleeRange:4.1,retreat:2.2,grace:.65,inner:CORE_RADIUS+.85,margin:.62});
const R=GOLEM_RULES;
export function boundGolem(p,layout,slot=0){
 const d=Math.hypot(p.x,p.z),a=d>.00001?Math.atan2(p.z,p.x):slot*2.399963,r=Math.max(R.inner,Math.min(layout.waveRadius-R.margin,d));
 return {x:Math.cos(a)*r,z:Math.sin(a)*r};
}
export function resetGolem(c,clock,retreat=false){
 c.heading=Math.atan2(-c.z,c.x);c.gait=0;c.flashUntil=0;c.retreatUntil=retreat?clock+R.retreat:0;
}
// Deposited golems are excluded from the active world.
const directions=[0,.65,-.65,1.3,-1.3,Math.PI/2,-Math.PI/2,Math.PI];
export function moveGolems(world,player,dt,clock,layout){
 if(!world.length)return;
 // Earlier moves are visible to later golems in the same step.
 for(const current of world){
  let dx=0,dz=0;
  for(const other of world){
   const x=current.x-other.x,z=current.z-other.z,d2=x*x+z*z;
   if(d2<=1e-6||d2>=1.15*1.15)continue;
   const distance=Math.sqrt(d2),weight=(1.15-distance)/distance;
   dx+=x*weight;dz+=z*weight;
  }
  moveGolem(current,player,dt,clock,layout,dx,dz);
 }
}
function blockedByHolder(holders,c,x,z){
 if(!holders)return false;
 for(const h of holders){
  const next=Math.hypot(x-h.x,z-h.z);
  if(next<1.05&&next<distance(c,h))return true;
 }
 return false;
}
function moveGolem(c,player,dt,clock,layout,dx,dz){
 const d=distance(c,player),flee=d<R.fleeRange||clock<c.retreatUntil,radial=Math.atan2(c.z,c.x),side=c.slot%2?1:-1;
 const patrol=radial+side*Math.PI/2+Math.sin(clock*.7+c.slot*.81)*.3;
 let desired=flee?(d>.001?Math.atan2(c.z-player.z,c.x-player.x):radial):patrol;
 const sep=Math.hypot(dx,dz);if(sep>.001){const w=Math.min(.65,sep*.42);desired=Math.atan2(Math.sin(desired)+dz/sep*w,Math.cos(desired)+dx/sep*w);}
 const step=(flee?R.fleeSpeed:R.patrolSpeed)*dt;let bestX,bestZ,score=-Infinity;
 for(const offset of directions){
  const a=desired+offset,x=c.x+Math.cos(a)*step,z=c.z+Math.sin(a)*step,rr=Math.hypot(x,z);
  if(rr<R.inner||rr>layout.waveRadius-R.margin)continue;
  if(blockedByHolder(layout.holders,c,x,z))continue;
  const value=(flee?(Math.hypot(x-player.x,z-player.z)-d)/Math.max(step,.00001)*2:0)+Math.cos(offset)*.65+Math.cos(a-patrol)*.12;
  if(value>score){bestX=x;bestZ=z;score=value;}
 }
 if(bestX===undefined)return;
 const moved=Math.hypot(c.x-bestX,c.z-bestZ);c.heading=Math.atan2(bestX-c.x,bestZ-c.z);c.x=bestX;c.z=bestZ;c.gait=(c.gait+moved*5)%(Math.PI*2);
}
