import {createArenaBackend} from './arena-backend.js';
import {Vec3} from 'playcanvas';
import {createArenaCamera} from './camera.js';
import {createGraphicsQuality} from './graphics-quality.js';

// Labels, hit targets and study flow remain specific to this game mode.
export async function createGpuScene({canvas,labels,layout,assets,signal,onAvailability,camera,quality}){
 const nodes=new Map(),seen=new Set();
 const screen=new Vec3();
 const coreLabelKey=Symbol('core-label'),startLabelKey=Symbol('start-label'),towerLabelKey=Symbol('tower-label');
 function updateLabels(view,visuals,camera,w,h){
  seen.clear();
  function label(id,text,point,tone){
   // Render resolution can change independently of the accessible overlay.
   const p=camera.worldToScreen(point,screen,w,h);
   if(!(p.z>0 && p.x>=-.025*w && p.x<=1.025*w && p.y>=-.025*h && p.y<=1.025*h))return;
   seen.add(id);let n=nodes.get(id);
   if(!n){n=document.createElement('span');n.className='ca-world-label';n.textContent=text;labels.append(n);nodes.set(id,n);}if(n.textContent!==text)n.textContent=text;
   const transform='translate('+Math.round(p.x)+'px,'+Math.round(p.y)+'px) translate(-50%,-50%)';if(n.style.transform!==transform)n.style.transform=transform;
   if(n.dataset.tone!==tone)n.dataset.tone=tone;if(n.hidden)n.hidden=false;
  }
  for(const c of visuals){
   if(c.owner!=='world'||view.phase==='transforming'||view.phase==='emerging')continue;
   const aimed=view.attackTarget?.id===c.id,ground=view.crystals[c.slot];
   label('golem:'+c.id,c.letter+' · '+ground.hitsLeft+'/5',{x:ground.x,y:1.96,z:ground.z},aimed?'target':'neutral');
  }
  // A dedicated key cannot collide with arbitrary host choice IDs.
  for(const h of ['transforming','emerging'].includes(view.phase)?[]:view.holders||[])label('holder:'+h.id,h.label+(h.occupied?' · '+h.occupied:' · ◇'),{x:h.x,y:1.05,z:h.z},view.interactTarget?.kind==='holder'&&view.interactTarget.id===h.id?'target':'core');
  label(coreLabelKey,view.phase==='complete'?'FINISH & REVIEW':'ENERGY CRYSTAL',{x:0,y:2.0,z:0},'core');
  label(startLabelKey,'START',{x:view.layout.start.x,y:.22,z:view.layout.start.z},'core');
  label(towerLabelKey,'FIREBALL TOWER',{x:view.hazards.tower.x,y:2.75,z:view.hazards.tower.z},'core');
  for(const [id,n] of nodes)if(!seen.has(id)){n.remove();nodes.delete(id);}
 }
 const layer={
  update:updateLabels,
  hide(){for(const n of nodes.values())n.hidden=true;},
  clear(){nodes.clear();seen.clear();labels.replaceChildren();}
 };
 const renderer=await createArenaBackend({canvas,layout,assets,signal,availability:onAvailability,
  camera:camera||createArenaCamera(),quality:quality||createGraphicsQuality(),labels:layer});
 return {...renderer,pick(x,y){let best=null,d=36;for(const [id,n] of nodes){if(n.hidden||id===startLabelKey||id===towerLabelKey)continue;const r=n.getBoundingClientRect(),a=Math.hypot(x-r.left-r.width/2,y-r.top-r.height/2);if(a<d){d=a;best=id===coreLabelKey?{kind:'energy',id:'central'}:String(id).startsWith('holder:')?{kind:'holder',id:String(id).slice(7)}:{kind:'attack',id:String(id).slice(6)};}}return best;}};
}
