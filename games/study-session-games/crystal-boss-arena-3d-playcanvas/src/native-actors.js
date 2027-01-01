import {AnimCurve,AnimTrack,ANIM_LAYER_ADDITIVE,StandardMaterial,BoundingBox,Vec3} from 'playcanvas';

// Both detail levels use the same joint names. The detail GLB only supplies curves
// for additional joints. Reuse the common keyframe buffers for every instance.
function tracks(resource,common){
  const result=new Map(common);
  for(const {resource:track} of resource.animations){
    const first=result.get(track.name);
    if(!first){result.set(track.name,track);continue;}
    const curves=track.curves.map(c=>new AnimCurve(c.paths,c.input+first.inputs.length,
      c.output+first.outputs.length,c.interpolation));
    result.set(track.name,new AnimTrack(track.name,Math.max(first.duration,track.duration),
      first.inputs.concat(track.inputs),first.outputs.concat(track.outputs),first.curves.concat(curves)));
  }
  return result;
}

// All animation times come from the presentation clock. Seeking native layers
// on a rendered tick also handles pause, reduced motion and skipped frames.
function animator(root,clips){
  root.addComponent('anim',{activate:false,playing:false});
  const anim=root.anim,base=anim.addLayer('Body');
  const bind=clips.get('bind');
  if(!bind){
    base.assignAnimation('gait',clips.get('gait'),1,false);
    base.play('gait');
    let last=-1;
    return {gait(t){
      if(t===last)return;
      last=t;base.activeStateCurrentTime=t;anim.update(0);
    }};
  }
  base.assignAnimation('bind',bind,1,false);
  // Some actions animate only a few joints. Bind the full set once so a
  // finished action always returns its limbs to the rest pose. A layer at
  // zero weight retains its cached time, with no keyframes to resample.
  const channels=new Map();
  for(const [name,track] of clips){
    if(name==='bind')continue;
    const layer=anim.addLayer(name,0,null,ANIM_LAYER_ADDITIVE);
    layer.assignAnimation(name,track,1,false);
    channels.set(name,{layer,frame:0,time:-1});
  }
  base.play('bind');
  for(const [name,slot] of channels)slot.layer.play(name);
  let frame=1,changed=true;
  function play(name,time,weight=1){
    if(!(weight>0))return;
    const slot=channels.get(name);
    if(!slot)throw Error('Missing character action.');
    const layer=slot.layer;
    slot.frame=frame;
    if(layer.weight!==weight){layer.weight=weight;changed=true;}
    const t=Math.max(0,Math.min(1,time));
    if(slot.time!==t){layer.activeStateCurrentTime=t;slot.time=t;changed=true;}
  }
  function apply(){
    for(const slot of channels.values()){
      if(slot.frame!==frame&&slot.layer.weight){
        slot.layer.weight=0;changed=true;
      }
    }
    if(changed)anim.update(0);
    frame++;changed=false;
  }
  return {play,apply};
}

function createActor(app,model,material){
  const node=model.asset.resource.instantiateRenderEntity({castShadows:true,receiveShadows:true});
  const render=node.findComponent('render'),mesh=render.meshInstances[0];
  mesh.material=material;
  // Enclose the full swing, including the guardian's raised arms. Avoid
  // rebuilding the bounds from every joint as the skin moves.
  const r=model.radius;
  mesh.setCustomAabb(new BoundingBox(new Vec3(0,r*.45,0),new Vec3(r,r,r)));
  app.root.addChild(node);
  const animation=animator(node,model.clips);
  const color=new Float32Array([1,1,1]);
  mesh.setParameter('material_diffuse',color);
  function tint(r=1,g=1,b=1){
    color[0]=r;color[1]=g;color[2]=b;
  }
  // Disabling a render component destroys its PlayCanvas skin. Park the
  // character outside the draw layers instead. This keeps the bone texture
  // resident without updating hidden skeletons in the renderer.
  const layers=render.layers.slice();
  function park(){render.layers=[];mesh.visible=false;}
  function resume(){render.layers=layers;mesh.visible=true;}
  return {node,render,animation,tint,park,resume,socket:node.findByName('Socket'),last:-1};
}

export async function loadActors(app,signal,roster,loadPairs,low){
  const api=window.StudyVerseAssets,models=new Map();
  const material=new StandardMaterial();
  material.cull=0;
  material.diffuse.set(1,1,1);
  material.diffuseVertexColor=true;material.vertexColorGamma=true;
  material.specular.set(0,0,0);material.update();
  const detail=roster.filter(entry=>entry[2]);
  let closed=false,detailsRequested=false,bytes=0;
  function release(asset){
    if(app.graphicsDevice){asset.unload();app.assets.remove(asset);}
  }
  async function read(name,radius,common,abort){
    if(closed||abort.aborted)throw Error('Cancelled');
    const path='assets/'+name+'.glb';
    const meta=api.getMetadata(path);
    if(!meta||meta.byteLength<28||meta.byteLength>1024*1024)throw Error('Invalid arena character.');
    const asset=await api.loadModel(app,path,{signal:abort});
    try{
      if(closed||abort.aborted)throw Error('Cancelled');
      const resource=asset.resource,mesh=resource.renders[0]?.resource.meshes[0];
      const clips=tracks(resource,common);
      if(resource.renders.length!==1||!mesh?.skin||resource.data.gltf.meshes[0].name!==name||
        (!clips.has('gait')&&!clips.has('appear'))||(!name.startsWith('golem')&&!clips.has('bind')))
        throw Error('Incomplete arena character.');
      models.set(name,{asset,radius,clips,slots:[],used:0});
      bytes+=meta.byteLength;
    }catch(e){release(asset);throw e;}
  }
  function upgrade(){
    detailsRequested=true;
    return loadPairs(detail,signal,([name,radius],abort)=>read(name,radius,models.get(name+'Low').clips,abort));
  }
  function dispose(){
    if(closed)return;
    closed=true;
    for(const model of models.values()){
      for(const actor of model.slots)actor.node.destroy();
      release(model.asset);
    }
    models.clear();material.destroy();
  }
  try{
    await loadPairs(roster,signal,([name,radius,tiered],abort)=>read(tiered?name+'Low':name,radius,null,abort));
    if(!low)await upgrade();
  }catch(e){dispose();throw e;}
  function begin(lowPower){
    // A player can raise quality without restarting. Continue using the
    // resident rig until the optional detail geometry has finished loading.
    if(!lowPower&&!detailsRequested&&detail.length){
      upgrade().catch(()=>{if(!closed&&!signal.aborted)console.warn('Detailed character models unavailable.');});
    }
    for(const model of models.values())model.used=0;
  }
  function acquire(name,lite){
    const model=(!lite&&models.get(name))||models.get(name+'Low')||models.get(name);
    const i=model.used++;
    const actor=model.slots[i]??(model.slots[i]=createActor(app,model,material));
    if(!actor.render.layers.length)actor.resume();
    return actor;
  }
  // Boss phases need one rig per model. Crowds can request specific counts
  // for their detail levels. The opening frame parks the unused rigs.
  function prepareRoster(counts){
    for(const [name,model] of models){
      const count=counts?(counts[name]??0):1;
      while(model.slots.length<count){
        const actor=createActor(app,model,material);
        model.slots.push(actor);
        actor.node.anim.update(0);
      }
    }
  }
  function finish(){
    let draws=0;
    for(const {slots,used} of models.values()){
      for(let i=0;i<used;i++)if(slots[i].render.meshInstances[0].visible)draws++;
      for(let i=used;i<slots.length&&slots[i].render.layers.length;i++)slots[i].park();
    }
    return draws;
  }
  return {begin,acquire,prepareRoster,finish,dispose,get bytes(){return bytes;},get count(){return models.size;}};
}
