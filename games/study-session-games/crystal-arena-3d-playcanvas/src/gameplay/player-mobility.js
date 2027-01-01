import {boundPoint} from './arena-layout.js';
// Local fantasy avatar locomotion, with all timers on the simulation clock.
export const MOBILITY=Object.freeze({dash:Object.freeze({cooldown:3,duration:.22,reach:3.0}),blink:Object.freeze({cooldown:8,duration:.32,reach:3.8})});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const approach=(a,b,d)=>a+clamp(b-a,-d,d);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function createPlayerMobility(start,radius){
 const player={...start,heading:Math.PI,vx:0,vz:0,speed:0,gait:0,skill:null,protected:false},input={x:0,z:0},cooldowns={dash:0,blink:0};
 let dash=null,effects=[],version=0,recovery=0,respawnSerial=0;
 function setMovement(x,z){x=Number.isFinite(x)?x:0;z=Number.isFinite(z)?z:0;const n=Math.max(1,Math.hypot(x,z));input.x=x/n;input.z=z/n;}
 function direction(){const n=Math.hypot(input.x,input.z);return n>.12?{x:input.x/n,z:input.z/n}:{x:Math.sin(player.heading),z:Math.cos(player.heading)};}
 function effect(kind,p,life){effects.push({kind,x:p.x,z:p.z,life,remaining:life});if(effects.length>16)effects.shift();}
 function use(kind){
  if(!Object.hasOwn(MOBILITY,kind)||cooldowns[kind]>0||dash||recovery>0||player.skill==='blink')return false;
  const d=direction(),rule=MOBILITY[kind],origin={x:player.x,z:player.z},end=boundPoint({x:origin.x+d.x*rule.reach,z:origin.z+d.z*rule.reach},radius);
  if(Math.hypot(end.x-origin.x,end.z-origin.z)<.12)return false;
  player.heading=Math.atan2(d.x,d.z);player.vx=player.vz=0;player.skill=kind;player.protected=true;cooldowns[kind]=rule.cooldown;version++;
  if(kind==='dash'){dash={origin,end,time:0};effect('dash',origin,.36);}
  else{effect('blink',origin,.32);Object.assign(player,end);effect('blink',end,.32);}
  return true;
 }
 function halt(){setMovement(0,0);player.vx=player.vz=0;player.speed=0;}
 function returnToStart(seconds){
  const origin={x:player.x,z:player.z};dash=null;halt();effects=[];recovery=Math.max(recovery,seconds);
  Object.assign(player,start,{heading:Math.PI,gait:0,skill:null,protected:false});
  effect('respawn',origin,.36);effect('respawn',start,.36);respawnSerial++;version++;
 }
 function step(dt){
  for(const k of Object.keys(cooldowns))cooldowns[k]=Math.max(0,cooldowns[k]-dt);
  for(const e of effects)e.remaining-=dt;effects=effects.filter(e=>e.remaining>0);
  const before={x:player.x,z:player.z};
  if(recovery>0){recovery=Math.max(0,recovery-dt);player.speed=0;version++;return;}
  if(dash){
   dash.time=Math.min(MOBILITY.dash.duration,dash.time+dt);const t=dash.time/MOBILITY.dash.duration,q=1-(1-t)*(1-t);
   player.x=dash.origin.x+(dash.end.x-dash.origin.x)*q;player.z=dash.origin.z+(dash.end.z-dash.origin.z)*q;
   if(t>=1){dash=null;player.skill=null;player.protected=false;}
  }else{
   if(player.skill==='blink'&&cooldowns.blink<=MOBILITY.blink.cooldown-MOBILITY.blink.duration){player.skill=null;player.protected=false;}
   const targetX=input.x*5.2,targetZ=input.z*5.2,a=Math.hypot(input.x,input.z)>.06?29:38;
   const dx=targetX-player.vx,dz=targetZ-player.vz,n=Math.hypot(dx,dz),s=n?Math.min(1,a*dt/n):0;player.vx+=dx*s;player.vz+=dz*s;
   if(Math.hypot(input.x,input.z)>.06){const desired=Math.atan2(input.x,input.z);player.heading=wrap(player.heading+approach(0,wrap(desired-player.heading),14*dt));}
   Object.assign(player,boundPoint({x:player.x+player.vx*dt,z:player.z+player.vz*dt},radius));
  }
  const moved=Math.hypot(player.x-before.x,player.z-before.z);player.speed=moved/Math.max(dt,.001);player.gait=(player.gait+moved*3.8)%(Math.PI*2);version++;
 }
 function resize(nextStart,nextRadius,validPoint){start=nextStart;radius=nextRadius;dash=null;halt();effects=[];player.skill=null;player.protected=false;const p=validPoint(player);if(p.x!==player.x||p.z!==player.z){Object.assign(player,p);respawnSerial++;}version++;}
 return {resize,player,get respawnSerial(){return respawnSerial;},setMovement,halt,returnToStart,step,use,ready:kind=>Object.hasOwn(cooldowns,kind)&&cooldowns[kind]<=0&&!dash&&recovery<=0&&player.skill!=='blink',cooldowns:()=>({...cooldowns}),view:()=>({...player,respawnSerial,effects:effects.map(e=>({...e}))}),revision:()=>version};
}
