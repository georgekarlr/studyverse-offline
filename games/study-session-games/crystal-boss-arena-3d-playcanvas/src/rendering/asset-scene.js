import {DECOR} from '../../scenery-data.js';
import {VOLLEY_SPACING} from '../gameplay/fireballs.js';
import {createHeroPlayback} from './animation-playback.js';

const white=[1,1,1],amber=[1.42,.86,.4],ice=[.38,1.1,1.6],danger=[1.45,.60,.62];
// The effect stream uses palette identity to skip uploads between pose samples.
const rage=[1.25,.72,.95],wardenBolt=[1,.42,1.82];
const colors=[ice,[1,.5,1.4],ice,[1,.5,1.4],amber];
function object(mesh,x,y,z,angle=0,sx=1,sy=1,sz=1,extra){
  return {mesh,x,y,z,angle,sx,sy,sz,color:white,glow:0,...extra};
}
export function createTemple(layout){
  const arena=[object('platform',0,0,0),object('goldRing',0,0,0,0,9.75,1,9.75)];
  for(const [mesh,dx,dz,offset,angle] of DECOR){
    const r=layout.radius+offset;
    arena.push(object(mesh,dx*r,0,dz*r,angle));
  }
  return arena;
}
function showAim(add,boss,warning){
  for(let i=-warning.spread;i<=warning.spread;i++){
    const angle=warning.angle+i*VOLLEY_SPACING;
    for(let j=1;j<=3;j++){
      const x=boss.x+2*j*Math.sin(angle),z=boss.z+2*j*Math.cos(angle);
      if(x*x+z*z<=121)add('aim',x,.68,z,angle);
    }
  }
}
export function createAssetPresentation(){
  const hero=createHeroPlayback(),commands=[],pool=[];
  function add(mesh,x,y,z,angle=0,sx=1,sy=1,sz=1,extra){
    const i=commands.length;
    const item=pool[i]||(pool[i]={});
    item.mesh=mesh;item.x=x;item.y=y;item.z=z;item.angle=angle;
    item.sx=sx;item.sy=sy;item.sz=sz;item.color=extra?.color||white;
    item.glow=extra?.glow||0;item.time=extra?.time;item.clip=extra?.clip;
    item.actor=extra?.actor;item.hero=extra?.hero;item.warden=extra?.warden;
    commands.push(item);
  }
  return {frame(v,reduced,particleScale=1){
    commands.length=0;
    const p=v.player,b=v.boss,w=v.warning;
    for(const tower of v.towers)add('tower',tower.x,0,tower.z,0,1,1,1,{
      actor:tower,clip:reduced?'base':tower.clip,time:tower.time,glow:tower.charging ? .32 : 0});
    add('shadow',p.x,.008,p.z,0,.52,1,.34);
    add('knight',p.x,0,p.z,p.heading,1.18,1.18,1.18,{hero:hero.frame(v,reduced)});
    if(v.phase!=='victory'){
      const size=1.74;
      add('shadow',b.x,.01,b.z,0,1.25,1,1.08);
      add('warden',b.x,0,b.z,b.heading,size,size,size,{
        warden:{gait:b.gait,reduced,flash:v.flash,warning:w,release:v.release,elapsed:v.elapsed},
        color:w?danger:v.rage?rage: white,glow:v.flash ? .72 : w ? .2 : 0});
      if(v.inRange)add('target',b.x,.02,b.z,0,1.52,1,1.52);
      if(w)showAim(add,b,w);
    }
    for(const orb of v.bolts){
      const lag=Math.min(v.renderLag||0,orb.age),age=orb.age-lag;
      const lift=reduced?0:Math.max(0,1-age/.25)*(orb.fromTower?1.67:1.06);
      add('fireball',orb.x-orb.dx*lag,lift,orb.z-orb.dz*lag,orb.angle,1,1,1,{
        actor:orb,color:orb.fromTower?white:wardenBolt,time:(age*1.5)%1,clip:reduced?'reduced':'base'});
    }
    if(!reduced){
      // Keep the newest visual echoes. Never thin warnings, bolts or hit cues.
      const first=p.effects.length-Math.ceil(p.effects.length*particleScale);
      for(let i=first;i<p.effects.length;i++){
        const e=p.effects[i];
        add(e.kind+'Effect',e.x,0,e.z,0,1,1,1,{actor:e,time:1-e.remaining/e.life});
      }
      if(p.skill==='dash')add('dashTrail',p.x,0,p.z,p.heading);
    }
    if(p.protected||v.guard>0||v.recovery>0)add('protection',p.x,0,p.z);
    const pulse=v.pulse;
    if(pulse){
      const f=reduced?1:pulse.progress,color=colors[pulse.combo];
      add('pulse',pulse.from.x+(b.x-pulse.from.x)*f,.2+f*.75,pulse.from.z+(b.z-pulse.from.z)*f,0,1,1,1,{color});
      add('pulseImpact',b.x,1.4,b.z,0,1,1,1,{time:f,color});
    }
    return commands;
  }};
}
