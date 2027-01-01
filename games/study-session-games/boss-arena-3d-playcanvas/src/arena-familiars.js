// Local fictional creatures; no host calls, study credit or persistence.
export const FAMILIAR_TYPES=Object.freeze(['Crystal Minion','Astral Wisp','Stone Familiar','Solar Wisp']);
const profiles=[{max:3,pace:2,rest:1.2},{max:2,pace:1.8,rest:1.5},{max:4,pace:1.2,rest:1.8},{max:3,pace:1.65,rest:1.6}];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const bound=f=>{const r=Math.hypot(f.x,f.z);if(r>9.6){f.x*=9.6/r;f.z*=9.6/r;}};
const limit=n=>Math.max(0,Math.min(4,Math.floor(Number(n)||0)));
function move(f,target,amount){
 const d=distance(f,target);if(d<.001)return;
 const m=Math.min(d,amount);f.heading=Math.atan2(target.x-f.x,target.z-f.z);
 f.x+=(target.x-f.x)/d*m;f.z+=(target.z-f.z)/d*m;bound(f);f.gait=(f.gait+m*.7)%1;
}
export function createFamiliars({player,boss,onPulse=()=>true,onEffect=()=>{}}){
 let items=[],nextId=0;
 const count=()=>{let n=0;for(const f of items)if(f.state!=='disperse')n++;return n;};
 function spawn(cap,{phase=2,one=false}={}){
  const missing=Math.max(0,Math.min(limit(cap)-count(),4-items.length,one?1:4));
  for(let i=0;i<missing;i++){
   const id=++nextId,type=phase>=3&&(one||i===0)?3:(id-1)%3,a=id*2.399,p=profiles[type];
   const f={id,kind:FAMILIAR_TYPES[type],type,x:boss.x+Math.sin(a)*2,z:boss.z+Math.cos(a)*2,heading:a,age:0,gait:0,health:p.max,maximum:p.max,state:'appear',clock:.35,warning:0};
   bound(f);items.push(f);
  }
 }
 function trim(cap){items=items.filter(f=>f.state!=='disperse').slice(0,limit(cap));}
 const interactive=f=>f.state!=='disperse'&&f.state!=='appear';
 function nearest(origin,range=3.25){let best=null,bestDistance=range;for(const f of items){if(!interactive(f))continue;const d=distance(f,origin);if(d<=range&&(best===null||d<bestDistance||d===bestDistance&&f.id<best.id)){best=f;bestDistance=d;}}return best?{id:best.id,x:best.x,z:best.z}:null;}
 function dispel(id,origin,range=3.25){
  const f=items.find(f=>f.id===id&&interactive(f));if(!f||distance(f,origin)>range)return false;
  f.health=Math.max(0,f.health-1);f.warning=0;
  if(f.health===0){f.state='disperse';f.clock=.42;onEffect('familiar',f,.42);}
  else{f.state='recover';f.clock=.3;}
  return true;
 }
 function tick(dt){
  dt=Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0));
  for(const f of items){
   const p=profiles[f.type];f.age+=dt;f.clock=Math.max(0,f.clock-dt);f.warning=0;
   if(f.state==='disperse')continue;
   if(f.age>=32){f.state='disperse';f.clock=.42;continue;}
   if(f.state==='appear'||f.state==='recover'){if(f.clock===0)f.state='roam';continue;}
   if(f.state==='charge'){
    f.warning=1-f.clock/.8;
    if(f.clock===0){f.state='recover';f.clock=p.rest;f.warning=0;onEffect('familiar',f,.45);if(distance(f,player)<1.65&&onPulse(4)===false)return false;}
    continue;
   }
   const range=distance(f,player);
   if(range<1.45){f.state='charge';f.clock=.8;f.heading=Math.atan2(player.x-f.x,player.z-f.z);continue;}
   if(f.type===1||f.type===3){const a=f.age*1.1+f.id;move(f,{x:player.x+Math.sin(a)*1.25,z:player.z+Math.cos(a)*1.25},dt*p.pace);}
   else if(f.type===2&&range>5){const a=f.id*2.399+f.age*.4;move(f,{x:boss.x+Math.sin(a)*2.1,z:boss.z+Math.cos(a)*2.1},dt*p.pace);}
   else move(f,player,Math.min(Math.max(0,range-1.15),dt*p.pace));
  }
  let kept=0;for(const f of items)if(f.state!=='disperse'||f.clock>0)items[kept++]=f;items.length=kept;return true;
 }
 return {spawn,trim,count,tick,nearest,dispel,clear(){items=[];},view(out=[]){
  for(let i=0;i<items.length;i++)out[i]=Object.assign(out[i]||{},items[i]);
  out.length=items.length;
  return out;
 }};
}
