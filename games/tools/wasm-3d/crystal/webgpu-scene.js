import {ARENA_SHADER,EDGE_SHADER} from './arena-shaders.js';
import {createBatches,vertexLayouts} from './webgpu-batches.js';
import {uploadAtlas} from './material-atlas.js';
import {createPassTimer} from './gpu-timer.js';
import {lightMatrix} from './lighting.js';

async function pipelines(device,format){
 const module=device.createShaderModule({code:ARENA_SHADER});
 const edge=device.createShaderModule({code:EDGE_SHADER});
 const buffers=vertexLayouts(),targets=[{format}];
 const depthStencil={format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'};
 return Promise.all([
  device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'mainVertex',buffers},
   fragment:{module,entryPoint:'shade',targets},depthStencil}),
  device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'shadowVertex',buffers},
   depthStencil:{...depthStencil,depthBias:2,depthBiasSlopeScale:1.3}}),
  device.createRenderPipelineAsync({layout:'auto',vertex:{module:edge,entryPoint:'triangle'},
   fragment:{module:edge,entryPoint:'edge',targets}})
 ]);
}

export async function createWebGpuBackend(adapter,{canvas,assets,staticCommands,layout,compact,signal,onLost}){
 const requiredFeatures=['texture-compression-bc','timestamp-query'].filter(key=>adapter.features.has(key));
 const device=await adapter.requestDevice({requiredFeatures});
 let closed=false,broken=false,ready=false,batches,context;
 let bytes=0;
 const surface=document.createElement('canvas');
 function lost(){
  if(closed||broken)return;
  broken=true;
  if(ready)onLost();
 }
 function dispose(){
  if(closed)return;
  closed=true;signal.removeEventListener('abort',dispose);
  device.removeEventListener('uncapturederror',lost);
  surface.remove();batches?.dispose();
  try{context?.unconfigure();}finally{device.destroy();}
 }
 function check(){if(closed||broken||signal.aborted)throw Error('WebGPU interrupted.');}
 function buffer(input,usage){
  const size=typeof input==='number'?input:input.byteLength;
  const handle=device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST});
  if(typeof input!=='number')device.queue.writeBuffer(handle,0,input);
  bytes+=size;
  return handle;
 }
 function bind(pipeline,group,resources){
  return device.createBindGroup({layout:pipeline.getBindGroupLayout(group),
   entries:resources.map((resource,binding)=>({resource,binding}))});
 }
 try{
  device.lost.then(lost,lost);
  device.addEventListener('uncapturederror',lost);
  signal.addEventListener('abort',dispose,{once:true});check();
  const format=navigator.gpu.getPreferredCanvasFormat();
  const [main,shadow,edge]=await pipelines(device,format);check();
  context=surface.getContext('webgpu');
  if(!context)throw Error('WebGPU unavailable.');
  context.configure({device,format,alphaMode:'opaque'});
  const timer=createPassTimer(device);
  if(timer)bytes+=32;
  const uniform=buffer(144,GPUBufferUsage.UNIFORM),frame=new Float32Array(36);
  const scene=bind(main,0,[{buffer:uniform}]),sun=bind(shadow,0,[{buffer:uniform}]);
  const detail=buffer(4,GPUBufferUsage.UNIFORM),quality=new Uint32Array(1);
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const repeat=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',
   minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'});
  const shadowFilter=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
  const atlas=uploadAtlas(device,assets.material,compact);
  batches=await createBatches({device,assets,layout,staticCommands,signal,bind,main,shadow,buffer});check();
  bytes+=atlas.bytes+batches.cullBytes;
  let lastDetail=null,shadowSize=-1,shadowFrame=-Infinity,tick=0,aa=null;
  let depth,depthView,map,mapView,materials,color,colorView,edges;
  frame.set(lightMatrix(layout.radius),16);
  function target(w,h,format,sampled){
   return device.createTexture({size:[w,h],format,
    usage:GPUTextureUsage.RENDER_ATTACHMENT|(sampled?GPUTextureUsage.TEXTURE_BINDING:0)});
  }
  function resize(width,height,config){
   if(!depth||surface.width!==width||surface.height!==height){
    surface.width=width;surface.height=height;
    depth?.destroy();color?.destroy();color=null;edges=colorView=null;
    depth=target(width,height,'depth24plus',false);
    depthView=depth.createView();
   }
   if(config.shadow!==shadowSize){
    shadowSize=config.shadow;shadowFrame=-Infinity;map?.destroy();
    const n=Math.max(1,shadowSize);
    map=target(n,n,'depth24plus',true);mapView=map.createView();
    materials=bind(main,2,[atlas.view,repeat,mapView,shadowFilter]);
   }
   if(aa!==config.aa){
    aa=config.aa;
    quality[0]=aa==='high'?1:0;device.queue.writeBuffer(detail,0,quality);
   }
   if(aa&&aa!=='off'){
    if(!color){
     color=target(width,height,format,true);colorView=color.createView();
     edges=bind(edge,0,[colorView,sampler,{buffer:detail}]);
    }
   }else if(color){color.destroy();color=colorView=edges=null;}
  }
  function depthAttachment(view){
   return {view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'};
  }
  function output(view){
   return {view,loadOp:'clear',clearValue:[.07,.11,.16,1],storeOp:'store'};
  }
  function draw(camera,commands,config,width,height){
   const start=performance.now();
   if(lastDetail!==config.staticLow){shadowFrame=-Infinity;lastDetail=config.staticLow;}
   check();resize(width,height,config);tick++;
   const updateShadow=shadowSize>0&&tick-shadowFrame>=config.shadowEvery;
   frame.set(camera.vp);frame.set(camera.eye,32);
   frame[35]=config.shadowMode;
   device.queue.writeBuffer(uniform,0,frame);
   const encoder=device.createCommandEncoder();
   batches.prepare(encoder,camera,commands,height,config,updateShadow);
   const timing=tick%12===1&&timer?.available?timer:null;
   if(updateShadow){
    const pass=encoder.beginRenderPass({timestampWrites:timing?.writes(true,false),colorAttachments:[],depthStencilAttachment:depthAttachment(mapView)});
    pass.setPipeline(shadow);pass.setBindGroup(0,sun);
    batches.draw(pass,true);pass.end();shadowFrame=tick;config.rememberShadow(config.shadowPlayer);
   }
   const view=context.getCurrentTexture().createView();
   const pass=encoder.beginRenderPass({timestampWrites:timing?.writes(!updateShadow,!edges),colorAttachments:[output(colorView||view)],depthStencilAttachment:depthAttachment(depthView)});
   pass.setPipeline(main);pass.setBindGroup(0,scene);pass.setBindGroup(2,materials);
   batches.draw(pass,false);pass.end();
   if(edges){
    const post=encoder.beginRenderPass({timestampWrites:timing?.writes(false,true),colorAttachments:[output(view)]});
    post.setPipeline(edge);post.setBindGroup(0,edges);post.draw(3);post.end();
   }
   timing?.resolve(encoder);
   device.queue.submit([encoder.finish()]);
   timing?.collect();
   return {...batches.stats,tier:config.name,shadow:shadowSize,cpuMs:performance.now()-start,animationMs:batches.animationMs,width,height,gpuMs:timer?.ms??null,residentBytes:bytes+width*height*(color?8:4)+Math.max(1,shadowSize)**2*4};
  }
  // Leave the original input/focus surface unclaimed for WebGL recovery.
  surface.className='ca-canvas';surface.style.position='absolute';surface.style.inset='0';surface.style.pointerEvents='none';
  surface.setAttribute('aria-hidden','true');canvas.after(surface);
  const limit=device.limits.maxTextureDimension2D;
  ready=true;
  return {draw,dispose,limits:{width:limit,height:limit},get broken(){return broken;},
   updateLayout(commands,next){
    batches.updateLayout(commands);frame.set(lightMatrix(next.radius),16);shadowFrame=-Infinity;
   }};
 }catch(error){dispose();throw error;}
}
