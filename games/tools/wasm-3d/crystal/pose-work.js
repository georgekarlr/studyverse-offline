import * as sdk from 'studyverse/sdk';
import {samplePalette} from './animation-playback.js';
import {PART_FLOATS} from './composite-format.js';

// Ambient ornaments use absolute scene time. A deferred sample never changes
// pose clocks for actors, hazards, collection, transfer, or attack markers.
export function createPoseWork(meshes){
 const scheduler=sdk.createAnimationScheduler?.({budgetMs:1.5});
 const tracks=new Map();
 let last=null,frame=0;
 function prepare(commands,t){
  if(!scheduler)return;
  frame++;
  const dt=last===null?0:Math.max(0,Math.min(.05,t-last));
  last=t;
  for(const c of commands){
   if(!c.loop||!c.mesh.startsWith('ambient'))continue;
   let entry=tracks.get(c.mesh);
   if(!entry){
    const mesh=meshes[c.mesh];
    entry={data:new Float32Array(mesh.slots*PART_FLOATS),command:c};
    const sample=()=>samplePalette(mesh,entry.command,entry.data,0);
    entry.handle=scheduler.add(sample,{far:true});
    sample();tracks.set(c.mesh,entry);
   }
   entry.frame=frame;entry.command=c;c.pose=entry.data;
  }
  for(const [key,entry] of tracks)if(entry.frame!==frame){
   entry.handle.dispose();tracks.delete(key);
  }
  scheduler.update(dt);
 }
 return {prepare,reset(){last=null;},dispose(){scheduler?.dispose();tracks.clear();}};
}
