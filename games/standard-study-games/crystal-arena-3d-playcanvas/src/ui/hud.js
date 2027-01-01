import {createCombatHud} from './combat-hud.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
export function createHud(root){
 const strip=root.querySelector('[data-selected-strip]'),review=root.querySelector('[data-ui="review"]'),status=root.querySelector('.ca-status');
 const combat=createCombatHud(root),prompt=root.querySelector('[data-interaction]');
 const selectedSummary=root.querySelector('[data-selected-summary]');
 let prior=null,priorSelection=null,priorPrompt='';
 function render(state){
  const revision=state.crystals.revision();
  if(revision!==prior){
   prior=revision;const selected=state.crystals.selected(),key=JSON.stringify(selected.map(c=>c.id));
   if(key!==priorSelection){priorSelection=key;const oldScroll=strip.scrollLeft;strip.replaceChildren();
    if(!selected.length){const icon=node('span','◇');icon.className='ca-empty';strip.append(icon);}
    else for(const c of selected){const letter=node('span',c.letter);letter.className='ca-letter';strip.append(letter);}
    strip.scrollLeft=oldScroll;selectedSummary.setAttribute('aria-label',selected.length?'Selected crystals: '+selected.map(c=>c.letter).join(', ')+'. Review and submit':'Selected crystals: none');
   }
  }
  const active=state.active(),selected=state.crystals.snapshot().length>0;
  const aimed=combat(state,active),disabled=!active||!selected;
  if(review.disabled!==disabled)review.disabled=disabled;
  const message=aimed?'Attack '+aimed.letter+' · '+aimed.hitsLeft+'/5 remaining':state.crystals.allSelected()?'All crystals selected · Tap selected crystals to review':selected?'Move closer to a golem or tap selected crystals to review':'Move closer to a golem';
  if(priorPrompt!==message){priorPrompt=message;prompt.textContent=message;}
  if(prompt.hidden===active)prompt.hidden=!active;
 }
 return {render,announce(message){if(status.textContent!==message)status.textContent=message;}};
}
