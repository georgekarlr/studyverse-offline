import {createSessionLayout,validPlayerPosition} from './gameplay/session-layout.js';
import {distance} from './gameplay/arena-layout.js';
import {createCrystalSystem} from './gameplay/crystal-system.js';
import {createPlayerMobility} from './gameplay/player-mobility.js';
import {createHazards} from './gameplay/arena-hazards.js';
import {createRecovery} from './gameplay/arena-recovery.js';
export function createArenaState(mode){
 let layout=createSessionLayout(mode),crystals,mobility=createPlayerMobility(layout.start,layout.radius-.4),recovery,hazards,phase='playing',paused=false,elapsed=0,serial=0,lock=null,transition=0;
 const player=mobility.player,active=()=>phase==='playing'&&!paused;
 const energy={id:'central',kind:'energy',x:0,z:0,range:2.5};
 let holders;
 function install(){
  holders=new Map(layout.holders.map(h=>[h.id,{...h,kind:'holder',range:1.8}]));
  crystals=createCrystalSystem(mode.options,layout,layout.holders);recovery=createRecovery({player,crystals,mobility,resetPlaced:mode.resetPlaced});if(!hazards)hazards=createHazards(layout,kind=>recovery.contact(kind));else hazards.resize(layout);lock=null;serial++;}
 install();
 function replace(next){mode=next;layout=createSessionLayout(mode);mobility.resize(layout.start,layout.radius-.4,p=>validPlayerPosition(p,layout));install();phase='playing';}
 function pause(value){if(paused===!!value)return;paused=!!value;if(paused){mobility.halt();crystals.cancelAttack();}}
 function setPhase(value){phase=value;mobility.halt();crystals.cancelAttack();lock=null;serial++;}
 function available(h){
  return h===energy||(phase!=='complete'&&(crystals.carrying||crystals.isOccupied(h.id)));
 }
 function target(){
  if(lock&&available(lock)&&distance(lock,player)<=lock.range)return {...lock};
  lock=null;
  let best=null,nearest=Infinity;
  if(phase!=='complete'&&(crystals.carrying||crystals.placedCount)){
   for(const h of holders.values()){
    if(!available(h))continue;
    const d=distance(h,player);
    if(d<=h.range&&d<nearest){nearest=d;best=h;}
   }
  }
  const d=distance(energy,player);
  if(d<=energy.range&&d<nearest)best=energy;
  return best?{...best}:null;
 }
 function select(kind,id){
  if(kind==='attack')return crystals.selectAttack(id,player);
  const h=kind==='holder'?holders.get(id):kind==='energy'&&id===energy.id?energy:null;
  if(!h||!available(h)||distance(h,player)>h.range)return false;
  lock=h;return true;
 }
 function interact(){if(paused||!['playing','complete'].includes(phase))return {kind:'inactive'};const h=target();if(!h)return {kind:'no_target'};if(h.kind==='energy')return {kind:'energy'};return {kind:crystals.place(h.id)?'placement':'no_target'};}
 function captureMotion(out){
  out.layout=layout;out.phase=phase;out.paused=paused;
  const p=out.player;
  p.x=player.x;p.z=player.z;p.heading=player.heading;p.gait=player.gait;
  p.skill=player.skill;p.respawnSerial=mobility.respawnSerial;
  crystals.captureMotion(out.crystals);
 }
 function step(dt){if(!active()&&!(phase==='complete'&&!paused))return;elapsed+=dt;const before={x:player.x,z:player.z};mobility.step(dt);if(phase==='complete')return;recovery.tick(dt);crystals.tick(dt,player);hazards.tick(dt,player,before);}
 return {get paused(){return paused},get layout(){return layout},get crystals(){return crystals},get mode(){return mode},player,active,replace,pause,setPhase,select,target,interact,transition(value){transition=value;serial++;},hazardStatus:()=>hazards.status(),towerStatus:()=>hazards.towerStatus(),drainEvents:()=>recovery.drain(),captureMotion,setMovement:mobility.setMovement,step,attack:id=>active()?crystals.strike(player,id):{kind:'inactive'},useSkill:kind=>!paused&&['playing','complete'].includes(phase)&&mobility.use(kind),skillReady:kind=>!paused&&['playing','complete'].includes(phase)&&mobility.ready(kind),cooldowns:mobility.cooldowns,revision:()=>mobility.revision()+serial,phase:()=>phase,view:()=>({layout,player:mobility.view(),crystals:crystals.view(),holders:crystals.holders(),attackTarget:phase==='playing'?crystals.attackTarget(player):null,interactTarget:target(),pulse:crystals.pulse(),hazards:phase==='complete'?{...hazards.view(),wave:null,orbWarning:null,orbs:[],effects:[]}:hazards.view(),recovery:recovery.remaining(),phase,paused,elapsed,encounterSerial:serial,transition,energyReady:mode.ready(crystals)})};
}
