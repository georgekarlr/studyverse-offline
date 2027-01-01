import {getPerformanceProfile} from 'studyverse/sdk';
import {samplePalette} from './animation-playback.js';
import {PART_FLOATS} from './composite-format.js';

// These two decorative loops sample absolute scene time. Actors and hazards
// still get their pose on every presentation, independent of this cadence.
export function createPoseWork(meshes){
  const tracks=new Map();
  let frame=0;
  function prepare(commands){
    const interval=getPerformanceProfile().farAnimationInterval;
    frame++;
    for(const command of commands){
      if(!command.loop||!command.mesh.startsWith('ambient'))continue;
      const mesh=meshes[command.mesh];
      let entry=tracks.get(mesh);
      if(!entry){
        entry={data:new Float32Array(mesh.slots*PART_FLOATS),last:-Infinity};
        tracks.set(mesh,entry);
      }
      if(frame-entry.last>=interval){
        samplePalette(mesh,command,entry.data,0);
        entry.last=frame;
      }
      command.pose=entry.data;
    }
  }
  function reset(){tracks.clear();frame=0;}
  return {prepare,reset,dispose:reset};
}
