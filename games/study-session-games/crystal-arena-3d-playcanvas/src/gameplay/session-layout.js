import {createArenaLayout,boundPoint,distance} from './arena-layout.js';
import {towerPosition} from './arena-hazards.js';
export function createSessionLayout(mode){
 const n=mode.options.length,h=mode.holders.length,base=createArenaLayout(n);
 // 20 is the largest resident radius; choose enough floor area for both groups.
 const radius=Math.min(20,Math.max(base.radius,Math.ceil(Math.sqrt(n+h)*1.18)+4)),waveRadius=radius-1.4;
 const layout={...base,radius,waveRadius,start:{x:0,z:radius-.65},spawns:[],holders:[]};
 const tower=towerPosition(layout),clear=(p,others,d)=>others.every(q=>distance(p,q)>=d)&&distance(p,tower)>1.6&&Math.hypot(p.x,p.z)>2.5;
 const ring=(r,i,k,offset=0)=>({x:Math.cos((i+offset)*Math.PI*2/k)*r,z:Math.sin((i+offset)*Math.PI*2/k)*r});
 const positions=[];let remaining=h;
 if(h===1){positions.push({x:0,z:3.1});remaining=0;}
 for(let r=3.3;remaining>0&&r<=waveRadius-1;r+=1.85){const cap=Math.max(1,Math.floor(2*Math.PI*r/1.85)),count=Math.min(cap,remaining);
  const candidates=Array.from({length:count},(_,i)=>ring(r,i,count,.25));
  for(const p of candidates)if(clear(p,positions,1.5)){positions.push(p);remaining--;}
 }
 if(remaining)throw Error('This question needs more arena space.');
 if(mode.type==='ordering')positions.sort((a,b)=>a.z-b.z||a.x-b.x);
 if(mode.type==='matching')positions.sort((a,b)=>Math.atan2(a.z,a.x)-Math.atan2(b.z,b.x));
 layout.holders=mode.holders.map((x,i)=>({...x,...positions[i]}));
 for(let r=3.0;layout.spawns.length<n&&r<=waveRadius-.65;r+=1.6){const cap=Math.floor(2*Math.PI*r/1.55);for(let i=0;i<cap&&layout.spawns.length<n;i++){const p=ring(r,i,cap,.5);if(clear(p,layout.holders,1.25)&&clear(p,layout.spawns,1.4))layout.spawns.push(p);}}
 if(layout.spawns.length<n)throw Error('This question needs more arena space.');
 layout.relocation=Array.from({length:32},(_,i)=>ring(waveRadius-.45,i,32));
 return layout;
}
export function validPlayerPosition(p,layout){
 const q=boundPoint(p,layout.radius-.4),obstacles=[{x:0,z:0,r:1.65},{...towerPosition(layout),r:1},...layout.holders.map(h=>({...h,r:.65}))];
 const valid=v=>Math.hypot(v.x,v.z)<=layout.radius-.4&&obstacles.every(o=>distance(v,o)>=o.r+.3);
 if(valid(q))return q;
 for(let r=.1;r<layout.radius*2;r+=.15)for(let i=0;i<64;i++){const a=i*Math.PI/32,v={x:q.x+Math.cos(a)*r,z:q.z+Math.sin(a)*r};if(valid(v))return v;}
 return layout.start;
}
