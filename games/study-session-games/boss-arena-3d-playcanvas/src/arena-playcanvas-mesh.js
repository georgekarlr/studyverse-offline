import {Entity,Mat4,Quat,Vec3,Mesh,MeshInstance,StandardMaterial,Texture} from 'playcanvas';
import {COMPOSITE_PALETTE,COMPOSITE_FLOATS,MAX_COMPOSITE_PARTS,packCompositePart} from './arena-composite-format.js';

// Compact each effect or scenery group once from its shared vertex table.
const compacted=new WeakMap();
function compact(asset,range){
  if(compacted.has(range))return compacted.get(range);
  const src=new Int16Array(asset.vertices.buffer,asset.vertices.byteOffset,asset.vertices.length/2);
  const indices=new Uint16Array(range.count),ids=new Map(),values=[];
  for(let i=0;i<range.count;i++){
    const id=asset.indices[range.offset+i];
    if(!ids.has(id)){
      ids.set(id,ids.size);
      const k=id*9;
      for(let j=0;j<6;j++)values.push(src[k+j]*(j<3?8:1)/32767);
      values.push(src[k+8]*COMPOSITE_FLOATS);
    }
    indices[i]=ids.get(id);
  }
  const data={vertices:new Float32Array(values),indices};
  compacted.set(range,data);return data;
}

function material(lit,painted=true){
  const mat=new StandardMaterial();
  mat.cull=0;mat.useLighting=lit;
  // Match the authored display-space palette used by uniform rigid tints.
  mat.diffuseVertexColor=painted;mat.vertexColorGamma=painted;
  mat.diffuse.set(1,1,1);mat.specular.set(0,0,0);mat.update();
  return mat;
}
function attach(app,mesh,mat,cast=false,receive=false){
  const node=new Entity('Arena object',app);
  node.addComponent('render',{meshInstances:[new MeshInstance(mesh,mat,node)],castShadows:cast,receiveShadows:receive});
  app.root.addChild(node);return node;
}
function stream(app,geometry,mat,{environment=false}={}){
  const mesh=new Mesh(app.graphicsDevice),v=geometry.vertices,stride=7;
  const count=v.length/stride;
  const pos=new Float32Array(count*3),normal=new Float32Array(count*3),color=new Uint8Array(count*4);
  let node=null;
  mesh.setIndices(geometry.indices);
  function update(p){
    let last=-1,ix,iy,iz,r,g,b;
    for(let i=0,j=0,k=0;i<v.length;i+=stride,j+=3,k+=4){
      const a=v[i+6];
      if(a!==last){
        last=a;
        ix=1/Math.max(1e-12,p[a]**2+p[a+1]**2+p[a+2]**2);
        iy=1/Math.max(1e-12,p[a+4]**2+p[a+5]**2+p[a+6]**2);
        iz=1/Math.max(1e-12,p[a+8]**2+p[a+9]**2+p[a+10]**2);
        const light=255*(1+.55*p[a+15]);
        r=Math.min(255,Math.max(0,p[a+12]*light));
        g=Math.min(255,Math.max(0,p[a+13]*light));
        b=Math.min(255,Math.max(0,p[a+14]*light));
      }
      const x=v[i],y=v[i+1],z=v[i+2],nx=v[i+3]*ix,ny=v[i+4]*iy,nz=v[i+5]*iz;
      pos[j]=p[a]*x+p[a+4]*y+p[a+8]*z+p[a+3];
      pos[j+1]=p[a+1]*x+p[a+5]*y+p[a+9]*z+p[a+7];
      pos[j+2]=p[a+2]*x+p[a+6]*y+p[a+10]*z+p[a+11];
      normal[j]=p[a]*nx+p[a+4]*ny+p[a+8]*nz;
      normal[j+1]=p[a+1]*nx+p[a+5]*ny+p[a+9]*nz;
      normal[j+2]=p[a+2]*nx+p[a+6]*ny+p[a+10]*nz;
      color[k]=r;color[k+1]=g;color[k+2]=b;color[k+3]=255;
    }
    mesh.setPositions(pos);mesh.setNormals(normal);mesh.setColors32(color);mesh.update();
    if(!node)node=attach(app,mesh,mat,false,environment);
    node.render.meshInstances[0].visible=true;
    return node;
  }
  return {update,hide(){if(node)node.render.meshInstances[0].visible=false;},bytes:pos.byteLength+normal.byteLength+color.byteLength};
}

export function createArenaMeshes(app,assets,detail){
  const lit=material(true),cue=material(false);
  const environment=new Map(),pools=new Map();
  const backdrop=assets.composites.environment;
  for(const chunk of backdrop.chunks)for(const group of chunk.groups){
    const range=group[detail];
    if(!range)continue;
    const batch=stream(app,compact(backdrop,range),lit,{environment:true});
    environment.set(group.id,batch.update(chunk.rows));
  }
  let active=null,uploads=0,draws=0;
  function begin(){
    uploads=draws=0;
    for(const pool of pools.values()){pool.previous=pool.used;pool.used=0;}
  }
  function acquire(kind,key){
    const tag=kind+'/'+key;
    let pool=pools.get(tag);
    if(!pool){pool={slots:[],used:0,previous:0};pools.set(tag,pool);}
    let slot=pool.slots[pool.used++];
    if(!slot){
      if(kind==='rigid'){
        const mat=material(false,false);
        const node=attach(app,assets.base[key],mat);
        slot={node,mat,mesh:{hide(){node.render.meshInstances[0].visible=false;}}};
      }else{
        const asset=assets.composites.effects,variant=asset.variants[key];
        const mesh=stream(app,compact(asset,variant),cue);
        slot={mesh,variant,data:new Float32Array(MAX_COMPOSITE_PARTS*COMPOSITE_FLOATS)};
      }
      pool.slots.push(slot);
    }
    slot.used=0;
    return slot;
  }
  function submit(slot){
    uploads+=slot.mesh.bytes;draws++;
    return slot.mesh.update(slot.data);
  }
  // Rigid effects share the native GLB mesh. Only transform and tint change.
  const matrix=new Mat4(),rotation=new Quat(),scale=new Vec3();
  function draw(name,m,color,glow=0){
    const {node,mat}=acquire('rigid',name);
    matrix.set(m);
    node.setLocalPosition(m[12],m[13],m[14]);
    node.setLocalScale(matrix.getScale(scale));
    node.setLocalRotation(rotation.setFromMat4(matrix));
    const rgb=COMPOSITE_PALETTE[color]||color,light=1+.55*glow;
    const r=Math.min(1,rgb[0]*light),g=Math.min(1,rgb[1]*light),b=Math.min(1,rgb[2]*light);
    if(mat.diffuse.r!==r||mat.diffuse.g!==g||mat.diffuse.b!==b){
      mat.diffuse.set(r,g,b);
      mat.update();
    }
    node.render.meshInstances[0].visible=true;draws++;
  }
  function record(shape,m,color,local,glow,metal,ground){
    if(!active)return false;
    const i=active.used++,v=active.variant;
    if(shape!==v.shapes[i]||local!==v.locals[i])throw Error('Invalid effect pose.');
    packCompositePart(active.data,v.slots[i],m,color,glow,metal,ground);
    return true;
  }
  function capture(kind,key,run,visible){
    if(!visible)return;
    const slot=acquire(kind,key);
    active=slot;
    try{run();}finally{active=null;}
    if(slot.used===slot.variant.shapes.length)submit(slot);
    else slot.mesh.hide();
  }
  function finish(){
    for(const {used,slots,previous} of pools.values())for(let i=used;i<previous;i++)slots[i].mesh.hide();
    for(const node of environment.values())if(node.enabled)draws++;
    return {draws,uploadBytes:uploads};
  }
  const visible=new Set();
  function setEnvironment(groups){
    visible.clear();
    for(const group of groups)visible.add(group.id);
    for(const [id,node] of environment)node.enabled=visible.has(id);
  }
  function prepareEffects(low,reduced){
    const identity=Mat4.IDENTITY.data;
    for(const key of Object.keys(assets.composites.effects.variants)){
      if(key.startsWith('cast:')&&!key.endsWith(reduced?':1':':0'))continue;
      if(low&&(key.startsWith('cast:base:')||key==='phase-transition'))continue;
      if(key==='arc-spark'||key==='recharge:'+(reduced?3:2))continue;
      const slot=acquire('effects',key);
      for(const i of slot.variant.slots)packCompositePart(slot.data,i,identity,'ice');
      submit(slot);
    }
    // Shield impacts, projectile pairs, summon health bars and movement echoes.
    for(const [name,count] of [['energyArc',4],['ball',2],['facet',4],['crystal',3],['plinth',8]]){
      for(let i=0;i<count;i++)acquire('rigid',name);
    }
  }
  return {begin,draw,record,capture,setEnvironment,prepareEffects,finish,dispose(){
    for(const pool of pools.values())for(const slot of pool.slots)slot.mat?.destroy();
    lit.destroy();cue.destroy();
  }};
}

// Retain the packaged transparent dome and its mask, with one shared mesh.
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
    const node=attach(app,mesh,mat);node.enabled=false;
    return {node,mat};
  });
  function render(shells){
    for(let i=0;i<entries.length;i++){
      const {node,mat}=entries[i],s=shells[i];
      node.enabled=!!s;
      if(!s)continue;
      node.setLocalPosition(s.actor.x,.035,s.actor.z);
      node.setLocalScale(s.r,s.h,s.r);
      mat.diffuse.set(...s.tint);
      mat.opacity=(s.reducedMotion?1:.94+.06*Math.sin(s.t*2.2))*(.62+.38*s.flash);
      mat.opacityMapOffset.set(s.reducedMotion?0:s.t*.035%1,0);
      mat.update();
    }
  }
  return {render,dispose(){for(const e of entries)e.mat.destroy();mask.destroy();}};
}
