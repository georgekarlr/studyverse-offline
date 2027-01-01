import {MOBILITY} from '../gameplay/player-mobility.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
export function createHud(root){
 const strip=root.querySelector('[data-selected-strip]'),review=root.querySelector('[data-ui="review"]'),status=root.querySelector('.ca-status');
 const skills=Object.fromEntries(['dash','blink'].map(k=>[k,root.querySelector('[data-ui="'+k+'"]')]));
 const attack=root.querySelector('[data-ui="attack"]'),attackMeter=attack.querySelector('[data-cooldown]');
 const prompt=root.querySelector('[data-interaction]'),wave=root.querySelector('[data-wave-status]'),waveMeter=root.querySelector('[data-wave-meter]');const tower=root.querySelector('[data-tower-status]'),towerMeter=root.querySelector('[data-tower-meter]');let lastWave='',lastTower='';let prior=null,priorSystem=null,priorSelection=null,priorPrompt='';const selectedSummary=root.querySelector('[data-selected-summary]');const cooldownCache={};
 function render(state){
  const complete=state.phase()==='complete',hazard=state.hazardStatus(),waveText=complete?'Off':hazard.phase==='active'?'Active':hazard.phase==='warning'?'Warning':Math.ceil(hazard.remaining)+'s';const waveKey=hazard.phase+'|'+waveText+'|'+Math.round(hazard.progress*100);if(lastWave!==waveKey){lastWave=waveKey;wave.textContent=waveText;wave.dataset.phase=hazard.phase;waveMeter.style.width=Math.round(hazard.progress*100)+'%';waveMeter.dataset.phase=hazard.phase;}
  const fire=state.towerStatus(),towerText=complete?'Off':fire.phase==='warning'?'Charging':Math.ceil(fire.remaining)+'s',towerKey=fire.phase+'|'+towerText+'|'+Math.round(fire.progress*100);if(lastTower!==towerKey){lastTower=towerKey;tower.textContent=towerText;tower.dataset.phase=fire.phase;towerMeter.style.width=Math.round(fire.progress*100)+'%';towerMeter.dataset.phase=fire.phase;}
  const revision=state.crystals.revision();
  if(revision!==prior||priorSystem!==state.crystals){priorSystem=state.crystals;
   prior=revision;const selected=state.crystals.selected(),key=JSON.stringify([state.layout.holders.length,selected.map(c=>[c.id,c.holderId])]);
   if(key!==priorSelection){priorSelection=key;const oldScroll=strip.scrollLeft;strip.replaceChildren();
    if(!selected.length){const icon=node('span','◇');icon.className='ca-empty';strip.append(icon);}
    else for(const c of selected){const letter=node('span',c.letter);letter.className='ca-letter';strip.append(letter);}
    strip.append(node('small',String(selected.length)+'/'+String(state.layout.holders.length)));strip.scrollLeft=oldScroll;selectedSummary.setAttribute('aria-label',selected.length?'Placed crystals: '+selected.map(c=>c.letter).join(', ')+'. Placed crystals':'Placed crystals: none');
   }
  }
  const active=state.active(),carried=state.crystals.carried(),carry=root.querySelector('[data-ui="return"]'),interact=root.querySelector('[data-ui="interact"]');review.setAttribute('aria-disabled','true');carry.hidden=!carried;carry.textContent=carried?.letter||'';carry.disabled=!active;carry.setAttribute('aria-label','Return crystal '+(carried?.letter||''));interact.disabled=!(active||state.phase()==='complete'&&!state.paused);interact.dataset.ready=String(!!state.target());interact.dataset.finish=String(complete);const interactLabel=interact.querySelector('.ca-action-label'),label=complete?'Finish & Review':'Interact';if(interactLabel.textContent!==label)interactLabel.textContent=label;interact.setAttribute('aria-label',complete?'Finish & Review':'Interact');
  const timers=state.cooldowns();for(const k of Object.keys(skills)){const b=skills[k],left=timers[k],label=left>0?String(Math.ceil(left)):'',ratio=Math.round(100*left/MOBILITY[k].cooldown);b.disabled=!state.skillReady(k);if(cooldownCache[k]!==label+'|'+ratio){cooldownCache[k]=label+'|'+ratio;b.style.setProperty('--ca-cooldown',ratio+'%');b.querySelector('[data-cooldown]').textContent=label;b.setAttribute('aria-label',k==='dash'?'Dash'+(label?', '+label+' seconds remaining':' ready'):'Blink'+(label?', '+label+' seconds remaining':' ready'));}}
  const aimed=complete?null:state.crystals.attackTarget(state.player),left=state.crystals.attackRemaining();
  attack.disabled=!active;attack.dataset.ready=String(active&&!!aimed&&left<=0);const queued=state.crystals.queued(),attackKey=[aimed?.id,aimed?.hitsLeft,Math.round(100*left/state.crystals.attackDuration()),queued].join('|');if(cooldownCache.attack!==attackKey){cooldownCache.attack=attackKey;attack.style.setProperty('--ca-cooldown',Math.min(100,Math.round(100*left/state.crystals.attackDuration()))+'%');attackMeter.textContent=queued?'✓':left>0?'…':'';attack.setAttribute('aria-label',aimed?'Attack golem '+aimed.letter+', '+aimed.hitsLeft+' hits remaining':'Attack nearby golem');}
  const target=state.target();const message=target?.kind==='energy'?(state.phase()==='complete'?'Tap crystal or Finish & Review':state.mode.ready(state.crystals)?'Interact · Activate Energy Crystal':'Fill required holders'):target?.kind==='holder'?'Interact · Holder '+target.label:complete?'Approach the golden Energy Crystal to finish':aimed?'Attack '+aimed.letter+' · '+aimed.hitsLeft+'/5 remaining':carried?'Carry '+carried.letter+' · Approach a holder':'Move closer to a golem';
  if(priorPrompt!==message){priorPrompt=message;prompt.textContent=message;}prompt.hidden=!active&&state.phase()!=='complete';
 }
 return {render,announce(message){if(status.textContent!==message)status.textContent=message;}};
}
