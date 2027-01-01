import {AppOptions,CameraComponentSystem,RenderComponentSystem,CameraFrame} from 'playcanvas';
import {registerPlayCanvasApp,observeViewport,registerGraphicsEffects} from 'studyverse/sdk';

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
  app.autoRender=false;
  registerPlayCanvasApp(app);
}

// CSS determines layout. The platform applies dynamic resolution once, within
// the scene's detail and pixel limits. Never resize the backing store by hand.
export function createSurface(app,camera,{maxDpr,pixels,scale=1,shadows,invalidate}){
  const device=app.graphicsDevice, canvas=device.canvas;
  canvas.style.width='100%';
  canvas.style.height='100%';
  let viewport,pass,releasePass,unregister,dimension,limit,closed=false,ratio=window.devicePixelRatio||1;
  let width=canvas.clientWidth,height=canvas.clientHeight;
  const size={width:0,height:0,cssWidth:width,cssHeight:height,revision:0};
  function changed(){
    size.revision++;
    invalidate?.();
  }
  function measure(metrics){
    const layoutChanged=width!==metrics.width||height!==metrics.height;
    width=size.cssWidth=metrics.width;
    height=size.cssHeight=metrics.height;
    size.width=metrics.backingWidth;
    size.height=metrics.backingHeight;
    if(layoutChanged||ratio!==(window.devicePixelRatio||1))Promise.resolve().then(bind);
    changed();
  }
  function bind(){
    if(closed)return;
    ratio=window.devicePixelRatio||1;
    const pixelLimit=Math.sqrt(pixels/Math.max(1,width*height));
    const next=Math.max(.5,Math.min(Math.min(ratio,maxDpr)*scale,pixelLimit));
    const cap=next>pixelLimit?Math.floor(pixelLimit*Math.max(width,height)):4096;
    if(limit===next&&dimension===cap)return;
    limit=next;
    dimension=cap;
    viewport?.dispose();
    viewport=observeViewport(app,measure,{maxDpr:limit,maxDimension:dimension});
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
    unregister?.();
    release();
    viewport?.dispose();
  }
  try{
    bind();
    unregister=registerGraphicsEffects({shadows:shadows?level=>{shadows(level);changed();}:undefined,antiAliasing});
    return {size,configure(nextScale,nextPixels=pixels){
      if(scale!==nextScale||pixels!==nextPixels){
        scale=nextScale;pixels=nextPixels;bind();
      }
      return size;
    },dispose};
  }catch(error){dispose();throw error;}
}
