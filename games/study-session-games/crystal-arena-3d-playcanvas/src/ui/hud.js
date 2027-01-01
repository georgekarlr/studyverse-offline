import {createCombatHud} from './combat-hud.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
export function createHud(root){
 const strip=root.querySelector('[data-selected-strip]'),review=root.querySelector('[data-ui="review"]'),status=root.querySelector('.ca-status');
 const combat=createCombatHud(root),prompt=root.querySelector('[data-interaction]');
 const selectedSummary=root.querySelector('[data-selected-summary]');
 let prior=null,priorSelection=null,priorPrompt='';
 const carry=root.querySelector('[data-ui="return"]'),interact=root.querySelector('[data-ui="interact"]');
 const interactLabel=interact.querySelector('.ca-action-label');
 review.setAttribute('aria-disabled','true');
 let priorSystem=null,priorLetter,priorFinish;
 function render(state){
  const revision=state.crystals.revision();
  if(revision!==prior||priorSystem!==state.crystals){priorSystem=state.crystals;
   prior=revision;const selected=state.crystals.selected(),key=JSON.stringify([state.layout.holders.length,selected.map(c=>[c.id,c.holderId])]);
   if(key!==priorSelection){priorSelection=key;const oldScroll=strip.scrollLeft;strip.replaceChildren();
    if(!selected.length){const icon=node('span','◇');icon.className='ca-empty';strip.append(icon);}
    else for(const c of selected){const letter=node('span',c.letter);letter.className='ca-letter';strip.append(letter);}
    strip.append(node('small',String(selected.length)+'/'+String(state.layout.holders.length)));strip.scrollLeft=oldScroll;selectedSummary.setAttribute('aria-label',selected.length?'Placed crystals: '+selected.map(c=>c.letter).join(', ')+'. Placed crystals':'Placed crystals: none');
   }
  }
  const active=state.active(),complete=state.phase()==='complete',carried=state.crystals.carried();
  const aimed=combat(state,active,complete),target=state.target(),letter=carried?.letter||'';
  if(priorLetter!==letter){
   priorLetter=letter;
   carry.hidden=!carried;
   carry.textContent=letter;
   carry.setAttribute('aria-label','Return crystal '+letter);
  }
  if(carry.disabled===active)carry.disabled=!active;
  const disabled=!(active||complete&&!state.paused),ready=String(!!target);
  if(interact.disabled!==disabled)interact.disabled=disabled;
  if(interact.dataset.ready!==ready)interact.dataset.ready=ready;
  if(priorFinish!==complete){
   priorFinish=complete;
   const label=complete?'Finish & Review':'Interact';
   interact.dataset.finish=String(complete);
   interactLabel.textContent=label;
   interact.setAttribute('aria-label',label);
  }
  const message=target?.kind==='energy'?(state.phase()==='complete'?'Tap crystal or Finish & Review':state.mode.ready(state.crystals)?'Interact · Activate Energy Crystal':'Fill required holders'):target?.kind==='holder'?'Interact · Holder '+target.label:complete?'Approach the golden Energy Crystal to finish':aimed?'Attack '+aimed.letter+' · '+aimed.hitsLeft+'/5 remaining':carried?'Carry '+carried.letter+' · Approach a holder':'Move closer to a golem';
  if(priorPrompt!==message){priorPrompt=message;prompt.textContent=message;}
  const hidden=!active&&!complete;
  if(prompt.hidden!==hidden)prompt.hidden=hidden;
 }
 return {render,announce(message){if(status.textContent!==message)status.textContent=message;}};
}
