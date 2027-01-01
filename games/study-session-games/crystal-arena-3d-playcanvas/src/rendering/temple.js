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

export function createTempleScene(app,assets,layout){
  const device=app.graphicsDevice,{meshes}=assets;
  const texture=stone(device,assets.material);
  const floor=surface(texture),solid=surface(null),cue=surface(null,false);
  let slab,inlays;
  function rebuild(next){
    slab?.destroy();inlays?.destroy();
    const scenery=createTemple(next);
    slab=place(app,'Temple',bakeScenery(device,meshes,scenery.slice(0,1),true),floor,false,true);
    inlays=place(app,'Inlays',bakeScenery(device,meshes,scenery.slice(1),false),solid,false,true);
  }
  rebuild(layout);
  // Grow each pool only to its peak simultaneous count. Hidden slots retain
  // their buffers between volleys. Pose identity stays with the gameplay actor.
  const pools=new Map();
  function submit(commands,contacts){
    for(const pool of pools.values())pool.used=0;
    for(const item of commands){
      const name=item.mesh;
      if(name==='shadow'&&!contacts)continue;
      let pool=pools.get(name);
      if(!pool){pool={slots:[],used:0};pools.set(name,pool);}
      let slot=pool.slots[pool.used++];
      if(!slot){
        const asset=meshes[name],stream=createActorMesh(device,asset);
        stream.update(item);
        const lit=asset.shadow;
        const node=place(app,name,stream.mesh,lit?solid:cue,lit,lit);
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
    for(const {slots,used} of pools.values()){
      for(let i=used;i<slots.length;i++)slots[i].node.enabled=false;
    }
  }
  function dispose(){
    pools.clear();
    floor.destroy();solid.destroy();cue.destroy();texture.destroy();
  }
  return {submit,rebuild,dispose};
}
