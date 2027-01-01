import {distance} from './arena-layout.js';
import {GOLEM_RULES,boundGolem,resetGolem,createGolemMovement} from './golem-movement.js';
import {CAST_COMBO,CAST_BUFFER,CAST_RESET} from './attack-combo.js';
// Two states: world golem or automatically deposited answer.
const R=GOLEM_RULES,copy=c=>c?{...c}:null;
export function createCrystalSystem(options,layout){
 const crystals=options.map((o,i)=>({...o,...boundGolem(layout.spawns[i],layout,i),owner:'world',slot:i,hitsLeft:R.hits}));
 for(const c of crystals)resetGolem(c,0);
 let revision=0,clock=0,attackAt=0,attackLock=null,pulse=null,queued=null,combo=0,lastCast=-Infinity,attackEvents=[];
 const core=()=>crystals.filter(c=>c.owner==='core');
 const snapshot=()=>core().map(c=>c.id);
 const attackable=c=>c.owner==='world'&&c.hitsLeft>0;
 function nearest(p){
  const locked=crystals.find(c=>c.id===attackLock&&attackable(c)&&distance(c,p)<=R.range);
  if(locked)return locked;let best=R.range,result=null;
  for(const c of crystals){if(!attackable(c))continue;const d=distance(p,c);if(d<best||d===best&&!result){best=d;result=c;}}return result;
 }
 function attackTarget(p){const c=nearest(p);return c?{kind:'attack',id:c.id,letter:c.letter,hitsLeft:c.hitsLeft}:null;}
 function execute(p,pressedId){
  const c=pressedId===null?nearest(p):crystals.find(v=>v.id===pressedId&&attackable(v)&&distance(v,p)<=R.range+.25);
  if(!c){attackLock=null;return {kind:'no_target'};}
  const stage=clock-lastCast>CAST_RESET?0:combo;combo=(stage+1)%CAST_COMBO.length;lastCast=clock;
  const cast=CAST_COMBO[stage];attackLock=c.id;attackAt=clock+cast.duration;
  if(c.hitsLeft>0)c.hitsLeft--;c.flashUntil=clock+.14;c.retreatUntil=Math.max(c.retreatUntil,clock+.6);
  pulse={from:{x:p.x,z:p.z},to:{x:c.x,z:c.z},start:clock,until:clock+cast.duration,combo:stage};revision++;
  if(c.hitsLeft===0){c.owner='core';attackLock=null;return {kind:'deposit',id:c.id,letter:c.letter,owner:'core',hitsLeft:0};}
  return {kind:'hit',id:c.id,letter:c.letter,hitsLeft:c.hitsLeft};
 }
 function strike(p,pressedId=null){
  if(clock+1e-8<attackAt){
   if(!queued&&attackAt-clock<=CAST_BUFFER){queued={id:pressedId};return {kind:'queued'};}
   return {kind:'cooldown'};
  }
  queued=null;return execute(p,pressedId);
 }
 function cancelAttack(){queued=null;pulse=null;combo=0;lastCast=-Infinity;attackLock=null;}
 // Hazard recovery is one atomic ownership reset. No new answer objects or loose items.
 // Return only deposited golems to their original spawn slots; partially hit world
 // golems retain their progress. Existing movement separation handles nearby golems.
 function resetDeposits(){
  cancelAttack();attackEvents=[];attackAt=clock;
  const deposited=core();
  for(const c of deposited){
   Object.assign(c,boundGolem(layout.spawns[c.slot],layout,c.slot),{owner:'world',hitsLeft:R.hits});
   resetGolem(c,clock);
  }
  if(deposited.length)revision++;
  return deposited.length;
 }
 const activeGolems=[],moveGolems=createGolemMovement(layout,crystals.length);
 function tick(dt,player){if(!Number.isFinite(dt)||dt<=0)return;clock+=dt;activeGolems.length=0;
  for(const c of crystals)if(c.owner==='world')activeGolems.push(c);
  moveGolems(activeGolems,player,dt,clock);
  if(pulse&&clock>=pulse.until)pulse=null;if(queued&&clock+1e-8>=attackAt){const next=queued;queued=null;attackEvents.push(execute(player,next.id));}}
 return {selected:()=>core().map(copy),snapshot,allSelected:()=>crystals.every(c=>c.owner==='core'),attackTarget,strike,tick,resetDeposits,
  cancelAttack,drainAttacks(){const events=attackEvents;attackEvents=[];return events;},attackRemaining:()=>Math.max(0,attackAt-clock),attackDuration:()=>pulse?pulse.until-pulse.start:R.cooldown,queued:()=>!!queued,pulse:()=>pulse?{from:{...pulse.from},to:{...pulse.to},combo:pulse.combo,progress:Math.max(0,Math.min(1,(clock-pulse.start)/(pulse.until-pulse.start)))}:null,
  captureMotion(out){
   out.length=crystals.length;
   for(let i=0;i<crystals.length;i++){
    const c=crystals[i],p=out[i]??={};
    p.id=c.id;p.owner=c.owner;p.x=c.x;p.z=c.z;p.heading=c.heading;p.gait=c.gait;
   }
  },
  revision:()=>revision,view:()=>crystals.map(c=>({...c,flash:c.flashUntil>clock}))};
}
