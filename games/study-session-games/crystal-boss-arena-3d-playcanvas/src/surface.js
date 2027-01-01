import {DEVICETYPE_WEBGL2,AppOptions,CameraComponentSystem,RenderComponentSystem,CameraFrame} from 'playcanvas';
import {prewarmShaders,registerPlayCanvasApp,observeViewport,registerGraphicsEffects,attachContextLossHandler,getPerformanceProfile} from 'studyverse/sdk';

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
async function prepareGameplay(app,signal,opening){
  if(signal.aborted||!app.graphicsDevice)return;
  const requested=app.renderNextFrame;
  app.renderNextFrame=false;
  await prewarmShaders(app,app.scene,{},signal);
  if(signal.aborted||!app.graphicsDevice)return;
  if(opening)opening();
  else if(requested)app.renderNextFrame=true;
  if(!signal.aborted&&app.graphicsDevice&&app.renderNextFrame)await present(app,signal);
}

// Pick the device and the 3D ceiling once. The SDK still adjusts resolution
// within that budget. A slow frame must not reload actors or change shadows.
export function launchProfile({tier}=getPerformanceProfile()){
  const lowPower=tier==='low';
  // A medium phone shares the display budget but keeps its full models.
  const compact=lowPower||(tier==='medium'&&!!window.matchMedia?.('(pointer: coarse)').matches);
  return {lowPower,compact};
}

// PlayCanvas restores the resources on the existing device. Keep the scene
// and the gameplay clock stopped until that scene actually reaches postrender.
function watchPresentation(app,availability,{onRestore,onSlowRestore}={}){
  const device=app.graphicsDevice,canvas=device.canvas;
  let closed=false,prepared=false,interrupted=false,notified=false,frame,waiting,opening,reminder;
  const visibility=canvas.style.visibility;
  function lost(){
    if(closed)return;
    frame?.off();frame=null;
    canvas.style.visibility='hidden';
    interrupted=true;
    if(prepared&&onSlowRestore&&reminder===undefined){
      // This is an optional prompt to wait or exit. Restoration stays live.
      reminder=setTimeout(onSlowRestore,10000);
    }
    if(prepared&&!notified){
      notified=true;
      availability(false,'Restoring graphics…',true);
    }
  }
  function resume(){
    if(closed||!prepared||document.hidden||device.contextLost||frame)return;
    if(interrupted){
      // A loss during precompilation can leave a staged scene. Submit the
      // real opening view before allowing a frame to become visible.
      if(opening){const draw=opening;opening=null;draw();}
      else onRestore?.();
      if(closed||device.contextLost)return;
      frame=app.once('postrender',()=>{
        frame=null;
        if(closed||device.contextLost||document.hidden)return;
        clearTimeout(reminder);reminder=undefined;
        interrupted=false;
        canvas.style.visibility=visibility;
        waiting?.();
        if(notified){notified=false;availability(true,'Scene ready.',false);}
      });
    }
    // Also repaint a paused question or guide after returning to this tab.
    app.renderNextFrame=true;
  }
  const handler=attachContextLossHandler(app,{onLost:lost,onResumeLoop:resume,onResume:resume});
  async function prepare(signal,draw){
    frame?.off();frame=null;
    prepared=false;
    await prepareGameplay(app,signal,()=>{
      if(device.contextLost){opening=draw;lost();}
      else draw();
    });
    if(closed||signal.aborted)return;
    prepared=true;
    if(interrupted)await new Promise(resolve=>{
      waiting=()=>{
        signal.removeEventListener('abort',waiting);
        waiting=null;
        resolve();
      };
      signal.addEventListener('abort',waiting,{once:true});
      resume();
    });
  }
  function resize(){
    // Explicit resolution changes can happen outside the running loop.
    if(prepared&&!interrupted&&!closed&&!document.hidden&&!device.contextLost)app.renderNextFrame=true;
  }
  function dispose(){
    closed=true;clearTimeout(reminder);frame?.off();handler.dispose();
    canvas.style.visibility=visibility;
    opening=null;waiting?.();
  }
  return {prepare,resize,dispose,get blocked(){return notified;}};
}

export function createSurface(app,camera,options){
  const {maxDpr,pixels,compact,lowPower,availability,shadows,invalidate,onResize}=options;
  const device=app.graphicsDevice,canvas=device.canvas;
  canvas.style.width='100%';
  canvas.style.height='100%';
  let viewport,pass,releasePass,unregister,closed=false;
  const presentation=watchPresentation(app,availability,options);
  const size={width:0,height:0,cssWidth:0,cssHeight:0,revision:0,lowPower,compact};
  const limits={maxDimension:4096,resizeOnDraw:true,
    maxDpr:compact?Math.min(1,maxDpr):maxDpr,maxPixels:compact?960*540:pixels};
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
    onResize?.(metrics);
    presentation.resize();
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
    presentation.dispose();
    unregister?.();
    release();
    viewport?.dispose();
  }
  try{
    viewport=observeViewport(app,measure,limits);
    unregister=registerGraphicsEffects({antiAliasing,shadows(level){
      shadows(level);
      changed();
    }});
    return {size,prepare:presentation.prepare,get blocked(){return presentation.blocked;},configure(nextPixels=pixels){
      if(!closed&&!compact&&limits.maxPixels!==nextPixels){
        limits.maxPixels=nextPixels;
        viewport.setLimits(limits);
      }
      return size;
    },dispose};
  }catch(error){dispose();throw error;}
}
