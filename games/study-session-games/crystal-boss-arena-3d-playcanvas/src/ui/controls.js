import {bindKeyboard} from '../game-keyboard.js';
// One pointer may control movement while other pointers activate UI actions.
export function createControls({joystick,thumb,field,onMove,onQuestion,onSkill,onAttack,onInteract,onInfo,actions=[],enabled,signal}){
 const keys=new Set(),actionPointers=new Map();let pointer=null,axis={x:0,z:0},origin=null;
 const vectors={arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0],arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1]};
 const listen=(node,type,fn)=>node.addEventListener(type,fn,{signal});
 function publish(){let x=axis.x,z=axis.z;for(const k of keys){x+=vectors[k][0];z+=vectors[k][1];}onMove(x,z);}
 function thumbAt(x,z){thumb.style.transform='translate('+x+'px,'+z+'px)';}
 function release(){keys.clear();actionPointers.clear();const old=pointer;pointer=null;origin=null;if(old!==null){try{joystick.releasePointerCapture(old);}catch{}}axis={x:0,z:0};thumbAt(0,0);publish();}
 function update(e){const b=joystick.getBoundingClientRect(),r=Math.max(1,Math.min(b.width,b.height)*.34),x=(e.clientX-(origin?.x??b.left+b.width/2))/r,z=(e.clientY-(origin?.y??b.top+b.height/2))/r,n=Math.max(1,Math.hypot(x,z));const magnitude=Math.hypot(x/n,z/n);axis=magnitude<.09?{x:0,z:0}:{x:x/n,z:z/n};thumbAt(axis.x*r,axis.z*r);publish();}
 listen(joystick,'pointerdown',e=>{if(!enabled()||pointer!==null||(e.pointerType!=='touch'&&e.button!==0)||actionPointers.has(e.pointerId))return;e.preventDefault();pointer=e.pointerId;const b=joystick.getBoundingClientRect();origin={x:b.left+b.width/2,y:b.top+b.height/2};try{joystick.setPointerCapture(pointer);}catch{}update(e);});
 listen(joystick,'pointermove',e=>{if(e.pointerId===pointer&&enabled())update(e);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(joystick,type,e=>{if(e.pointerId===pointer){pointer=null;origin=null;axis={x:0,z:0};thumbAt(0,0);publish();}});
 // Independent physical pointers activate actions immediately, not delayed primary clicks.
 for(const {button,activate} of actions){
  listen(button,'pointerdown',e=>{
   if(!enabled()||button.disabled||e.pointerId===pointer||actionPointers.has(e.pointerId)||(e.pointerType!=='touch'&&e.button!==0))return;
   e.preventDefault();actionPointers.set(e.pointerId,button);activate();
  });
  // Keyboard and assistive technology still use native click activation.
  listen(button,'click',e=>{if(e.detail!==0||e.pointerType||e.sourceCapabilities?.firesTouchEvents)return;if(enabled()&&!button.disabled)activate();});
 }
 for(const type of ['pointerup','pointercancel'])listen(window,type,e=>actionPointers.delete(e.pointerId));
 bindKeyboard(signal,e=>{
  if(!enabled()||e.ctrlKey||e.altKey||e.metaKey||e.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
  const k=e.key.toLowerCase();
  if(Object.hasOwn(vectors,k)){e.preventDefault();if(!e.repeat){keys.add(k);publish();}return;}
  if(e.repeat||e.target?.closest?.('button')&&k===' ')return;
  if(k==='i'){e.preventDefault();onQuestion();}else if(k==='r'||k===' '||k==='f'){e.preventDefault();onAttack();}else if(k==='q'){e.preventDefault();onInteract();}else if(k==='h'){e.preventDefault();onInfo();}else if(k==='shift'){e.preventDefault();onSkill('dash');}else if(k==='1'||k==='e'){e.preventDefault();onSkill('blink');}
 },e=>{if(keys.delete(e.key.toLowerCase()))publish();});
 listen(window,'pointerup',e=>{if(e.pointerId===pointer){pointer=null;origin=null;axis={x:0,z:0};thumbAt(0,0);publish();}});listen(window,'pointercancel',e=>{if(e.pointerId===pointer){pointer=null;origin=null;axis={x:0,z:0};thumbAt(0,0);publish();}});
 listen(window,'blur',release);listen(window,'pagehide',release);listen(document,'visibilitychange',release);
 return {release,focus(){field.focus({preventScroll:true});}};
}
