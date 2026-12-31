import {MOBILITY} from '../gameplay/player-mobility.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
export function createHud(root){
 const strip=root.querySelector('[data-selected-strip]'),review=root.querySelector('[data-ui="review"]'),status=root.querySelector('.ca-status');
 const skills=Object.fromEntries(['dash','blink'].map(k=>[k,root.querySelector('[data-ui="'+k+'"]')]));
 const attack=root.querySelector('[data-ui="attack"]'),attackMeter=attack.querySelector('[data-cooldown]');
 const prompt=root.querySelector('[data-interaction]'),wave=root.querySelector('[data-wave-status]'),waveMeter=root.querySelector('[data-wave-meter]');const tower=root.querySelector('[data-tower-status]'),towerMeter=root.querySelector('[data-tower-meter]');let lastWave='',lastTower='';let prior=null,priorSelection=null,priorPrompt='';const selectedSummary=root.querySelector('[data-selected-summary]');const cooldownCache={};
 function render(state){
  const hazard=state.hazardStatus(),waveText=hazard.phase==='active'?'Active':hazard.phase==='warning'?'Warning':Math.ceil(hazard.remaining)+'s';const waveKey=hazard.phase+'|'+waveText+'|'+Math.round(hazard.progress*100);if(lastWave!==waveKey){lastWave=waveKey;wave.textContent=waveText;wave.dataset.phase=hazard.phase;waveMeter.style.width=Math.round(hazard.progress*100)+'%';waveMeter.dataset.phase=hazard.phase;}
  const fire=state.towerStatus(),towerText=fire.phase==='warning'?'Charging':Math.ceil(fire.remaining)+'s',towerKey=fire.phase+'|'+towerText+'|'+Math.round(fire.progress*100);if(lastTower!==towerKey){lastTower=towerKey;tower.textContent=towerText;tower.dataset.phase=fire.phase;towerMeter.style.width=Math.round(fire.progress*100)+'%';towerMeter.dataset.phase=fire.phase;}
  const revision=state.crystals.revision();
  if(revision!==prior){
   prior=revision;const selected=state.crystals.selected(),key=JSON.stringify(selected.map(c=>c.id));
   if(key!==priorSelection){priorSelection=key;const oldScroll=strip.scrollLeft;strip.replaceChildren();
    if(!selected.length){const icon=node('span','◇');icon.className='ca-empty';strip.append(icon);}
    else for(const c of selected){const letter=node('span',c.letter);letter.className='ca-letter';strip.append(letter);}
    strip.scrollLeft=oldScroll;selectedSummary.setAttribute('aria-label',selected.length?'Selected crystals: '+selected.map(c=>c.letter).join(', ')+'. Review and submit':'Selected crystals: none');
   }
  }
  const active=state.active();review.disabled=!active||!state.crystals.snapshot().length;
  const timers=state.cooldowns();for(const k of Object.keys(skills)){const b=skills[k],left=timers[k],label=left>0?String(Math.ceil(left)):'',ratio=Math.round(100*left/MOBILITY[k].cooldown);b.disabled=!state.skillReady(k);if(cooldownCache[k]!==label+'|'+ratio){cooldownCache[k]=label+'|'+ratio;b.style.setProperty('--ca-cooldown',ratio+'%');b.querySelector('[data-cooldown]').textContent=label;b.setAttribute('aria-label',k==='dash'?'Dash'+(label?', '+label+' seconds remaining':' ready'):'Blink'+(label?', '+label+' seconds remaining':' ready'));}}
  const aimed=state.crystals.attackTarget(state.player),left=state.crystals.attackRemaining();
  attack.disabled=!active;attack.dataset.ready=String(active&&!!aimed&&left<=0);const queued=state.crystals.queued(),attackKey=[aimed?.id,aimed?.hitsLeft,Math.round(100*left/state.crystals.attackDuration()),queued].join('|');if(cooldownCache.attack!==attackKey){cooldownCache.attack=attackKey;attack.style.setProperty('--ca-cooldown',Math.min(100,Math.round(100*left/state.crystals.attackDuration()))+'%');attackMeter.textContent=queued?'✓':left>0?'…':'';attack.setAttribute('aria-label',aimed?'Attack golem '+aimed.letter+', '+aimed.hitsLeft+' hits remaining':'Attack nearby golem');}
  const message=aimed?'Attack '+aimed.letter+' · '+aimed.hitsLeft+'/5 remaining':state.crystals.allSelected()?'All crystals selected · Tap selected crystals to review':state.crystals.snapshot().length?'Move closer to a golem or tap selected crystals to review':'Move closer to a golem';
  if(priorPrompt!==message){priorPrompt=message;prompt.textContent=message;}prompt.hidden=!active;
 }
 return {render,announce(message){if(status.textContent!==message)status.textContent=message;}};
}
