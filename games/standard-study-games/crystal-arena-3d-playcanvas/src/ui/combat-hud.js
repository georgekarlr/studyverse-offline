import {MOBILITY} from '../gameplay/player-mobility.js';

function countdown(root,name,warning){
 const status=root.querySelector('[data-'+name+'-status]'),meter=root.querySelector('[data-'+name+'-meter]');
 let phase,percent;
 return (event,complete)=>{
  const text=complete?'Off':event.phase==='active'?'Active':event.phase==='warning'?warning:Math.ceil(event.remaining)+'s';
  if(status.textContent!==text)status.textContent=text;
  if(phase!==event.phase){
   phase=event.phase;
   status.dataset.phase=meter.dataset.phase=phase;
  }
  const next=complete?0:Math.round(event.progress*100);
  if(next!==percent){
   percent=next;
   meter.style.transform='scaleX('+percent/100+')';
  }
 };
}

function skill(root,key,title){
 const button=root.querySelector('[data-ui="'+key+'"]'),meter=button.querySelector('[data-cooldown]');
 let percent,seconds;
 return (state,timers)=>{
  const left=timers[key],disabled=!state.skillReady(key);
  if(button.disabled!==disabled)button.disabled=disabled;
  const next=Math.round(100*left/MOBILITY[key].cooldown);
  if(percent!==next){
   percent=next;
   button.style.setProperty('--ca-cooldown',percent+'%');
  }
  const time=left>0?Math.ceil(left):0;
  if(seconds!==time){
   seconds=time;
   meter.textContent=time?String(time):'';
   button.setAttribute('aria-label',title+(time?', '+time+' seconds remaining':' ready'));
  }
 };
}

// Both modes share the same combat UI. Effects advance on the game clock,
// but each DOM property changes only when its displayed value changes.
export function createCombatHud(root){
 const wave=countdown(root,'wave','Warning'),tower=countdown(root,'tower','Charging');
 const dash=skill(root,'dash','Dash'),blink=skill(root,'blink','Blink');
 const attack=root.querySelector('[data-ui="attack"]'),meter=attack.querySelector('[data-cooldown]');
 let percent,description;
 return (state,active,complete=false)=>{
  wave(state.hazardStatus(),complete);
  tower(state.towerStatus(),complete);
  const timers=state.cooldowns();
  dash(state,timers);blink(state,timers);
  const aimed=complete?null:state.crystals.attackTarget(state.player);
  const left=state.crystals.attackRemaining(),ready=String(active&&!!aimed&&left<=0);
  if(attack.disabled===active)attack.disabled=!active;
  if(attack.dataset.ready!==ready)attack.dataset.ready=ready;
  const next=Math.min(100,Math.round(100*left/state.crystals.attackDuration()));
  if(next!==percent){
   percent=next;
   attack.style.setProperty('--ca-cooldown',percent+'%');
  }
  const mark=state.crystals.queued()?'✓':left>0?'…':'';
  if(meter.textContent!==mark)meter.textContent=mark;
  const label=aimed?'Attack golem '+aimed.letter+', '+aimed.hitsLeft+' hits remaining':'Attack nearby golem';
  if(description!==label){
   description=label;
   attack.setAttribute('aria-label',label);
  }
  return aimed;
 };
}
