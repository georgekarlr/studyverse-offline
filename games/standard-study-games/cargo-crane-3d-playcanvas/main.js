import {bindKeyboard} from './game-keyboard.js';
import * as startup from './startup-errors.js';
import {createSession} from './studyverse-session.js';
import {createCargoScene} from './cargo-scene.js';
import {setText, setMeter, setTone} from './hud-view.js';
import {gameplayKey, nativeActivation, restoreGameFocus} from './keyboard-controls.js';
import {makeYard, newRun, sameCell, currentPairs, advanceCrane, brakeCrane, withinBay, tickTraffic, cargoAction, cargoAlignment, shipment} from './yard.js';
import {mountInterface} from './interface.js';

export function renderGame(ctx){
 const mount=mountInterface(ctx.container);
// Supported Study Item Type: matching

let cleanup=()=>{};
async function start(){
  const root=document.querySelector('.cc-game'),session=createSession(ctx);
  let item,yard;
  try{item=await session.load();if(mount.signal.aborted)return;yard=makeYard(item.content);}catch(error){startup.showStartupFailure(root,'Could not load the matching item. Return to Study Standard.');root.querySelector('.cc-status').textContent='Could not load the matching item. Return to Study Standard.';const notice=root.querySelector('.cc-notice');notice.textContent='Unable to load item';notice.hidden=false;root.querySelectorAll('button').forEach(n=>n.disabled=true);const exit=root.querySelector('[data-ui="exit"]');exit.hidden=!session.canExit;exit.disabled=false;exit.addEventListener('click',()=>session.exit());return;}
  let run=newRun(yard),target=null,tile=64,lastFocus=null,lastTime=null;
  const heldKeys=new Set(),pointers=new Map(),actionPointers=new Map(),brakePointers=new Set();
  if(!session.canExit)root.querySelector('[data-ui="exit"]').hidden=true;
  const $=selector=>root.querySelector(selector);
  let graphicsReady=false,started=false,failed=false;const field=$('.cc-field'),scene=createCargoScene($('.world-3d'),(ready,message)=>{graphicsReady=ready;stopHold();lastTime=null;if(!ready)announce(message,'Graphics paused');else announce('Graphics ready. Continue operating.');if(started&&ready)paint();}),dialog=$('.cc-dialog'),body=$('.cc-dialog-body');
  const progress=$('.cc-progress'),status=$('.cc-status'),grab=$('[data-ui="grab"]'),send=$('[data-ui="submit"]');
  const make=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const driveButtons=root.querySelectorAll('[data-move],[data-ui="reset"]');
  function announce(message,brief=''){if(!message)return;setText(status,message);const notice=$('.cc-notice');setText(notice,brief);notice.hidden=!brief;}
  const meter=$('#delivery-meter'),loadLabel=$('#cc-load'),targetLabel=$('#cc-target'),alignmentLabel=$('#cc-alignment-text'),alignmentNode=$('#cc-alignment');
  // Cargo can change its bay only on a pickup, drop, reset or collision.
  // Those interactions paint explicitly. Traffic ticks reuse the result.
  let pairedRun,pairedHeld,pairs;
  function paint(dt=0){
    if(failed)return false;
    if(!dt||pairedRun!==run||pairedHeld!==run.holding){
      pairs=currentPairs(run);pairedRun=run;pairedHeld=run.holding;
    }
    let rendered=false;
    try{if(graphicsReady)rendered=scene({yard,run,target,pairs,cell:tile,dt})===true;}catch(error){failed=true;graphicsReady=false;stopHold();scene.dispose();const message=startup.reportFailure(error,'render','supported');startup.showStartupFailure(root,message);announce(message,'Unable to render yard');return false;}
    setText(progress,'Delivered '+pairs.length+'/'+yard.cargo.length);setMeter(meter,pairs.length,yard.cargo.length);
    setText(grab,run.holding===null?'Lift cargo':'Lower cargo');
    const alignment=cargoAlignment(run),aligned=alignment.ready;
    const cargo=yard.cargo.find(c=>c.id===run.holding),destination=yard.bays.find(b=>b.id===target);
    setText(loadLabel,cargo?'C'+cargo.number:'Empty');setText(targetLabel,destination?'B'+destination.number:'—');
    setText(alignmentLabel,run.submitted?'Submitted':aligned?(cargo?'Lower ready':'Lift ready'):(alignment.occupied?'Bay occupied':cargo?'Align with bay':'Align with cargo'));setTone(alignmentNode,aligned?'ready':alignment.occupied?'attention':'neutral');
    const disabled=!started||run.submitted||!graphicsReady,blockSend=disabled||run.holding!==null||pairs.length!==yard.cargo.length;
    if(grab.disabled!==disabled)grab.disabled=disabled;
    grab.classList.toggle('cc-ready',aligned);
    if(send.disabled!==blockSend)send.disabled=blockSend;
    for(const button of driveButtons)if(button.disabled!==disabled)button.disabled=disabled;
    return rendered;
  }
  function fit(){
    const w=field.clientWidth||320,h=field.clientHeight||480;
    tile=Math.max(38,Math.min(90,Math.max(w/yard.width,h/(yard.height*.76))));
    paint();
  }
  function playable(){return started&&graphicsReady&&!run.submitted&&!dialog.open&&!document.hidden;}
  function nudge(dx,dy){if(!playable())return;for(let i=0;i<4;i++){const msg=advanceCrane(run,dx,dy,.04);if(msg){announce(msg);break;}}brakeCrane(run);paint();}
  function act(){if(!playable())return;brakeCrane(run);const alignment=cargoAlignment(run);const message=cargoAction(run);announce(message,alignment.ready?'':alignment.occupied?'Bay occupied':'Align cargo');paint();}
  function reset(){if(!playable())return;stopHold();run=newRun(yard);scene.resetMotion();target=null;announce('Yard reset. Deliver every cargo.','Reset');paint();}
  async function finish(){if(!playable())return;const answer=shipment(run);if(!answer)return;stopHold();paint();try{await session.submit(item,answer.pairs);announce(session.hosted?'Shipment submitted for StudyVerse checking.':'Sample shipment complete. No study grade recorded.','Submitted');}catch(error){announce('Shipment could not be confirmed. Use the StudyVerse session menu to return.','Submission uncertain');}}
  function stopHold(){heldKeys.clear();pointers.clear();actionPointers.clear();brakePointers.clear();brakeCrane(run);}
  function keyboardHelp(){const details=make('details','cc-help-section');details.append(make('summary','','Controls & game rules'),make('p','cc-help','Arrow keys / WASD move. On touchscreens, hold a direction while pressing Grab/Release or hold Brake with a second finger. Space grabs or releases; B brakes; I opens Manifest; M opens Map; R resets; Enter submits when all cargo is delivered; Esc closes information. Focused buttons retain normal Enter/Space activation.'));return details;}
  function manifest(){
    body.replaceChildren();
    body.append(make('p','cc-help','Match each cargo term to a delivery bay. Track any bay to highlight it; tracking does not check correctness.'));
    if(item.content.hint)body.append(make('p','cc-help','Hint: '+item.content.hint));
    const groups=make('div','cc-lists'),a=make('section','cc-list'),b=make('section','cc-list');
    a.append(make('h3','','Cargo manifest'));b.append(make('h3','','Delivery bays'));
    const pairs=currentPairs(run);
    for(const c of yard.cargo){const p=pairs.find(p=>p.left===c.id),destination=yard.bays.find(x=>x.id===p?.right);a.append(make('p','cc-entry','C'+c.number+' · '+c.label+(destination?' — Bay '+destination.number:run.holding===c.id?' — lifted':' — awaiting delivery')));}
    for(const x of yard.bays){const button=make('button','cc-entry','Bay '+x.number+' · '+x.label);button.type='button';button.setAttribute('aria-pressed',String(target===x.id));button.addEventListener('click',()=>{target=target===x.id?null:x.id;announce(target?'Tracking Bay '+x.number+'. Alignment does not check correctness.':'Destination tracking cleared.');manifest();paint();const choices=body.querySelectorAll('button');choices[x.number-1]?.focus();});b.append(button);}
    groups.append(a,b);body.append(groups,keyboardHelp());
  }
  function map(){
    body.replaceChildren(make('p','cc-help','P = crane · F = forklift · B = bay · C = cargo · # = obstacle. The crossing lane is between cargo and bays.'));
    const lines=[];
    for(let y=0;y<yard.height;y++){let row=[];for(let x=0;x<yard.width;x++){
      const p={x,y};row.push(sameCell(p,{x:Math.round(run.crane.x),y:Math.round(run.crane.y)})?'P':y===yard.lane&&x===Math.round(run.forkX)?'F':yard.blocks.some(b=>sameCell(b,p))?'#':yard.cargo.some(c=>sameCell(run.positions.get(c.id),p))?'C':yard.bays.some(b=>sameCell(b,p))?'B':y===yard.lane?'=':'.');
    }lines.push(row.join(' '));}
    body.append(make('pre','cc-map',lines.join('\n')));
    body.append(keyboardHelp());
  }
  function open(mode){if(run.submitted||dialog.open)return;stopHold();lastFocus=document.activeElement;dialog.querySelector('h2').textContent=mode==='map'?'Yard map':'Cargo manifest';if(mode==='map')map();else manifest();dialog.showModal();$('[data-ui="close"]').focus({preventScroll:true});}
  function close(){if(dialog.open)dialog.close();}
  dialog.addEventListener('close',()=>{restoreGameFocus(lastFocus,field);lastFocus=null;paint();});
  for(const [name,fn] of [['manifest',()=>open('manifest')],['map',()=>open('map')],['close',close],['resume',close],['reset',reset],['exit',()=>{stopHold();session.exit().catch(error=>announce('Could not exit automatically. Use the StudyVerse host controls.','Exit unavailable'));}],['submit',finish]])$('[data-ui="'+name+'"]').addEventListener('click',fn);
  // Each touch owns its own movement or action. Physical presses fire immediately;
  // native keyboard/assistive clicks still activate once, without a duplicate tap.
  function releasePointer(e){pointers.delete(e.pointerId);actionPointers.delete(e.pointerId);brakePointers.delete(e.pointerId);}
  function bindAction(button,activate,holdBrake=false){
    let mirrorPress=false;
    button.addEventListener('pointerdown',e=>{
      if(!playable()||button.disabled||(e.button!=null&&e.button!==0)||actionPointers.has(e.pointerId))return;
      e.preventDefault();mirrorPress=true;actionPointers.set(e.pointerId,button);
      if(holdBrake)brakePointers.add(e.pointerId);
      try{button.setPointerCapture(e.pointerId);}catch{}
      activate();
    });
    const release=e=>{if(actionPointers.get(e.pointerId)===button){actionPointers.delete(e.pointerId);brakePointers.delete(e.pointerId);}};
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,release);
    button.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')mirrorPress=false;});
    button.addEventListener('click',e=>{
      // The trusted DOM mirror supplies no detail; consume the matching click.
      if(e.detail==null&&mirrorPress){mirrorPress=false;return;}
      mirrorPress=false;
      if((e.detail==null||e.detail===0)&&!e.pointerType&&playable()&&!button.disabled)activate();
    });
  }
  bindAction(grab,act);
  bindAction($('[data-ui="brake"]'),()=>brakeCrane(run),true);
  root.querySelectorAll('[data-move]').forEach(button=>{
    const vector=button.dataset.move.split(',').map(Number);
    button.addEventListener('pointerdown',e=>{if(!playable()||(e.button!=null&&e.button!==0))return;e.preventDefault();pointers.set(e.pointerId,vector);try{button.setPointerCapture(e.pointerId);}catch{}});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,e=>pointers.delete(e.pointerId));
    button.addEventListener('click',e=>{if(e.detail===0)nudge(...vector);});
  });
  for(const type of ['pointerup','pointercancel'])mount.listen(window,type,releasePointer);
  const keys={arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1],arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0]};
  function keydown(e){
    if(dialog.open){if(e.key==='Escape'){e.preventDefault();close();}return;}
    if(!playable())return;
    const k=gameplayKey(e);if(k===null)return;
    if(Object.hasOwn(keys,k)){e.preventDefault();if(!e.repeat)heldKeys.add(k);return;}
    if(e.repeat||nativeActivation(e,k))return;
    if(k==='i'){e.preventDefault();open('manifest');}
    else if(k==='m'){e.preventDefault();open('map');}
    else if(k==='r'){e.preventDefault();reset();}
    else if(k==='b'){e.preventDefault();stopHold();}
    else if(k===' '){e.preventDefault();act();}
    else if(k==='enter'){e.preventDefault();if(!send.disabled)void finish();}
  }
  function keyup(e){if(typeof e.key==='string')heldKeys.delete(e.key.toLowerCase());}
  const detachKeyboard=bindKeyboard(mount.signal,keydown,keyup);
  function pageHide(event){stopHold();lastTime=null;if(!event.persisted)scene.dispose();}
  mount.listen(window,'blur',stopHold);mount.listen(window,'pagehide',pageHide);mount.listen(document,'visibilitychange',stopHold);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(fit):null;
  if(observer)observer.observe(field);else mount.listen(window,'resize',fit);
  cleanup=()=>{stopHold();observer?.disconnect();scene.dispose();};
  let pendingVisual=0;
  function animate(now,present){
    if(!root.isConnected){stopHold();scene.dispose();observer?.disconnect();window.removeEventListener('resize',fit);detachKeyboard();window.removeEventListener('blur',stopHold);window.removeEventListener('pagehide',pageHide);for(const type of ['pointerup','pointercancel'])window.removeEventListener(type,releasePointer);document.removeEventListener('visibilitychange',stopHold);return;}
    const dt=lastTime===null?0:Math.min(.05,(now-lastTime)/1000);lastTime=now;
    if(playable()){
      let horizontal=0,vertical=0;
      for(const k of heldKeys){horizontal+=keys[k][0];vertical+=keys[k][1];}
      for(const direction of pointers.values()){horizontal+=direction[0];vertical+=direction[1];}
      const dx=Math.sign(horizontal),dy=Math.sign(vertical);
      const msg=brakePointers.size?(brakeCrane(run),null):advanceCrane(run,dx,dy,dt);
      if(msg){stopHold();scene.resetMotion();announce(msg,'Back to START');}if(tickTraffic(run,dt)){stopHold();scene.resetMotion();announce('Forklift crossing! Cargo returned to its pickup point.','Back to START');}
      pendingVisual=Math.min(.1,pendingVisual+dt);
      if(present){paint(pendingVisual);pendingVisual=0;}
    }else pendingVisual=0;
    if(run.submitted||failed)scene?.clock()?.stop();
  }
  paint();if(!await scene.prepare())return;
  if(!root.isConnected){scene.dispose();return;}
  fit();if(failed||!graphicsReady)return;
  announce('Preparing the yard…');
  await scene.warm();
  if(mount.signal.aborted||failed)return;
  started=true;paint();
  scene.clock().start(animate);
  announce('Use arrows or WASD to move. Press I for Manifest and keyboard controls.');field.focus({preventScroll:true});
}

start().catch(error=>{if(mount.signal.aborted)return;startup.showStartupFailure(document.querySelector('main'),startup.reportFailure(error,'startup'));});

return ()=>{cleanup();mount.dispose();};
}
