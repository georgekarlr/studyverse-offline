// Coordinates are in local fantasy arena units (X/Z ground plane).
export const CORE_RADIUS=1.65;
export function createArenaLayout(count){
 const radius=Math.max(11,Math.ceil(Math.sqrt(count)*1.65)+3),waveRadius=radius-1.4;
 const spawns=[],spacing=1.55;let ring=3.1,remaining=count;
 while(remaining>0){
  const capacity=Math.max(1,Math.floor(2*Math.PI*ring/spacing)),n=Math.min(remaining,capacity);
  const offset=.5*(spawns.length%2);for(let i=0;i<n;i++){const a=(i+offset)*2*Math.PI/n;spawns.push({x:Math.cos(a)*ring,z:Math.sin(a)*ring});}
  remaining-=n;ring+=spacing;
 }
 // Large sets use the same predictable rings, expanding the collection region if necessary.
 const outer=Math.max(waveRadius,ring-spacing+.6),arenaRadius=Math.max(radius,outer+1.4);
 const relocation=Array.from({length:16},(_,i)=>{const a=i*Math.PI/8;return {x:Math.cos(a)*(outer-.45),z:Math.sin(a)*(outer-.45)};});
 return Object.freeze({radius:arenaRadius,waveRadius:outer,spawns:Object.freeze(spawns),relocation:Object.freeze(relocation),start:Object.freeze({x:0,z:arenaRadius-.65})});
}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function boundPoint(p,r){const d=Math.hypot(p.x,p.z);return d>r?{x:p.x*r/d,z:p.z*r/d}:{x:p.x,z:p.z};}
