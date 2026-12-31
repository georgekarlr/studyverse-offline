// Fictional arena effects, updated exclusively by the fixed game clock.
export const HAZARD_RULES=Object.freeze({waveEvery:8,waveWarning:.85,waveTravel:2.2,orbEvery:3,orbWarning:.65,orbSpeed:5.8,orbLife:5,maxOrbs:8});
const R=HAZARD_RULES,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function towerPosition(layout){return {x:0,z:-layout.waveRadius*.76};}
export function createHazards(layout,onContact){
 let tower=towerPosition(layout);let time=0,nextWave=2,nextOrb=3,wave=null,warning=null,orbs=[],effects=[];
 function effect(x,z){effects.push({x,z,left:.35,life:.35});if(effects.length>12)effects.shift();}
 function tick(dt,player,previous){
  time+=dt;for(const e of effects)e.left-=dt;effects=effects.filter(e=>e.left>0);
  if(!wave&&time>=nextWave){wave={age:0,radius:0,contact:false};nextWave+=R.waveEvery;}
  if(wave){
   const old=wave.radius;wave.age+=dt;
   if(wave.age>=R.waveWarning){
    wave.radius=layout.waveRadius*clamp((wave.age-R.waveWarning)/R.waveTravel,0,1);
    const before=Math.hypot(previous.x,previous.z)-old,after=Math.hypot(player.x,player.z)-wave.radius;
    // Compare the swept band in simulation coordinates, not visual mesh scale.
    if(!wave.contact&&Math.min(before,after)<=.48&&Math.max(before,after)>=-.48&&Math.hypot(player.x,player.z)<=layout.waveRadius+.48){wave.contact=true;const impact={x:player.x,z:player.z},result=onContact('wave');if(result){effect(impact.x,impact.z);if(result.returned)previous={x:player.x,z:player.z};}}
    if(wave.age>=R.waveWarning+R.waveTravel)wave=null;
   }
  }
  if(!warning&&time>=nextOrb){warning={left:R.orbWarning};nextOrb+=R.orbEvery;}
  if(warning){warning.left-=dt;if(warning.left<=0){
   const dx=player.x-tower.x,dz=player.z-tower.z,n=Math.hypot(dx,dz);
   if(n>.05&&orbs.length<R.maxOrbs)orbs.push({x:tower.x,z:tower.z,dx:dx/n,dz:dz/n,left:R.orbLife});
   else if(n<=.05){const impact={x:player.x,z:player.z},result=onContact('orb');if(result){effect(impact.x,impact.z);if(result.returned)previous={x:player.x,z:player.z};}}
   warning=null;
  }}
  for(let i=orbs.length-1;i>=0;i--){
   const o=orbs[i],ax=o.x-previous.x,az=o.z-previous.z;o.x+=o.dx*R.orbSpeed*dt;o.z+=o.dz*R.orbSpeed*dt;o.left-=dt;
   const bx=o.x-player.x,bz=o.z-player.z,dx=bx-ax,dz=bz-az,t=clamp(-(ax*dx+az*dz)/(dx*dx+dz*dz||1),0,1);
   if(Math.hypot(ax+t*dx,az+t*dz)<=.61){const impact={x:player.x,z:player.z},result=onContact('orb');if(result){effect(impact.x,impact.z);if(result.returned)previous={x:player.x,z:player.z};}orbs.splice(i,1);}
   else if(o.left<=0||Math.hypot(o.x,o.z)>layout.radius+.7)orbs.splice(i,1);
  }
 }
 function status(){if(!wave)return {phase:'waiting',remaining:Math.max(0,nextWave-time),progress:clamp((nextWave-time)/R.waveEvery,0,1)};if(wave.age<R.waveWarning)return {phase:'warning',remaining:R.waveWarning-wave.age,progress:1-wave.age/R.waveWarning};return {phase:'active',remaining:Math.max(0,R.waveWarning+R.waveTravel-wave.age),progress:clamp(wave.radius/layout.waveRadius,0,1)};}
 function towerStatus(){const remaining=Math.max(0,warning?warning.left:nextOrb-time);return {phase:warning?'warning':'waiting',remaining,progress:clamp(remaining/(warning?R.orbWarning:R.orbEvery),0,1)};}
 function resize(next){layout=next;tower=towerPosition(next);wave=null;warning=null;orbs=[];effects=[];nextWave=Math.max(time+.4,nextWave);nextOrb=Math.max(time+.4,nextOrb);}
 return {resize,tick,status,towerStatus,view:()=>({tower:{...tower},wave:wave?{...wave,warning:wave.age<R.waveWarning}:null,orbWarning:warning?{...warning}:null,orbs:orbs.map(o=>({...o})),effects:effects.map(e=>({...e}))})};
}
