import {AppBase,LightComponentSystem,Entity,Color,createGraphicsDevice,DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2} from 'playcanvas';
import {createLoop,attachContextLossHandler,getPerformanceProfile,reportGraphicsDiagnostic} from 'studyverse/sdk';
import {getVisualBudget} from './arena-art.js';
import {initScene,createSurface} from './surface.js';

// The managed update supplies native delta time on every tick. Only an
// eligible presentation calls the loop callback. Consume both signals once,
// before PlayCanvas tests renderNextFrame, even at a lower display cap.
export function createDisplayClock(app){
  let callback,listener,updated=false,due=false,now=performance.now();
  const clock=createLoop(()=>{due=true;},{
    input(dt){now+=dt*1000;updated=true;}
  });
  function tick(){
    const present=due,ready=updated;
    updated=due=false;
    if(ready&&clock.isRunning())callback(now,present);
  }
  function stop(){
    listener?.off();
    listener=callback=null;
    updated=due=false;
    clock.stop();
  }
  return {app,getStats:clock.getStats,start(fn){
    callback=fn;
    if(listener)return;
    clock.start(app);
    listener=app.on('framerender',tick);
  },stop,dispose(){stop();clock.dispose();}};
}

export async function openStage(canvas,signal,availability,{systems,handlers}){
  // Select the resident rigs and maximum surface size once. Adaptive scaling
  // may reduce pixel work without changing light passes or streaming models.
  const profile=getPerformanceProfile();
  const low=profile.tier==='low',compact=low||
    (profile.tier==='medium'&&globalThis.matchMedia?.('(pointer: coarse)').matches);
  const maxDpr=compact?1:1.6;
  const dpr=Math.min(maxDpr,globalThis.devicePixelRatio||1);
  const device=await createGraphicsDevice(canvas,{
    deviceTypes:compact?[DEVICETYPE_WEBGL2]:[DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2],
    antialias:false,alpha:false,stencil:false
  });
  if(signal.aborted||![DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2].includes(device.deviceType)){
    device.destroy();throw Error('Scene graphics unavailable.');
  }
  let app,surface,recovery,clock,timeout,resumeFrame;
  let paused=false,closed=false,ready=false;
  function lost(){
    if(closed)return;
    resumeFrame?.off();
    clearTimeout(timeout);
    paused=true;
    availability(false,'Restoring the scene…',true);
    timeout=setTimeout(()=>{
      if(!closed&&paused)availability(false,'Graphics could not recover. Reopen the scene.',false);
    },10000);
  }
  function restored(){
    if(!paused||closed)return;
    // The browser may have discarded the entire back buffer. Keep the
    // recovery panel and the simulation pause until the scene draws again.
    resumeFrame=app.once('postrender',()=>{
      if(closed||device.contextLost)return;
      clearTimeout(timeout);
      paused=false;
      availability(true,'Scene ready.',false);
    });
    if(ready)app.renderNextFrame=true;
  }
  function redraw(){
    if(!closed&&ready&&!document.hidden&&!device.contextLost)app.renderNextFrame=true;
  }
  function dispose(){
    if(closed)return;
    closed=true;
    clearTimeout(timeout);
    resumeFrame?.off();
    document.removeEventListener('visibilitychange',redraw);
    recovery?.dispose();
    clock?.dispose();
    surface?.dispose();
    if(app?.graphicsDevice)app.destroy();else device.destroy();
  }
  try{
    app=new AppBase(canvas);
    initScene(app,device,{systems:[LightComponentSystem,...systems],handlers});
    const camera=new Entity('Scene camera',app);
    camera.addComponent('camera',{reverseZ:device.deviceType===DEVICETYPE_WEBGPU,clearColor:new Color(.06,.095,.15),fov:60,nearClip:.1,farClip:512});
    app.root.addChild(camera);
    const sun=new Entity('Scene light',app);
    sun.addComponent('light',{type:'directional',color:new Color(1,.96,.89),intensity:1.12,castShadows:false});
    sun.setLocalEulerAngles(25,0,28);
    app.root.addChild(sun);
    app.scene.ambientLight.set(.57,.62,.71);
    surface=createSurface(app,camera.camera,{maxDpr,maxPixels:compact?960*540:getVisualBudget().pixels});
    recovery=attachContextLossHandler(app,{onLost:lost,onRestored:restored});
    document.addEventListener('visibilitychange',redraw);
    app.start();
    clock=createDisplayClock(app);
    reportGraphicsDiagnostic({code:'unknown_error',stage:'init',severity:'info',rendererKind:device.deviceType,rendererSupport:'supported'});
    function prepare(){
      const size=surface.size;
      if(closed||(ready&&paused)||!size.width||!size.height)return null;
      return size;
    }
    function render(){app.renderNextFrame=true;}
    function opened(){
      ready=true;
      if(paused&&!device.contextLost)app.renderNextFrame=true;
    }
    return {app,clock,profile,dpr,size:surface.size,cameraEntity:camera,kind:device.deviceType,prepare,render,opened,dispose};
  }catch(error){dispose();throw error;}
}
