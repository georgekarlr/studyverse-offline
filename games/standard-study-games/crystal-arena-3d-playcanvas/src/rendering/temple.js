import {getPerformanceProfile} from 'studyverse/sdk';
import {createSceneryLight} from '../scenery-light.js';
import {createContacts} from '../contacts.js';
import {presentCharacter} from './character.js';
import {createInstances} from '../native-instances.js';
import {BoundingBox,Entity,MeshInstance,StandardMaterial,Texture} from 'playcanvas';
import {createTemple} from './asset-scene.js';
import {bakeScenery,createEffectMesh} from './mesh-stream.js';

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

// Build the ordinary combat pools before allowing input. Use the same
// submission path as gameplay so shader variants, instance layouts and
// materials match. No simulated attacks or changes to the study state.
export function stageEffects(commands,meshes,reduced,projectiles=2){
  const white=[1,1,1];
  function add(mesh,count=1,clip='base',glow=0){
    if(!meshes[mesh])return;
    for(let i=0;i<count;i++)commands.push({mesh,x:0,y:0,z:0,sx:1,sy:1,sz:1,angle:0,
      color:white,glow,time:0,clip});
  }
  const quiet=reduced&&!meshes.aim?'Reduced':'';
  add('target',meshes.sessionHolder?2:1);add('pulse');add('pulseImpact');add('protection');
  add('waveWarning');add('waveBoundary');add('wave'+quiet);add('towerWarning');
  add('hazardImpact');add('respawnEffect'+quiet,2);
  // Tower shots can overlap an entire volley. Reserve the duel's pool
  // before the first frame so later volleys need no new GPU buffers.
  add('fireball'+quiet,projectiles);
  add('aim',15);
  if(meshes.sessionHolder){
    for(const clip of ['base','filled']){
      if(!commands.some(c=>c.mesh==='sessionHolder'&&c.clip===clip))add('sessionHolder',1,clip);
    }
  }
  if(!reduced||quiet){add('dashEffect'+quiet);add('blinkEffect'+quiet,2);}
  if(!reduced){add('dashTrail');add('transfer');add('sessionCollectible',1,'float');}
  if(meshes.sessionCollectible)add('sessionCollectible',1,'base',.35);
  else add('answerCrystal',1,'base',.35);
}

export function createTempleScene(app,assets,actors,layout,initialLow=false,compact=false){
  const device=app.graphicsDevice,{meshes}=assets;
  const texture=stone(device,assets.material);
  const floor=surface(texture),solid=surface(null),cue=surface(null,false);
  const lighting=compact?createSceneryLight(app):null;
  const bakedFloor=lighting?.configure(surface(texture)),bakedStone=lighting?.configure(surface(null));
  let slab,inlays,shadeFloor,shadeStone,coarse=false,tick=0;
  const batches=new Map(),shadows=createContacts(app);
  const bounds=meshes.sessionHolder?new BoundingBox():null;
  function addCopy(name,item,frustum){
    // Each holder clip has one fixed pose. Other copies vary only by glow.
    const holder=name==='sessionHolder',key=name+'/'+(holder?item.clip:item.glow);
    let batch=batches.get(key);
    if(!batch){
      const asset=meshes[name],stream=createEffectMesh(device,asset);
      stream.update(item);
      const node=place(app,name,stream.mesh,asset.shadow?solid:cue,asset.shadow,asset.shadow);
      // Either pose can fill the whole arena after a question change.
      const capacity=holder?100:name==='aim'?15:item.glow?8:Math.max(8,layout.spawns?.length||0);
      const copies=createInstances(device,node.render.meshInstances[0],capacity);
      batch={copies,box:stream.mesh.aabb};
      batches.set(key,batch);
    }
    if(holder&&frustum){
      // Holders stay upright and scale uniformly during a transition.
      bounds.center.copy(batch.box.center).mulScalar(item.sx);
      bounds.center.x+=item.x;bounds.center.y+=item.y;bounds.center.z+=item.z;
      bounds.halfExtents.copy(batch.box.halfExtents).mulScalar(item.sx);
      if(!frustum.containsAabb(bounds))return;
    }
    batch.copies.addY(item.x,item.y,item.z,item.sx,item.sy,item.sz,item.angle);
  }
  function rebuild(next,low=coarse){
    // New questions often reuse the same room and starting position.
    if(slab&&coarse===low&&layout.radius===next.radius&&layout.waveRadius===next.waveRadius&&
      layout.start.x===next.start.x&&layout.start.z===next.start.z)return;
    coarse=low;layout=next;
    slab?.destroy();inlays?.destroy();
    const scenery=createTemple(next);
    if(low)for(const item of scenery)if(meshes[item.mesh+'Low'])item.mesh+='Low';
    slab=place(app,'Temple',bakeScenery(device,meshes,scenery.slice(0,1),true),floor,false,true);
    inlays=place(app,'Inlays',bakeScenery(device,meshes,scenery.slice(1),false),solid,false,true);
    shadeFloor=lighting?.prepare(slab.render.meshInstances[0],bakedFloor,true);
    shadeStone=lighting?.prepare(inlays.render.meshInstances[0],bakedStone,true);
  }
  rebuild(layout,initialLow);
  // Grow each pool only to its peak simultaneous count. Hidden slots retain
  // their buffers between volleys. Pose identity stays with the gameplay actor.
  const pools=new Map();
  function submit(commands,contacts,frame,height,lod,low,frustum){
    if(coarse!==low)rebuild(layout,low);
    shadeFloor?.();shadeStone?.();
    const interval=getPerformanceProfile().farAnimationInterval;
    tick++;actors.begin(low);
    for(const pool of pools.values()){pool.previous=pool.used;pool.used=0;}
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
      if(name==='shadow'){
        if(contacts)shadows.add(item.x,item.y,item.z,item.sx*1.23,item.sz*1.23);
        continue;
      }
      if(item.mesh==='answerCrystal'||item.mesh==='aim'||item.mesh==='sessionHolder'||
        (item.mesh==='sessionCollectible'&&item.clip==='base')){
        addCopy(name,item,frustum);continue;
      }
      let slot;
      if(item.hero||item.golem||item.warden){
        slot=presentCharacter(actors,item,frame?.eye,height,lod,low,tick,interval);
      }else{
        let pool=pools.get(name);
        if(!pool){pool={slots:[],used:0,previous:0};pools.set(name,pool);}
        slot=pool.slots[pool.used++];
        if(!slot){
          const asset=meshes[name],stream=createEffectMesh(device,asset);
          stream.update(item);
          const lit=asset.shadow;
          const node=place(app,name,stream.mesh,lit?solid:cue,lit,lit);
          slot={node,stream,instance:node.render.meshInstances[0]};pool.slots.push(slot);
        }else slot.stream.update(item);
      }
      const node=slot.node;
      // Avoid dirtying PlayCanvas transforms for stationary cues and scenery.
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
      // Keep the warmed material on its layer between uses. Re-enabling
      // a render component can invalidate all of its material variants.
      if(slot.instance)slot.instance.visible=true;
    }
    actors.finish();shadows.flush();
    for(const batch of batches.values())batch.copies.flush();
    for(const {slots,used,previous} of pools.values()){
      for(let i=used;i<previous;i++)slots[i].instance.visible=false;
    }
  }
  function dispose(){
    for(const batch of batches.values())batch.copies.dispose();
    actors.dispose();shadows.dispose();batches.clear();pools.clear();
    bakedFloor?.destroy();bakedStone?.destroy();
    floor.destroy();solid.destroy();cue.destroy();texture.destroy();
  }
  return {submit,rebuild,dispose};
}
