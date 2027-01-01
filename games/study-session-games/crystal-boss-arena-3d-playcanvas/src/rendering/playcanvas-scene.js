import {loadActors} from '../native-actors.js';
import {loadPairs} from './asset-stream.js';
import {AppBase,AnimComponentSystem,RenderHandler,LightComponentSystem,SoundManager,createGraphicsDevice,DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2} from 'playcanvas';
import {initScene,prepareGameplay} from '../surface.js';
import {getPerformanceProfile,attachContextLossHandler} from 'studyverse/sdk';
import {ArenaStartupError,fail} from '../arena-errors.js';
import {createArenaCamera} from './camera.js';
import {createDisplay} from './display.js';
import {createTempleScene,stageEffects} from './temple.js';
import {createAssetPresentation} from './asset-scene.js';
import {createPoseScheduler} from './pose-scheduler.js';

// A fresh canvas per attempt lets WebGL take over after a WebGPU setup
// failure. The focusable input surface and the session stay mounted.
async function openDevice(low,signal){
  async function request(types){
    const element=document.createElement('canvas');
    const device=await createGraphicsDevice(element,{deviceTypes:types,antialias:false,alpha:false,stencil:false});
    if(signal.aborted){device.destroy();fail('cancelled');}
    if(device.deviceType!==DEVICETYPE_WEBGL2&&device.deviceType!==DEVICETYPE_WEBGPU){
      device.destroy();fail('device');
    }
    return device;
  }
  if(!low&&navigator.gpu){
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
  const device=await openDevice(getPerformanceProfile().tier==='low',signal);
  const element=device.canvas;
  let app,camera,display,temple,poses,closed=false,paused=false,failed=false;
  let recoveryTimer=0,recovery;
  const presentation=createAssetPresentation();
  const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resetClock(){camera?.resetClock();poses?.reset();}
  function dispose(){
    if(closed)return;
    closed=true;clearTimeout(recoveryTimer);
    signal.removeEventListener('abort',dispose);
    recovery?.dispose();
    display?.dispose();poses?.dispose();temple?.dispose();
    if(app?.graphicsDevice)app.destroy();else device.destroy();
    element.remove();
  }
  function lost(){
    if(paused||closed||failed)return;
    paused=true;resetClock();onAvailability(false,'Restoring the arena…');
    recoveryTimer=setTimeout(()=>{
      if(closed||!paused)return;
      failed=true;onFailure(new ArenaStartupError('context'),'render');
    },10000);
  }
  function restored(){
    if(!paused||closed||failed||device.contextLost)return;
    clearTimeout(recoveryTimer);
    paused=false;onAvailability(true,'');
  }
  try{
    if(signal.aborted)fail('cancelled');
    canvas.append(element);
    app=new AppBase(element);
    initScene(app,device,{systems:[LightComponentSystem,AnimComponentSystem],handlers:[RenderHandler],soundManager:new SoundManager()});
    camera=createArenaCamera(app);
    display=createDisplay(app,camera.component);
    poses=createPoseScheduler(assets.meshes);
    const actors=await loadActors(app,signal,[['knight',2.6],['warden',3]],loadPairs,false);
    temple=createTempleScene(app,assets,actors,layout);
    recovery=attachContextLossHandler(app,{onLost:lost,onRestored:restored});
    app.start();
    signal.addEventListener('abort',dispose,{once:true});
  }catch(error){dispose();throw error;}

  async function prepare(view){
    draw(view,null,true);
    if(failed||closed)return;
    await prepareGameplay(app,signal,()=>draw(view));
  }
  function draw(view,mark,warm=false){
    if(closed||failed||paused)return;
    try{
      camera.frame(view,device.width,device.height);
      const commands=presentation.frame(view,reduced,getPerformanceProfile().particleScale??1);
      mark?.('effects');
      if(warm)stageEffects(commands,assets.meshes,reduced);
      poses.prepare(commands);
      temple.submit(commands,display.contacts,null,device.height,0,false);
      mark?.('animation');
      app.renderNextFrame=true;
    }catch(error){
      if(device.contextLost){lost();return;}
      if(warm)throw error;
      failed=true;onFailure(error,'render');
    }
  }
  return {app,prepare,draw,hitsWarden:camera.hitsWarden,resetClock,dispose};
}
