// Accessible paused dialogs; settings sections share small composable controls.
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
 function custom(name,title,build){open(name,title);build(body,footer,{close,done,lock(value){locked=!!value;closeButton.disabled=locked;}});}
 function helpSections(){
  const play=section('How to play');play.append(el('p','Collect crystals from passive golems with five hits. Carry one crystal at a time, use Interact to place, retrieve or swap it, and activate the central Energy Crystal when the required holders are filled. Tap the small carried letter square to return it.'));
  const controls=section('Controls');for(const line of ['Move — WASD, arrow keys or joystick','Attack — R or tap Attack; short combo buffer, multi-touch movement and abilities','Dash — Shift or Dash (3s)','Blink — 1 / E or Blink (8s)','Question — I or Question','Information — H or ⓘ','Interact — F or Interact; tap the carried letter square to return it'])controls.append(el('p',line));
  const rules=section('Arena rules');rules.append(el('p','Waves and tower fireballs return the player to START. Choice modes reset placed crystals; matching, ordering and energy modes preserve placed crystals. Carried crystals return to their golem. Only StudyVerse grades responses.','ca-hint'));
  return [play,controls,rules];
 }
 function info(){open('info','How to play');body.append(...helpSections());done();}
 function settings(hosted,camera,onCamera,audio,preferences,quality){
  open('settings','Settings');const current=camera.view(),sound=audio.view(),prefs=preferences.view();
  const cam=section('Camera & motion');cam.append(choice('Camera view',[['follow','Follow player'],['wide','Wide arena'],['overhead','Overhead']],current.mode,mode=>onCamera({mode})),range('Camera distance',80,140,5,current.zoom,zoom=>onCamera({zoom})),toggle('Reduced motion',current.reduced,reduced=>onCamera({reduced})));
  const ui=section('Interface');ui.append(choice('Touch control size',[['compact','Compact'],['standard','Standard'],['large','Large']],prefs.size,size=>preferences.set({size})),choice('Reading text size',[['standard','Standard'],['large','Large']],prefs.text,text=>preferences.set({text})),toggle('High-contrast labels and HUD',prefs.contrast,contrast=>preferences.set({contrast})));
  const aud=section('Sound');aud.append(toggle('Sound effects',sound.enabled,enabled=>audio.set({enabled})),range('Sound volume',0,100,5,Math.round(sound.volume*100),volume=>audio.set({volume:volume/100})));if(!sound.available)aud.append(el('p','Sound effects are unavailable on this device.','ca-hint'));
  const help=section('Controls & help');help.append(...helpSections());
  const graphics=section('Graphics');const report=el('p',undefined,'ca-hint');function refresh(){const q=quality.view(),s=q.stats;if(!s){report.textContent='Performance data will appear after rendering.';return;}const fps=s.fps?s.fps.toFixed(1)+' FPS':'FPS not sampled yet',gpu=s.gpuMs===null?'GPU timing unavailable':s.gpuMs.toFixed(1)+' ms GPU';report.textContent=[s.tier+' · '+s.width+' × '+s.height,fps+' · '+gpu+' · '+s.cpuMs.toFixed(1)+' ms scene preparation','PlayCanvas · '+s.kind,s.p95===null?'Frame intervals not sampled yet':s.p95.toFixed(1)+' ms p95 · '+s.worst.toFixed(1)+' ms worst frame interval',s.backlogMs.toFixed(1)+' ms simulation remainder · '+s.discardedMs.toFixed(1)+' ms discarded time',s.shadow?s.shadow+' × '+s.shadow+' shadow map':'Dynamic shadows off'].join('\n');report.style.whiteSpace='pre-line';}graphics.append(el('p','Medium scene detail · up to 1.2 million pixels. Use StudyVerse graphics settings to adjust frame rate, resolution, shadows and anti-aliasing. Labels and controls stay sharp.','ca-hint'),report,button('Refresh performance data',refresh));refresh();
  body.append(graphics,cam,ui,aud,help);if(hosted)footer.append(button('Exit session',()=>void onExit()));done();
 }
 function result(message,onReturn=null){locked=false;open('result','Round status');body.append(el('p',message));if(onReturn)footer.append(button('Exit session',()=>void onReturn()));done('Close');}
 closeButton.addEventListener('click',close,{signal});
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();close();return;}
  if(e.key==='Tab'){const focusable=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')];if(!focusable.length){e.preventDefault();return;}const first=focusable[0],last=focusable[focusable.length-1],active=document.activeElement;if(e.shiftKey&&(active===first||active===panel)){e.preventDefault();last.focus();}else if(!e.shiftKey&&active===last){e.preventDefault();first.focus();}}
 },{signal});
 return {forceClose(){locked=false;close();},custom,settings,info,result,close,kind:()=>kind,isOpen:()=>!!kind};
}
