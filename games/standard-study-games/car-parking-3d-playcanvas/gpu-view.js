import {openStage} from './platform-display.js';
import {createBatches} from './playcanvas-batches.js';
import {loadStudyAssets,sampleMotion} from './study-assets.js';
import {createGraphicsControl} from './graphics-quality.js';
import {reportFailure} from './startup-errors.js';

export function createGpuView(canvas,onAvailability=()=>{},capacity){
  const root=canvas.closest('main'),notice=root.querySelector('[data-startup-notice]');
  const graphics=createGraphicsControl(root),abort=new AbortController();
  let task,stage,batches,assets,ready=false,closed=false;
  let vp,color,view,started,settings,detailTask,lastColor,lastRevision=-1;
  const previous=new Float32Array(16);
  function availability(active,message){
    if(closed)return;
    ready=active;lastRevision=-1;
    root.classList.toggle('graphics-ready',active);
    root.classList.toggle('graphics-unavailable',!active);
    if(notice){notice.hidden=active;notice.textContent=message;}
    onAvailability(active,message);
  }
  function dispose(){
    if(closed)return;
    closed=true;ready=false;abort.abort();
    root.style.removeProperty('--operator-art');
    batches?.dispose();stage?.dispose();assets?.dispose?.();
    batches=stage=assets=null;
  }
  function fail(error,step){
    if(!closed){
      try{availability(false,reportFailure(error,step));}finally{dispose();}
    }
    return false;
  }
  // Resolve the launch quality before exposing the scene. Only an explicit
  // upgrade from a compact launch can need another model read later.
  async function loadDetail(){
    const high=await assets.loadHigh();
    if(!closed){assets.high=high;lastRevision=-1;}
  }
  async function initialize(){
    let step='init';
    try{
      const engine=await openStage(canvas,abort.signal,availability,{zUp:true});
      if(closed){engine.dispose();return false;}
      stage=engine;
      step='decode';
      const library=await loadStudyAssets(stage.app,abort.signal,n=>{
        if(notice)notice.textContent='Preparing offline graphics · '+n+'/3';
      });
      if(closed){library.dispose?.();return false;}
      assets=library;
      if(assets.url)root.style.setProperty('--operator-art','url("'+assets.url+'")');
      if(graphics.frame().lod<Infinity){
        detailTask=loadDetail();
        await detailTask;
        if(closed)return false;
      }
      step='init';
      batches=createBatches(stage.app,assets,capacity);
      availability(true,'Ready');
      return ready;
    }catch(error){return fail(error,step);}
  }
  function begin(matrix,background){
    if(!ready)return false;
    try{
      started=performance.now();
      const config=graphics.frame();settings=config;
      if(config.lod<Infinity&&!detailTask){
        detailTask=loadDetail().catch(error=>fail(error,'decode'));
      }
      view=stage.prepare(config);
      if(!view)return false;
      vp=matrix;color=background;
      batches.begin(matrix,config,view);
      return true;
    }catch(error){return fail(error,'render');}
  }
  function model(x,y,z,w,d,h,palette,angle,name,layer,options){
    if(ready)try{batches.model(x,y,z,w,d,h,palette,angle,name,layer,options);}catch(error){fail(error,'upload');}
  }
  function end(){
    if(!ready)return false;
    try{
      const stats=batches.flush();
      // The managed clock continues even when no visible copy has moved.
      if(stats.changed||view.revision!==lastRevision||color!==lastColor||previous.some((v,i)=>v!==Math.fround(vp[i]))){
        previous.set(vp);lastColor=color;lastRevision=view.revision;
        stage.render(vp,color);
      }
      graphics.publish(stage.kind,view,stats,started);
      return true;
    }catch(error){return fail(error,'render');}
  }
  async function warm(variants){
    if(closed||!ready)return;
    const restore=batches.stageVariants(variants);
    await stage.warm(abort.signal,()=>{
      restore();
      if(vp)stage.render(vp,color);
    });
  }
  function invalidated(){
    if(!ready||stage.size.revision!==lastRevision)return true;
    const config=graphics.frame();
    return !settings||settings.lod!==config.lod||settings.texture!==config.texture||settings.pixels!==config.pixels;
  }
  // PlayCanvas refreshes this CSS rectangle before each application update.
  return {get clientRect(){return stage?.app.graphicsDevice.clientRect;},invalidated,warm,clock:()=>stage?.clock,prepare:()=>task??=initialize(),ready:()=>ready,begin,model,end,
    motion:t=>sampleMotion(assets?.curve,t),dispose};
}

export function orthographicMatrix(cx,cy,w,h,scale){
 const ax=2*scale/w,ay=2*scale/h,depth=1/Math.max(8,w/scale+h/scale+12);
 return new Float32Array([ax,0,0,0,0,-.76*ay,-.65*depth,0,0,.65*ay,-.76*depth,0,-cx*ax,cy*.76*ay,cy*.65*depth,1]);
}
export function perspectiveMatrix(cam,right,up,forward,focal,w,h,near=30,far=12000){
 const fx=2*focal/w,fy=2*focal/h,a=(far+near)/(far-near),b=-2*far*near/(far-near);
 const dot=(v)=>v[0]*cam.x+v[1]*cam.y+v[2]*cam.z,tx=-dot(right),ty=-dot(up),tz=-dot(forward),out=[];
 for(let k=0;k<3;k++)out.push(fx*right[k],fy*up[k]+.08*forward[k],a*forward[k],forward[k]);
 out.push(fx*tx,fy*ty+.08*tz,a*tz+b,tz);return new Float32Array(out);
}
