import {DEVICETYPE_WEBGL2,AppOptions,CameraComponentSystem,RenderComponentSystem,CameraFrame} from 'playcanvas';
import {registerPlayCanvasApp,observeViewport,registerGraphicsEffects,onPerformanceProfileChange} from 'studyverse/sdk';

// Every scene supplies just the extra systems and resources it uses.
// The game submits explicit frames, including the first frame before play.
export function initScene(app,device,{systems,handlers=[],soundManager}){
  const options=new AppOptions();
  options.graphicsDevice=device;
  options.devtools=false;
  options.componentSystems=[CameraComponentSystem,RenderComponentSystem,...systems];
  options.resourceHandlers=handlers;
  options.soundManager=soundManager;
  app.init(options);
  // Catalog scenes use directional light or baked colors only. WebGPU requires
  // clustered lighting, but WebGL 2 can skip the local-light cluster pass.
  if(device.deviceType===DEVICETYPE_WEBGL2)app.scene.clusteredLightingEnabled=false;
  app.autoRender=false;
  registerPlayCanvasApp(app);
}

// CSS determines layout. The platform applies dynamic resolution once, within
// the scene's detail and pixel limits. Never resize the backing store by hand.
export function createSurface(app,camera,{maxDpr,pixels,scale=1,shadows,invalidate}){
  const device=app.graphicsDevice, canvas=device.canvas;
  canvas.style.width='100%';
  canvas.style.height='100%';
  let viewport,pass,releasePass,unregister,offProfile,shadowLevel,closed=false;
  const size={width:0,height:0,cssWidth:0,cssHeight:0,revision:0,lowPower:false};
  function changed(){
    size.revision++;
    invalidate?.();
  }
  function measure(metrics){
    size.cssWidth=metrics.width;
    size.cssHeight=metrics.height;
    size.width=metrics.backingWidth;
    size.height=metrics.backingHeight;
    changed();
  }
  // A single managed observer handles rotation, DPR and dynamic resolution.
  // Only the 3D buffer is capped. Labels and controls stay at CSS resolution.
  function limits(){
    return {scale,maxDimension:4096,
      maxDpr:size.lowPower?Math.min(1,maxDpr):maxDpr,
      maxPixels:size.lowPower?Math.min(960*540,pixels):pixels};
  }
  function profile({tier}){
    const low=tier==='low';
    if(viewport&&low===size.lowPower)return;
    size.lowPower=low;
    if(viewport)viewport.setLimits(limits());
    else viewport=observeViewport(app,measure,limits());
    shadows?.(shadowLevel,low);
    changed();
  }
  // Keep the direct back buffer path until the player requests multisampling.
  function release(){
    releasePass?.();
    releasePass=null;
    pass?.destroy();
    pass=null;
  }
  function antiAliasing(level){
    if(!level||level==='off')release();
    else if(!pass&&device.maxSamples>1){
      pass=new CameraFrame(app,camera);
      // StudyVerse selects supported sample counts and updates the pass.
      releasePass=registerGraphicsEffects({cameraFrame:pass});
    }
    changed();
  }
  function dispose(){
    if(closed)return;
    closed=true;
    offProfile?.();
    unregister?.();
    release();
    viewport?.dispose();
  }
  try{
    offProfile=onPerformanceProfileChange(profile);
    unregister=registerGraphicsEffects({antiAliasing,shadows:shadows?level=>{
      shadowLevel=level;
      shadows(level,size.lowPower);
      changed();
    }:undefined});
    return {size,configure(nextScale,nextPixels=pixels){
      if(!closed&&(scale!==nextScale||pixels!==nextPixels)){
        scale=nextScale;pixels=nextPixels;viewport.setLimits(limits());
      }
      return size;
    },dispose};
  }catch(error){dispose();throw error;}
}
