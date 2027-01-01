import {guardianStride} from './arena-art.js';
import {castEnergy} from './arena-combo.js';

const cycle=x=>x-Math.floor(x);
const tau=Math.PI*2;
export const ROSTER=[
  ['hero0',3,true],['hero1',3,true],
  ['guardian1',5,true],['guardian2',5,true],['guardian3',5,true],
  ['astral0',2,true],['solar0',2,true],['crystal0',2,true],['stone0',2,true]
];

function player(rig,world,t,reduced){
  const {play,apply}=rig.animation;
  const energy=world.swing?castEnergy(world.swing.progress):0;
  play(reduced?'quiet_gait':'gait',cycle(world.heroGaitPhase??t*1.4),
    Math.min(1,world.moving||0)*(1-.5*energy));
  if(world.swing)play(reduced?'quiet_cast0':'cast0',world.swing.progress);
  if(!reduced){
    let dash,blink;
    for(const effect of world.effects||[]){
      if(effect.kind==='dash'&&!dash)dash=effect;
      if(effect.kind==='blink'&&!blink)blink=effect;
    }
    if(world.dashing&&dash)play('dash',(dash.duration-dash.remaining)/.22);
    else if(blink)play('blink',1-blink.remaining/blink.duration);
    play('breath',cycle(t/Math.PI));
    play('nod',cycle(t*1.8/tau));
    if(world.awaken>0)play('wing',cycle(t*2.8/tau));
  }
  apply();
  rig.tint(1,1+.25*energy,1+.45*energy);
  return energy;
}

function guardian(rig,world,t,reduced){
  const {play,apply}=rig.animation;
  const action=world.guardianAction;
  if(world.bossMoving)play(reduced?'quiet_gait':'gait',cycle(world.gaitPhase??t*.85),
    Math.min(1,world.bossMoving)*guardianStride(action));
  if(action&&action.kind!=='idle'&&!(reduced&&action.kind.endsWith('_travel')))
    play(action.kind,action.progress);
  if(world.victory>0)play('victory',world.victory);
  if(!reduced){
    play('breath',cycle(t/Math.PI));
    play('core',cycle(t*.45/tau));
    if(world.phase>=2){
      play('orbit',cycle(t*.48/tau));
      if(world.phaseTransition>0)play('unfold',world.phaseTransition/1.2);
    }
  }
  apply();
  const pulse=reduced?0:.06*(1+Math.sin(t*2.2));
  rig.tint(1+pulse,1+pulse*.6,1+pulse);
}

function familiar(rig,kind,actor,t,reduced,interval,frame){
  const floating=kind==='astral'||kind==='solar',state=actor.state;
  // Skip only distant, decorative hover and wing motion. Never defer a
  // state change, hit cue, grounded walk cycle, spawn or disappearance.
  if(floating&&state==='roam'&&rig.state===state&&rig.owner===actor.id&&
    rig.reduced===reduced&&frame-rig.last<interval)return;
  rig.state=state;rig.owner=actor.id;rig.reduced=reduced;rig.last=frame;
  const {play,apply}=rig.animation;
  if(state==='appear')play('appear',1-actor.clock/.35);
  else if(state==='disperse')play('disperse',actor.clock/.42);
  else if(!floating&&state==='charge')play('charge',0);
  else if(!floating&&state==='roam')play(reduced?'quiet_gait':'gait',cycle(actor.gait??t*1.4));
  if(!reduced){
    if(floating){
      play('hover',cycle((actor.age||0)*4/tau));
      play('wing',cycle((actor.age||0)*5/tau));
      if(kind==='solar')play('spin',cycle(t*.45/tau));
    }else play('breath',cycle(t/Math.PI));
  }
  apply();
  const gain=state==='charge'?1.5:1;
  rig.tint(gain,gain,gain);
}

export function animateCharacter(rig,kind,actor,world,interval,frame){
  const t=world.t||0,reduced=world.reducedMotion;
  if(kind==='hero')return player(rig,world,t,reduced);
  if(kind==='guardian')guardian(rig,world,t,reduced);
  else familiar(rig,kind,actor,t,reduced,interval,frame);
  return 0;
}
