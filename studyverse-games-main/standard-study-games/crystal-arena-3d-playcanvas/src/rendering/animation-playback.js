import {PART_FLOATS} from './composite-format.js';
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
const cycle=x=>((x%1)+1)%1,TAU=Math.PI*2;
// Sampling is synchronous. Reuse one frame cursor and cache the typed views
// for complete keyframes, which can be copied directly without interpolation.
const cursor={a:0,b:0,f:0},frameViews=new WeakMap();
function offsets(asset,key,t){
 const c=asset.clips[key];if(!c)throw Error('Required animation unavailable.');
 const p=clamp(t)*(c.count-1),a=Math.floor(p),b=Math.min(c.count-1,a+1),stride=asset.slots*PART_FLOATS;
 cursor.a=(c.start+a)*stride;cursor.b=(c.start+b)*stride;cursor.f=p-a;
 return cursor;
}
function frameView(p,start,n){
 let views=frameViews.get(p);
 if(!views){views=new Map();frameViews.set(p,views);}
 let view=views.get(start);
 if(!view){view=p.subarray(start,start+n);views.set(start,view);}
 return view;
}
export function sampleValue(asset,key,t,index){const {a,b,f}=offsets(asset,key,t);return mix(asset.palette[a+index],asset.palette[b+index],f);}
export function samplePalette(asset,command,out,offset){
 const n=asset.slots*PART_FLOATS,p=asset.palette;
 function write(key,t=0){const {a,b,f}=offsets(asset,key,t);if(!f||a===b){out.set(frameView(p,a,n),offset);return;}for(let i=0;i<n;i++)out[offset+i]=mix(p[a+i],p[b+i],f);}
 function delta(key,t,weight){if(!weight)return;const {a,b,f}=offsets(asset,key,t);for(let i=0;i<n;i++)out[offset+i]+=(mix(p[a+i],p[b+i],f)-p[i])*weight;}
 if(command.hero){
  const h=command.hero,cast=h.cast;
  if(h.reduced){write(cast?'reducedCast'+cast.combo:'reduced');return;}
  write('base');delta('gait',cycle(h.gait/TAU),h.run);delta('breath',cycle(h.elapsed*2.3/TAU),1);delta('dash',0,h.dash);delta('recovery',0,h.hit);if(h.blink)delta('blink',0,h.blink);
  if(cast){const bob=out[offset+7]-p[7],clip='cast'+cast.combo;delta(clip,cast.progress,1);const {a,b,f}=offsets(asset,clip,cast.progress),first=cast.combo%2?4:7;
   for(let slot=first;slot<first+3;slot++){const start=slot*PART_FLOATS;for(let i=0;i<PART_FLOATS;i++)out[offset+start+i]=mix(p[a+start+i],p[b+start+i],f);out[offset+start+7]+=bob;}
  }
 }else if(command.golem){
  const g=command.golem;write(g.reduced?'reduced':'gait',cycle(g.gait/TAU));if(g.flash)delta('flash',0,1);
 }else {const t=command.time||0;write(command.clip||'base',t);if(command.loop&&t>.9){const w=(t-.9)/.1;for(let i=0;i<n;i++)out[offset+i]=mix(out[offset+i],p[i],w);}}
}
export function golemBob(asset,c,reduced){return reduced?0:sampleValue(asset,'gait',cycle((c.gait||0)/TAU),7)-asset.palette[7];}
export function createHeroPlayback(){
 let last=null,run=0,dash=0,blink=0,hit=0;
 return {frame(view,reduced){const p=view.player,t=view.elapsed,dt=last===null?0:Math.max(0,Math.min(.1,t-last));last=t;const blend=(a,b,s)=>mix(a,b,1-Math.exp(-s*dt));run=blend(run,clamp(p.speed/5.2),15);dash=blend(dash,p.skill==='dash'?1:0,22);blink=blend(blink,p.skill==='blink'?1:0,20);hit=blend(hit,view.recovery>.82?1:0,20);return {gait:p.gait,elapsed:t,run,dash,blink,hit,reduced,cast:view.pulse};}};
}

// Transfer motion belongs to the answer crystal's own required animation clip.
export function sampleTransfer(asset,t){return [sampleValue(asset,'transfer',t,30),sampleValue(asset,'transfer',t,31)];}
