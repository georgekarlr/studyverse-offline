import * as sdk from 'studyverse/sdk';
import {samplePalette} from './animation-playback.js';
import {PART_FLOATS} from './composite-format.js';

// Each track owns a pose independently of draw order and frustum membership.
// Reordering a projectile batch must never swap the animations of two orbs.
export function createPoseScheduler(meshes){
 const scheduler=sdk.createAnimationScheduler?.({budgetMs:1.5});
 const active=new Map(),spare=new Map();
 let epoch=0,last=null;
 function acquire(command,mesh,key){
  const free=spare.get(mesh);
  const pose=free?.pop()||new Float32Array(mesh.slots*PART_FLOATS);
  const item={pose,command,mesh,epoch,clip:null,time:null,ready:false};
  function sample(){
   const c=item.command;
   if(item.ready&&!c.hero&&!c.warden&&item.clip===c.clip&&item.time===c.time)return;
   samplePalette(mesh,c,pose,0);
   item.ready=true;item.clip=c.clip;item.time=c.time;
  }
  const decorative=command.mesh==='fireball'||command.mesh==='blinkEffect'||command.mesh==='dashEffect';
  item.decorative=decorative;item.sample=sample;
  item.track=scheduler?.add(sample,{critical:!decorative,far:decorative});
  active.set(key,item);
  return item;
 }
 function prepare(commands,elapsed){
  epoch++;
  const dt=last===null?0:Math.max(0,Math.min(.05,elapsed-last));last=elapsed;
  for(const c of commands){
   const mesh=meshes[c.mesh];
   c.pose=null;
   if(!mesh.animated)continue;
   const key=c.actor||c.mesh;
   const item=active.get(key)||acquire(c,mesh,key);
   item.epoch=epoch;item.command=c;
   // A new effect needs a valid first pose even when its next update is deferred.
   if(!scheduler||(item.decorative&&(!item.ready||item.clip!==c.clip)))item.sample();
   c.pose=item.pose;
  }
  for(const [key,item] of active)if(item.epoch!==epoch){
   item.track?.dispose();active.delete(key);
   if(!spare.has(item.mesh))spare.set(item.mesh,[]);
   spare.get(item.mesh).push(item.pose);
  }
  scheduler?.update(dt);
 }
 return {prepare,reset(){last=null;},dispose(){scheduler?.dispose();active.clear();spare.clear();}};
}
