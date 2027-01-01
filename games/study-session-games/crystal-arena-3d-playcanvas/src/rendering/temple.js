import {createInstances} from '../native-instances.js';
import {Entity,MeshInstance,StandardMaterial,Texture} from 'playcanvas';
import {createTemple} from './asset-scene.js';
import {bakeScenery,createActorMesh} from './mesh-stream.js';

function stone(device,grain){
  // Let hardware mipmaps filter the grout instead of drawing subpixel lines.
  const texture=new Texture(device,{width:256,height:256,mipmaps:true});
  const pixels=texture.lock();
  for(let i=0;i<65536;i++){
    const seam=Math.min(Math.abs((i%256)-127.5),Math.abs((i>>8)-127.5));
    const gray=Math.round((217+grain[i]*.145)*(seam<3 ? .81 : 1));
    const k=i*4;
    pixels[k]=pixels[k+1]=pixels[k+2]=gray;pixels[k+3]=255;
  }
  texture.unlock();
  return texture;
}
function surface(texture,lit=true){
  const mat=new StandardMaterial();
  mat.cull=0; // Authored rings and crystal facets have two visible sides.
  mat.useLighting=lit;
  mat.diffuse.set(1,1,1);mat.diffuseVertexColor=true;
  // The palette stores display RGB bytes. Decode once before lighting.
  mat.vertexColorGamma=true;
  if(texture)mat.diffuseMap=texture;
  mat.specular.set(0,0,0);
  mat.update();
  return mat;
}
function place(app,name,mesh,material,casts,receives){
  const node=new Entity(name,app);
  const instance=new MeshInstance(mesh,material,node);
  node.addComponent('render',{meshInstances:[instance],castShadows:casts,receiveShadows:receives});
  app.root.addChild(node);
  return node;
}

export function createTempleScene(app,assets,layout,initialLow=false){
  const device=app.graphicsDevice,{meshes}=assets;
  const texture=stone(device,assets.material);
  const floor=surface(texture),solid=surface(null),cue=surface(null,false);
  let slab,inlays,coarse=false;
  const copies=new Map();
  function addCopy(name,item){
    // Glow marks the targeted answer. It uses a separate material group.
    const key=name+'/'+item.glow;
    let batch=copies.get(key);
    if(!batch){
      const asset=meshes[name],stream=createActorMesh(device,asset,false);
      stream.update(item);
      const node=place(app,name,stream.mesh,asset.shadow?solid:cue,asset.shadow,asset.shadow);
      batch=createInstances(device,node.render.meshInstances[0]);
      copies.set(key,batch);
    }
    batch.addY(item.x,item.y,item.z,item.sx,item.sy,item.sz,item.angle);
  }
  function rebuild(next,low=coarse){
    coarse=low;layout=next;
    slab?.destroy();inlays?.destroy();
    const scenery=createTemple(next);
    if(low)for(const item of scenery)if(meshes[item.mesh+'Low'])item.mesh+='Low';
    slab=place(app,'Temple',bakeScenery(device,meshes,scenery.slice(0,1),true),floor,false,true);
    inlays=place(app,'Inlays',bakeScenery(device,meshes,scenery.slice(1),false),solid,false,true);
  }
  rebuild(layout,initialLow);
  // Grow each pool only to its peak simultaneous count. Hidden slots retain
  // their buffers between volleys. Pose identity stays with the gameplay actor.
  const pools=new Map();
  function submit(commands,contacts,frame,height,lod,low){
    if(coarse!==low)rebuild(layout,low);
    for(const pool of pools.values())pool.used=0;
    for(const item of commands){
      let name=item.mesh;
      const lite=name+'Low';
      if(meshes[lite]){
        const eye=frame.eye;
        // Project the bounding radius using the scene's 60° vertical FOV.
        const radius=meshes[name].radius*Math.max(item.sx,item.sy,item.sz);
        const pixels=.866*height*radius/Math.max(.01,Math.hypot(eye[0]-item.x,eye[1]-item.y,eye[2]-item.z));
        if(low||pixels<lod)name=lite;
      }
      if(name==='shadow'&&!contacts)continue;
      if(item.mesh==='shadow'||item.mesh==='answerCrystal'||item.mesh==='aim'||
        (item.mesh==='sessionCollectible'&&item.clip==='base')){
        addCopy(name,item);continue;
      }
      // Gait changes only matrices. Flash changes paint, so give the two
      // costumes distinct shared meshes and each actor its own skin.
      const key=item.golem?.flash?name+'/flash':name;
      let pool=pools.get(key);
      if(!pool){pool={slots:[],used:0};pools.set(key,pool);}
      let slot=pool.slots[pool.used++];
      if(!slot){
        const asset=meshes[name],stream=createActorMesh(device,asset,!!(item.hero||item.golem||item.warden),pool.template);
        stream.update(item);
        if(item.golem)pool.template=stream.template;
        const lit=asset.shadow;
        const node=place(app,name,stream.mesh,lit?solid:cue,lit,lit);
        stream.bind?.(node.render.meshInstances[0]);
        slot={node,stream};pool.slots.push(slot);
      }else slot.stream.update(item);
      const node=slot.node;
      // Avoid dirtying PlayCanvas transforms for stationary holders, cues and scenery.
      if(slot.x!==item.x||slot.y!==item.y||slot.z!==item.z){
        node.setLocalPosition(item.x,item.y,item.z);
        slot.x=item.x;slot.y=item.y;slot.z=item.z;
      }
      if(slot.angle!==item.angle){
        node.setLocalEulerAngles(0,item.angle*180/Math.PI,0);
        slot.angle=item.angle;
      }
      if(slot.sx!==item.sx||slot.sy!==item.sy||slot.sz!==item.sz){
        node.setLocalScale(item.sx,item.sy,item.sz);
        slot.sx=item.sx;slot.sy=item.sy;slot.sz=item.sz;
      }
      if(!node.enabled)node.enabled=true;
    }
    for(const batch of copies.values())batch.flush();
    for(const {slots,used} of pools.values()){
      for(let i=used;i<slots.length;i++)slots[i].node.enabled=false;
    }
  }
  function dispose(){
    for(const batch of copies.values())batch.dispose();
    copies.clear();pools.clear();
    floor.destroy();solid.destroy();cue.destroy();texture.destroy();
  }
  return {submit,rebuild,dispose};
}
