import './styles.css';
import './study-standard.css';
import './arena-ux.css';
import './arena-materials.css';
import {createArenaHud,createEncounterStatus,renderArenaDetails,renderArenaGuide,renderSessionOverview} from './arena-ux.js';
import {createArenaMenuSections} from './arena-menu.js';
import {iconButton} from './arena-icons.js';
import {DEFAULT_ARENA_DIFFICULTY,DIFFICULTY_DESCRIPTIONS} from './arena-difficulty.js';
import {createArenaCamera,createCameraPanel} from './arena-camera.js';
import {createArenaAnnouncements,createFinishHandoff,createArenaCue} from './arena-presentation.js';
import {createArenaSkills,createSkillBar,DIFFICULTIES,HERO_SKILLS} from './arena-skills.js';
import {createEncounter,QUESTION_CHARGE_REQUIRED} from './encounter-state.js';
import {createControls} from './controls.js';
import {openArena,createScene} from './scene.js';
import {loadArenaAssets} from './arena-asset-store.js';
import {createStudyFlow} from './study-flow.js';
import {clearStudyPresentation} from './questions.js';
import {createArenaMotion} from './arena-motion.js';
import {createControlSettings,createControlDraft,renderControlSettings} from './arena-control-settings.js';
import {createSettingsTransition} from './arena-settings-transition.js';
import {createFramePacing} from './arena-frame-pacing.js';
import {createArenaFixedClock} from './arena-fixed-clock.js';
import {createArenaPresentationClock} from './arena-presentation-clock.js';
import {createFrameTelemetry,frameActionMask} from './arena-frame-telemetry.js';
import {createLifecycle,reportGraphicsDiagnostic} from 'studyverse/sdk';
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function button(label,fn){const e=element('button','',label);e.type='button';e.onclick=fn;return e;}
export function renderSession(ctx){
  const sharedLifecycle=createLifecycle(),lifetime={own:sharedLifecycle.add,listen:sharedLifecycle.onEvent,dispose:sharedLifecycle.dispose};let disposed=false,loading=true;
  function dispose(){if(disposed)return;disposed=true;lifetime.dispose();}
  try{
  const root=element('main','ba-root ba-celestial-materials ba-detailed-hud'),canvas=element('canvas','ba-scene');
  canvas.setAttribute('aria-label','Boss Arena 3D – PlayCanvas. Move with WASD or arrow keys, Attack with Space or F, rotate camera with Q or E.');canvas.tabIndex=0;
  const hud=createArenaHud(),controlsBar=element('div','ba-controls'),settings=element('div','ba-settings');
  const overlay=element('div','ba-overlay'),panel=element('section','ba-panel');
  overlay.hidden=true;overlay.append(panel);panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Study or game controls');panel.tabIndex=-1;
  const stick=element('div','ba-stick'),thumb=element('div','ba-thumb');stick.append(thumb);stick.setAttribute('aria-label','Movement joystick');
  const actions=element('div','ba-actions');
  const leftDock=element('div','ba-left-dock'),rightDock=element('div','ba-ux-dock');leftDock.append(stick);hud.menuSlot.append(settings);rightDock.append(actions);root.append(canvas,hud.root,controlsBar,overlay);controlsBar.append(leftDock,rightDock);lifetime.own(()=>root.remove());ctx.container.append(root);root.classList.add('ba-loading');
  const announcements=createArenaAnnouncements(),controlSettings=createControlSettings(root),framePacing=createFramePacing(),simulation=createArenaFixedClock(),arenaCue=createArenaCue(),settingsTransition=createSettingsTransition();
  const announcement=element('div','ba-ux-sr');announcement.hidden=true;announcement.setAttribute('role','status');root.append(announcement);
  const eventCue=element('div','ba-event-cue');eventCue.hidden=true;eventCue.setAttribute('role','status');hud.cueSlot.append(eventCue);
  const graphicsNotice=element('div','ba-graphics-notice'),graphicsText=element('p','');graphicsNotice.setAttribute('role','status');graphicsNotice.hidden=true;graphicsNotice.append(graphicsText,button('Exit session',()=>exit()));root.append(graphicsNotice);
  const loadingNotice=element('div','ba-load-notice'),loadingText=element('p','','Preparing Boss Arena 3D – PlayCanvas…'),loadingMeter=element('progress','');loadingMeter.max=15;loadingMeter.value=0;loadingMeter.setAttribute('aria-label','Arena resources loaded');loadingNotice.setAttribute('role','status');loadingNotice.append(loadingText,loadingMeter,button('Exit session',()=>exit()));root.append(loadingNotice);
  const onVisibility=()=>{settingsTransition.invalidatePreparation();prev=0;simulation.reset();framePacing.reset();lastHud=-Infinity;lastRenderedAt=lastPresentationAt=null;pendingDiscard=pendingSimulation=pendingHud=pendingGap=pendingDebt=0;wasActive=false;if(document.hidden){input?.release();motion.stopMovement();}presentation.snap(t,motion.gaitView());};lifetime.listen(document,'visibilitychange',onVisibility);
  const encounter=createEncounter(),player={x:0,z:3.8,heading:Math.PI},boss={x:0,z:-1.8,heading:0};
  const presentation=createArenaPresentationClock(player,boss),telemetry=createFrameTelemetry();
  let scene=null,input=null,latest=null,t=0,prev=0,lastHud=-Infinity,lastHudState='',lastRenderCost=0,lastRenderedAt=null,pendingDiscard=0,pendingSimulation=0,pendingHud=0,pendingGap=0,pendingDebt=0,lastPresentationAt=null,wasActive=false;
  let paused=false,failed=false,graphicsLost=false,victoryTime=0,lastAnnouncedPhase=0,lastActiveDifficulty=DEFAULT_ARENA_DIFFICULTY;
  const finishHandoff=createFinishHandoff({getState:()=>latest,send:revision=>ctx.requestFinish(revision)});
  const defeatHandoff=createFinishHandoff({getState:()=>latest,send:revision=>typeof ctx.requestDefeatReview==='function'&&ctx.requestDefeatReview(revision),requiresEligibility:false,allowPaused:true});
  let priorFocus=null,menuOpen=false,infoOpen=false,contextHints=true,detailedHud=true,started=false,controlDraft=null,menuResume=null,menuStatus=null,menuOptions=null,lastSettingsPrepareMs=null,reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  const camera=createArenaCamera();let cameraOpen=false;
  const cameraPanel=createCameraPanel(camera,()=>closeCamera(true));root.append(cameraPanel.root);
  function closeCamera(focus=false){cameraOpen=false;cameraPanel.close();cameraButton.setAttribute('aria-expanded','false');if(focus){cameraButton.focus({preventScroll:true});drawHud();}}
  function blocking(){return loading||cameraOpen||paused||failed||graphicsLost||document.hidden||Boolean(latest?.encounter?.paused)||!overlay.hidden||encounter.phase()!=='arena';}
  function open(){if(cameraOpen)closeCamera();if(overlay.hidden){priorFocus=document.activeElement;panel.scrollTop=0;}overlay.hidden=false;controlsBar.inert=true;settings.inert=true;canvas.inert=true;input?.release();panel.focus({preventScroll:true});}
  function clearSettingsDraft(){settingsTransition.cancel();controlDraft=null;menuResume=menuStatus=menuOptions=null;panel.removeAttribute('aria-busy');}
  function close(){clearSettingsDraft();menuOpen=false;infoOpen=false;panel.classList.remove('ba-world-panel');panel.setAttribute('aria-label','Study or game controls');overlay.hidden=true;controlsBar.inert=false;settings.inert=false;canvas.inert=false;clearStudyPresentation(panel);panel.replaceChildren();if(priorFocus instanceof HTMLElement&&priorFocus.isConnected&&root.contains(priorFocus)&&!priorFocus.disabled&&!priorFocus.closest('[hidden]'))priorFocus.focus({preventScroll:true});else canvas.focus({preventScroll:true});drawHud();}
  function notice(title,text,actionsList){
    if(menuOpen){clearSettingsDraft();menuOpen=false;paused=false;panel.classList.remove('ba-world-panel');}
    clearStudyPresentation(panel);panel.replaceChildren(element('h2','',title),element('p','',text));for(const [label,fn] of actionsList)panel.append(button(label,fn));open();
  }
  function exit(){if(latest)ctx.requestExit(latest.revision);}
  function error(text){failed=true;notice('Arena unavailable',text,[['Exit session',exit]]);}
  function graphicsContext(lost){settingsTransition.invalidatePreparation();graphicsLost=lost;root.classList.toggle('ba-restoring',lost);graphicsNotice.hidden=!lost;graphicsText.textContent=lost?'Graphics paused. Restoring the arena…':'';input?.release();motion.stopMovement();framePacing.reset();lastRenderCost=0;prev=0;simulation.reset();if(!lost){if(menuOpen)lastRenderedAt=lastPresentationAt=null;pendingDiscard=pendingSimulation=pendingHud=pendingGap=pendingDebt=0;wasActive=false;if(overlay.hidden)canvas.focus({preventScroll:true});}drawHud();}
  function canUse(){return latest?.checkMode==='after_answering'&&['completion','mastery'].includes(latest.encounter?.mode);}
  const studyFlow=createStudyFlow({ctx,encounter,panel,getState:()=>latest,open,close,notice,exit,onFeedback:feedback=>{const previousEnergy=skills.view().energy;skills.reward(feedback);const energy=skills.view().energy,gain=energy-previousEnergy;if(gain>0)arenaCue.show(energy===100?'Ascension ready':'+'+gain+' Ascension energy',t,2.1,3);}});
  lifetime.own(()=>studyFlow.dispose());
  function stateChanged(s){
    const previous=latest;latest=s;
    if(!canUse()){if(previous&&previous.checkMode===s.checkMode&&!previous.encounter)return;notice('Choose continuous encounter','Boss Arena 3D – PlayCanvas requires Check after answering and Continuous encounter progression in Configure Study Session. Choose Completion or Mastery.',[['Exit session',exit]]);return;}
    encounter.configure(s.encounter);
    if(s.encounter.paused){
      if(cameraOpen)closeCamera();input?.release();
      // A terminal defeat can cross the host menu pause or a revision change.
      if(encounter.view().phase==='defeat'&&!s.encounter.defeatPending&&(!defeatHandoff.view(t).attempted||previous?.revision!==s.revision)){
        defeatHandoff.resume();requestDefeatReview();
      }
      drawHud();return;
    }
    if(previous?.encounter?.paused&&!s.encounter.paused)input?.release();
    studyFlow.onState(s);
    // Host cancellation resumes the guest without replaying the automatic request.
    if(previous?.encounter?.paused&&!s.encounter.paused){if(encounter.view().phase==='victory')finishHandoff.resume();if(encounter.view().phase==='defeat')defeatHandoff.resume();}
    drawHud();
  }
  function studyHit(){
    const shielded=skills.absorbGuardianHit();
    if(!encounter.hit(skills.hitScale(),{shielded}))return false;
    skills.noteImpact(shielded);
    const v=encounter.view(),phase=v.phase;
    if(phase==='arena'&&!v.eligible)arenaCue.show(shielded?'Aegis blocked · charge unchanged':'Question charge '+v.charge+'/'+QUESTION_CHARGE_REQUIRED,t,1.15,1);
    if(phase==='question'){studyFlow.question();}
    if(phase==='victory'){skills.resetTransient();victoryTime=t;}
    return phase==='arena';
  }
  const skills=createArenaSkills({player,boss,heal:amount=>encounter.heal(amount),damage:amount=>{encounter.drain(0,amount);return encounter.view().phase==='arena';}});
  const motion=createArenaMotion({player,boss,onHit:studyHit,onDamage:skills.receive,guardianReady:skills.canGuardian,guardianUsed:skills.markGuardian,getPacing:skills.motionPacing,getPlayerPacing:skills.playerPacing,getFamiliarTarget:skills.familiarTarget,onFamiliar:id=>skills.dispelFamiliar(id)});
  function setArenaDifficulty(value,refresh=true){if(!Object.hasOwn(DIFFICULTIES,value))return;if(value!=='Relaxed')lastActiveDifficulty=value;skills.setDifficulty(value);encounter.setRelaxed(value==='Relaxed');if(refresh)drawHud();}
  function activate(id){if(!blocking()&&canUse()){if(skills.use(id,input?.readMovement(0))){if(id==='blink')presentation.snap(t,motion.gaitView());}drawHud();}}
  const skillBar=createSkillBar();rightDock.append(skillBar.root);
  function attack(){if(!blocking()&&canUse())motion.attack();}
  function accessibleStudy(){if(blocking()||!canUse()||!encounter.view().relaxed)return;if(!studyHit())motion.resetActions();}
  function perfect(){if(!blocking()&&encounter.finishPerfect()){motion.resetActions();skills.resetTransient();victoryTime=t;}}
  function requestVictory(){if(disposed||failed||graphicsLost||document.hidden||encounter.view().phase!=='victory'||!overlay.hidden)return false;const sent=finishHandoff.request(t);drawHud();return sent;}
  function requestDefeatReview(){if(disposed||document.hidden||latest?.encounter?.defeatPending||encounter.view().phase!=='defeat')return false;const sent=defeatHandoff.request(t);drawHud();return sent;}
  const attackButton=button('Attack',null),perfectButton=button('Perfect finish',perfect),studyButton=button('Study assist',accessibleStudy);
  iconButton(attackButton,'attack','Attack');attackButton.setAttribute('aria-keyshortcuts','Space F');attackButton.classList.add('ba-primary-action');
  iconButton(perfectButton,'finish','Perfect finish');iconButton(studyButton,'study','Study assist');
  const reviewButton=button('Continue to results',requestVictory);reviewButton.className='ba-finish-retry';reviewButton.hidden=true;
  const defeatReviewButton=button('Finish & Review',requestDefeatReview);defeatReviewButton.className='ba-finish-retry';defeatReviewButton.hidden=true;
  const finishNotice=element('span','ba-ux-sr');finishNotice.setAttribute('role','status');root.append(finishNotice);
  const encounterStatus=createEncounterStatus();hud.statusSlot.append(encounterStatus.root);actions.append(perfectButton,studyButton,reviewButton,defeatReviewButton);skillBar.setPrimary(attackButton);
  function resetPlayClock(){prev=0;simulation.reset();framePacing.reset();wasActive=false;lastRenderedAt=lastPresentationAt=null;lastRenderCost=0;pendingDiscard=pendingSimulation=pendingHud=pendingGap=pendingDebt=0;presentation.snap(t,motion.gaitView());}
  function resumeMenu(){if(encounter.view().phase==='defeat'||latest?.encounter?.defeatPending){requestDefeatReview();return;}if(menuOpen){if(!settingsTransition.request())return;menuResume.disabled=true;menuOptions.inert=true;panel.setAttribute('aria-busy','true');menuStatus.textContent='Applying settings…';return;}resetPlayClock();paused=false;close();canvas.focus({preventScroll:true});}
  function applyMenuSettings(next,changed){
    const before=controlSettings.view(),after=controlDraft.view(),controlsChanged=Object.keys(after).some(k=>!Object.is(after[k],before[k]));
    if(changed.includes('difficulty'))setArenaDifficulty(next.difficulty,false);
    lastActiveDifficulty=next.lastActiveDifficulty;
    reducedMotion=next.reducedMotion;contextHints=next.contextHints;detailedHud=next.detailedHud;
    if(changed.includes('reducedMotion'))root.classList.toggle('ba-reduced-motion',reducedMotion);
    if(changed.includes('detailedHud'))root.classList.toggle('ba-detailed-hud',detailedHud);
    if(!contextHints)arenaCue.clear();if(controlsChanged)controlSettings.set(after);
    if(changed.length||controlsChanged)telemetry.reset();
    resetPlayClock();drawHud();
  }
  function prepareMenuFrame(){
    const v=encounter.view(),start=performance.now();
    scene.render({...motion.view(),...skills.view(),player,boss,t,presentationDt:0,camera:camera.view(),reducedMotion,victory:0},v);
    lastSettingsPrepareMs=Math.max(0,performance.now()-start);
  }
  function finishMenuResume(){resetPlayClock();paused=false;close();canvas.focus({preventScroll:true});}
  function processMenuFrame(now){
    try{settingsTransition.advance({ready:Boolean(scene&&!loading&&!failed&&!graphicsLost&&!document.hidden&&!latest?.encounter?.paused&&canUse()&&encounter.phase()==='arena'),apply:applyMenuSettings,prepare:prepareMenuFrame,finish:finishMenuResume});}
    catch{clearSettingsDraft();menuOpen=false;paused=false;reportGraphicsDiagnostic({code:'unknown_error',stage:'render',severity:'error',rendererKind:scene?.kind});error('Unable to prepare the selected display settings. Return to StudyVerse and reopen the encounter.');}
    if(menuOpen)prev=now;
  }
  function showMenu(){
    if(blocking())return;
    paused=true;menuOpen=true;panel.classList.add('ba-world-panel');input?.release();motion.stopMovement();resetPlayClock();
    const draft=settingsTransition.begin({reducedMotion,contextHints,detailedHud,difficulty:skills.view().difficulty,lastActiveDifficulty});controlDraft=createControlDraft(controlSettings.view());
    clearStudyPresentation(panel);const menuHeader=element('header','ba-info-header'),heading=element('h2','','Game paused'),resume=button('Resume',resumeMenu);resume.classList.add('ba-ux-primary');menuResume=resume;menuStatus=element('p','ba-ux-muted','Arena paused. Changes apply together when you resume. The optional StudyVerse timer may continue.');menuStatus.setAttribute('role','status');menuHeader.append(heading,resume);panel.replaceChildren(menuHeader,menuStatus);panel.setAttribute('aria-label','Arena settings');open();panel.scrollTop=0;
    const options=createArenaMenuSections();menuOptions=options.root;
    const gameplay=options.add('gameplay','Gameplay'),display=options.add('display','Display'),layout=options.add('controls','Controls');
    gameplay.append(renderSessionOverview(latest,encounter.view(),skills.view()));
    display.append(element('p','ba-ux-muted','Character detail is set when the arena opens. Adjust FPS, resolution, ground shadows and edge smoothing in the StudyVerse game menu.'));
    display.append(element('p','ba-ux-muted','The interface, controls, icons and text retain native screen resolution. Detailed HUD is enabled by default and can be changed independently.'));
    const timing=telemetry.view();if(timing){display.append(element('p','ba-ux-muted',`Recent active frames (${timing.frames} samples): ${timing.fps.toFixed(1)} FPS · p95 ${timing.p95.toFixed(1)} ms · worst ${timing.max.toFixed(1)} ms · ${timing.longFrames} frames ≥50 ms.`),element('p','ba-ux-muted',`Worst renderer CPU ${timing.worstCpu.toFixed(1)} ms · simulation ${timing.worstSimulation.toFixed(1)} ms · HUD ${timing.worstHud.toFixed(1)} ms · callback gap ${timing.worstCallback.toFixed(1)} ms · simulation backlog ${timing.maxDebt.toFixed(1)} ms · discarded ${timing.dropped.toFixed(1)} ms.`),element('p','ba-ux-muted',`Worst scenery visibility ${timing.worstVisibility.toFixed(1)} ms · character/effect assembly ${timing.worstAssembly.toFixed(1)} ms · engine render CPU ${timing.worstSubmission.toFixed(1)} ms.`));}
    const actionStats=telemetry.actions();if(actionStats.length){const details=element('details'),summary=element('summary','','Frame stability by action');details.append(summary,element('p','ba-ux-muted','Action groups overlap. Each row shows session samples since the last display change; intervals include browser scheduling, not just graphics. Worst values may come from different frames.'));for(const a of actionStats)details.append(element('p','ba-ux-muted',a.label+' · '+a.frames+' frames · '+a.longFrames+' long · worst '+a.worst.toFixed(1)+' ms · CPU '+a.cpu.toFixed(1)+' · assembly '+a.assembly.toFixed(1)+' · engine render CPU '+a.submission.toFixed(1)+' · simulation '+a.simulation.toFixed(1)+' · backlog '+a.debt.toFixed(1)+' ms · max '+a.draws+' draws · '+(a.uploads/1024).toFixed(1)+' KiB upload · '+a.growth+' buffer/scratch growth'));display.append(details);}
    const perf=scene?.performance();
    if(perf)display.append(element('p','ba-ux-muted',`PlayCanvas · ${perf.kind} · ${perf.width} × ${perf.height} · ${perf.draws} scene objects · ${perf.culled} culled · ${perf.submissionMs.toFixed(1)} ms engine render CPU`));
    if(perf)display.append(element('p','ba-ux-muted',`Shield visuals: ${perf.shieldShells??0} transparent shells · required shared shield.`));
    if(perf)display.append(element('p','ba-ux-muted','Character models loaded · '+perf.actorModels+' · '+Math.round(perf.actorBytes/1024)+' KiB of model and animation files.'));
    if(lastSettingsPrepareMs!==null)display.append(element('p','ba-ux-muted',`Last settings preparation: ${lastSettingsPrepareMs.toFixed(1)} ms scene preparation (excluded from active frame statistics).`));
    function toggle(name,value,change,container){const row=element('label','ba-ux-toggle'),text=element('span','',name),control=element('input');control.type='checkbox';control.checked=value;control.addEventListener('change',()=>change(control.checked));row.append(text,control);container.append(row);return control;}
    const difficultyGroup=element('section','ba-difficulty-setting'),difficultyField=element('label','ba-ux-field','Difficulty'),difficulty=element('select'),difficultyHint=element('p','ba-ux-muted');difficulty.setAttribute('aria-label','Difficulty');for(const name of Object.keys(DIFFICULTIES)){const option=element('option','',name+(name===DEFAULT_ARENA_DIFFICULTY?' (default)':''));option.value=name;difficulty.append(option);}difficulty.value=draft.difficulty;const describeDifficulty=()=>{difficultyHint.textContent=DIFFICULTY_DESCRIPTIONS[difficulty.value];};describeDifficulty();function stageDifficulty(value){if(!Object.hasOwn(DIFFICULTIES,value))return;const current=settingsTransition.view();settingsTransition.edit({difficulty:value,lastActiveDifficulty:value==='Relaxed'?current.lastActiveDifficulty:value});}difficulty.onchange=()=>{stageDifficulty(difficulty.value);relaxedControl.checked=difficulty.value==='Relaxed';describeDifficulty();};difficultyField.append(difficulty);difficultyGroup.append(difficultyField,difficultyHint);gameplay.append(difficultyGroup);
    const relaxedControl=toggle('Relaxed mode',draft.difficulty==='Relaxed',value=>{const next=value?'Relaxed':settingsTransition.view().lastActiveDifficulty;stageDifficulty(next);difficulty.value=next;describeDifficulty();},gameplay);
    toggle('Reduced motion',draft.reducedMotion,value=>settingsTransition.edit({reducedMotion:value}),display);
    toggle('Contextual hints',draft.contextHints,value=>settingsTransition.edit({contextHints:value}),display);
    toggle('Detailed HUD',draft.detailedHud,value=>settingsTransition.edit({detailedHud:value}),display);
    display.append(element('p','ba-ux-muted','Detailed HUD shows vitality values and study progress. The compact view keeps the arena clear.'));
    const footer=element('div','ba-ux-menu-footer'),exitButton=button('Exit session',exit);exitButton.classList.add('ba-exit-action');footer.append(element('span','ba-ux-muted','Exit requires StudyVerse confirmation.'),exitButton);
    const details=renderArenaDetails(skills.view());gameplay.append(details);const controls=renderControlSettings(controlDraft);controls.open=true;layout.append(controls);panel.append(options.root,footer);drawHud();resume.focus({preventScroll:true});
  }
  function showInfo(){if(blocking()||!canUse())return;paused=true;infoOpen=true;panel.classList.add('ba-world-panel');clearStudyPresentation(panel);const header=element('header','ba-info-header'),done=button('Close',resumeMenu);done.classList.add('ba-ux-primary');header.append(element('h2','','Arena information'),done);panel.replaceChildren(header,renderArenaGuide(HERO_SKILLS,skills.view(),latest));panel.setAttribute('aria-label','Arena information');open();panel.scrollTop=0;done.focus({preventScroll:true});}
  const cameraButton=button('Camera',()=>{if(cameraOpen){closeCamera(true);return;}if(blocking()||!canUse())return;cameraOpen=true;cameraButton.setAttribute('aria-expanded','true');input?.release();cameraPanel.open();drawHud();});iconButton(cameraButton,'camera','Camera configuration');cameraButton.setAttribute('aria-expanded','false');
  const pause=iconButton(button('Menu',showMenu),'menu','Game menu');pause.setAttribute('aria-keyshortcuts','P');const info=iconButton(button('Information',showInfo),'info','Arena information');info.setAttribute('aria-keyshortcuts','I');settings.append(cameraButton,pause,info);
  function menuKey(e){
    if(cameraOpen&&e.key==='Escape'){e.preventDefault();closeCamera(true);return;}
    if((infoOpen||menuOpen)&&e.key==='Escape'&&!latest?.encounter?.paused){e.preventDefault();resumeMenu();return;}
    if(e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||(e.target instanceof HTMLElement&&e.target.closest('input,select,textarea,[contenteditable=true]')))return;
    const key=String(e.key||'').toLowerCase();
    if(key==='p'&&menuOpen&&!latest?.encounter?.paused){e.preventDefault();resumeMenu();}
    else if(key==='i'&&infoOpen&&!latest?.encounter?.paused){e.preventDefault();resumeMenu();}
    else if((key==='p'||key==='i')&&!blocking()&&canUse()){e.preventDefault();key==='p'?showMenu():showInfo();}
  }
  root.classList.toggle('ba-reduced-motion',reducedMotion);lifetime.listen(root,'keydown',menuKey);
  function setDisabled(control,value){if(control.disabled!==!!value)control.disabled=!!value;}
  function setHidden(control,value){if(control.hidden!==!!value)control.hidden=!!value;}
  function drawHud(v=encounter.view(),world=null){
    const notice=announcements.view();const visible=!blocking()&&notice.visible;setHidden(announcement,!visible);if(announcement.textContent!==notice.text)announcement.textContent=notice.text;
    const mv=world??motion.view();
    const sk=world??skills.view(),blocked=blocking()||!canUse();hud.update(v,latest,sk);skillBar.update(sk,blocked);setDisabled(pause,blocked);setDisabled(info,blocked);setDisabled(cameraButton,blocked&&!cameraOpen);
    encounterStatus.update(sk,mv.guardianAction);
    const victory=v.phase==='victory',defeat=v.phase==='defeat',terminal=victory||defeat,handoff=finishHandoff.view(t),defeatState=defeatHandoff.view(t);
    const cue=defeat?'Vitality depleted · '+(defeatState.pending||!defeatState.attempted?'Opening review confirmation…':typeof ctx.requestDefeatReview==='function'?'Finish & Review to continue':'Use StudyVerse menu: Finish & Review'):victory&&!failed&&!graphicsLost&&!latest?.encounter?.paused&&overlay.hidden?(handoff.pending||!handoff.attempted?'Opening StudyVerse results…':''):!blocking()&&contextHints?arenaCue.view(t):'';setHidden(eventCue,!cue);if(eventCue.textContent!==cue)eventCue.textContent=cue;setHidden(leftDock,terminal);setHidden(skillBar.root,terminal);setHidden(settings,terminal);
    setHidden(perfectButton,terminal||!v.perfect);setHidden(studyButton,terminal||!v.relaxed);
    setHidden(reviewButton,!victory||!handoff.attempted||handoff.pending);setDisabled(reviewButton,Boolean(latest?.encounter?.paused)||!latest?.encounter?.eligible||failed||graphicsLost);
    setDisabled(perfectButton,blocked);setDisabled(studyButton,blocked);
    setHidden(defeatReviewButton,!defeat||Boolean(latest?.encounter?.defeatPending)||!defeatState.attempted||defeatState.pending||typeof ctx.requestDefeatReview!=='function');setDisabled(defeatReviewButton,Boolean(latest?.encounter?.paused));
    setHidden(actions,perfectButton.hidden&&studyButton.hidden&&reviewButton.hidden&&defeatReviewButton.hidden);setDisabled(attackButton,blocked);
    const finishText=defeat?'Vitality depleted. '+(defeatState.pending?'Waiting for StudyVerse review confirmation.':typeof ctx.requestDefeatReview==='function'?'Use Finish & Review if the confirmation did not open.':'Use Finish & Review in the StudyVerse menu.'):victory&&handoff.attempted?(handoff.pending?'Waiting for StudyVerse confirmation.':'Continue to the official StudyVerse results.'):'';if(finishNotice.textContent!==finishText)finishNotice.textContent=finishText;
    const attackLabel=mv.swing?'Attack in progress':'Attack';
    if(attackButton.getAttribute('aria-label')!==attackLabel)attackButton.setAttribute('aria-label',attackLabel);
    attackButton.classList.toggle('casting',!!mv.swing);
  }
  // One reusable, synchronous presentation snapshot per session. Menu and
  // event handlers still use independent views, including during callbacks.
  const frameWorld={};
  let previousActionMask=0;
  function loop(now,present){
    if(disposed)return;
    // The last composited arena frame is retained while settings are edited.
    // Only the staged preparation frame may draw before the menu closes.
    if(menuOpen&&!overlay.hidden){processMenuFrame(now);return;}
    const frameSeconds=prev?Math.max(0,(now-prev)/1000):0,dt=Math.min(.05,frameSeconds);prev=now;
    const active=!blocking()&&canUse();
    if(!active&&wasActive){previousActionMask=0;simulation.reset();announcement.hidden=true;motion.stopMovement();presentation.snap(t,motion.gaitView());lastRenderedAt=null;pendingDiscard=pendingSimulation=pendingHud=pendingGap=pendingDebt=0;}if(active&&!wasActive){previousActionMask=0;simulation.reset();presentation.snap(t,motion.gaitView());lastRenderedAt=lastPresentationAt=null;framePacing.reset();}const elapsed=active&&wasActive?frameSeconds:0;wasActive=active;const simStart=performance.now();
    if(active){simulation.advance(elapsed,true,dt=>{
      if(blocking()||!canUse())return false;
      presentation.begin(motion.gaitView());t+=dt;if(!started){started=true;arenaCue.show('Five unshielded hits unlock a study question',t,2.8,2);}const d=input.readMovement(dt);
      motion.step(dt,d);
      if(!blocking()){skills.tick(dt,encounter.guardianRatio(),motion.actionKind());const phase=skills.phase();if(phase!==lastAnnouncedPhase){if(lastAnnouncedPhase>0){arenaCue.show(phase===2?'Awakened Guardian':'Celestial Ascension',t,2.0,2);}lastAnnouncedPhase=phase;}announcements.update(phase,dt);}
      if(encounter.phase()==='defeat'){motion.resetActions();skills.resetTransient();input?.release();requestDefeatReview();}
      presentation.end(t,motion.gaitView());return !blocking()&&canUse();
    },()=>performance.now()-simStart<4);}else if(encounter.phase()==='defeat'&&!document.hidden&&!latest?.encounter?.paused){
      t+=dt;if(!defeatHandoff.view(t).attempted)requestDefeatReview();
    }else if(encounter.phase()==='victory'&&!document.hidden&&!latest?.encounter?.paused&&!failed&&!graphicsLost){
      t+=dt;
      if((reducedMotion||t-victoryTime>.9)&&overlay.hidden&&!finishHandoff.view(t).attempted){requestVictory();}
    }
    if(active){pendingSimulation+=performance.now()-simStart;pendingGap=Math.max(pendingGap,elapsed*1000);}
    const phase=encounter.phase(),victory=phase==='victory',live=!blocking()&&canUse();
    const renderNeeded=scene&&!failed&&!graphicsLost&&!document.hidden&&framePacing.shouldRender(now,{active:live,cameraOpen,victory,revision:scene.revision,rect:scene.clientRect})&&(!live&&!cameraOpen&&!victory||present);
    const hudState=phase+'|'+live+'|'+cameraOpen+'|'+failed+'|'+graphicsLost+'|'+Boolean(latest?.encounter?.paused),hudNeeded=!document.hidden&&(hudState!==lastHudState||(live||victory||phase==='defeat')&&now-lastHud>=1000/10-1);
    const encounterView=renderNeeded||hudNeeded?encounter.view():null;
    if(encounterView){
      motion.view(frameWorld);
      skills.view(frameWorld,hudNeeded);
    }
    if(active){pendingDiscard+=simulation.discarded()*1000;pendingDebt=Math.max(pendingDebt,Math.max(0,simulation.debt()-1/60)*1000);}
    if(renderNeeded){
      try{const interval=lastRenderedAt===null?0:(now-lastRenderedAt)/1000,start=performance.now();
        if(!live)presentation.snap(t,motion.gaitView());
        const visual=live?presentation.sample(simulation.alpha()):{player,boss,t},presentationDt=lastPresentationAt===null?0:Math.min(.1,Math.max(0,(now-lastPresentationAt)/1000));lastPresentationAt=now;
        Object.assign(frameWorld,visual);
        frameWorld.presentationDt=presentationDt;
        frameWorld.camera=camera.view();
        frameWorld.reducedMotion=reducedMotion;
        frameWorld.victory=victory?(reducedMotion?.95:Math.min(.95,(t-victoryTime)/.85)):0;
        scene.render(frameWorld,encounterView);
        lastRenderCost=Math.max(0,(performance.now()-start)/1000);
        if(live){const actionMask=frameActionMask(frameWorld);if(interval>0){telemetry.record(interval*1000,lastRenderCost*1000,pendingDiscard,pendingSimulation,pendingHud,pendingGap,pendingDebt,scene.performance(),(previousActionMask|actionMask)&~1||1);}previousActionMask=actionMask;pendingDiscard=pendingSimulation=pendingHud=pendingGap=pendingDebt=0;lastRenderedAt=now;

        }
      }
      catch(e){reportGraphicsDiagnostic({code:'unknown_error',stage:'render',severity:'error',rendererKind:scene?.kind});error('Unable to render arena. Return to StudyVerse and reopen the encounter.');}
    }
    if(hudNeeded){lastHud=now;const hudStart=performance.now();lastHudState=hudState;drawHud(encounterView,frameWorld);if(live)pendingHud+=performance.now()-hudStart;}
  }
  function keytrap(e){if(e.key!=='Tab')return;const scope=!overlay.hidden?panel:cameraOpen?cameraPanel.root:null;if(!scope)return;const nodes=Array.from(scope.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,a[href],[tabindex="0"]')).filter(n=>!n.closest('[hidden]')&&n.getClientRects().length);if(!nodes.length){e.preventDefault();return;}const first=nodes[0],last=nodes[nodes.length-1],focused=document.activeElement;if(e.shiftKey&&(focused===first||focused===scope||!scope.contains(focused))){e.preventDefault();last.focus();}else if(!e.shiftKey&&(focused===last||!scope.contains(focused))){e.preventDefault();first.focus();}}
  lifetime.listen(root,'keydown',keytrap);
  input=createControls(root,stick,thumb,canvas,{attack,skill:activate,buttons:[{button:attackButton,activate:attack},...skillBar.actionButtons.map(({id,button})=>({button,activate:()=>activate(id)}))],canPlay:()=>!blocking()&&canUse(),getSensitivity:()=>controlSettings.view().sensitivity},camera);lifetime.own(()=>input?.dispose());
  const assetAbort=new AbortController();lifetime.own(()=>assetAbort.abort());
  const unsubscribe=ctx.subscribe(stateChanged);lifetime.own(()=>unsubscribe?.());
  drawHud();
  void (async()=>{
   let stage;
   try{
    stage=await openArena(canvas,graphicsContext,assetAbort.signal);
    if(disposed){stage.dispose();return;}
    lifetime.own(()=>stage.dispose());
    const assets=await loadArenaAssets(stage,assetAbort.signal,(done,total)=>{if(!disposed){loadingMeter.max=total;loadingMeter.value=done;loadingText.textContent=done===total?'Preparing graphics…':'Preparing offline arena · '+done+'/'+total;}});
    if(disposed){assets.dispose();return;}lifetime.own(()=>assets.dispose());
    root.style.setProperty('--ba-art','url("'+assets.uiUrl+'")');root.style.setProperty('--ba-hud-art','url("'+assets.hudUrl+'")');
    const art=new Image(),hudArt=new Image();art.src=assets.uiUrl;hudArt.src=assets.hudUrl;await Promise.all([art.decode(),hudArt.decode()]);if(disposed)return;
    scene=createScene(stage,assets);
    if(disposed){scene.dispose();return;}lifetime.own(()=>scene?.dispose());
    await scene.prepare(prepareMenuFrame,assetAbort.signal);
    if(disposed)return;
    loading=false;loadingNotice.remove();root.classList.remove('ba-loading');simulation.reset();prev=0;drawHud();
    if(overlay.hidden)canvas.focus({preventScroll:true});if(!disposed)stage.clock.start(loop);
   }catch{if(disposed)return;stage?.dispose();loading=false;loadingNotice.remove();root.classList.remove('ba-loading');error('The offline arena resources could not be prepared. Re-import the complete game or return to StudyVerse.');}
  })();
  }catch(e){dispose();throw e;}
  return dispose;
}
