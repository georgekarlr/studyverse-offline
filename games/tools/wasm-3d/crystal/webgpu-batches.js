import {terrainKind} from './crystal-lighting.js';
import * as sdk from 'studyverse/sdk';
import {PART_FLOATS,VERTEX_FLOATS} from './composite-format.js';
import {capacity,frustumPlanes,writeInstance} from './scene-batches.js';
import {samplePalette} from './animation-playback.js';
import {meshRadii,sphere,castsShadow,chooseMesh} from './mesh-visibility.js';

export function vertexLayouts(){
 return [
  {arrayStride:VERTEX_FLOATS*4,attributes:[
   {shaderLocation:0,format:'float32x3',offset:0},
   {shaderLocation:1,format:'float32x3',offset:12},
   {shaderLocation:2,format:'float32x3',offset:24},
   {shaderLocation:3,format:'float32',offset:36}]},
  {arrayStride:4,stepMode:'instance',attributes:[{shaderLocation:4,format:'uint32',offset:0}]}
 ];
}

export async function createBatches({device,assets,layout,staticCommands,signal,bind,main,shadow,buffer}){
 const usage=GPUBufferUsage,groups=new Map(),planes=new Float32Array(24);
 const radii=meshRadii(assets.meshes),frustum=assets.visibility;
 const ids=buffer(Uint32Array.from({length:128},(_,i)=>i),usage.VERTEX);
 let cullBytes=0,fixedLow=null,animationMs=0;
 const stats={};
 function beginStats(){
  stats.uploadBytes=stats.uploads=stats.skips=stats.culled=stats.simplified=0;
  stats.calls=stats.triangles=stats.shadowCalls=stats.shadowTriangles=0;
  stats.meshes=groups.size;animationMs=0;
 }
 function upload(g){
  const {list,data,stride,mesh}=g;
  if(list.length>g.limit)throw Error('Arena batch is full.');
  const before=mesh.animated?performance.now():0;
  for(let i=0;i<list.length;i++){
   const c=list[i],at=4+i*stride;
   writeInstance(c,data,at);
   if(c.pose)data.set(c.pose,at+12);
   else if(mesh.animated)samplePalette(mesh,c,data,at+12);
   else if(!g.initialized||i>=g.filled)data.set(mesh.palette,at+12);
  }
  if(mesh.animated)animationMs+=performance.now()-before;
  g.filled=Math.max(g.filled||0,list.length);
  const end=4+list.length*stride,prev=g.previous;
  let first=0,last=end;
  if(g.initialized){
   while(first<end&&data[first]===prev[first])first++;
   if(first===end){stats.skips++;return;}
   while(last>first&&data[last-1]===prev[last-1])last--;
  }
  stats.uploads++;stats.uploadBytes+=(last-first)*4;
  device.queue.writeBuffer(g.storage,first*4,data,first,last-first);
  prev.set(data.subarray(first,last),first);g.initialized=true;
 }
 for(const [name,mesh] of Object.entries(assets.meshes)){
  const limit=capacity(name,layout),stride=12+mesh.slots*PART_FLOATS;
  const data=new Float32Array(4+stride*limit);
  data[0]=stride/4;data[1]=terrainKind(name);
  const storage=buffer(data.byteLength,usage.STORAGE);
  groups.set(name,{mesh,limit,stride,data,storage,previous:new Float32Array(data.length),
   vertex:buffer(mesh.vertices,usage.VERTEX),index:buffer(mesh.indices,usage.INDEX),
   normal:bind(main,1,[{buffer:storage}]),depth:bind(shadow,1,[{buffer:storage}]),
   fixed:false,cast:castsShadow(name)&&data[1]!==1,list:[],visible:0,cull:null});
 }
 function updateLayout(commands){
  staticCommands=commands;fixedLow=null;
 }
 function setScenery(low){
  fixedLow=low;
  const commands=staticCommands;
  for(const g of groups.values())if(g.fixed)g.list.length=0;
  for(const c of commands){
   const name=chooseMesh(c,assets.meshes,low),g=groups.get(name);
   g.simplified=name!==c.mesh;g.fixed=true;g.list.push(c);
  }
  for(const g of groups.values())if(g.fixed){
   if(g.list.length)upload(g);g.visible=g.list.length;
   if(g.cull){
    const bounds=new Float32Array(g.list.length*4);
    for(let i=0;i<g.list.length;i++){
     const b=sphere(g.list[i],radii);
     bounds.set([b.x,b.y,b.z,b.r],i*4);
    }
    g.cull.setBounds(bounds);
   }
  }
 }
 function dispose(){for(const g of groups.values())g.cull?.dispose();}
 try{
  // Reserve compute dispatches for repeated opaque scenery. Small moving
  // groups use the existing synchronous WASM classification in one call.
  for(const [name,g] of groups)if(name.startsWith('floor')){
   g.cull=await sdk.createGpuCullingBatch?.(device,{capacity:g.limit,elementCount:g.mesh.indices.length,indexed:true,signal});
   cullBytes+=g.cull?.gpuBytes||0;
  }

 }catch(error){dispose();throw error;}
 function prepare(encoder,camera,commands,height,config,updateShadow){
  beginStats();
  if(fixedLow!==config.staticLow)setScenery(config.staticLow);
  frustum.update(camera.vp);frustumPlanes(camera.vp,planes);
  for(const g of groups.values()){
   if(g.fixed){
    if(g.visible)g.cull?.encode(encoder,planes);
    if(g.simplified)stats.simplified+=g.visible;
    continue;
   }
   g.visible=0;g.list.length=0;
  }
  const count=frustum.classify(commands,0,radii,height,config.lod);
  if(count!==commands.length)throw Error('Arena visibility limit exceeded.');
  // The first segment feeds the color pass. The tail includes offscreen casters.
  for(let pass=0;pass<(updateShadow?2:1);pass++)for(let i=0;i<count;i++){
   const flags=frustum.result(i),c=commands[i],shown=!!(flags&1);
   if(!shown&&pass===0)stats.culled++;
   if(pass===0&&!shown)continue;
   if(pass===1&&(shown||!castsShadow(c.mesh)))continue;
   const name=chooseMesh(c,assets.meshes,flags&2),g=groups.get(name);
   if(name!==c.mesh)stats.simplified++;
   g.list.push(c);if(shown)g.visible++;
  }
  for(const g of groups.values())if(!g.fixed&&g.list.length)upload(g);
 }
 function draw(pass,depthOnly){
  for(const g of groups.values()){
   const count=depthOnly?(g.cast?g.list.length:0):g.visible;
   if(!count)continue;
   if(depthOnly){stats.shadowCalls++;stats.shadowTriangles+=count*g.mesh.indices.length/3;}
   else{stats.calls++;stats.triangles+=count*g.mesh.indices.length/3;}
   pass.setBindGroup(1,depthOnly?g.depth:g.normal);
   pass.setVertexBuffer(0,g.vertex);pass.setIndexBuffer(g.index,'uint32');
   if(!depthOnly&&g.cull)g.cull.draw(pass,1);
   else{pass.setVertexBuffer(1,ids);pass.drawIndexed(g.mesh.indices.length,count);}
  }
 }
 return {prepare,draw,updateLayout,dispose,cullBytes,stats,get animationMs(){return animationMs;}};
}
