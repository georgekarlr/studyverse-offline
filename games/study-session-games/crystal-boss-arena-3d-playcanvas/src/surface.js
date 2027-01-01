import {DEVICETYPE_WEBGL2,AppOptions,CameraComponentSystem,RenderComponentSystem,CameraFrame} from 'playcanvas';
import {prewarmShaders,registerPlayCanvasApp,observeViewport,registerGraphicsEffects} from 'studyverse/sdk';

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

// Wait for PlayCanvas to submit the opening view on its normal frame loop.
// A closing game or lost device should never leave startup waiting on a draw.
function present(app,signal){
  app.renderNextFrame=true;
  if(app.frameRequestId==null||app.graphicsDevice.contextLost)return;
  return new Promise(resolve=>{
    const rendered=app.once('postrender',finish);
    const lost=app.graphicsDevice.once('devicelost',finish);
    const destroyed=app.once('destroy',finish);
    signal.addEventListener('abort',finish,{once:true});
    function finish(){
      signal.removeEventListener('abort',finish);
      rendered.off();lost.off();destroyed.off();resolve();
    }
  });
}

// The first scene is assembled with the simulation stopped. A warmup can
// include extra effects, so never present the staging scene to the player.
export async function prepareGameplay(app,signal,opening){
  if(signal.aborted||!app.graphicsDevice)return;
  const requested=app.renderNextFrame;
  app.renderNextFrame=false;
  await prewarmShaders(app,app.scene,{},signal);
  if(signal.aborted||!app.graphicsDevice)return;
  if(opening)opening();
  else if(requested)app.renderNextFrame=true;
  if(!signal.aborted&&app.graphicsDevice&&app.renderNextFrame)await present(app,signal);
}

// Keep the same pixel ceiling throughout the duel. The SDK still adapts
// resolution to load, and applies observed resizes on a frame that will draw.
export function createSurface(app,camera,{maxDpr,maxPixels,onResize,shadows}){
  const device=app.graphicsDevice,canvas=device.canvas;
  canvas.style.width='100%';
  canvas.style.height='100%';
  let viewport,pass,releasePass,unregister;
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
  }
  function dispose(){
    unregister?.();
    release();
    viewport?.dispose();
  }
  try{
    viewport=observeViewport(app,onResize,{maxDpr,maxPixels,maxDimension:4096,resizeOnDraw:true});
    unregister=registerGraphicsEffects({antiAliasing,shadows});
    return {dispose};
  }catch(error){dispose();throw error;}
}
