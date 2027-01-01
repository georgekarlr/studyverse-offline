import {PROJECTILE_LIMIT} from '../gameplay/fireballs.js';
import {loadActors} from '../native-actors.js';
import {loadPairs} from './asset-stream.js';
import {AppBase,AnimComponentSystem,RenderHandler,LightComponentSystem,SoundManager,createGraphicsDevice,DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2} from 'playcanvas';
import {initScene,launchProfile} from '../surface.js';
import {getPerformanceProfile} from 'studyverse/sdk';
import {fail} from '../arena-errors.js';
import {createArenaCamera} from './camera.js';
import {createDisplay} from './display.js';
import {createTempleScene,stageEffects} from './temple.js';
import {createAssetPresentation} from './asset-scene.js';
import {createVisibility} from './visibility.js';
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
  const profile=launchProfile();
  const {compact}=profile;
  const device=await openDevice(compact,signal);
  const element=device.canvas;
  let app,camera,display,temple,poses,closed=false,paused=false,failed=false;
  let lastView;
  const presentation=createAssetPresentation(),visibility=createVisibility();
  function visible(mesh,x,y,z){return visibility.visible(x,y,z,assets.meshes[mesh].radius+.1);}
  const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function resetClock(){camera?.resetClock();poses?.reset();}
  function dispose(){
    if(closed)return;
    closed=true;
    signal.removeEventListener('abort',dispose);
    display?.dispose();poses?.dispose();temple?.dispose();
    if(app?.graphicsDevice)app.destroy();else device.destroy();
    element.remove();
  }
  function availability(ok){
    if(closed||failed)return;
    paused=!ok;
    if(paused)resetClock();
    onAvailability(ok,ok?'':'Restoring the arena…');
  }
  function resized({backingWidth,backingHeight}){
    // Refit the camera to the retained pose. The shared surface requests the draw.
    if(lastView&&!closed&&!failed&&!device.contextLost&&backingWidth&&backingHeight)
      camera.frame(lastView,backingWidth,backingHeight);
  }
  try{
    if(signal.aborted)fail('cancelled');
    canvas.append(element);
    app=new AppBase(element);
    initScene(app,device,{systems:[LightComponentSystem,AnimComponentSystem],handlers:[RenderHandler],soundManager:new SoundManager()});
    camera=createArenaCamera(app);
    display=createDisplay(app,camera.component,{
      ...profile,availability,onResize:resized,
      onRestore(){if(lastView&&!failed)submit(lastView);},
      onSlowRestore(){
        if(!closed&&!failed)onAvailability(false,'Still restoring graphics. The duel is paused.',true);
      }
    });
    poses=createPoseScheduler(assets.meshes,PROJECTILE_LIMIT);
    const actors=await loadActors(app,signal,[['knight',2.6],['warden',3]],loadPairs,false);
    temple=createTempleScene(app,assets,actors,layout,false,compact);
    app.start();
    signal.addEventListener('abort',dispose,{once:true});
  }catch(error){dispose();throw error;}

  async function prepare(view){
    draw(view,null,true);
    if(failed||closed)return;
    await display.prepare(signal,()=>draw(view));
  }
  function draw(view,mark,warm=false){
    if(closed||failed)return;
    lastView=view;
    if(!paused)submit(view,mark,warm);
  }
  function submit(view,mark,warm=false){
    try{
      camera.frame(view,device.width,device.height);
      const cull=compact&&!warm&&!display.shadows;
      if(cull)visibility.update(camera.component,device.width,device.height);
      const commands=presentation.frame(view,reduced,getPerformanceProfile().particleScale??1,cull?visible:null);
      mark?.('effects');
      if(warm)stageEffects(commands,assets.meshes,reduced,PROJECTILE_LIMIT);
      poses.prepare(commands);
      temple.submit(commands,display.contacts,null,device.height,0,false);
      mark?.('animation');
      app.renderNextFrame=true;
    }catch(error){
      if(device.contextLost)return;
      if(warm)throw error;
      failed=true;onFailure(error,'render');
    }
  }
  return {app,prepare,draw,hitsWarden:camera.hitsWarden,resetClock,dispose};
}
