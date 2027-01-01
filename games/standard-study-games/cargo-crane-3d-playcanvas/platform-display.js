import {AppBase,LightComponentSystem,Entity,Color,createGraphicsDevice,DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2} from 'playcanvas';
import {createLoop,attachContextLossHandler,getPerformanceProfile,reportGraphicsDiagnostic} from 'studyverse/sdk';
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

export async function openStage(canvas,signal,availability,{zUp=false,createAudio,systems=[],handlers=[]}={}){
  const low=getPerformanceProfile().tier==='low';
  const device=await createGraphicsDevice(canvas,{
    deviceTypes:low?[DEVICETYPE_WEBGL2]:[DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2],
    antialias:false,alpha:false,stencil:false
  });
  if(signal.aborted||![DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2].includes(device.deviceType)){
    device.destroy();throw Error('Scene graphics unavailable.');
  }
  let app,surface,recovery,clock,timeout,paused=false,closed=false,override=null;
  function lost(){
    if(paused||closed)return;
    paused=true;
    availability(false,'Restoring the scene…',true);
    timeout=setTimeout(()=>{
      if(!closed&&paused)availability(false,'Graphics could not recover. Reopen the scene.',false);
    },10000);
  }
  function restored(){
    if(!paused||closed)return;
    clearTimeout(timeout);
    paused=false;
    availability(true,'Scene ready.',false);
  }
  function dispose(){
    if(closed)return;
    closed=true;
    clearTimeout(timeout);
    recovery?.dispose();
    clock?.dispose();
    surface?.dispose();
    if(app?.graphicsDevice)app.destroy();else device.destroy();
  }
  try{
    app=new AppBase(canvas);
    initScene(app,device,{systems:[LightComponentSystem,...systems],handlers,soundManager:createAudio?.()});
    const camera=new Entity('Scene camera',app);
    camera.addComponent('camera',{reverseZ:device.deviceType===DEVICETYPE_WEBGPU,clearColor:new Color(.06,.095,.15),fov:60,nearClip:.1,farClip:zUp?14000:512});
    // The Z-up scene and HTML labels share a world-to-clip matrix.
    let matrix=new Float32Array(16),background;
    if(zUp)camera.camera.calculateProjection=projection=>projection.data.set(matrix);
    app.root.addChild(camera);
    const sun=new Entity('Scene light',app);
    sun.addComponent('light',{type:'directional',color:new Color(1,.96,.89),intensity:1.12,
      shadowDistance:48,shadowBias:.12,normalOffsetBias:.035});
    sun.setLocalEulerAngles(zUp?55:25,0,28);
    app.root.addChild(sun);
    if(zUp)app.scene.ambientLight.set(.70,.74,.80);
    else app.scene.ambientLight.set(.57,.62,.71);
    const shadows={off:0,low:512,medium:1024,high:1536};
    let currentShadow=-1;
    surface=createSurface(app,camera.camera,{maxDpr:1.6,pixels:2100000,
      shadows(level){override=level;}});
    recovery=attachContextLossHandler(app,{onLost:lost,onRestored:restored});
    app.start();
    clock=createDisplayClock(app);
    reportGraphicsDiagnostic({code:'unknown_error',stage:'init',severity:'info',rendererKind:device.deviceType,rendererSupport:'supported'});
    function prepare(config){
      if(closed||paused)return null;
      const size=surface.configure(config.pixels);
      if(!size.width||!size.height)return null;
      if(zUp)size.shadow=override??(size.lowPower?'low':'medium');
      else{
        // Keep cheap contact cues on low power. Higher shadow settings still opt into a map.
        const contactOnly=size.lowPower&&(!override||override==='low');
        size.shadow=contactOnly?0:(shadows[override]??config.shadow);
        if(currentShadow!==size.shadow){
          currentShadow=size.shadow;
          if(currentShadow)sun.light.shadowResolution=currentShadow;
          sun.light.castShadows=currentShadow>0;
        }
        size.contacts=override!=='off';
      }
      return size;
    }
    function project(vp,color){
      matrix=vp;
      if(color!==background){
        background=color;
        camera.camera.clearColor=new Color().fromString(color);
      }
      app.renderNextFrame=true;
    }
    function render(eye,target){
      if(eye){camera.setPosition(...eye);camera.lookAt(...target);}
      app.renderNextFrame=true;
    }
    return {app,clock,size:surface.size,camera:camera.camera,cameraEntity:camera,kind:device.deviceType,prepare,render:zUp?project:render,dispose};
  }catch(error){dispose();throw error;}
}
