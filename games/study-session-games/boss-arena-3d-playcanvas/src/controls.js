import {bindKeyboard} from './game-keyboard.js';
import {createArenaCamera,cameraRelativeMovement} from './arena-camera.js';
import {joystickResponse} from './arena-input-response.js';
export function createControls(root,stick,thumb,canvas,actions,viewCamera=createArenaCamera()){
  const keys=new Set(),listeners=[],actionPointers=new Map(),pointer={id:null,x:0,z:0,bounds:null},response={},movement={},camera={id:null,x:0,y:0};
  const physicalKeys={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',ArrowUp:'arrowup',ArrowDown:'arrowdown',ArrowLeft:'arrowleft',ArrowRight:'arrowright',KeyQ:'q',KeyE:'e',KeyF:'f',Space:' ',ShiftLeft:'shift',ShiftRight:'shift',Digit1:'1',Digit2:'2',Digit3:'3',KeyR:'r'};
  const movementKeys=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','q','e']);
  const keyFor=e=>physicalKeys[e.code]??String(e.key||'').toLowerCase();
  const editable=target=>target instanceof HTMLElement&&Boolean(target.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'));
  const focusCanvas=()=>{if(document.activeElement!==canvas)canvas.focus({preventScroll:true});};
  const canPlay=()=>actions.canPlay?.()!==false;
  const on=(target,name,fn,opts)=>{target.addEventListener(name,fn,opts);listeners.push(()=>target.removeEventListener(name,fn,opts));};
  const capture=(el,id)=>{try{el.setPointerCapture(id);}catch{}};
  function move(e){
    const b=pointer.bounds??(pointer.bounds=stick.getBoundingClientRect());
    joystickResponse(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2,b.width,b.height,actions.getSensitivity?.()||100,response);
    pointer.x=response.x;pointer.z=response.z;
    const transform='translate('+response.thumbX+'px,'+response.thumbZ+'px)';if(thumb.style.transform!==transform)thumb.style.transform=transform;
  }
  function resetStick(){const id=pointer.id;pointer.id=null;pointer.x=0;pointer.z=0;pointer.bounds=null;thumb.style.transform='';stick.classList.remove('engaged');if(id!==null){try{if(stick.hasPointerCapture(id))stick.releasePointerCapture(id);}catch{}}}
  on(stick,'pointerdown',e=>{if(!canPlay()||pointer.id!==null||(e.pointerType==='mouse'&&e.button!==0))return;focusCanvas();pointer.id=e.pointerId;pointer.bounds=stick.getBoundingClientRect();stick.classList.add('engaged');capture(stick,e.pointerId);move(e);e.preventDefault();});
  on(stick,'pointermove',e=>{if(pointer.id===e.pointerId)move(e);});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])on(stick,evt,e=>{if(pointer.id===e.pointerId)resetStick();});
  on(canvas,'pointerdown',e=>{if(!canPlay()||camera.id!==null||(e.pointerType==='mouse'&&e.button!==0))return;focusCanvas();camera.id=e.pointerId;camera.x=e.clientX;camera.y=e.clientY;capture(canvas,e.pointerId);});
  on(canvas,'pointermove',e=>{if(camera.id!==e.pointerId)return;if(canPlay())viewCamera.rotate(-(e.clientX-camera.x)*.52,(e.clientY-camera.y)*.17);camera.x=e.clientX;camera.y=e.clientY;});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])on(canvas,evt,e=>{if(camera.id===e.pointerId)camera.id=null;});
  // Each physical pointer owns only its own control. Do not wait for the browser's primary-touch click.
  for(const {button,activate} of actions.buttons??[]){
    on(button,'pointerdown',e=>{
      if(!canPlay()||button.disabled||(e.pointerType!=='touch'&&e.button!==0)||actionPointers.has(e.pointerId)||pointer.id===e.pointerId||camera.id===e.pointerId)return;
      e.preventDefault();actionPointers.set(e.pointerId,button);focusCanvas();activate();
    });
    // Native keyboard / assistive-technology activation remains available; physical presses already fired.
    on(button,'click',e=>{if(e.detail!==0||e.pointerType||e.sourceCapabilities?.firesTouchEvents)return;if(canPlay()&&!button.disabled)activate();});
  }
  for(const evt of ['pointerup','pointercancel'])on(window,evt,e=>{actionPointers.delete(e.pointerId);},true);
  function release(){keys.clear();actionPointers.clear();resetStick();const id=camera.id;camera.id=null;if(id!==null){try{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}catch{}}}
  on(window,'resize',()=>{pointer.bounds=null;});on(window,'blur',release);on(window,'pagehide',release);on(document,'visibilitychange',release);
  on(root,'focusin',e=>{if(editable(e.target))release();});
  on(root,'focusout',e=>{
    if(e.relatedTarget&&root.contains(e.relatedTarget))return;
    // A touch can transiently clear DOM focus. Preserve other active fingers; window blur still releases everything.
    if(!e.relatedTarget&&(pointer.id!==null||camera.id!==null||actionPointers.size)){keys.clear();return;}
    release();
  });
  listeners.push(bindKeyboard(null,e=>{
    if(!canPlay()){release();return;}
    if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||editable(e.target))return;
    if(e.target instanceof HTMLElement&&e.target!==document.body&&!root.contains(e.target))return;
    const k=keyFor(e);
    if(movementKeys.has(k)){
      e.preventDefault();
      // Do not restart movement from a key held across a question or blur.
      if(!e.repeat||keys.has(k))keys.add(k);
    }else if(actions.skill&&['shift','1','2','3','r'].includes(k)){
      e.preventDefault();if(!e.repeat)actions.skill({shift:'dash','1':'blink','2':'barrier','3':'heal',r:'awakening'}[k]);
    }else if(k==='f'||k===' '){
      // Preserve native Space activation when a button has keyboard focus.
      if(k===' '&&e.target instanceof HTMLElement&&e.target.closest('button,[role="button"],a[href]'))return;
      e.preventDefault();if(!e.repeat)actions.attack();
    }
  },e=>keys.delete(keyFor(e))));
  function readMovement(dt){
    if(!canPlay()){release();movement.x=movement.z=0;return movement;}
    if(keys.has('q'))viewCamera.rotate(dt*92);if(keys.has('e'))viewCamera.rotate(-dt*92);
    const x=pointer.x+(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
    const z=pointer.z+(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);
    return cameraRelativeMovement(x,z,viewCamera.orbit(),movement);
  }
  function read(dt){return {...readMovement(dt),...viewCamera.view()};}
  return {read,readMovement,release,dispose(){release();for(const off of listeners.splice(0))off();}};
}
