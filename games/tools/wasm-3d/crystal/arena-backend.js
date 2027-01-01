import {CRYSTAL_FRAGMENT,createFloorFilter,terrainKind,shadowPlan,createShadowClock,removeContactMeshes} from './crystal-lighting.js';
import * as platform from 'studyverse/sdk';
import {capacity,writeInstance} from './scene-batches.js';
import {createPoseWork} from './pose-work.js';
import {createWebGpuBackend} from './webgpu-scene.js';
import {baseAtlas} from './material-atlas.js';
import {display} from '../platform-display.js';
import {fail,checkGraphics,safeArenaMessage} from '../arena-errors.js';
import {createCrystalPresentation} from './crystal-visuals.js';
import {createTemple,createAssetPresentation} from './asset-scene.js';
import {samplePalette} from './animation-playback.js';
import {PART_FLOATS,PART_TEXELS,VERTEX_FLOATS,paletteTextureLayout} from './composite-format.js';
import {lightMatrix} from './lighting.js';
import {meshRadii,unionBounds,chooseMesh,castsShadow} from './mesh-visibility.js';
import {createGpuTimer} from './gpu-timer.js';
import {createCrystalViewport} from './viewport.js';
const {attachContextLossHandler,reportGraphicsDiagnostic}=platform;
const VS=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 origin;
layout(location=3) in vec3 size;
layout(location=4) in vec2 turn;
layout(location=5) in vec3 tint;
layout(location=6) in vec3 params;
layout(location=8) in vec3 sourceLocal;
layout(location=9) in float part;
uniform mat4 vp;
uniform highp sampler2D poses;
out vec3 world,n,local;
flat out vec3 color,material;
flat out float terrain;
vec4 row(int i){return texelFetch(poses,ivec2(int(part)*8+i,gl_InstanceID),0);}
void main(){
 vec4 p0=vec4(pos,1.),n0=vec4(normal,0.);
 vec3 p=vec3(dot(row(0),p0),dot(row(1),p0),dot(row(2),p0));
 vec3 nn=vec3(dot(row(3),n0),dot(row(4),n0),dot(row(5),n0));
 vec4 col=row(6),mat=row(7);
 mat2 r=mat2(turn.x,-turn.y,turn.y,turn.x);
 p*=size;nn/=size;p.xz=r*p.xz;nn.xz=r*nn.xz;
 terrain=params.y;world=p+origin;n=normalize(nn);local=sourceLocal;color=col.rgb*tint;material=vec3(col.a+params.x,mat.x,mat.y);
 gl_Position=vp*vec4(world,1.);
}
`;
const STRIDE=15;
async function backend(gl,assets,staticCommands,layout,signal){
 const cleanup=new Map(),groups=new Map(),radii=meshRadii(assets.meshes),timer=createGpuTimer(gl);
 const viewFrustum=assets.visibility,dynamic=new Map(),offscreen=new Map();let residentBaseBytes=0;
 let closed=false,frame=0,shadowSize=-1,shadowFrame=-Infinity,staticKey='',staticGroups=new Map(),uploadBytes=0,uploads=0,skips=0;
 function own(obj,del){if(!obj)fail('allocation');cleanup.set(obj,()=>del.call(gl,obj));return obj;}
 function release(obj){const fn=cleanup.get(obj);if(fn){fn();cleanup.delete(obj);}}
 function dispose(lost=false){if(closed)return;closed=true;timer.dispose(lost);if(!lost)for(const fn of [...cleanup.values()].reverse())try{fn();}catch{}cleanup.clear();groups.clear();staticGroups.clear();}
 try{
 if(VERTEX_FLOATS!==10||PART_FLOATS!==32||PART_TEXELS!==8||typeof paletteTextureLayout!=='function')fail('graphics_contract');
 const maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);if(!Number.isSafeInteger(maxTextureSize)||maxTextureSize<1)fail('palette_dimensions');
 // Submit both links before waiting for driver work. The synchronous
 // compatibility path still checks every link before querying uniforms.
 const shader=(kind,source)=>{
  const handle=own(gl.createShader(kind),gl.deleteShader);
  gl.shaderSource(handle,source);gl.compileShader(handle);return handle;
 };
 const vertex=shader(gl.VERTEX_SHADER,VS),links=[];
 function makeProgram(source){
  const program=own(gl.createProgram(),gl.deleteProgram);
  const fragment=shader(gl.FRAGMENT_SHADER,source);
  gl.attachShader(program,vertex);gl.attachShader(program,fragment);
  gl.linkProgram(program);links.push({program,fragment});return program;
 }
 const program=makeProgram(CRYSTAL_FRAGMENT),depthProgram=makeProgram(`#version 300 es
 precision highp float;
 void main(){}`);
 if(platform.prepareWebGLPrograms)await platform.prepareWebGLPrograms(gl,[program,depthProgram],signal);
 if(signal.aborted||gl.isContextLost())fail('cancelled');
 for(const link of links){
  if(!gl.getProgramParameter(link.program,gl.LINK_STATUS)){
   if(!gl.getShaderParameter(vertex,gl.COMPILE_STATUS)||!gl.getShaderParameter(link.fragment,gl.COMPILE_STATUS))fail('shader_compile');
   fail('shader_link');
  }
  gl.detachShader(link.program,vertex);gl.detachShader(link.program,link.fragment);release(link.fragment);
 }
 release(vertex);checkGraphics(gl,'shader');
 const vp=gl.getUniformLocation(program,'vp'),eye=gl.getUniformLocation(program,'eye'),atlas=gl.getUniformLocation(program,'atlas'),lightVP=gl.getUniformLocation(program,'lightVP'),shadowUniform=gl.getUniformLocation(program,'shadowDepth'),shadowMode=gl.getUniformLocation(program,'shadowMode'),depthVP=gl.getUniformLocation(depthProgram,'vp');
 let light=lightMatrix(layout.radius);
 const poseUniform=gl.getUniformLocation(program,'poses'),depthPose=gl.getUniformLocation(depthProgram,'poses');if(poseUniform===null||depthPose===null||gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)<1)fail('allocation');
 const depth=own(gl.createTexture(),gl.deleteTexture),framebuffer=own(gl.createFramebuffer(),gl.deleteFramebuffer);
 function resizeShadow(size){
  if(size===shadowSize)return;gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,depth);const n=Math.max(1,size);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,n,n,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);checkGraphics(gl,'shadow');if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)fail('shadow');gl.bindFramebuffer(gl.FRAMEBUFFER,null);shadowSize=size;shadowFrame=-Infinity;
 }
 resizeShadow(0);
 const material=baseAtlas(assets.material,platform.getPerformanceProfile?.().tier==='low');
 const texture=own(gl.createTexture(),gl.deleteTexture);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);const alignment=gl.getParameter(gl.UNPACK_ALIGNMENT);try{gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,material.size,material.size,4,0,gl.RED,gl.UNSIGNED_BYTE,material.pixels);checkGraphics(gl,'material');}finally{gl.pixelStorei(gl.UNPACK_ALIGNMENT,alignment);}gl.generateMipmap(gl.TEXTURE_2D_ARRAY);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);checkGraphics(gl,'material');
 function push(map,name,c){let list=map.get(name);if(!list){list=[];map.set(name,list);}list.push(c);}

 function pack(commands,dst,terrain){
  for(let i=0;i<commands.length;i++){
   const offset=i*STRIDE;
   writeInstance(commands[i],dst,offset);dst[offset+12]=terrain;
  }
 }
 function batch(vbo,ibo,m,cap){
  const dims=paletteTextureLayout(m.slots,cap,maxTextureSize);if(!dims)fail('palette_dimensions');
  const {width,height,floats}=dims;
  const vao=own(gl.createVertexArray(),gl.deleteVertexArray),instances=own(gl.createBuffer(),gl.deleteBuffer),poseTexture=own(gl.createTexture(),gl.deleteTexture);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  for(const [loc,size,offset] of [[0,3,0],[1,3,12],[8,3,24],[9,1,36]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,VERTEX_FLOATS*4,offset);}
  checkGraphics(gl,'vertex_layout');
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  gl.bufferData(gl.ARRAY_BUFFER,cap*STRIDE*4,gl.DYNAMIC_DRAW);checkGraphics(gl,'instance_setup');
  for(const [loc,size,offset] of [[2,3,0],[3,3,12],[4,2,24],[5,3,32],[6,3,44]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,STRIDE*4,offset);gl.vertexAttribDivisor(loc,1);}
  checkGraphics(gl,'instance_setup');
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,poseTexture);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,width,height);checkGraphics(gl,'palette_setup');gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  checkGraphics(gl,'palette_setup');gl.bindVertexArray(null);return {vao,instances,poseTexture,width,cap,m,data:new Float32Array(cap*STRIDE),scratch:new Float32Array(cap*STRIDE),palette:new Float32Array(floats),poseScratch:new Float32Array(floats),count:0,lastCount:-1};
 }
 // Compare only existing rows. A growing batch always uploads its new tail.
 function changedRows(before,after,rows,previous,stride,range){
  const end=Math.min(rows,Math.max(0,previous))*stride;
  let first=0;
  while(first<end&&before[first]===after[first])first++;
  if(first===rows*stride)return false;
  let last=rows*stride;
  if(rows<=previous)while(last>first&&before[last-1]===after[last-1])last--;
  range.start=Math.floor(first/stride);
  range.count=Math.ceil(last/stride)-range.start;
  return true;
 }
 const dirty={start:0,count:0};
 let animationMs=0;
 function upload(b,commands){
  b.count=commands.length;if(!b.count)return;if(b.count>b.cap)fail('allocation');
  pack(commands,b.scratch,b.terrain);
  if(changedRows(b.data,b.scratch,b.count,b.lastCount,STRIDE,dirty)){
   const offset=dirty.start*STRIDE,length=dirty.count*STRIDE;
   gl.bindBuffer(gl.ARRAY_BUFFER,b.instances);
   gl.bufferSubData(gl.ARRAY_BUFFER,offset*4,b.scratch,offset,length);
   if(b.lastCount<0)checkGraphics(gl,'instance');
   const previous=b.data;b.data=b.scratch;b.scratch=previous;
   uploadBytes+=length*4;uploads++;
  }else skips++;
  // A static palette is identical across all instances. Only fill new rows.
  const stride=b.m.slots*PART_FLOATS;
  const start=b.m.animated?0:Math.max(0,b.lastCount);
  if(b.m.animated||b.count>start){
   if(start)b.poseScratch.set(b.palette.subarray(0,start*stride));
   const before=b.m.animated?performance.now():0;
   for(let i=start;i<b.count;i++){
    if(commands[i].pose)b.poseScratch.set(commands[i].pose,i*stride);
    else samplePalette(b.m,commands[i],b.poseScratch,i*stride);
   }
   if(b.m.animated)animationMs+=performance.now()-before;
   if(changedRows(b.palette,b.poseScratch,b.count,b.lastCount,stride,dirty)){
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,b.poseTexture);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,dirty.start,b.width,dirty.count,gl.RGBA,gl.FLOAT,b.poseScratch,dirty.start*stride);
    if(b.lastCount<0)checkGraphics(gl,'palette_upload');
    const previous=b.palette;b.palette=b.poseScratch;b.poseScratch=previous;
    uploadBytes+=dirty.count*stride*4;uploads++;
   }else skips++;
  }else skips++;
  b.lastCount=b.count;
 }
 // A new session layout can switch platform radii without rebuilding the renderer.
 const scenery=new Set(staticCommands.map(c=>c.mesh));
 for(const c of staticCommands)scenery.add(chooseMesh(c,assets.meshes,true));
 const empty={count:0};
 function acquire(name){
  let g=groups.get(name);if(g)return g;
  const m=assets.meshes[name];if(!m)fail('mesh');
  const vbo=own(gl.createBuffer(),gl.deleteBuffer),ibo=own(gl.createBuffer(),gl.deleteBuffer);
  gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,m.vertices,gl.STATIC_DRAW);checkGraphics(gl,'vertex_upload');gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.indices,gl.STATIC_DRAW);checkGraphics(gl,'index_upload');
  const fixed=scenery.has(name)||name.startsWith('platform'),cap=capacity(name);
  g={vbo,ibo,cast:castsShadow(name)&&terrainKind(name)!==1,static:fixed?batch(vbo,ibo,m,cap):empty,
   dynamic:fixed?empty:batch(vbo,ibo,m,cap),
   offscreen:!fixed&&castsShadow(name)?batch(vbo,ibo,m,cap):empty,
   count:m.indices.length,bytes:m.vertices.byteLength+m.indices.byteLength,bounds:null};
  for(const b of [g.static,g.dynamic,g.offscreen])if(b!==empty)b.terrain=terrainKind(name);
  checkGraphics(gl,'mesh');groups.set(name,g);return g;
 }
 // Every required object and authored detail variant is resident before gameplay.
 for(const name of Object.keys(assets.meshes))acquire(name);
 residentBaseBytes=Math.ceil(material.pixels.byteLength*4/3);for(const g of groups.values()){residentBaseBytes+=g.bytes;for(const b of [g.static,g.dynamic,g.offscreen])if(b!==empty)residentBaseBytes+=b.data.byteLength+b.palette.byteLength;}
 const floor=createFloorFilter(viewFrustum,radii,upload);
 function prepareStatic(config){
  const key=String(config.staticLow);if(key===staticKey)return;
  floor.reset();staticKey=key;staticGroups=new Map();shadowFrame=-Infinity;
  for(const c of staticCommands)push(staticGroups,chooseMesh(c,assets.meshes,config.staticLow),c);
  for(const g of groups.values()){g.static.count=0;g.bounds=null;}
  for(const [name,list] of staticGroups){
   const g=acquire(name);
   if(!g.cast&&name.startsWith('floor'))floor.add(g.static,list);
   else{upload(g.static,list);g.bounds=unionBounds(list,radii);}
  }
 }
 gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
 checkGraphics(gl,'setup');
 function draw(camera,commands,config){
  frame++;animationMs=uploadBytes=uploads=skips=0;const start=performance.now(),gpuMs=timer.poll();timer.begin();
  let calls=0,triangles=0,shadowCalls=0,shadowTriangles=0,culled=0,simplified=0;
  try{
   resizeShadow(config.shadow);prepareStatic(config);viewFrustum.update(camera.vp);const visible=viewFrustum.visible;
   for(const list of dynamic.values())list.length=0;for(const list of offscreen.values())list.length=0;
   const updateShadow=config.shadow>0&&(frame-shadowFrame>=config.shadowEvery);
   // Batch culling and detail selection. Off-screen shadow casters still
   // participate on frames that refresh the shadow map.
   const height=gl.drawingBufferHeight;
   culled+=floor.update(camera.vp,height,config.lod);
   for(let start=0;start<commands.length;){
    const count=viewFrustum.classify(commands,start,radii,height,config.lod);
    for(let i=0;i<count;i++){
     const c=commands[start+i],flags=viewFrustum.result(i),shown=flags&1;
     if(!shown){culled++;if(!updateShadow||!castsShadow(c.mesh))continue;}
     const name=chooseMesh(c,assets.meshes,flags&2);
     if(name!==c.mesh)simplified++;
     push(shown?dynamic:offscreen,name,c);
    }
    start+=count;
   }
   for(const g of groups.values()){g.dynamic.count=0;g.offscreen.count=0;}
   for(const [name,list] of dynamic)if(list.length)upload(acquire(name).dynamic,list);
   for(const [name,list] of offscreen)if(list.length)upload(acquire(name).offscreen,list);
   function drawBatch(g,b,shadow){if(!b.count)return;gl.bindVertexArray(b.vao);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,b.poseTexture);gl.drawElementsInstanced(gl.TRIANGLES,g.count,gl.UNSIGNED_INT,0,b.count);if(shadow){shadowCalls++;shadowTriangles+=g.count/3*b.count;}else{calls++;triangles+=g.count/3*b.count;}}
   if(updateShadow){
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.viewport(0,0,config.shadow,config.shadow);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.3,2.);gl.useProgram(depthProgram);gl.uniformMatrix4fv(depthVP,false,light);gl.uniform1i(depthPose,2);
    for(const g of groups.values())if(g.cast){drawBatch(g,g.static,true);drawBatch(g,g.dynamic,true);drawBatch(g,g.offscreen,true);}gl.bindVertexArray(null);gl.disable(gl.POLYGON_OFFSET_FILL);shadowFrame=frame;config.rememberShadow(config.shadowPlayer);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);gl.clearColor(.07,.11,.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniformMatrix4fv(vp,false,camera.vp);gl.uniform1i(poseUniform,2);gl.uniform3fv(eye,camera.eye);gl.uniformMatrix4fv(lightVP,false,light);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);gl.uniform1i(atlas,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,depth);gl.uniform1i(shadowUniform,1);gl.uniform1i(shadowMode,config.shadowMode);
   for(const [name,g] of groups){
    if(g.static.count){if(visible(g.bounds))drawBatch(g,g.static,false);else culled+=g.static.count;if(name.endsWith('Low'))simplified+=g.static.count;}
    drawBatch(g,g.dynamic,false);
   }
   gl.bindVertexArray(null);
   const residentBytes=residentBaseBytes+Math.max(1,shadowSize)**2*4;
   return {animationMs,calls,triangles,shadowCalls,shadowTriangles,culled,simplified,residentBytes,uploads,uploadBytes,skips,meshes:groups.size,gpuMs,cpuMs:performance.now()-start,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,shadow:config.shadow,tier:config.name};
  }finally{timer.end();}
 }
 return {draw,dispose,updateLayout(commands,next){staticCommands=commands;light=lightMatrix(next.radius);staticKey='';shadowFrame=-Infinity;}};
 }catch(e){dispose();throw e;}
}
export async function createArenaBackend({canvas,layout,assets,signal,camera,quality,availability,labels,renderSize}){
 const presentation=createAssetPresentation(assets.meshes),poses=createPoseWork(assets.meshes);
 const crystals=createCrystalPresentation(assets.meshes);
 function onAvailability(ok,message,recovering=false){
  if(!ok)labels.hide();
  availability(ok,message,recovering);
 }
 function onFailure(error){onAvailability(false,safeArenaMessage(error,'render')+' Return to Study Standard.');}
 const viewport=createCrystalViewport(canvas);
 let staticCommands=createTemple(layout),lastReport=-Infinity;
 let gl=null,limits,engine=null,kind=null,recovery=null,closed=false,unavailable=false,generation=0;

 function resetClock(){quality.resetClock();poses.reset();camera.resetClock?.();}
 function reportReady(){
  lastReport=-Infinity;
  reportGraphicsDiagnostic({code:'unknown_error',stage:'init',severity:'info',rendererKind:kind,rendererSupport:'supported'});
 }
 function dispose(){
  if(closed)return;
  closed=true;generation++;signal.removeEventListener('abort',dispose);
  display.dispose();viewport.dispose();labels.clear();crystals.clear();poses.dispose();quality.dispose?.();recovery?.dispose();
  engine?.dispose(gl?.isContextLost());engine=null;
 }
 async function rebuild(){
  const ticket=++generation;
  const next=await backend(gl,assets,staticCommands,layout,signal);
  if(ticket!==generation||closed||signal.aborted||gl.isContextLost()){
   next.dispose(gl.isContextLost());return;
  }
  engine=next;
 }
 async function webgl2(options={}){
  if(closed||signal.aborted)fail('cancelled');
  try{gl=canvas.getContext('webgl2',{alpha:false,depth:true,antialias:false,powerPreference:options.powerPreference||'high-performance'});}catch{}
  if(!gl){
   reportGraphicsDiagnostic({code:'capability_unsupported',stage:'init',severity:'error',rendererKind:'webgl2',rendererSupport:'unsupported'});
   fail('webgl');
  }
  if(gl.isContextLost())fail('context');
  const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS),limit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  limits={width:Math.min(dims[0],limit),height:Math.min(dims[1],limit)};
  await rebuild();
  if(!engine)fail('cancelled');
  kind='webgl2';display.attach(canvas,gl,true);
  recovery=attachContextLossHandler(canvas,{
   onLost(){
    if(closed)return;
    generation++;resetClock();engine?.dispose(true);engine=null;unavailable=true;
    onAvailability(false,'3D graphics interrupted. Waiting for WebGL 2 to recover.',true);
   },
   onRebuildResources(){if(!closed&&!signal.aborted)return rebuild();},
   onRestored(){
    if(closed||signal.aborted)return;
    resetClock();lastReport=-Infinity;unavailable=false;onAvailability(true,'3D graphics restored.');
   },
   onRestoreFailed(error){if(!closed){unavailable=true;onFailure(error,'recovery');}}
  });
  return engine;
 }
 async function fallback(){
  if(closed||unavailable||kind!=='webgpu')return;
  unavailable=true;resetClock();
  onAvailability(false,'Restoring the arena with WebGL 2…',true);
  reportGraphicsDiagnostic({code:'runtime_interrupted',stage:'recovery',severity:'warn',rendererKind:'webgpu'});
  display.dispose();engine?.dispose();engine=null;
  try{
   await webgl2();
   if(closed)return;
   reportReady();unavailable=false;onAvailability(true,'3D graphics restored.');
  }catch(error){if(!closed)onFailure(error,'render');}
 }
 // Bound the entire optional path, including adapter selection. A late device
 // must never take the surface back from an already running WebGL session.
 async function tryWebGpu(){
  if(!platform.createGameRenderer||!navigator.gpu||platform.getPerformanceProfile?.().tier==='low')return false;
  const trial=new AbortController();
  let timeout,resolveStop;
  const stopped=new Promise(resolve=>{resolveStop=resolve;});
  function stop(){trial.abort();resolveStop(null);}
  signal.addEventListener('abort',stop,{once:true});
  try{
   timeout=setTimeout(stop,5000);
   const candidate=platform.createGameRenderer({
    webgl2:()=>null,
    webgpu(adapter,options){
     if(options?.powerPreference==='low-power'||adapter.isFallbackAdapter||trial.signal.aborted)return null;
     return createWebGpuBackend(adapter,{assets,canvas,staticCommands,layout,signal:trial.signal,
      compact:false,onLost:fallback});
    }
   });
   const next=await Promise.race([candidate,stopped]);
   if(!next||closed||signal.aborted||trial.signal.aborted||next.broken)return false;
   display.attach(canvas,null,true);
   kind='webgpu';limits=next.limits;engine=next;return true;
  }catch{display.dispose();return false;}
  finally{
   clearTimeout(timeout);signal.removeEventListener('abort',stop);
   if(kind!=='webgpu')stop();
  }
 }
 signal.addEventListener('abort',dispose,{once:true});
 try{
  if(signal.aborted)fail('cancelled');
  if(!await tryWebGpu()){
   const low=platform.getPerformanceProfile?.().tier==='low';
   await webgl2({powerPreference:low?'low-power':'high-performance'});
  }
  if(closed||signal.aborted)fail('cancelled');
  if(!unavailable)reportReady();
 }catch(error){dispose();throw error;}

 const cadence=createShadowClock();
 function frameQuality(){
  const base=quality.config();
  const profile=base.automatic===false?null:platform.getPerformanceProfile?.();
  return {...base,scale:base.scale*display.scale,aa:display.aa,
   lod:base.lod*(profile?.lodScale??1),
   ...shadowPlan(base,display.shadow,profile)};
 }
 function draw(view){
  if(closed||unavailable||!engine||gl?.isContextLost())return;
  try{
   if(view.layout!==layout){
    layout=view.layout;staticCommands=createTemple(layout);
    engine.updateLayout(staticCommands,layout);crystals.clear();poses.reset();
   }
   const now=performance.now(),config=frameQuality(),{width:w,height:h,dpr}=viewport.read();
   const {w:bw,h:bh}=renderSize(w,h,dpr,limits,config.scale,config.pixels);
   if(gl){if(canvas.width!==bw)canvas.width=bw;if(canvas.height!==bh)canvas.height=bh;}
   const cameraFrame=camera.frame(view,w,h);
   const visuals=crystals.frame(view,cameraFrame.reduced);
   const commands=presentation.frame(view,cameraFrame.reduced,visuals);
   if(!config.contacts)removeContactMeshes(commands);
   cadence(config,view.player);
   const poseStart=performance.now();
   poses.prepare(commands,view.elapsed);
   const renderStart=performance.now();
   const report=engine.draw(cameraFrame,commands,config,bw,bh);
   if(gl)display.finish();
   const renderEnd=performance.now();
   report.residentBytes+=display.bytes;
   report.backlogMs=view.presentation?.backlogMs??0;
   report.discardedMs=view.presentation?.discardedMs??0;
   const active=view.phase==='playing'&&!view.paused&&!document.hidden;
   quality.sample(now,active,report,display.managed);
   if(now-lastReport>=1000){
    if(gl)checkGraphics(gl,'frame');
    lastReport=now;
    const stats=quality.view().stats;
    const metrics={reportedGpuBytes:Math.max(0,report.residentBytes),canvasWidth:bw,canvasHeight:bh,
     cpuSubmissionMs:report.cpuMs,gpuElapsedMs:report.gpuMs,
     physicsMs:view.presentation?.physicsMs,effectsMs:poseStart-now,
     animationMs:renderStart-poseStart+report.animationMs,
     renderMs:Math.max(0,renderEnd-renderStart-report.animationMs)};
    if(active&&stats?.frameMs>0){
     metrics.fps=Math.min(240,1000/stats.frameMs);
     metrics.frameIntervalP50Ms=stats.p50;metrics.frameIntervalP95Ms=stats.p95;
     metrics.worstFrameIntervalMs=stats.worst;metrics.longFrameCount=stats.longFrames;
    }
    reportGraphicsDiagnostic({code:'unknown_error',stage:'render',severity:'info',rendererKind:kind,metrics});
   }
   labels.update(view,visuals,cameraFrame,w,h);
  }catch(error){
   if(kind==='webgpu'){void fallback();return;}
   if(gl?.isContextLost())return;
   unavailable=true;resetClock();engine?.dispose();engine=null;onFailure(error);
  }
 }
 return {draw,dispose};
}
