import './styles/base.css';
import './styles/hud.css';
import {reportGraphicsDiagnostic} from 'studyverse/sdk';
import {safeArenaMessage} from './arena-errors.js';
import {createStudyContract} from './study-contract.js';
import {createArenaState} from './arena-state.js';
import {createArenaController} from './arena-controller.js';
import {createControls} from './ui/controls.js';
import {createHud} from './ui/hud.js';
import {createDialogs} from './ui/dialogs.js';
import {createGpuScene} from './rendering/gpu-scene.js';
import {loadArenaAssets} from './rendering/asset-loader.js';
import {createArenaCamera} from './rendering/camera.js';
import {createArenaAudio} from './audio/arena-audio.js';
import {createSceneCues} from './audio/scene-cues.js';
import {createUiPreferences} from './ui/preferences.js';
import {createGraphicsQuality} from './rendering/graphics-quality.js';
export function renderGame(ctx){
const template=document.createElement('template');
template.innerHTML="<main class=\"ca-game\" aria-label=\"Crystal Arena 3D – PlayCanvas\">\n<section class=\"ca-world\" tabindex=\"0\" aria-label=\"Crystal arena. Arrow keys or WASD move; R attacks a golem; five hits automatically select a crystal.\"><canvas class=\"ca-canvas\" aria-hidden=\"true\"></canvas><div class=\"ca-world-labels\" data-world-labels aria-hidden=\"true\"></div></section>\n<aside class=\"ca-encounter\" aria-label=\"Encounter status\"><div class=\"ca-wave-row\"><span>WAVE</span><strong data-wave-status>Preparing</strong></div><div class=\"ca-wave-meter\" aria-hidden=\"true\"><span data-wave-meter></span></div><div><span>TOWER</span><strong data-tower-status>Preparing</strong></div><div class=\"ca-wave-meter ca-tower-meter\" aria-hidden=\"true\"><span data-tower-meter></span></div></aside>\n<nav class=\"ca-study\" aria-label=\"Study controls\"><button class=\"ca-selected\" data-selected-summary data-ui=\"review\" type=\"button\" aria-haspopup=\"dialog\" aria-label=\"Selected crystals: none\" disabled><span data-selected-strip aria-hidden=\"true\">◇</span></button><button data-ui=\"question\" type=\"button\" aria-keyshortcuts=\"I\">Question</button><button data-ui=\"info\" type=\"button\" aria-label=\"How to play\" aria-keyshortcuts=\"H\"><span class=\"ca-art ca-art-info\" aria-hidden=\"true\"></span></button><button data-ui=\"settings\" type=\"button\" aria-label=\"Settings\"><span class=\"ca-art ca-art-settings\" aria-hidden=\"true\"></span></button></nav>\n<p class=\"ca-status\" role=\"status\" aria-live=\"polite\">Preparing arena…</p>\n<div class=\"ca-joystick\" data-joystick role=\"group\" aria-label=\"Touch movement\"><div class=\"ca-stick\" data-thumb aria-hidden=\"true\"></div></div>\n<section class=\"ca-actions\" aria-label=\"Arena actions\"><span class=\"ca-interaction\" data-interaction hidden></span><div class=\"ca-abilities\"><button data-ui=\"blink\" class=\"ca-skill ca-blink\" type=\"button\" aria-keyshortcuts=\"1 E\" disabled><span class=\"ca-art ca-art-blink\" aria-hidden=\"true\"></span>Blink<span class=\"ca-cooldown\" data-cooldown aria-hidden=\"true\"></span></button><button data-ui=\"dash\" class=\"ca-skill ca-dash\" type=\"button\" aria-keyshortcuts=\"Shift\" disabled><span class=\"ca-art ca-art-dash\" aria-hidden=\"true\"></span>Dash<span class=\"ca-cooldown\" data-cooldown aria-hidden=\"true\"></span></button><button data-ui=\"attack\" class=\"ca-skill ca-attack\" type=\"button\" aria-keyshortcuts=\"R\" disabled><span class=\"ca-art ca-art-attack\" aria-hidden=\"true\"></span>Attack<span class=\"ca-cooldown\" data-cooldown aria-hidden=\"true\"></span></button></div></section>\n<div class=\"ca-overlay\" data-overlay hidden><section class=\"ca-dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"ca-dialog-title\" tabindex=\"-1\"><header><h2 id=\"ca-dialog-title\"></h2><button data-ui=\"close\" type=\"button\" aria-label=\"Close dialog\">×</button></header><div class=\"ca-dialog-body\" data-dialog-body></div><footer data-dialog-footer></footer></section></div>\n</main>";
const root=template.content.firstElementChild;
ctx.container.append(root);
const field=root.querySelector('.ca-world'),abort=new AbortController(),signal=abort.signal;
const session=createStudyContract(ctx),hud=createHud(root),camera=createArenaCamera(),audio=createArenaAudio(signal,()=>renderer?.app),sceneCues=createSceneCues(audio),preferences=createUiPreferences(root),quality=createGraphicsQuality();
let state=null,controls=null,controller=null,renderer=null,assets=null,item=null,disposed=false,hidden=document.hidden,exitPending=false,graphicsBlocked=true;
const ui=name=>root.querySelector('[data-ui="'+name+'"]');
const listen=(node,type,fn)=>node.addEventListener(type,fn,{signal});
function updatePause(){if(state)state.pause(hidden||dialogs.isOpen()||exitPending||graphicsBlocked);controls?.release();controller?.resetClock();audio.pause(!state?.active());}
const dialogs=createDialogs(root,{onOpen:updatePause,onClose:updatePause,onExit:exit,signal});
function openQuestion(){if(item&&state)dialogs.question(item,state);}
function useSkill(kind){if(!state?.active()||!state.useSkill(kind))return;audio.play(kind);controller?.invalidate();hud.render(state);}
function reportAttack(result){
 if(result.kind==='hit'){audio.play('impact');hud.announce('Golem '+result.letter+' · '+result.hitsLeft+' hits remaining.');}
 else if(result.kind==='deposit'){audio.play('deposit');hud.announce('Crystal '+result.letter+' selected. Tap the selected crystals to review.');}
 else if(result.kind==='no_target')hud.announce('Move closer to a highlighted golem.');
 controller?.invalidate();hud.render(state);
}
function attack(id=null){if(!state?.active())return;const result=state.attack(id??state.crystals.attackTarget(state.player)?.id??null);if(result.kind!=='cooldown'&&result.kind!=='queued')reportAttack(result);else hud.render(state);}
function openInfo(){if(!dialogs.isOpen())dialogs.info();}
async function confirm(){
 const ids=state?.beginSubmit();if(!ids){dialogs.result('No crystals selected.');return;}hud.render(state);
 try{const result=await session.submit(ids);if(disposed)return;state.finish(true);dialogs.result(result?.status==='sample_only'?'Sample complete. No grade or progress was saved.':result?.status==='preview_only'?'Preview received your selection. No study progress changed.':'Selection sent to StudyVerse.');}
 catch{if(disposed)return;state.finish(false);dialogs.result('Submission could not be confirmed. Return to Study Standard or restart Preview; do not submit again.');}
}
async function exit(){if(exitPending||disposed)return;exitPending=true;updatePause();try{await session.exit();if(!disposed){state?.exit();hud.announce('Exit requested.');dialogs.result('Returning to Study Standard.');}}catch{if(!disposed)dialogs.result('Use the StudyVerse host controls to exit.');}finally{exitPending=false;updatePause();}}
function dispose(){if(disposed)return;disposed=true;controls?.release();controller?.dispose();audio.dispose();renderer?.dispose();assets?.dispose();abort.abort();root.remove();}
listen(window,'pagehide',e=>{if(e.persisted){hidden=true;updatePause();}else dispose();});
listen(window,'pageshow',()=>{hidden=document.hidden;updatePause();});
listen(document,'visibilitychange',()=>{hidden=document.hidden;updatePause();});
listen(root,'pointerdown',()=>audio.unlock());listen(root,'keydown',()=>audio.unlock());
listen(ui('settings'),'click',()=>dialogs.settings(session.canExit,camera,patch=>{camera.set(patch);controller?.invalidate();},audio,preferences,quality,()=>controller?.invalidate()));
listen(ui('question'),'click',openQuestion);
listen(ui('info'),'click',openInfo);
function openSelectionReview(){if(!hidden&&!dialogs.isOpen()&&state?.active()&&item&&state.crystals.snapshot().length)dialogs.review(state,item,confirm);}
listen(ui('review'),'click',openSelectionReview);
ui('question').disabled=true;
async function start(){
 let stage='question_service';
 try{
  item=await session.load();if(disposed)return;if(!root.isConnected){dispose();return;}
  stage='arena_state';state=createArenaState(item);updatePause();stage='asset_read';assets=await loadArenaAssets(signal,(done,total)=>hud.announce('Preparing offline graphics · '+done+'/'+total));if(disposed){assets.dispose();return;}stage='ui';root.style.setProperty('--ca-art','url("'+assets.uiUrl+'")');const image=new Image();image.src=assets.uiUrl;await image.decode();if(disposed)return;root.classList.add('ca-art-ready');stage='render';renderer=await createGpuScene({assets,canvas:root.querySelector('canvas'),labels:root.querySelector('[data-world-labels]'),layout:state.layout,signal,camera,quality,onAvailability(ok,message,recovering=false){graphicsBlocked=!ok;updatePause();controller?.invalidate();hud.announce(message);if(!ok&&!recovering)dialogs.result(message,session.canExit?exit:null);}});if(disposed||!root.isConnected){renderer.dispose();dispose();return;}graphicsBlocked=false;
  stage='controls';controls=createControls({joystick:root.querySelector('[data-joystick]'),thumb:root.querySelector('[data-thumb]'),field,onMove:state.setMovement,onQuestion:openQuestion,onSkill:useSkill,onAttack:attack,onInfo:openInfo,actions:[{button:ui('attack'),activate:()=>attack()},{button:ui('dash'),activate:()=>useSkill('dash')},{button:ui('blink'),activate:()=>useSkill('blink')}],enabled:()=>state.active()&&!hidden,signal});
  controller=createArenaController({state,renderer,onFrame:view=>{for(const result of state.crystals.drainAttacks())reportAttack(result);hud.render(state);sceneCues.frame(view);for(const e of state.drainEvents()){sceneCues.event(e);controls?.release();const source=e.kind==='wave'?'Crystal wave':'Tower fireball';hud.announce(source+' · Returned to START.'+(e.resetCount?' '+e.resetCount+(e.resetCount===1?' crystal reformed as a golem.':' crystals reformed as golems.'):''));}},onDisconnect:dispose,root});
  ui('question').disabled=false;dialogs.question(item,state,true);updatePause();controller.start();hud.announce(session.hosted?'Five successful hits automatically select a crystal. Tap the selected crystals to review and submit.':'Sample round · No grade. Five hits select a crystal. Tap the selected crystals to review.');
 }catch(e){if(!disposed){const code=e?.code==='asset_missing'?'asset_missing':['mesh','ui','material'].includes(e?.code)?'asset_integrity':e?.code==='webgl'?'capability_unsupported':'unknown_error';if(e?.code!=='gpu')reportGraphicsDiagnostic({code,stage:stage==='asset_read'?'decode':'init',severity:'error'});audio.dispose();renderer?.dispose();assets?.dispose();graphicsBlocked=true;updatePause();const message=safeArenaMessage(e,stage)+(session.hosted?' Return to Study Standard or restart Preview.':' Restart the local game.');hud.announce(message);dialogs.result(message,session.canExit?exit:null);}}
}
void start();

return dispose;
}
