import {BoundingSphere,Entity,Frustum,Mat4,Mesh,MeshInstance} from 'playcanvas';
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

function makePage(app,source,surface){
  const {points,directions,indices}=source,n=points.length/3;
  const limit=Math.floor(65535/n);
  if(!limit)throw Error('Model exceeds the vertex budget.');
  let positions,normals,colors,uv,faces,capacity=0,dirty=false,count=0,uploaded=0,idle=0;
  let node,mesh,material;
  const slots=[];
  function grow(){
    const old=capacity;
    capacity=Math.min(limit,Math.max(1,2*old));
    function resize(Type,array,length){
      const result=new Type(capacity*length);
      if(array)result.set(array);
      return result;
    }
    positions=resize(Float32Array,positions,n*3);
    normals=resize(Float32Array,normals,n*3);
    colors=resize(Uint8Array,colors,n*4);
    uv=resize(Float32Array,uv,n*2);
    faces=resize(Uint16Array,faces,indices.length);
    for(let i=old;i<capacity;i++)for(let j=0;j<indices.length;j++){
      faces[i*indices.length+j]=indices[j]+i*n;
    }
  }
  function append(x,y,z,w,d,h,angle,spin,palette){
    const index=count++,prev=slots[index];
    let same=prev&&prev.paint.length===palette.length;
    if(same)for(let i=0;i<palette.length;i++)if(prev.paint[i]!==palette[i]){same=false;break;}
    if(prev&&prev.x===x&&prev.y===y&&prev.z===z&&prev.w===w&&prev.d===d&&prev.h===h&&
      prev.angle===angle&&prev.spin===spin&&same)return;
    dirty=true;
    if(index===capacity)grow();
    const slot=prev??(slots[index]={paint:[],swatch:new Uint32Array(5)});
    slot.x=x;slot.y=y;slot.z=z;slot.w=w;slot.d=d;slot.h=h;slot.angle=angle;slot.spin=spin;
    const swatch=slot.swatch;
    if(!same){
      slot.paint.length=palette.length;
      for(let i=0;i<palette.length;i++)slot.paint[i]=palette[i];
      for(let i=0;i<5;i++){
        const color=(palette.length>=5?palette[i]:palette[i===3?1:i===4?2:i])??palette[1]??palette[0];
        swatch[i]=parseInt(color.slice(1),16);
      }
    }
    const c=Math.cos(angle),s=Math.sin(angle),ca=Math.cos(spin),sa=Math.sin(spin);
    for(let i=0,v=index*n;i<points.length;i+=3,v++){
      const px=points[i],py=points[i+1],pz=points[i+2];
      const nx=directions[i],ny=directions[i+1],nz=directions[i+2];
      const dx=w*px,dy=ca*d*py-sa*h*(pz-.5),dz=sa*d*py+ca*h*(pz-.5)+h*.5;
      const wx=x+c*dx-s*dy,wy=y+s*dx+c*dy;
      positions[v*3]=wx;positions[v*3+1]=wy;positions[v*3+2]=z+dz;
      const a=nx/w,b=ca*ny/d-sa*nz/h,f=sa*ny/d+ca*nz/h;
      const inv=1/Math.hypot(a,b,f);
      normals[v*3]=(c*a-s*b)*inv;normals[v*3+1]=(s*a+c*b)*inv;normals[v*3+2]=f*inv;
      const ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz);
      const tint=swatch[az>=Math.max(ax,ay)?0:ax>ay?(nx>0?2:4):(ny>0?3:1)];
      colors[v*4]=tint>>16;colors[v*4+1]=tint>>8;colors[v*4+2]=tint;colors[v*4+3]=255;
      uv[v*2]=surface===2?wx*.005:surface===3?(wx+.5)*.25:px+.5;
      uv[v*2+1]=surface===2?wy*.005:surface===3?wy*.25:py+.5+(surface===0?pz:0);
    }
  }
  function flush(mat,stats){
    if(!count){
      if(node)node.enabled=false;
      return ++idle<=180;
    }
    idle=0;
    if(!mesh)mesh=new Mesh(app.graphicsDevice);
    if(dirty||uploaded!==count){
      const size=count*n;
      mesh.setPositions(positions,3,size);mesh.setNormals(normals,3,size);
      mesh.setColors32(colors,size);mesh.setUvs(0,uv,2,size);
      if(uploaded!==count)mesh.setIndices(faces,count*indices.length);
      mesh.update();uploaded=count;dirty=false;
    }
    if(!node){
      node=new Entity('Scene batch',app);
      node.addComponent('render',{meshInstances:[new MeshInstance(mesh,mat,node)],
        castShadows:false,receiveShadows:false});
      app.root.addChild(node);
    }else if(material!==mat)node.render.meshInstances[0].material=mat;
    material=mat;node.enabled=true;
    stats.groups++;stats.triangles+=count*indices.length/3;
    return true;
  }
  return {append,flush,reset(){count=0;},get full(){return count===limit;},
    dispose(){if(node)node.destroy();else mesh?.destroy();}};
}

export function createBatches(app,assets){
  const clip=clipVolume(),groups=new Map(),materials=createMaterials(app.graphicsDevice,assets);
  let config,shadow;
  function begin(matrix,settings,view){
    clip.set(matrix,view.height);config=settings;shadow=view.shadow;
    for(const group of groups.values()){
      group.page=0;
      for(const page of group.pages)page.reset();
    }
  }
  function model(x,y,z,w,d,h,palette,angle=0,name='block',layer=0,options={}){
    if(!Number.isFinite(x+y+z+w+d+h+angle)||w<=0||d<=0||h<=0)return;
    if(options.contact&&shadow==='off')return;
    const size=clip.diameter(x,y,z+h/2,Math.hypot(w,d,h)*.501);
    if(size<0)return;
    const high=!!assets.high[name]&&size>=config.lod;
    const source=high?assets.high[name]:assets.base[name];
    const surface=options.contact?-1:options.surface||(options.unlit?1:0);
    const opacity=options.contact ? (shadow==='low' ? .23 : shadow==='high' ? .45 : .38) : (options.opacity??1);
    const key=name+'/'+high+'/'+layer+'/'+surface+'/'+opacity;
    let group=groups.get(key);
    if(!group){
      group={pages:[],page:0,layer,surface,opacity};groups.set(key,group);
    }
    if(group.pages[group.page]?.full)group.page++;
    const page=group.pages[group.page]??=makePage(app,source,surface);
    page.append(x,y,z,w,d,h,angle,options.spin||0,palette);
  }
  function flush(){
    const stats={groups:0,triangles:0};
    for(const [key,group] of groups){
      const {layer,surface,opacity,pages}=group;
      const mat=materials.get(layer,surface,config.texture,opacity);
      for(let i=pages.length-1;i>=0;i--){
        if(!pages[i].flush(mat,stats)){pages[i].dispose();pages.splice(i,1);}
      }
      if(!pages.length)groups.delete(key);
    }
    return stats;
  }
  function dispose(){
    for(const group of groups.values())for(const page of group.pages)page.dispose();
    groups.clear();materials.dispose();
  }
  return {begin,model,flush,dispose};
}
