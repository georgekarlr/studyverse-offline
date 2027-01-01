import {getPerformanceProfile} from 'studyverse/sdk';
import {samplePalette} from './animation-playback.js';
import {PART_FLOATS} from './composite-format.js';

// Each track owns a pose independently of draw order and frustum membership.
// Reordering a projectile batch must never swap the animations of two orbs.
export function createPoseScheduler(meshes,projectiles=0){
 const active=new Map(),spare=new Map();
 let epoch=0;
 function allocate(mesh){
  return {mesh,pose:new Float32Array(mesh.slots*PART_FLOATS)};
 }
 if(projectiles&&meshes.fireball?.animated){
  spare.set(meshes.fireball,Array.from({length:projectiles},()=>allocate(meshes.fireball)));
 }
 function acquire(command,mesh,key){
  const item=spare.get(mesh)?.pop()||allocate(mesh);
  item.ready=false;
  item.decorative=command.mesh==='fireball'||command.mesh==='blinkEffect'||command.mesh==='dashEffect';
  active.set(key,item);
  return item;
 }
 function sample(item,c){
  if(item.ready&&item.clip===c.clip&&item.time===c.time)return;
  samplePalette(item.mesh,c,item.pose,0);
  item.ready=true;item.clip=c.clip;item.time=c.time;item.frame=epoch;
 }
 function prepare(commands){
  epoch++;
  const interval=getPerformanceProfile().farAnimationInterval;
  for(const c of commands){
   if(c.hero||c.warden||c.mesh==='shadow')continue;
   const mesh=meshes[c.mesh];
   c.pose=null;
   if(!mesh.animated)continue;
   const key=c.actor||c.mesh;
   const item=active.get(key)||acquire(c,mesh,key);
   item.epoch=epoch;
   // A new effect needs a valid first pose even when its next update is deferred.
   if(!item.decorative||!item.ready||item.clip!==c.clip||epoch-item.frame>=interval)sample(item,c);
   c.pose=item.pose;
  }
  for(const [key,item] of active)if(item.epoch!==epoch){
   active.delete(key);
   if(!spare.has(item.mesh))spare.set(item.mesh,[]);
   spare.get(item.mesh).push(item);
  }
 }
 return {prepare,reset(){for(const item of active.values())item.ready=false;},dispose(){active.clear();spare.clear();}};
}
