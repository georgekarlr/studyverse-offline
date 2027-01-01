import './styles/base.css';
import './styles/hud.css';
import './styles/controls-layout.css';
import {isGameplayPaused,reportGraphicsDiagnostic} from 'studyverse/sdk';
import {safeArenaMessage} from './arena-errors.js';
import {createArenaState} from './arena-state.js';
import {createArenaController} from './arena-controller.js';
import {createControls} from './ui/controls.js';
import {createHud} from './ui/hud.js';
import {createDialogs} from './ui/dialogs.js';
import {createSessionRoot} from './ui/session-markup.js';
import {reference,answerModal,feedbackModal,returnModal} from './ui/study-modals.js';
import {createQuestionMode} from './questions/mode-registry.js';
import {createSessionRequests,encounterKey,accepted,canFinish,canAdvance,requestArenaFinish} from './session/progression.js';
import {createGpuScene} from './rendering/gpu-scene.js';
import {loadArenaAssets} from './rendering/asset-loader.js';
import {createArenaCamera} from './rendering/camera.js';
import {createArenaAudio} from './audio/arena-audio.js';
import {createSceneCues} from './audio/scene-cues.js';
import {createUiPreferences} from './ui/preferences.js';
import {createGraphicsQuality} from './rendering/graphics-quality.js';

export function renderSession(ctx){
 const root=createSessionRoot(),field=root.querySelector('.ca-world'),abort=new AbortController(),signal=abort.signal;
 ctx.container.append(root);
 const hud=createHud(root),camera=createArenaCamera(),audio=createArenaAudio(signal,()=>renderer?.app),sceneCues=createSceneCues(audio),preferences=createUiPreferences(root),quality=createGraphicsQuality();
 let state=null,controls=null,controller=null,renderer=null,assets=null,host=null,mode=null,draft={},disposed=false,hidden=document.hidden,graphicsBlocked=true,loading=true,unsubscribe=null,transitionFrame=null,handledFeedback=null,waitingContinue=false,lastPaused=null,lastInteractive=null;
 const ui=name=>root.querySelector('[data-ui="'+name+'"]'),listen=(node,type,fn)=>node.addEventListener(type,fn,{signal});
 const interactive=()=>!!state&&!hidden&&!graphicsBlocked&&!host?.encounter?.paused&&!requests.pending()&&!dialogs.isOpen()&&['playing','complete'].includes(state.phase())&&host?.remainingSeconds!==0;
 function updatePause(){const pause=hidden||dialogs.isOpen()||graphicsBlocked||!!requests.pending()||!!host?.encounter?.paused||host?.remainingSeconds===0||['transforming','emerging'].includes(state?.phase());if(state)state.pause(pause);if(lastPaused!==pause){lastPaused=pause;controls?.release();controller?.resetClock();controller?.invalidate();}const enabled=interactive();if(lastInteractive!==enabled){lastInteractive=enabled;audio.pause(!enabled);}}
 const dialogs=createDialogs(root,{onOpen:updatePause,onClose:updatePause,onExit:()=>requests.issue('exit'),signal});
 function progress(){if(!host)return;const p=root.querySelector('[data-session-progress]');p.textContent='Question '+(host.index+1)+' / '+host.total+' · '+(mode?.type||'').replaceAll('_',' ')+(host.encounter?' · Pass '+host.encounter.pass:'')+(host.remainingSeconds===null?'':' · '+host.remainingSeconds+'s');}
 function notice(s){hud.announce(s);}
 function openQuestion(){if(!mode||!state||dialogs.isOpen()||requests.pending()||state.phase()!=='playing'||host?.encounter?.paused)return;reference(dialogs,mode);}
 function openInfo(){if(!dialogs.isOpen()&&!requests.pending())dialogs.info();}
 function attack(id=null){if(!interactive()||!state.active())return;reportAttack(state.attack(id??state.crystals.attackTarget(state.player)?.id??null));}
 function reportAttack(r){if(r.kind==='hit'){audio.play('impact');notice('Golem '+r.letter+' · '+r.hitsLeft+' hits remaining.');}else if(r.kind==='pickup'){audio.play('deposit');notice('Carrying '+r.letter+' · approach a holder.');}else if(r.kind==='hands_full')notice('Place or return your carried crystal first.');else if(r.kind==='no_target')notice('Move closer to a highlighted golem.');controller?.invalidate();}
 function useSkill(kind){if(interactive()&&state.useSkill(kind)){audio.play(kind);controller?.invalidate();}}
 function submit(answer,expected=host){if(!answer||!host||!expected||host.encounter?.paused||host.remainingSeconds===0||requests.pending())return;const current=ctx.getState();if(current.revision!==expected.revision||encounterKey(current)!==encounterKey(expected)||current.editing!==expected.editing){requests.receive(current);return;}if(dialogs.isOpen())dialogs.close();requests.issue('submit',answer,expected);}
 function finishArena(){if(!interactive()||state.phase()!=='complete'||state.target()?.kind!=='energy')return false;
  return requestArenaFinish(ctx,requests,host);
 }
 function interact(){if(!interactive())return;const r=state.interact();if(r.kind==='placement'){audio.play('deposit');controller?.invalidate();notice('Holder updated.');return;}if(r.kind!=='energy'){notice('Approach a holder or the Energy Crystal.');return;}
  if(state.phase()==='complete'){finishArena();return;}
  if(!mode.ready(state.crystals)){notice('Fill the required holders first.');return;}
  if(mode.modal){const expected=host;answerModal(dialogs,host.item,draft,answer=>submit(answer,expected));}else submit(mode.serialize(state.crystals),host);
 }
 function returnCrystal(){if(!interactive()||!state.active())return;const c=state.crystals.carried();if(c)returnModal(dialogs,c,id=>{if(interactive()&&state.crystals.carried()?.id===id){state.crystals.returnCarried();controller?.invalidate();notice('Crystal returned to its golem.');}});}
 function proceed(){if(!host||requests.pending())return;waitingContinue=false;
  if(host.encounter?.paused){waitingContinue=true;return;}
  if(canFinish(host)){state.setPhase('complete');notice('Session complete · approach the golden Energy Crystal, then tap it or Interact.');updatePause();hud.render(state);controller?.invalidate();}
  else if(canAdvance(host)){state.setPhase('waiting');requests.issue('next',null,host);}
  else {state.setPhase('waiting');notice('Use the StudyVerse session controls to review or exit.');updatePause();}
 }
 function acceptedResponse(s){if(!accepted(s))return;state.setPhase('waiting');if(dialogs.isOpen())dialogs.forceClose();updatePause();
  if(s.feedback){const key=encounterKey(s)+'|'+s.revision;if(handledFeedback!==key){handledFeedback=key;feedbackModal(dialogs,s.feedback,proceed);}return;}
  proceed();
 }
 function install(s,initial=false,defer=false){if(disposed)return;mode=createQuestionMode(s.item);draft={};handledFeedback=null;waitingContinue=false;if(!state)state=createArenaState(mode);else state.replace(mode);state.transition(0);if(s.answer){mode.restore(s.answer,state.crystals);if(s.answer.kind==='exact_text')draft.answers=[...s.answer.answers];if(s.answer.kind==='flashcard')draft.revealed=!!s.answer.reviewed;}controller?.invalidate();progress();if(defer)return;introduce(s,initial);
 }
 function introduce(s,initial=false){updatePause();if(accepted(s)){acceptedResponse(s);return;}
  if(!mode.modal)reference(dialogs,mode,initial);
  else notice('Fill four energy holders to unlock the study question.');
 }
 function transform(){
  transitionFrame?.off();
  if(dialogs.isOpen())dialogs.forceClose();
  state.setPhase('transforming');
  updatePause();
  let elapsed=0,emerge=false;
  const duration=camera.view().reduced?60:380;
  function stop(){transitionFrame?.off();transitionFrame=null;}
  function frame(dt){
   if(disposed)return;
   if(host?.remainingSeconds===0){stop();updatePause();return;}
   if(isGameplayPaused()||host?.encounter?.paused||hidden||graphicsBlocked)return;
   elapsed+=Math.min(100,dt*1000);
   const fraction=Math.min(1,elapsed/duration);
   state.transition(fraction);
   controller?.invalidate();
   if(fraction<1)return;
   try{
    if(!emerge){
     install(host,false,true);
     state.setPhase('emerging');
     state.transition(0);
     elapsed=0;emerge=true;updatePause();
    }else{
     stop();
     state.setPhase('playing');
     state.transition(0);
     introduce(host);
     controller?.invalidate();
    }
   }catch{
    stop();
    graphicsBlocked=true;updatePause();
    dialogs.result('This question cannot fit in the arena. Use the session controls to exit.',()=>requests.issue('exit'));
   }
  }
  transitionFrame=renderer.app.on('update',frame);
 }
 function receive(s,before,ack){host=s;progress();if(!state||loading)return;
  const changed=before&&(encounterKey(s)!==encounterKey(before)||ack==='next'||before.editing!==s.editing&&s.editing||accepted(before)&&!accepted(s));
  if(changed){transform();return;}
  if(['transforming','emerging'].includes(state.phase())){updatePause();return;}
  if(accepted(s)&&(!before||!accepted(before)||ack==='submit'))acceptedResponse(s);
  else if(waitingContinue&&!s.encounter?.paused)proceed();
  updatePause();
 }
 const requests=createSessionRequests(ctx,{onPending:kind=>{if(kind)notice(kind==='submit'?'Submitting response…':kind==='next'?'Loading next question…':kind==='finish'?'Opening Finish & Review…':'Waiting for StudyVerse…');updatePause();},onFailure:kind=>{if(disposed||!state)return;notice('Request not confirmed. Try again.');if(kind==='submit'){if(accepted(host))return;state.setPhase('playing');if(mode.modal){const expected=host;answerModal(dialogs,host.item,draft,answer=>submit(answer,expected));}}else if(kind==='next'){state.setPhase('waiting');dialogs.custom('retry','Continue session',(body,footer,api)=>{const b=document.createElement('button');b.textContent='Retry Continue';b.onclick=()=>{api.close();proceed();};footer.append(b);});}updatePause();},onState:receive});
 function dispose(){if(disposed)return;disposed=true;transitionFrame?.off();unsubscribe?.();requests.dispose();controls?.release();controller?.dispose();audio.dispose();renderer?.dispose();assets?.dispose();abort.abort();root.remove();}
 listen(document,'visibilitychange',()=>{hidden=document.hidden;updatePause();});
 listen(root,'pointerdown',()=>audio.unlock());listen(root,'keydown',()=>audio.unlock());
 listen(ui('settings'),'click',()=>{if(!requests.pending()&&state)dialogs.settings(true,camera,patch=>{camera.set(patch);controller?.invalidate();},audio,preferences,quality);});
 listen(ui('question'),'click',openQuestion);listen(ui('info'),'click',openInfo);listen(ui('return'),'click',returnCrystal);
 listen(field,'pointerdown',e=>{if(!interactive()||!renderer)return;const pick=renderer.pick(e.clientX,e.clientY);if(pick&&state.select(pick.kind,pick.id)){controller?.invalidate();if(pick.kind==='energy'&&state.phase()==='complete'){e.preventDefault();finishArena();}}});
 async function start(){
  let stage='question_service';try{host=ctx.getState();if(!host?.item||!host.encounter||host.checkMode!=='after_answering')throw Error('Continuous session required.');mode=createQuestionMode(host.item);state=createArenaState(mode);updatePause();
   stage='asset_read';assets=await loadArenaAssets(signal,(done,total)=>notice('Preparing offline graphics · '+done+'/'+total));if(disposed){assets.dispose();return;}
   stage='ui';root.style.setProperty('--ca-art','url("'+assets.uiUrl+'")');const image=new Image();image.src=assets.uiUrl;await image.decode();if(disposed)return;root.classList.add('ca-art-ready');
   stage='render';renderer=await createGpuScene({assets,canvas:root.querySelector('canvas'),labels:root.querySelector('[data-world-labels]'),layout:state.layout,signal,camera,quality,onAvailability(ok,message,recovering=false){graphicsBlocked=!ok;updatePause();controller?.invalidate();notice(message);if(!ok&&!recovering)dialogs.result(message,()=>requests.issue('exit'));}});if(disposed){renderer.dispose();return;}
   notice('Preparing the arena…');
   await renderer.prepare(state.view());
   if(disposed)return;
   graphicsBlocked=false;controls=createControls({joystick:root.querySelector('[data-joystick]'),thumb:root.querySelector('[data-thumb]'),field,onMove:state.setMovement,onQuestion:openQuestion,onSkill:useSkill,onAttack:attack,onInteract:interact,onInfo:openInfo,actions:[{button:ui('attack'),activate:()=>attack()},{button:ui('dash'),activate:()=>useSkill('dash')},{button:ui('blink'),activate:()=>useSkill('blink')},{button:ui('interact'),activate:interact}],enabled:interactive,signal});
   controller=createArenaController({state,renderer,onFrame:view=>{for(const result of state.crystals.drainAttacks())reportAttack(result);hud.render(state);sceneCues.frame(view);for(const e of state.drainEvents()){sceneCues.event(e);controls.release();notice('Returned to START.'+(e.resetCount?' Affected crystals returned.':''));}},onDisconnect:dispose,root});
   loading=false;lastPaused=null;lastInteractive=null;notice('');install(host,true);controller.start();updatePause();
  }catch(e){if(disposed)return;loading=false;graphicsBlocked=true;updatePause();reportGraphicsDiagnostic({code:'unknown_error',stage:stage==='asset_read'?'decode':'init',severity:'error'});dialogs.result(safeArenaMessage(e,stage)+' Use the session controls to exit.',()=>requests.issue('exit'));}
 }
 unsubscribe=ctx.subscribe(requests.receive);void start();return dispose;
}
