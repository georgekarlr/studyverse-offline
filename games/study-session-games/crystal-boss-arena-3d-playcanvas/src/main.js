import './styles/arena.css';
import './session/study-standard.css';
import {createFixedStep,createLoop} from 'studyverse/sdk';
import {createArenaAudio} from './audio/arena-audio.js';
import {createDuel} from './gameplay/duel.js';
import {createEncounter} from './session/encounter-state.js';
import {createStudyFlow} from './session/study-flow.js';
import {clearStudyPresentation} from './session/questions.js';
import {createControls} from './ui/controls.js';
import {createHud} from './ui/hud.js';
import {loadArenaAssets} from './rendering/asset-loader.js';
import {createPresentationClock} from './rendering/presentation-clock.js';
import {createPlayCanvasScene} from './rendering/playcanvas-scene.js';
import {reportArenaFailure,safeArenaMessage} from './arena-errors.js';

export function renderSession(ctx){
  const ui=createHud(),{root,canvas,panel,overlay}=ui;
  const lifetime=new AbortController(),signal=lifetime.signal;
  const listen=(node,type,fn)=>node.addEventListener(type,fn,{signal});
  const encounter=createEncounter(),audio=createArenaAudio(signal,()=>renderer?.app);
  const presentation=createPresentationClock();
  const duel=createDuel(encounter,cue=>audio.play(cue));
  let host=ctx.getState(),ready=false,blocked=false,disposed=false,started=false;
  let renderer=null,unsubscribe=null,input=null,clock=null,live=false;
  // Never repay a long browser stall as a burst of accelerated movement.
  const simulation=createFixedStep(dt=>{
    if(encounter.phase()==='arena')duel.step(dt,presentation.capture);
  },{fixedDt:1/60,maxSubSteps:3,maxFrameDt:.05});
  let hudTime=0,finishTimer=0,menu=false;
  ctx.container.append(root);
  const supported=()=>host?.checkMode==='after_answering'&&['completion','mastery'].includes(host.encounter?.mode);
  const enabled=()=>!disposed&&ready&&started&&!blocked&&!document.hidden&&overlay.hidden&&supported()
    &&!host.encounter.paused&&encounter.phase()==='arena';
  function sync(){
    const running=enabled();
    if(live===running)return;
    live=running;hudTime=0;simulation.reset();presentation.reset();renderer?.resetClock();
    audio.pause(!running);
    if(!running){input?.release();duel.halt();clock?.stop();}
    else clock?.start(renderer.app);
  }
  function open(){
    overlay.hidden=false;ui.hud.inert=true;canvas.inert=true;sync();
    panel.focus({preventScroll:true});
  }
  function close(){
    clearStudyPresentation(panel);panel.replaceChildren();
    menu=false;overlay.hidden=true;ui.hud.inert=false;canvas.inert=false;
    canvas.focus({preventScroll:true});sync();
  }
  function notice(title,body,options){
    menu=false;clearStudyPresentation(panel);ui.notice(title,body,options);panel.scrollTop=0;open();
  }
  function exit(){if(!disposed)ctx.requestExit(ctx.getState().revision);}
  function guide(){
    if(disposed||!ready||blocked||encounter.phase()!=='arena'||host?.encounter?.paused)return;
    const relaxed=encounter.view().relaxed;
    notice(started?'Duel paused':'The Crown Warden',
      'Land five hits to open a question. Correct answers restore vitality and boost your attacks. Complete your study goal to break the crown.',
      [[started?'Resume duel':'Enter arena',()=>{started=true;close();}],
       [relaxed?'Practice · no damage':'Challenge · take damage',()=>{encounter.setRelaxed(!relaxed);guide();}],
       [audio.view().enabled?'Sound on':'Sound off',()=>{audio.set({enabled:!audio.view().enabled});guide();}],
       ['Exit',exit]]);
    ui.guide();menu=true;
  }
  function review(){
    if(disposed||finishTimer)return;
    const s=ctx.getState(),won=encounter.phase()==='victory';
    if(s.encounter?.defeatPending||won&&!s.encounter?.eligible)return;
    const request=won?ctx.requestFinish:ctx.requestDefeatReview;
    if(typeof request!=='function')return;
    finishTimer=window.setTimeout(()=>{finishTimer=0;},1200);
    try{request.call(ctx,s.revision);}catch{clearTimeout(finishTimer);finishTimer=0;}
  }
  function terminal(){
    const won=encounter.phase()==='victory';
    notice(won?'Crown shattered':'Vitality depleted',won
      ?'The Warden has fallen. Your study goal is complete.'
      :'StudyVerse keeps your accepted answers. Open the review confirmation to finish this attempt.',
      [['Finish & Review',review]]);
    if(!won)review();
  }
  const flow=createStudyFlow({ctx,encounter,panel,getState:()=>host,open,
    close(){duel.resumeRound();close();},notice,exit});
  function receive(snapshot){
    if(disposed||!snapshot||snapshot.revision<host.revision)return;
    host=snapshot;
    if(!ready)return;
    if(!supported()){
      notice('Choose a continuous session','Select Completion or Mastery with Check After Answering.',[['Exit',exit]]);
      return;
    }
    encounter.configure(host.encounter);
    if(!host.encounter.paused){
      if(!started&&!menu){
        if(flow.restoreAnswer(host))started=true;
        else guide();
      }
      flow.onState(host);
    }
    sync();
  }
  function draw(mark){
    const view=duel.view();
    renderer.draw(presentation.frame(view,simulation.getAlpha()),mark);
    if(hudTime<=0||encounter.phase()!=='arena'){
      ui.update(view,encounter.view(),host,duel.cooldowns());hudTime=.1;
    }
  }
  function frame(dt,elapsed,mark){
    if(disposed)return;
    if(!root.isConnected){dispose();return;}
    if(!enabled()){sync();return;}
    hudTime-=dt;
    simulation.update(dt);
    mark?.('physics');
    draw(mark);
    if(blocked)return;
    if(encounter.phase()==='question'){sync();flow.question();}
    else if(encounter.phase()!=='arena')terminal();
  }
  function dispose(){
    if(disposed)return;disposed=true;
    clearTimeout(finishTimer);unsubscribe?.();flow.dispose();input?.release();
    clock?.dispose();audio.dispose();renderer?.dispose();lifetime.abort();root.remove();
  }
  listen(document,'visibilitychange',sync);
  listen(window,'blur',()=>{if(enabled())guide();});
  listen(root,'pointerdown',audio.unlock);listen(root,'keydown',audio.unlock);
  listen(ui.menu,'click',guide);
  listen(ui.finisher,'click',()=>{
    if(enabled()&&encounter.finishPerfect()){draw();if(!blocked)terminal();}
  });
  listen(panel,'keydown',event=>{
    if(event.key==='Escape'&&menu&&started){event.preventDefault();close();return;}
    if(event.key!=='Tab')return;
    const fields=Array.from(panel.querySelectorAll('button,input,select,textarea,[tabindex="0"]')).filter(el=>!el.disabled&&!el.hidden&&el.getClientRects().length);
    if(!fields.length){event.preventDefault();return;}
    const first=fields[0],last=fields[fields.length-1];
    if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  function unavailable(error,stage){
    if(disposed)return;
    ready=false;blocked=true;ui.loading.hidden=true;
    const fallback=stage==='render'||stage==='recovery'?'render':'startup';
    notice('Arena unavailable',safeArenaMessage(error,fallback),[['Exit',exit]]);
    // The platform already emits a diagnostic for failed context recovery.
    if(stage!=='recovery')reportArenaFailure(error,stage);
  }
  async function start(){
    let stage='decode';
    try{
      const assets=await loadArenaAssets(signal,(done,total)=>{
        if(!disposed)ui.loading.textContent='Preparing arena · '+done+' / '+total;
      });
      if(disposed)return;
      stage='init';
      renderer=await createPlayCanvasScene({assets,canvas,layout:duel.layout,signal,onFailure:unavailable,onAvailability(ok,message){
        if(disposed)return;
        blocked=!ok;ui.loading.hidden=ok;ui.loading.textContent=message;
        if(ok&&ready){
          draw();
          if(blocked)return;
          if(!started&&!menu)receive(ctx.getState());
          // The last simulation step may have opened a question or ended
          // combat just before presentation was interrupted.
          else if(started&&overlay.hidden&&!host.encounter?.paused){
            if(encounter.phase()==='question')flow.question();
            else if(['victory','defeat'].includes(encounter.phase()))terminal();
          }
        }
        sync();
      }});
      if(disposed){renderer.dispose();return;}
      listen(canvas,'pointerdown',e=>{
        if(!enabled()||e.button!==0||!renderer.hitsWarden(e.clientX,e.clientY))return;
        e.preventDefault();duel.strike();
      });
      const activate=key=>key==='attack'?duel.strike():duel.skill(key);
      input=createControls({joystick:ui.joystick,thumb:ui.thumb,field:canvas,
        onMove:duel.move,onQuestion:guide,onInfo:guide,onSkill:duel.skill,onAttack:duel.strike,
        onInteract:()=>duel.skill('guard'),enabled,signal,
        actions:Object.entries(ui.actions).map(([key,button])=>({button,activate:()=>activate(key)}))});
      clock=createLoop(frame,{maxDt:.05,profile:true});
      stage='render';
      ui.loading.textContent='Preparing the arena…';
      const opening=duel.view();
      await renderer.prepare(presentation.frame(opening,simulation.getAlpha()));
      if(disposed)return;
      ui.update(opening,encounter.view(),host,duel.cooldowns());
      ready=true;
      if(blocked)return;
      ui.loading.hidden=true;
      receive(ctx.getState());
    }catch(error){
      unavailable(error,stage);
    }
  }
  unsubscribe=ctx.subscribe(receive);void start();
  return dispose;
}
