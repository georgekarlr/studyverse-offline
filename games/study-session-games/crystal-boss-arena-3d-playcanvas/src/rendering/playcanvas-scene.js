import {PROJECTILE_LIMIT} from '../gameplay/fireballs.js';
import {loadActors} from '../native-actors.js';
import {loadPairs} from './asset-stream.js';
import {AppBase,AnimComponentSystem,RenderHandler,LightComponentSystem,SoundManager,createGraphicsDevice,DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2} from 'playcanvas';
import {initScene,prepareGameplay} from '../surface.js';
import {getPerformanceProfile,attachContextLossHandler} from 'studyverse/sdk';
import {fail} from '../arena-errors.js';
import {createArenaCamera} from './camera.js';
import {createDisplay} from './display.js';
import {createTempleScene,stageEffects} from './temple.js';
import {createAssetPresentation} from './asset-scene.js';
import {createPoseScheduler} from './pose-scheduler.js';

// A fresh canvas per attempt lets WebGL take over after a WebGPU setup
// failure. The focusable input surface and the session stay mounted.
async function openDevice(compact,signal){
  async function request(types){
    const element=document.createElement('canvas');
    const device=await createGraphicsDevice(element,{deviceTypes:types,antialias:false,alpha:false,stencil:false});
    if(signal.aborted){device.destroy();fail('cancelled');}
    if(device.deviceType!==DEVICETYPE_WEBGL2&&device.deviceType!==DEVICETYPE_WEBGPU){
      device.destroy();fail('device');
    }
    return device;
  }
  if(!compact&&navigator.gpu){
    let timer,expired=false;
    const attempt=request([DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2]).then(device=>{
      if(expired){device.destroy();return null;}
      return device;
    });
    try{
      const timeout=new Promise(resolve=>{timer=setTimeout(()=>{expired=true;resolve(null);},5000);});
      const device=await Promise.race([attempt,timeout]);
      if(device)return device;
    }catch{ /* Try a new WebGL canvas below. */ }
    finally{clearTimeout(timer);}
  }
  if(signal.aborted)fail('cancelled');
  return request([DEVICETYPE_WEBGL2]);
}

export async function createPlayCanvasScene({assets,canvas,layout,signal,onAvailability,onFailure}){
  const {tier}=getPerformanceProfile();
  const compact=tier==='low'||(tier==='medium'&&window.matchMedia?.('(pointer: coarse)').matches);
  const device=await openDevice(compact,signal);
  const element=device.canvas;
  let app,camera,display,temple,poses,closed=false,paused=false,failed=false;
  let recoveryTimer=0,recovery,restoreFrame,prepared=false,lastView;
  const presentation=createAssetPresentation();
  const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resetClock(){camera?.resetClock();poses?.reset();}
  function dispose(){
    if(closed)return;
    closed=true;cancelRecovery();
    signal.removeEventListener('abort',dispose);
    recovery?.dispose();
    display?.dispose();poses?.dispose();temple?.dispose();
    if(app?.graphicsDevice)app.destroy();else device.destroy();
    element.remove();
  }
  function cancelRecovery(){
    clearTimeout(recoveryTimer);
    restoreFrame?.off();
    restoreFrame=null;
  }
  function lost(){
    if(closed||failed)return;
    // A second interruption can arrive between restoration and the draw.
    cancelRecovery();
    paused=true;resetClock();onAvailability(false,'Restoring the arena…');
    recoveryTimer=setTimeout(()=>{
      if(!closed&&paused&&!failed)onAvailability(false,'Still restoring graphics. The duel is paused.',true);
    },10000);
  }
  function resized({backingWidth,backingHeight}){
    if(!prepared||closed||failed||device.contextLost||document.hidden||!backingWidth||!backingHeight)return;
    // Manual resolution changes can also clear the image while the guide
    // or a question is open. Fit the same pose without starting the clock.
    camera.frame(lastView,backingWidth,backingHeight);
    if(!paused)app.renderNextFrame=true;
  }
  function redraw(){
    if(!prepared||closed||failed||document.hidden||device.contextLost)return;
    if(!paused){
      // A tab can return with no backing image while a menu or study
      // question has stopped the simulation.
      app.renderNextFrame=true;
      return;
    }
    if(restoreFrame)return;
    restoreFrame=app.once('postrender',()=>{
      restoreFrame=null;
      if(closed||failed||device.contextLost||document.hidden)return;
      clearTimeout(recoveryTimer);
      paused=false;
      onAvailability(true,'');
    });
    // Rebuild the last real pose even if loss interrupted submission.
    // Do not advance the encounter or expose the shader warmup scene.
    submit(lastView);
  }
  try{
    if(signal.aborted)fail('cancelled');
    canvas.append(element);
    app=new AppBase(element);
    initScene(app,device,{systems:[LightComponentSystem,AnimComponentSystem],handlers:[RenderHandler],soundManager:new SoundManager()});
    camera=createArenaCamera(app);
    display=createDisplay(app,camera.component,{compact,onResize:resized});
    poses=createPoseScheduler(assets.meshes);
    const actors=await loadActors(app,signal,[['knight',2.6],['warden',3]],loadPairs,false);
    temple=createTempleScene(app,assets,actors,layout);
    recovery=attachContextLossHandler(app,{onLost:lost,onResumeLoop:redraw,onResume:redraw});
    app.start();
    signal.addEventListener('abort',dispose,{once:true});
  }catch(error){dispose();throw error;}

  async function prepare(view){
    draw(view,null,true);
    if(failed||closed)return;
    await prepareGameplay(app,signal,()=>draw(view));
    if(closed||failed||signal.aborted)return;
    prepared=true;
    if(paused)redraw();
  }
  function draw(view,mark,warm=false){
    if(closed||failed)return;
    lastView=view;
    if(!paused)submit(view,mark,warm);
  }
  function submit(view,mark,warm=false){
    try{
      camera.frame(view,device.width,device.height);
      const commands=presentation.frame(view,reduced,getPerformanceProfile().particleScale??1);
      mark?.('effects');
      if(warm)stageEffects(commands,assets.meshes,reduced,PROJECTILE_LIMIT);
      poses.prepare(commands);
      temple.submit(commands,display.contacts,null,device.height,0,false);
      mark?.('animation');
      app.renderNextFrame=true;
    }catch(error){
      if(device.contextLost){lost();return;}
      if(warm)throw error;
      failed=true;cancelRecovery();onFailure(error,'render');
    }
  }
  return {app,prepare,draw,hitsWarden:camera.hitsWarden,resetClock,dispose};
}
