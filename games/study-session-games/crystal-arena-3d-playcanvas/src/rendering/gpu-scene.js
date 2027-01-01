import {createArenaBackend} from './arena-backend.js';
import {createWorldLabels} from './world-labels.js';
import {createArenaCamera} from './camera.js';
import {createGraphicsQuality} from './graphics-quality.js';

// Labels, hit targets and study flow remain specific to this game mode.
export async function createGpuScene({canvas,labels,layout,assets,signal,onAvailability,camera,quality}){
 const {begin,label,golem,finish,hide,clear,pick}=createWorldLabels(labels);
 function update(view,visuals,camera,w,h){
  begin(camera,w,h,view.player,visuals.length+(view.holders?.length||0));
  const changing=view.phase==='transforming'||view.phase==='emerging';
  if(!changing){
   for(const c of visuals){
    if(c.owner!=='world')continue;
    const aimed=view.attackTarget?.id===c.id,ground=view.crystals[c.slot];
    golem(c,ground,aimed);
   }
   for(const h of view.holders||[]){
    const aimed=view.interactTarget?.kind==='holder'&&view.interactTarget.id===h.id;
    label(h.label+(h.occupied?' · '+h.occupied:' · ◇'),h.x,1.05,h.z,aimed?'target':'core','holder',h.id);
   }
  }
  label(view.phase==='complete'?'FINISH & REVIEW':'ENERGY CRYSTAL',0,2,0,'core','energy','central');
  label('START',view.layout.start.x,.22,view.layout.start.z,'core');
  label('FIREBALL TOWER',view.hazards.tower.x,2.75,view.hazards.tower.z,'core');
  finish();
 }
 const layer={update,hide,clear};
 const renderer=await createArenaBackend({canvas,layout,assets,signal,availability:onAvailability,
  camera:camera||createArenaCamera(),quality:quality||createGraphicsQuality(),labels:layer});
 return {...renderer,pick};
}
