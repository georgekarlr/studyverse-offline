// Accessible paused dialogs; settings sections share small composable controls.
import {QUALITY_NAMES} from '../rendering/graphics-quality.js';
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.addEventListener('click',fn);return b;}
function section(title){const s=el('section',undefined,'ca-setting-section');s.append(el('h3',title));return s;}
function choice(label,options,current,onChange){const l=el('label',label,'ca-setting'),s=el('select');for(const [id,text] of options){const o=el('option',text);o.value=id;s.append(o);}s.value=current;s.addEventListener('change',()=>onChange(s.value));l.append(s);return l;}
function range(label,min,max,step,current,onChange){const l=el('label',undefined,'ca-setting'),head=el('span',undefined,'ca-setting-head'),value=el('output',current+'%'),r=el('input');head.append(el('span',label),value);r.type='range';r.min=min;r.max=max;r.step=step;r.value=current;r.setAttribute('aria-label',label);r.addEventListener('input',()=>{value.textContent=r.value+'%';onChange(Number(r.value));});l.append(head,r);return l;}
function toggle(label,current,onChange){const l=el('label',label,'ca-setting ca-toggle'),i=el('input');i.type='checkbox';i.checked=current;i.addEventListener('change',()=>onChange(i.checked));l.append(i);return l;}
function answerRow(c){const row=el('div',undefined,'ca-option');row.append(el('strong',c.letter),el('span',c.text));return row;}
export function createDialogs(root,{onOpen,onClose,onExit,signal}){
 const overlay=root.querySelector('[data-overlay]'),panel=overlay.querySelector('.ca-dialog'),heading=panel.querySelector('h2'),body=panel.querySelector('[data-dialog-body]'),footer=panel.querySelector('[data-dialog-footer]'),closeButton=panel.querySelector('[data-ui="close"]');
 let kind=null,priorFocus=null,locked=false;const background=[...root.children].filter(n=>n!==overlay);
 function open(name,title){const wasOpen=!!kind;if(!wasOpen)priorFocus=document.activeElement;kind=name;if(!wasOpen)onOpen();locked=false;closeButton.disabled=false;heading.textContent=title;panel.dataset.kind=name;panel.removeAttribute('aria-busy');body.replaceChildren();footer.replaceChildren();overlay.hidden=false;for(const n of background)n.inert=true;body.scrollTop=0;panel.focus({preventScroll:true});}
 function close(){if(!kind||locked)return;overlay.hidden=true;for(const n of background)n.inert=false;kind=null;onClose();const focus=priorFocus?.isConnected&&!priorFocus.disabled&&root.contains(priorFocus)?priorFocus:root.querySelector('.ca-world');focus?.focus({preventScroll:true});priorFocus=null;}
 function done(label='Resume'){footer.append(button(label,close));}
 function question(item,state,initial=false){
  open('question','Question');body.append(el('p',item.question,'ca-question'));
  body.append(el('p','Approach a lettered golem and use Attack five times. Its crystal automatically enters CORE and becomes a selected answer. Tap the selected crystals in the top-right to review and submit. Avoid the wave and fireballs: an unprotected hit resets all collected answers.','ca-hint'));
  if(item.hint)body.append(el('p',item.hint,'ca-hint'));
  const selected=new Set(state.crystals.snapshot());
  for(const o of item.options){const row=answerRow(o);if(selected.has(o.id)){const mark=el('small','In core','ca-choice-state');row.append(mark);}body.append(row);}done(initial?'Enter arena':'Resume');
 }
 function review(state,item,onConfirm){
  open('review','Review & Submit');body.append(el('p',item.question,'ca-question'),el('h3','Answers in the core','ca-section-title'));
  for(const c of state.crystals.selected())body.append(answerRow(c));
  body.append(el('p','Submit sends these deposited answers to StudyVerse. Continue playing if you want to collect more. An unprotected hazard hit clears all collected answers; there is no manual removal.','ca-hint'));
  footer.append(button('Continue playing',close),button('Submit',()=>{if(locked)return;locked=true;panel.setAttribute('aria-busy','true');closeButton.disabled=true;for(const b of footer.querySelectorAll('button'))b.disabled=true;footer.lastElementChild.textContent='Submitting…';panel.focus();void onConfirm();},!state.crystals.snapshot().length));
 }
 function helpSections(){
  const play=section('How to play');play.append(el('p','Each answer has a lettered, passive stone golem. Golems patrol and flee within the purple wave boundary; they never attack. Hit the highlighted golem with five magical energy pulses. Its crystal automatically deposits at CORE on the fifth hit. Continue attacking other golems. Avoid hazards to keep collected answers. Tap the selected crystals in the top-right to review your deposited answers, then confirm Submit.'));
  const controls=section('Controls');for(const line of ['Move — WASD, arrow keys or joystick','Attack — R or tap Attack; short combo buffer, multi-touch movement and abilities','Dash — Shift or Dash (3s)','Blink — 1 / E or Blink (8s)','Question — I or Question','Information — H or ⓘ','Selected crystals — tap or focus and activate the selected-letter control to review and submit'])controls.append(el('p',line));
  const rules=section('Arena rules');rules.append(el('p','The central crystal emits an energy wave every eight seconds. A stationary tower launches magical fireballs every three seconds. Either hazard returns you to START on an unprotected hit. An unprotected hit empties CORE and reforms every deposited crystal as a golem with five hits at its original spawn. Golems that have not been collected keep their remaining hits. Dash and Blink briefly protect you. There is no manual carrying or removal. Only StudyVerse grades your answers.','ca-hint'));
  return [play,controls,rules];
 }
 function info(){open('info','How to play');body.append(...helpSections());done();}
 function settings(hosted,camera,onCamera,audio,preferences,quality,onGraphics){
  open('settings','Settings');const current=camera.view(),sound=audio.view(),prefs=preferences.view();
  const cam=section('Camera & motion');cam.append(choice('Camera view',[['follow','Follow player'],['wide','Wide arena'],['overhead','Overhead']],current.mode,mode=>onCamera({mode})),range('Camera distance',80,140,5,current.zoom,zoom=>onCamera({zoom})),toggle('Reduced motion',current.reduced,reduced=>onCamera({reduced})));
  const ui=section('Interface');ui.append(choice('Touch control size',[['compact','Compact'],['standard','Standard'],['large','Large']],prefs.size,size=>preferences.set({size})),choice('Reading text size',[['standard','Standard'],['large','Large']],prefs.text,text=>preferences.set({text})),toggle('High-contrast labels and HUD',prefs.contrast,contrast=>preferences.set({contrast})));
  const aud=section('Sound');aud.append(toggle('Sound effects',sound.enabled,enabled=>audio.set({enabled})),range('Sound volume',0,100,5,Math.round(sound.volume*100),volume=>audio.set({volume:volume/100})));if(!sound.available)aud.append(el('p','Sound effects are unavailable on this device.','ca-hint'));
  const help=section('Controls & help');help.append(...helpSections());
  const graphics=section('Graphics');const report=el('p',undefined,'ca-hint');function refresh(){const q=quality.view(),s=q.stats;if(!s){report.textContent='Performance data will appear after rendering.';return;}const fps=s.fps?s.fps.toFixed(1)+' FPS':'FPS not sampled yet',gpu=s.gpuMs===null?'GPU timing unavailable':s.gpuMs.toFixed(1)+' ms GPU';report.textContent=[s.tier+' · '+s.width+' × '+s.height,fps+' · '+gpu+' · '+s.cpuMs.toFixed(1)+' ms scene preparation','PlayCanvas · '+s.kind,s.p95===null?'Frame intervals not sampled yet':s.p95.toFixed(1)+' ms p95 · '+s.worst.toFixed(1)+' ms worst frame interval',s.backlogMs.toFixed(1)+' ms simulation remainder · '+s.discardedMs.toFixed(1)+' ms discarded time',s.shadow?s.shadow+' × '+s.shadow+' shadow map':'Dynamic shadows off'].join('\n');report.style.whiteSpace='pre-line';}graphics.append(choice('Graphics quality',QUALITY_NAMES.map(n=>[n,n]),quality.view().mode,value=>{quality.set(value);onGraphics();refresh();}),el('p','StudyVerse manages automatic frame pacing. All presets keep the same gameplay, controls and PlayCanvas renderer.','ca-hint'),report,button('Refresh performance data',refresh));refresh();
  body.append(graphics,cam,ui,aud,help);if(hosted)footer.append(button('Exit to Study Standard',()=>void onExit()));done();
 }
 function result(message,onReturn=null){locked=false;open('result','Round status');body.append(el('p',message));if(onReturn)footer.append(button('Exit to Study Standard',()=>void onReturn()));done('Close');}
 closeButton.addEventListener('click',close,{signal});
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();close();return;}
  if(e.key==='Tab'){const focusable=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')];if(!focusable.length){e.preventDefault();return;}const first=focusable[0],last=focusable[focusable.length-1],active=document.activeElement;if(e.shiftKey&&(active===first||active===panel)){e.preventDefault();last.focus();}else if(!e.shiftKey&&active===last){e.preventDefault();first.focus();}}
 },{signal});
 return {question,review,settings,info,result,close,isOpen:()=>!!kind};
}
