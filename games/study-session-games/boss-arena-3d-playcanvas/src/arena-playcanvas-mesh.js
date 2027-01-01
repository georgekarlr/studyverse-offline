import {Entity,Mat4,MeshInstance,StandardMaterial,Texture,VertexBuffer,VertexFormat,
  BUFFER_DYNAMIC,TYPE_FLOAT32,SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR} from 'playcanvas';
import {PALETTE} from './arena-art.js';
import {EFFECT_CAPACITY,sceneryName} from './arena-mesh-library.js';
import {GROUPS} from '../scenery-data.js';

function material(lit){
  const mat=new StandardMaterial();
  mat.cull=0;mat.useLighting=lit;
  mat.diffuseVertexColor=true;mat.vertexColorGamma=true;
  mat.diffuse.set(1,1,1);mat.specular.set(0,0,0);
  if(!lit){
    // PlayCanvas normally checks the base mesh for COLOR. Our effect
    // palette travels with the instance transform in the second stream.
    mat.onUpdateShader=options=>{
      options.diffuseVertexColor=true;
      options.diffuseVertexColorChannel='rgb';
      options.litOptions.vertexColors=true;
      return options;
    };
  }
  mat.update();
  return mat;
}
function attach(app,mesh,mat,name='Arena shield'){
  const node=new Entity(name,app);
  node.addComponent('render',{meshInstances:[new MeshInstance(mesh,mat,node)],castShadows:false,receiveShadows:false});
  app.root.addChild(node);return node;
}

// One native transform and one RGBA tint per copy. The base GLB buffers
// never change, even when a cast, phase change and projectiles overlap.
function effectBatch(app,mesh,mat,format,name,capacity){
  const node=attach(app,mesh,mat,'Effect '+name),instance=node.render.meshInstances[0];
  const buffer=new VertexBuffer(app.graphicsDevice,format,capacity,{usage:BUFFER_DYNAMIC});
  const data=new Float32Array(buffer.lock());
  instance.setInstancing(buffer);
  instance.visible=false;
  let count=0,first=Infinity,end=0;
  function add(matrix,color,glow){
    if(count>=capacity)throw Error('Too many simultaneous arena effects.');
    const offset=count++*20,rgb=PALETTE[color]||color,gain=1+.55*glow;
    const r=Math.fround(Math.min(1,rgb[0]*gain)),g=Math.fround(Math.min(1,rgb[1]*gain)),b=Math.fround(Math.min(1,rgb[2]*gain));
    if(data[offset+16]===r&&data[offset+17]===g&&data[offset+18]===b){
      let i=0;
      while(i<16&&data[offset+i]===matrix[i])i++;
      if(i===16)return;
    }
    data.set(matrix,offset);
    data[offset+16]=r;data[offset+17]=g;data[offset+18]=b;data[offset+19]=1;
    first=Math.min(first,count-1);end=count;
  }
  function flush(){
    instance.visible=count>0;
    instance.instancingCount=count;
    const bytes=end?(end-first)*format.size:0;
    if(bytes)buffer.unlock(first*format.size,bytes);
    first=Infinity;count=end=0;
    return bytes;
  }
  function dispose(){instance.setInstancing(null);buffer.destroy();node.destroy();}
  return {add,flush,dispose,instance};
}

export function createArenaMeshes(app,assets){
  const lit=material(true),cue=material(false);
  const environment=new Map(),visible=new Set();
  for(const {id} of GROUPS){
    const name=sceneryName(id);
    environment.set(id,attach(app,assets.environment[name],lit,name));
  }
  const format=new VertexFormat(app.graphicsDevice,
    [SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR]
      .map(semantic=>({semantic,components:4,type:TYPE_FLOAT32})));
  const batches=Object.create(null);
  for(const [name,capacity] of Object.entries(EFFECT_CAPACITY))
    batches[name]=effectBatch(app,assets.base[name],cue,format,name,capacity);
  const effects=Object.values(batches);
  function draw(name,matrix,color,glow=0){batches[name].add(matrix,color,glow);}
  function finish(){
    let draws=visible.size,uploadBytes=0;
    for(const batch of effects){
      uploadBytes+=batch.flush();
      if(batch.instance.visible)draws++;
    }
    return {draws,uploadBytes};
  }
  function setEnvironment(groups){
    visible.clear();
    for(const group of groups)visible.add(group.id);
    for(const [id,node] of environment)node.render.meshInstances[0].visible=visible.has(id);
  }
  function prepareEffects(){
    for(const batch of effects){
      batch.add(Mat4.IDENTITY.data,'ice',0);
      batch.flush();
    }
  }
  function dispose(){
    for(const batch of effects)batch.dispose();
    for(const node of environment.values())node.destroy();
    lit.destroy();cue.destroy();
  }
  return {draw,setEnvironment,prepareEffects,finish,dispose};
}

export function createShields(app,asset){
  const mesh=asset.mesh;
  const mask=new Texture(app.graphicsDevice,{width:asset.size,height:asset.size,mipmaps:true});
  const pixels=mask.lock();
  for(let i=0;i<asset.mask.length;i++){
    const k=i*4;pixels[k]=pixels[k+1]=pixels[k+2]=255;pixels[k+3]=35+asset.mask[i];
  }
  mask.unlock();
  const entries=[0,1].map(()=>{
    const mat=new StandardMaterial();
    mat.useLighting=false;mat.blendType=2;mat.depthWrite=false;
    mat.opacityMap=mask;mat.opacityMapChannel='a';mat.update();
    const node=attach(app,mesh,mat);node.render.meshInstances[0].visible=false;
    return {node,mat};
  });
  function render(shells){
    for(let i=0;i<entries.length;i++){
      const {node,mat}=entries[i],s=shells[i];
      node.render.meshInstances[0].visible=!!s;
      if(!s)continue;
      node.setLocalPosition(s.actor.x,.035,s.actor.z);
      node.setLocalScale(s.r,s.h,s.r);
      mat.diffuse.set(...s.tint);
      mat.opacity=(s.reducedMotion?1:.94+.06*Math.sin(s.t*2.2))*(.62+.38*s.flash);
      // A whole repeat keeps the UV transform active even during warmup.
      mat.opacityMapOffset.set(1+(s.reducedMotion?0:s.t*.035%1),0);
      mat.update();
    }
  }
  return {render,dispose(){for(const e of entries)e.mat.destroy();mask.destroy();}};
}
