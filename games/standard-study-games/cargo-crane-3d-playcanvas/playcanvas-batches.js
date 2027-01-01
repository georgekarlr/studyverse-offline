import {BoundingSphere,Entity,Frustum,Mat4,Mesh,MeshInstance} from 'playcanvas';
import {createInstances} from './native-instances.js';
import {createSceneryLight} from './scenery-light.js';
import {createMaterials} from './playcanvas-materials.js';

// Test the source bounds before expanding visible geometry. The same custom
// Z-up projection drives the scene, the size-based LOD and the HTML labels.
function clipVolume(){
  const frustum=new Frustum(),matrix=new Mat4(),sphere=new BoundingSphere();
  let pixels;
  function set(m,height){
    matrix.set(m);
    frustum.setFromMat4(matrix);
    pixels=height*Math.hypot(m[1],m[5],m[9]);
  }
  function diameter(x,y,z,r){
    sphere.center.set(x,y,z);
    sphere.radius=r;
    if(!frustum.containsSphere(sphere))return -1;
    const vp=matrix.data;
    return pixels*r/Math.max(.001,vp[3]*x+vp[7]*y+vp[11]*z+vp[15]);
  }
  return {set,diameter};
}

// Keep just the vertex attributes needed for the multi-color scene batches.
// Read once from the PlayCanvas CPU buffers, then retire the source container.
export function extractBatches(app,library){
  const {asset,meshes}=library;
  const output=Object.create(null);
  try{
    for(const [name,mesh] of Object.entries(meshes)){
      const n=mesh.vertexBuffer.numVertices,count=mesh.primitive[0].count;
      const points=new Float32Array(n*3),directions=new Float32Array(n*3),indices=new Uint16Array(count);
      if(mesh.getPositions(points)!==n||mesh.getNormals(directions)!==n||mesh.getIndices(indices)!==count)
        throw Error('Incomplete scenery mesh.');
      for(let i=0;i<points.length;i+=3){
        const x=points[i],y=points[i+1],z=points[i+2],length=Math.hypot(directions[i],directions[i+1],directions[i+2]);
        if(!(Math.abs(x)<=.501&&Math.abs(y)<=.501&&z>=-.001&&z<=1.001&&Math.abs(length-1)<.002))
          throw Error('Invalid scenery bounds.');
      }
      for(const index of indices)if(index>=n)throw Error('Invalid scenery index.');
      output[name]={points,directions,indices};
    }
    return output;
  }finally{
    asset.unload();
    app.assets.remove(asset);
  }
}

// Co-moving pieces with the same paint and material need only one matrix.
// Preserve each piece's local UVs when packing it into the shared bounds.
export function combineParts(parts,width,depth,height){
  let size=0,length=0;
  for(const [mesh] of parts){size+=mesh.points.length;length+=mesh.indices.length;}
  const points=new Float32Array(size),directions=new Float32Array(size),uv=new Float32Array(size/3*2);
  const indices=new Uint16Array(length);
  let v=0,k=0;
  for(const [mesh,x,y,z,w,d,h] of parts){
    for(const index of mesh.indices)indices[k++]=v+index;
    directions.set(mesh.directions,v*3);
    for(let i=0;i<mesh.points.length;i+=3,v++){
      const px=mesh.points[i],py=mesh.points[i+1],pz=mesh.points[i+2];
      points[v*3]=(x+px*w)/width;
      points[v*3+1]=(y+py*d)/depth;
      points[v*3+2]=(z+pz*h)/height;
      uv[v*2]=px+.5;uv[v*2+1]=py+.5+pz;
    }
  }
  return {points,directions,indices,uv};
}

// Road surfaces have continuous world-space UVs. Bake these flat tiles together
// and keep them until the visible set changes. All movable copies use matrices.
function groundBatch(app,source,surface,mat){
  const {points,indices}=source,slots=[];
  const mesh=new Mesh(app.graphicsDevice),node=new Entity('Ground',app);
  let count=0,used=0,dirty=false,instance,capacity=0,pos,uv,colors;
  function reserve(){
    capacity=Math.max(8,count,capacity*2);
    const n=capacity*points.length/3;
    pos=new Float32Array(n*3);uv=new Float32Array(n*2);colors=new Uint8Array(n*4);
    const faces=n>65535?new Uint32Array(capacity*indices.length):new Uint16Array(capacity*indices.length);
    for(let k=0;k<capacity;k++){
      const base=k*points.length/3;
      for(let j=0;j<indices.length;j++)faces[k*indices.length+j]=base+indices[j];
    }
    // The tile topology never changes. Only refresh vertex attributes
    // when the camera reveals a different part of the road or yard.
    mesh.clear(true,false,n,faces.length);
    mesh.setIndices(faces);
  }
  function add(x,y,z,w,d,h,color){
    const old=slots[count++];
    if(old&&old.x===x&&old.y===y&&old.z===z&&old.w===w&&old.d===d&&old.h===h&&old.color===color)return;
    slots[count-1]={x,y,z,w,d,h,color};
    dirty=true;
  }
  function flush(){
    const changed=dirty||count!==used;
    if(changed&&count){
      const n=count*points.length/3;
      if(count>capacity)reserve();
      for(let k=0,v=0;k<count;k++){
        const {x,y,z,w,d,h,color}=slots[k],rgb=parseInt(color.slice(1),16);
        for(let i=0;i<points.length;i+=3,v++){
          const px=x+w*points[i],py=y+d*points[i+1];
          pos[3*v]=px;pos[3*v+1]=py;pos[3*v+2]=z+h*points[i+2];
          uv[v*2]=surface===2?px*.005:(px+.5)*.25;uv[v*2+1]=surface===2?py*.005:py*.25;
          colors[v*4]=rgb>>16;colors[v*4+1]=rgb>>8;colors[v*4+2]=rgb;colors[v*4+3]=255;
        }
      }
      mesh.setPositions(pos,3,n);mesh.setColors32(colors,n);mesh.setUvs(0,uv,2,n);mesh.update();
      mesh.primitive[0].count=count*indices.length;
      if(!instance){
        instance=new MeshInstance(mesh,mat,node);
        node.addComponent('render',{meshInstances:[instance],castShadows:false,receiveShadows:false});
        app.root.addChild(node);
      }
    }
    node.enabled=count>0;used=count;count=0;dirty=false;
    return changed;
  }
  return {add,flush,get count(){return count;},dispose(){node.destroy();}};
}

function rigidBatch(app,source,surface,mat,palette,capacity,lighting){
  const {points,directions,indices}=source,n=points.length/3;
  const colors=new Uint8Array(n*4),uv=new Float32Array(n*2);
  const paint=palette.map(color=>parseInt(color.slice(1),16));
  for(let i=0,v=0;i<points.length;i+=3,v++){
    const nx=directions[i],ny=directions[i+1],nz=directions[i+2];
    const ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz);
    const side=az>=Math.max(ax,ay)?0:ax>ay?(nx>0?2:4):(ny>0?3:1);
    const tint=paint[paint.length<5&&side>=3?side-2:side]??paint[1]??paint[0];
    colors[v*4]=tint>>16;colors[v*4+1]=tint>>8;colors[v*4+2]=tint;colors[v*4+3]=255;
    uv[v*2]=points[i]+.5;uv[v*2+1]=points[i+1]+.5+(surface===0?points[i+2]:0);
  }
  const node=new Entity('Scene copies',app),mesh=new Mesh(app.graphicsDevice);
  mesh.setPositions(points);
  if(lighting)lighting.bake(directions,colors);
  else if(surface===0)mesh.setNormals(directions);
  mesh.setColors32(colors);
  mesh.setUvs(0,source.uv||uv);mesh.setIndices(indices);mesh.update();
  const instance=new MeshInstance(mesh,mat,node),copies=createInstances(app.graphicsDevice,instance,capacity);
  node.addComponent('render',{meshInstances:[instance],castShadows:false,receiveShadows:false});
  app.root.addChild(node);
  return {add:copies.addZ,flush:copies.flush,get count(){return copies.count;},
    dispose(){copies.dispose();node.destroy();}};
}

// These props have fixed, unrotated instances. Vehicles, the explorer,
// cargo and moving mechanisms always use their original lit materials.
const plain={};
const scenery=new Set(['curb','lamp-post','lamp-head','wheel-stop','barrier','bay-marker',
  'study-detail','wall-cap','floor-inlay','portal-column','portal-lintel']);
export function createBatches(app,assets,capacity={},compact=false){
  const lighting=compact?createSceneryLight(app):null;
  const clip=clipVolume(),groups=new Map(),materials=createMaterials(app.graphicsDevice,assets,lighting);
  // A stationary camera can keep the previous GPU batches for the road,
  // maze or yard. Dynamic actors, contacts and cues are never retained.
  const cache=new WeakMap(),stats={groups:0,triangles:0,changed:false};
  let config,shadow,retain=false;
  function begin(matrix,settings,view){
    retain=false;clip.set(matrix,view.height);config=settings;shadow=view.shadow;
  }
  function model(x,y,z,w,d,h,palette,angle=0,name='block',layer=0,options=plain){
    if(!Number.isFinite(x+y+z+w+d+h+angle)||w<=0||d<=0||h<=0)return;
    if(options.contact&&shadow==='off')return;
    const size=clip.diameter(x,y,z+h/2,Math.hypot(w,d,h)*.501);
    if(size<0)return;
    const high=!!assets.high?.[name]&&size>=config.lod;
    const surface=options.contact?-1:options.surface||(options.unlit?1:0);
    const opacity=options.contact ? (shadow==='low' ? .23 : shadow==='high' ? .45 : .38) : (options.opacity??1);
    const batch=getGroup(name,palette,layer,surface,opacity,high).batch;
    if(surface===2||surface===3)batch.add(x,y,z,w,d,h,palette[0]);
    else batch.add(x,y,z,w,d,h,angle,options.spin||0);
  }
  function getGroup(name,palette,layer,surface,opacity,high){
    const previous=cache.get(palette);
    if(previous&&!previous.disposed&&previous.name===name&&previous.layer===layer&&
       previous.high===high&&previous.texture===config.texture&&previous.surface===surface&&
       previous.opacity===opacity)return previous;
    const ground=surface===2||surface===3;
    const key=name+'/'+high+'/'+layer+'/'+surface+'/'+opacity+'/'+config.texture+'/'+(ground?'':palette.join(''));
    let group=groups.get(key);
    if(!group){
      const source=high?assets.high[name]:assets.base[name];
      const baked=lighting&&surface===0&&scenery.has(name);
      const mat=materials.get(layer,surface,config.texture,opacity,!!baked);
      const batch=ground?groundBatch(app,source,surface,mat):rigidBatch(app,source,surface,mat,palette,capacity[name],baked?lighting:null);
      group={name,layer,surface,opacity,high,texture:config.texture,batch,
        fixed:scenery.has(name)||(name==='slab'&&surface!==-1),
        triangles:source.indices.length/3,lastCount:0,idle:0,visible:false,reserved:false};
      groups.set(key,group);
    }
    if(!ground)cache.set(palette,group);
    return group;
  }
  // Give the native shader scan one copy of each upcoming vehicle, gate
  // or hazard variant. Never replace a batch already in the opening view.
  function stageVariants(variants){
    const staged=[];
    // Keep the opening set too. Returning to the start after a long drive
    // should reuse its buffers just like an explicitly staged variant.
    for(const group of groups.values())if(group.visible)group.reserved=true;
    if(config)for(const [name,palette,layer,surface=0] of variants){
      function reserve(high){
        const group=getGroup(name,palette,layer,surface,1,high);
        if(group.reserved)return;
        group.reserved=true;
        if(group.visible)return;
        group.batch.add(0,0,0,1,1,1,0,0);
        group.batch.flush();
        staged.push(group.batch);
      }
      reserve(false);
      if(assets.high?.[name]&&config.lod<Infinity)reserve(true);
    }
    return ()=>{for(const batch of staged)batch.flush();};
  }
  function flush(){
    stats.groups=stats.triangles=0;stats.changed=false;
    for(const [key,group] of groups){
      const batch=group.batch;
      if(retain&&group.fixed){
        if(group.visible){stats.groups++;stats.triangles+=group.triangles*group.lastCount;}
        continue;
      }
      if(batch.count){
        group.lastCount=batch.count;
        stats.groups++;stats.triangles+=group.triangles*batch.count;group.idle=0;
        group.visible=true;
      }else{
        if(!group.reserved&&++group.idle>180){group.disposed=true;batch.dispose();groups.delete(key);continue;}
        if(!group.visible)continue;
        group.visible=false;
      }
      if(batch.flush())stats.changed=true;
    }
    return stats;
  }
  function dispose(){
    for(const {batch} of groups.values())batch.dispose();
    groups.clear();materials.dispose();
  }
  return {begin,model,visible:(x,y,z,r)=>clip.diameter(x,y,z,r)>=0,stageVariants,retainScenery(){retain=true;},flush,dispose};
}
