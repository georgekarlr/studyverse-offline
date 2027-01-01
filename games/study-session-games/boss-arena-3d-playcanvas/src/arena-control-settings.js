// C05: session-local accessibility and controller preferences.
const initial=Object.freeze({size:100,opacity:100,sensitivity:100,joystickHeight:0,abilityHeight:0,joystickInset:0,abilityInset:0,handedness:'standard'});
const bounded=(v,min,max,fallback)=>Number.isFinite(v)?Math.max(min,Math.min(max,Math.round(v))):fallback;
function normalized(value,patch){return {size:bounded(patch.size,90,120,value.size),opacity:bounded(patch.opacity,65,100,value.opacity),sensitivity:bounded(patch.sensitivity,70,140,value.sensitivity),joystickHeight:bounded(patch.joystickHeight,0,36,value.joystickHeight),abilityHeight:bounded(patch.abilityHeight,0,36,value.abilityHeight),joystickInset:bounded(patch.joystickInset,0,32,value.joystickInset),abilityInset:bounded(patch.abilityInset,0,32,value.abilityInset),handedness:['standard','left'].includes(patch.handedness)?patch.handedness:value.handedness};}
export function createControlDraft(values){let value=normalized(initial,values);return {view:()=>({...value}),set(patch={}){value=normalized(value,patch);return {...value};},reset(){value={...initial};return {...value};}};}
export function createControlSettings(root){
 let value={...initial};
 function apply(){
  root.style.setProperty('--skill-scale',String(value.size/100));
  root.style.setProperty('--control-opacity',String(value.opacity/100));
  root.style.setProperty('--joystick-lift',value.joystickHeight+'px');
  root.style.setProperty('--ability-lift',value.abilityHeight+'px');
  root.style.setProperty('--joystick-inset',value.joystickInset+'px');root.style.setProperty('--ability-inset',value.abilityInset+'px');
  root.classList.toggle('ba-left-handed',value.handedness==='left');
 }
 function set(patch={}){
  const next=normalized(value,patch);if(Object.keys(next).every(k=>Object.is(next[k],value[k])))return {...value};value=next;
  apply();return {...value};
 }
 apply();
 return {view:()=>({...value}),set,reset:()=>set(initial)};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
export function renderControlSettings(settings){
 const section=el('details','ba-arena-details ba-control-settings');section.append(el('summary','','Controller layout'));
 const rows=el('div','ba-control-setting-rows');section.append(rows);
 const fields=[];
 const presets=el('div','ba-control-presets');presets.setAttribute('role','group');presets.setAttribute('aria-label','Controller layout presets');
 for(const [label,patch] of [['Default',{size:100,opacity:100,sensitivity:100,joystickHeight:0,abilityHeight:0,joystickInset:0,abilityInset:0,handedness:'standard'}],['Large controls',{size:120,opacity:100,sensitivity:100}],['More visible arena',{size:90,opacity:75,sensitivity:100}]]){const b=el('button','',label);b.type='button';b.onclick=()=>{settings.set(patch);sync();};presets.append(b);}
 rows.append(presets);
 for(const [key,label,min,max,step,unit] of [['size','Skill circle size',90,120,5,'%'],['opacity','Control opacity',65,100,5,'%'],['sensitivity','Joystick sensitivity',70,140,5,'%'],['joystickHeight','Joystick vertical offset',0,36,4,'px'],['abilityHeight','Ability vertical offset',0,36,4,'px'],['joystickInset','Joystick horizontal inset',0,32,4,'px'],['abilityInset','Ability horizontal inset',0,32,4,'px']]){
  const row=el('label','ba-control-range'),name=el('span','',label),out=el('output'),input=el('input');input.type='range';input.min=String(min);input.max=String(max);input.step=String(step);input.setAttribute('aria-label',label);input.oninput=()=>{settings.set({[key]:Number(input.value)});sync();};row.append(name,out,input);rows.append(row);fields.push({key,out,input,unit});
 }
 const hand=el('label','ba-ux-field','Controller side'),select=el('select');select.setAttribute('aria-label','Controller side');for(const [id,name] of [['standard','Joystick left'],['left','Joystick right']]){const o=el('option','',name);o.value=id;select.append(o);}select.onchange=()=>settings.set({handedness:select.value});hand.append(select);rows.append(hand);
 const reset=el('button','','Restore controller defaults');reset.type='button';reset.onclick=()=>{settings.reset();sync();};rows.append(el('p','ba-ux-muted','Attack retains its original size. Horizontal insets move each dock inward on wider displays; small frames automatically limit offsets. Return to the arena to see the adjusted layout.'),reset);
 function sync(){const v=settings.view();select.value=v.handedness;for(const {key,out,input,unit} of fields){input.value=String(v[key]);out.textContent=v[key]+unit;input.setAttribute('aria-valuetext',out.textContent);}}
 sync();return section;
}
