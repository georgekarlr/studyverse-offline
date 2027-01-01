import {bindKeyboard} from './game-keyboard.js';
import * as startup from './startup-errors.js';
import {createModuleSession, createSampleSession} from './studyverse-session.js';
import {createParkingLot} from './parking-lot.js';
import {createQuestionDialog} from './question-dialog.js';
import {createDrivingControls} from './driving-controls.js';
import {gameplayKey, nativeActivation} from './keyboard-controls.js';
import {setText, setTone, setDisabled} from './hud-view.js';
import {mountInterface} from './interface.js';

export function renderGame(ctx){
 const mount=mountInterface(ctx.container);

const byId=id=>document.getElementById(id);
const ui={
  status:byId('status'),statusPanel:byId('status-panel'),shortStatus:byId('status-short'),modalStatus:byId('modal-status'),mode:byId('mode-tag'),
  gear:byId('gear'),speed:byId('speed'),drivingState:byId('driving-state'),guide:byId('parking-guide'),
  park:byId('park'),reset:byId('reset-car'),demo:byId('demo'),again:byId('again'),exit:byId('exit')
};
const setVisible=(element,visible)=>element.classList.toggle('is-hidden',!visible);
let controls;
let session=null,item=null,finished=true,busy=false,latestGuide='',collisionNotice=0;
function announce(message,kind='normal',brief=''){
  if(ui.status.textContent!==message)ui.status.textContent=message;
  ui.statusPanel.classList.toggle('status-error',kind==='error');
  ui.statusPanel.classList.toggle('status-success',kind==='success');
  // One compact corner notice; complete messages remain available on demand.
  setText(ui.shortStatus,brief||(kind==='success'?'Submitted':kind==='error'?'See Question':' '));
  setText(ui.modalStatus,message);setVisible(ui.modalStatus,kind!=='normal');
  ui.statusPanel.classList.toggle('is-quiet',kind==='normal');
}
let dialog,exitPending=false;
const lot=createParkingLot({
  bays:byId('bays'),canvas:byId('world'),scroller:byId('lot-viewport'),
  onGraphics(ready,message){releaseAll();if(!ready)announce(message,'error','Graphics paused');else if(item&&!finished)announce('Graphics ready. Continue driving.');refreshControls();},
  onAssist(index){releaseAll();announce('Assisted driving toward Bay '+index+'. Park still requires your confirmation.');},
  onCollision(){
    releaseAll();
    const serial=++collisionNotice;
    announce('Traffic collision! Back to START. Find a safe gap between the moving cars.','error','Back to START');
    window.setTimeout(()=>{
      if(serial===collisionNotice&&!finished&&!busy&&!exitPending&&!dialog?.isOpen()&&lot.canDrive()){
        announce('Watch the moving traffic as you approach a numbered parking bay.');
      }
    },2200);
  },
  onChange(state){
    if(!state.car)return;
    const speed=Math.min(60,Math.round(Math.abs(state.car.speed)*60/190));
    setText(ui.gear,state.car.speed>2?'D':state.car.speed< -2?'R':'N');setText(ui.speed,speed);
    const bay=state.parking.index>=0?state.parking.index+1:null;
    setText(ui.drivingState,state.locked?'Parked':state.parking.ready?'Bay '+bay+' · Park ready':state.assisted?'Auto · Bay '+(state.assistedIndex+1):bay?'Bay '+bay+' · Align car':'Find answer bay');
    setTone(byId('drive-assist'),state.parking.ready?'ready':state.parking.index>=0?'attention':'neutral');
    setText(byId('park-label'),state.parking.ready?'PARK '+bay:'PARK');
    if(state.guide!==latestGuide){latestGuide=state.guide;ui.guide.textContent=state.guide;}
    refreshControls();
  }
});
function refreshControls(){
  const active=Boolean(item)&&!finished&&!busy&&!dialog?.isOpen()&&lot.canDrive();
  setDisabled(ui.park,!active||!lot.canPark());
  setDisabled(ui.reset,!active);
  controls?.setEnabled(active);
  const bay=byId('assist-bay'),unavailable=!item||finished||busy;
  setDisabled(bay,unavailable);
  setDisabled(byId('assist-go'),unavailable||bay.value==='');
}
function releaseAll(){controls?.releaseAll();}
controls=createDrivingControls({signal:mount.signal,
  joystick:byId('joystick'),thumb:byId('joystick-thumb'),brake:byId('drive-brake'),wheel:byId('steering-wheel'),rim:byId('wheel-rim'),pedals:[['forward',byId('accelerator-pedal')],['reverse',byId('reverse-pedal')]],
  onCommand:(command,pressed)=>lot.setDrive(command,pressed)
});
let wheelMode=false,overhead=false;
byId('input-mode').addEventListener('click',()=>{releaseAll();wheelMode=!wheelMode;byId('input-mode').setAttribute('aria-pressed',String(wheelMode));byId('input-mode').textContent=wheelMode?'Joystick mode':'Wheel mode';setVisible(byId('joystick'),!wheelMode);setVisible(byId('steering-wheel'),wheelMode);setVisible(byId('pedals'),wheelMode);setText(byId('drive-caption'),wheelMode?'STEERING':'DRIVE / STEER');});
byId('camera-mode').addEventListener('click',()=>{overhead=!overhead;lot.setCamera(overhead?'overhead':'chase');setText(byId('camera-mode'),overhead?'Chase':'View');byId('camera-mode').setAttribute('aria-label',overhead?'Switch to chase camera':'Switch to overhead camera');});
function setDialogItem(next){
  dialog.setItem(next);
  const select=byId('assist-bay');
  const placeholder=document.createElement('option');
  placeholder.value='';placeholder.textContent='Choose a bay';
  select.replaceChildren(placeholder,...(next?.options||[]).map((option,index)=>{
    const node=document.createElement('option');node.value=String(index);node.textContent='Bay '+(index+1);return node;
  }));
  refreshControls();
}
byId('assist-bay').addEventListener('change',refreshControls);
byId('assist-go').addEventListener('click',()=>{
  const value=byId('assist-bay').value;
  if(!item||finished||busy||value==='')return;
  dialog.close();releaseAll();lot.assistTo(Number(value));
});
dialog=createQuestionDialog({signal:mount.signal,
  trigger:byId('info'),backdrop:byId('question-modal'),closeButton:byId('close-info'),
  resumeButton:byId('resume-drive'),questionNode:byId('modal-question'),optionsNode:byId('modal-options'),
  onOpen(){releaseAll();lot.setPaused(true);refreshControls();},
  onClose(){lot.setPaused(document.hidden||exitPending);refreshControls();}
});
function lockGame(){releaseAll();lot.lock();refreshControls();}
function showSampleFallback(message){
  item=null;finished=true;busy=false;lockGame();
  const notice=document.querySelector('[data-startup-notice]');if(notice)notice.hidden=true;
  setDialogItem(null);
  ui.mode.textContent='SAMPLE AVAILABLE';ui.drivingState.textContent='Sample available';
  setVisible(ui.demo,true);setVisible(ui.again,false);setVisible(ui.exit,false);
  ui.guide.textContent='Open Question for driving help or a sample game.';
  announce(message,'error','Open Question');
}
async function start(nextSession){
  lockGame();
  session=nextSession;item=null;finished=true;busy=true;latestGuide='';collisionNotice++;
  dialog.close();setDialogItem(null);
  setVisible(ui.demo,false);setVisible(ui.again,false);
  setVisible(ui.exit,nextSession.kind==='module'&&typeof ctx.exitToStandard==='function');
  ui.mode.textContent=nextSession.kind==='module'?'STUDYVERSE':'SAMPLE • NO GRADE';
  ui.drivingState.textContent='Loading…';
  ui.guide.textContent='Starting the engine…';
  announce('Getting your Multiple Choice driving challenge…');
  refreshControls();
  let stage='question';
  try{
    const loaded=await nextSession.load();
    if(session!==nextSession)return;
    stage='init';const ready=await lot.prepare();if(session!==nextSession)return;if(!ready){busy=false;refreshControls();return;}
    item=loaded;finished=false;
    setDialogItem(loaded);
    stage='render';announce('Preparing the parking lot…');
    await lot.mount(loaded.options,mount.signal);
    if(session!==nextSession||mount.signal.aborted)return;
    busy=false;
    if(!lot.canDrive()){busy=false;refreshControls();return;}
    refreshControls();
    byId('lot-viewport').focus({preventScroll:true});
    announce('Ready! Drive using arrow keys, WASD or the circular joystick. Press I for the full question and choices.');
  }catch(error){
    if(session!==nextSession)return;
    busy=false;finished=true;lockGame();const message=startup.reportFailure(error,stage);startup.showStartupFailure(document.querySelector('main'),message);announce(message,'error','Unable to start');setVisible(ui.exit,nextSession.kind==='module'&&typeof ctx.exitToStandard==='function');
  }
}
async function park(){
  if(!session||!item||finished||busy||dialog.isOpen())return;
  const choice=lot.parkingChoice();
  if(choice===null){announce(lot.state().parking.reason,'error','Align inside bay');return;}
  busy=true;
  const parked=lot.park();
  if(parked===null){busy=false;refreshControls();return;}
  finished=true;
  releaseAll();refreshControls();
  setText(ui.drivingState,'Submitting…');announce('Parked! Submitting your chosen bay to StudyVerse…');
  try{
    const receipt=await session.submit(item,parked);
    if(session.kind==='sample'){
      announce('Sample parked. No answer was checked, graded or saved.','success','Sample complete');
      setVisible(ui.again,true);
    }else if(receipt&&receipt.status==='preview_only'){
      announce('Private preview received the parked choice. No correctness or score was recorded.','success','Preview complete');
    }else announce('Choice submitted. Only StudyVerse can grade an actual learner answer.','success');
  }catch(error){
    announce('Submission unconfirmed. Check StudyVerse before trying again.','error','Submission uncertain');
  }finally{busy=false;setText(ui.drivingState,'Parked');refreshControls();}
}
ui.park.addEventListener('click',()=>{void park();});
ui.reset.addEventListener('click',()=>{
  if(finished||busy||dialog.isOpen())return;
  releaseAll();lot.reset();announce('Car reset. Your answer has not been submitted.');
});
ui.demo.addEventListener('click',()=>{void start(createSampleSession());});
ui.again.addEventListener('click',()=>{void start(createSampleSession());});
ui.exit.addEventListener('click',async()=>{
  // The compact top-right X exits through the approved StudyVerse SDK only.
  if(!session||session.kind!=='module'||exitPending||busy||dialog.isOpen())return;
  exitPending=true;
  ui.exit.disabled=true;
  releaseAll();
  lot.setPaused(true);
  try{
    await session.exit();
    finished=true;
    lockGame();
    setVisible(ui.exit,false);
    announce('Returning to Study Standard.');
  }catch{
    lot.setPaused(false);
    announce('Use the StudyVerse menu to return to Study Standard.','error');
  }finally{
    exitPending=false;
    ui.exit.disabled=false;
    refreshControls();
  }
});
bindKeyboard(mount.signal,event=>{
  if(dialog.isOpen()||document.hidden)return;
  const target=event.target,key=gameplayKey(event);
  if(key===null)return;
  if(key==='i'&&!event.repeat){event.preventDefault();dialog.open();return;}
  if(!item||finished||busy||!lot.canDrive())return;
  if(controls.keyDown(key,target,event.repeat)){event.preventDefault();return;}
  if((key==='p'||key==='enter'&&!nativeActivation(event,key))&&!event.repeat){event.preventDefault();void park();}
  else if(key==='r'&&!event.repeat){event.preventDefault();releaseAll();lot.reset();announce('Car reset to the starting lane.');}
},event=>{if(typeof event.key==='string')controls.keyUp(event.key.toLowerCase());});
mount.listen(window,'blur',releaseAll);
mount.listen(document,'visibilitychange',()=>{
  if(document.hidden){releaseAll();lot.setPaused(true);}
  else if(!dialog.isOpen())lot.setPaused(false);
});
mount.listen(window,'pagehide',event=>{releaseAll();if(event.persisted)lot.setPaused(true);else lot.dispose();});
mount.listen(window,'pageshow',event=>{if(event.persisted&&!document.hidden&&!dialog.isOpen())lot.setPaused(false);});

if(ctx.item)void start(createModuleSession(ctx));
else showSampleFallback('Use StudyVerse Live Test for sample driving without grades.');
return ()=>{
 session=null;finished=true;releaseAll();lot.dispose();mount.dispose();
};
}
