import {createCommands} from './commands.js';
import {DECOR} from '../../scenery-data.js';
import {towerPosition} from '../gameplay/arena-hazards.js';
import {CAST_COMBO} from '../gameplay/attack-combo.js';
import {MAX_WAVE} from './asset-manifest.js';
import {createHeroPlayback,sampleValue} from './animation-playback.js';
const white=[1,1,1];
const TINT={ice:[.29,.78,.96],violet:[.56,.34,.79],gold:[.72,.54,.29]};
const cycle=(x,n)=>((x%n)+n)%n/n,clamp=x=>Math.max(0,Math.min(1,x));
const radiusKey=r=>String(r).replace('.','p');
function object(mesh,x=0,y=0,z=0,angle=0,sx=1,sy=1,sz=1,extra={}){return {mesh,x,y,z,angle,sx,sy,sz,color:white,glow:0,...extra};}
// Only whole-object placement remains live. No fixed subobject assembly.
export function createTemple(layout){
 const r=layout.radius,c=[object('platform'+radiusKey(r))];
 for(const [mesh,dx,dz,offset,angle] of DECOR){
  const distance=r+offset;
  c.push(object(mesh,dx*distance,0,dz*distance,angle));
 }
 c.push(object('goldRing',0,0,0,0,3,1,3),object('collectionRing',0,0,0,0,layout.waveRadius,1,layout.waveRadius),object('goldRing',0,0,0,0,r-.15,1,r-.15));
 const tower=towerPosition(layout);c.push(object('tower',tower.x,0,tower.z),object('startRing',layout.start.x,0,layout.start.z));return c;
}
export function createAssetPresentation(meshes){
 const heroPlayback=createHeroPlayback(),{commands:c,add,golem}=createCommands();
 return {frame(view,reduced,visuals,lowPower=false,visible){
  c.length=0;
  const p=view.player,t=view.elapsed;
  const morph=view.phase==='transforming'||view.phase==='emerging',scale=morph&&!reduced?sampleValue(meshes.sessionEnergy,view.phase==='transforming'?'retire':'emerge',view.transition,30):1;
  for(const h of view.holders||[]){add('sessionHolder',h.x,0,h.z,0,scale,scale,scale).clip=h.occupied?'filled':'base';if(!morph&&view.interactTarget?.kind==='holder'&&view.interactTarget.id===h.id)add('target',h.x,0,h.z);}
  add('sessionEnergy',0,0,0,0,1,1,1,{clip:view.phase==='complete'?'gold':view.energyReady?'ready':'base',time:reduced?0:cycle(t,2)});
  if(!morph&&view.interactTarget?.kind==='energy')add('target',0,0,0,0,2,1,2);
  if(view.phase==='transforming')add(reduced?'waveReduced':'wave',0,0,0,0,1,1,1,{time:clamp(view.transition*view.layout.waveRadius/MAX_WAVE)});
  add('shadow',p.x,.008,p.z,0,.52,1,.34);add('hero',p.x,0,p.z,p.heading,1,1,1,{hero:heroPlayback.frame(view,reduced)});
  for(const crystal of visuals){
   const aimed=view.attackTarget?.id===crystal.id,g=view.crystals[crystal.slot];
   if(crystal.owner==='world'){
    // Enclose the entire rig, raised crystal and contact. Keep targets,
    // reactions and in-flight transfers active regardless of visibility.
    if(visible&&!aimed&&!g.flash&&!crystal.transferring&&!visible(g.x,1,g.z,2.8*Math.max(1,scale)))continue;
    golem(g,aimed,reduced,scale);
    if(aimed&&!morph)add('target',g.x,0,g.z);
   }
   const item=add('sessionCollectible',crystal.x,crystal.y*scale,crystal.z,crystal.angle,crystal.sx*scale,crystal.sy*scale,crystal.sz*scale);
   item.glow=aimed?.35:0;item.clip=crystal.owner==='carried'&&!reduced?'float':'base';item.time=cycle(t,2);
   if(!morph&&!reduced&&crystal.transition)add('transfer',crystal.x,crystal.y,crystal.z,0,1,1,1,{time:crystal.transition});
  }
  for(const e of p.effects){add(e.kind+'Effect'+(reduced?'Reduced':''),e.x,0,e.z,0,1,1,1,{time:clamp(1-e.remaining/e.life)});}
  if(!reduced&&p.skill==='dash')add('dashTrail',p.x,0,p.z,p.heading);
  const pulse=view.pulse;if(pulse){const f=reduced?1:pulse.progress,color=TINT[CAST_COMBO[pulse.combo]?.color||'ice'];add('pulse',pulse.from.x+(pulse.to.x-pulse.from.x)*f,0,pulse.from.z+(pulse.to.z-pulse.from.z)*f,0,1,1,1,{color});add('pulseImpact',pulse.to.x,0,pulse.to.z,0,1,1,1,{time:f,color});}
  const h=view.hazards;if(h&&!morph){
   const w=h.wave;if(w){if(w.warning){add('waveWarning',0,0,0,0,1,1,1,{clip:reduced?'reduced':'base',time:cycle(t*8,Math.PI*2)});add('waveBoundary',0,0,0,0,view.layout.waveRadius,1,view.layout.waveRadius);}else add(reduced?'waveReduced':'wave',0,0,0,0,1,1,1,{time:clamp(w.radius/MAX_WAVE)});}
   if(h.orbWarning)add('towerWarning',h.tower.x,0,h.tower.z);
   for(const o of h.orbs){add('shadow',o.x,.015,o.z,0,.40,1,.40);add(reduced?'fireballReduced':'fireball',o.x,0,o.z,Math.atan2(o.dx,o.dz),1,1,1,{time:cycle(t,4*Math.PI)});}
   for(const e of h.effects)add('hazardImpact',e.x,0,e.z,0,1,1,1,{clip:reduced?'reduced':'base',time:clamp(1-e.left/e.life)});
   if(view.recovery>0||p.protected)add('protection',p.x,0,p.z);
  }
  if(!reduced&&!lowPower){add('ambientPerimeter'+radiusKey(view.layout.radius),0,0,0,0,1,1,1,{time:cycle(t,24),loop:true});add('ambientCore',0,0,0,0,1,1,1,{time:cycle(t,12),loop:true});}
  return c;
 }};
}
