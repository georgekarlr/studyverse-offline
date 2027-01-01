import {createFixedStep} from 'studyverse/sdk';
import {interpolateView} from './rendering/presentation-clock.js';
// Fixed authoritative simulation. Display interpolation never writes back to state.
export function createArenaController({state,renderer,onFrame,onDisconnect,root}){
 const step=1/60;let last=null,closed=false,invalidated=true,previous=null,current=null,discarded=0;
 const {draw,clock,size}=renderer;
 // Interpolate from the last simulation tick, even when a presentation
 // spans multiple ticks. Only a displayed frame needs a complete snapshot.
 const motion={player:{},crystals:[]};
 const physics=createFixedStep(dt=>{
  state.captureMotion(motion);
  previous=motion;
  state.step(dt);
  current=null;
 },{fixedDt:step,maxSubSteps:3,maxFrameDt:3*step});
 let lastPhase,lastActive,lastCrystals,lastRevision,lastX,lastZ,lastSize;
 function needsUpdate(){
  const phase=state.phase(),playing=state.active();
  const crystals=state.crystals.revision(),revision=state.revision(),{x,z}=state.player;
  if(!invalidated&&phase===lastPhase&&playing===lastActive&&crystals===lastCrystals&&revision===lastRevision&&
    x===lastX&&z===lastZ&&size.revision===lastSize)return false;
  invalidated=false;lastPhase=phase;lastActive=playing;lastCrystals=crystals;lastRevision=revision;
  lastX=x;lastZ=z;lastSize=size.revision;
  return true;
 }
 function resetClock(){last=null;physics.reset();previous=current=null;}
 function loop(now,present){
  if(closed)return;if(!root.isConnected){onDisconnect();return;}
  const active=(state.active()||state.phase()==='complete'&&!state.paused)&&!document.hidden;
  if(active){
   const raw=last===null?0:Math.max(0,(now-last)/1000);
   discarded+=Math.max(0,raw-3*step)*1000;
   last=now;
   physics.update(raw);
  }
  else resetClock();
  const changed=needsUpdate();
  if(changed){current=null;onFrame();}
  if(active?present:changed){
   current=current||state.view();
   const alpha=physics.getAlpha();
   const view=active?interpolateView(previous,current,alpha):current;
   draw({...view,presentation:{backlogMs:alpha*step*1000,discardedMs:discarded}});
  }
 }
 return {start(){if(!closed)clock.start(loop);},resetClock,invalidate(){invalidated=true;previous=current=null;},dispose(){closed=true;clock.stop();resetClock();}};
}
