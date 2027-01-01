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
// Each cell lists the residents of its 3 x 3 neighbourhood in roster order.
// A question has at most 100 actors, so four words cover even the largest
// roster. Reuse the grid between steps and keep the old summation order.
const separation=1.15;
// Holders stay fixed for a question. Their clearance (1.05) is smaller
// than one cell, so every possible blocker is in a 3 x 3 neighbourhood.
function indexHolders(holders,origin){
 if(!holders||holders.length<4)return;
 const width=2*origin+1,cells=new Array(width*width);
 const cell=(x,z)=>(origin+Math.floor(z/separation))*width+origin+Math.floor(x/separation);
 for(const h of holders){
  const center=cell(h.x,h.z);
  for(let row=center-width;row<=center+width;row+=width){
   for(let i=row-1;i<=row+1;i++)(cells[i]??=[]).push(h);
  }
 }
 return (x,z)=>cells[cell(x,z)];
}
export function createGolemMovement(layout,count){
 const words=Math.ceil(count/32);
 const origin=Math.ceil(layout.waveRadius/separation)+1;
 const stride=(2*origin+1)*words;
 const nearbyHolders=indexHolders(layout.holders,origin);
 const nearby=new Int32Array((2*origin+1)*stride);
 function cell(c){
  return (origin+Math.floor(c.z/separation))*stride+(origin+Math.floor(c.x/separation))*words;
 }
 // Flip a bit when entering or leaving the cell. Overlapping neighbourhoods
 // retain the bit when an actor crosses a boundary during this step.
 function toggle(center,i){
  const index=center+(i>>>5),mask=1<<(i&31);
  for(let j=index-stride;j<=index+stride;j+=stride){
   nearby[j-words]^=mask;
   nearby[j]^=mask;
   nearby[j+words]^=mask;
  }
 }
 return function moveGolems(world,player,dt,clock){
  if(!world.length)return;
  nearby.fill(0);
  for(let i=0;i<world.length;i++)toggle(cell(world[i]),i);
  for(let i=0;i<world.length;i++){
   const current=world[i],before=cell(current);
   let dx=0,dz=0;
   for(let word=0;word<words;word++){
    let bits=nearby[before+word];
    while(bits){
     const slot=word*32+31-Math.clz32(bits&-bits);
     bits&=bits-1;
     if(slot===i)continue;
     const other=world[slot];
     const x=current.x-other.x,z=current.z-other.z,d2=x*x+z*z;
     if(d2<=1e-6||d2>=separation*separation)continue;
     const distance=Math.sqrt(d2),weight=(separation-distance)/distance;
     dx+=x*weight;dz+=z*weight;
    }
   }
   moveGolem(current,player,dt,clock,layout,dx,dz,nearbyHolders);
   // Earlier moves must be visible to the remaining golems in this tick.
   const after=cell(current);
   if(before!==after){toggle(before,i);toggle(after,i);}
  }
 };
}
function blockedByHolder(holders,c,x,z){
 if(!holders)return false;
 for(const h of holders){
  if(Math.abs(x-h.x)>=1.05||Math.abs(z-h.z)>=1.05)continue;
  const next=Math.hypot(x-h.x,z-h.z);
  if(next<1.05&&next<distance(c,h))return true;
 }
 return false;
}
export function moveGolem(c,player,dt,clock,layout,dx,dz,nearbyHolders){
 const d=distance(c,player),flee=d<R.fleeRange||clock<c.retreatUntil,radial=Math.atan2(c.z,c.x),side=c.slot%2?1:-1;
 const patrol=radial+side*Math.PI/2+Math.sin(clock*.7+c.slot*.81)*.3;
 let desired=flee?(d>.001?Math.atan2(c.z-player.z,c.x-player.x):radial):patrol;
 const sep=Math.hypot(dx,dz);if(sep>.001){const w=Math.min(.65,sep*.42);desired=Math.atan2(Math.sin(desired)+dz/sep*w,Math.cos(desired)+dx/sep*w);}
 const step=(flee?R.fleeSpeed:R.patrolSpeed)*dt;let bestX,bestZ,score=-Infinity;
 for(const offset of directions){
  const a=desired+offset,x=c.x+Math.cos(a)*step,z=c.z+Math.sin(a)*step,rr=Math.hypot(x,z);
  if(rr<R.inner||rr>layout.waveRadius-R.margin)continue;
  if(blockedByHolder(nearbyHolders?nearbyHolders(x,z):layout.holders,c,x,z))continue;
  const value=(flee?(Math.hypot(x-player.x,z-player.z)-d)/Math.max(step,.00001)*2:0)+Math.cos(offset)*.65+Math.cos(a-patrol)*.12;
  if(value>score){bestX=x;bestZ=z;score=value;}
 }
 if(bestX===undefined)return;
 const moved=Math.hypot(c.x-bestX,c.z-bestZ);c.heading=Math.atan2(bestX-c.x,bestZ-c.z);c.x=bestX;c.z=bestZ;c.gait=(c.gait+moved*5)%(Math.PI*2);
}
