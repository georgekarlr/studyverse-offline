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

// Only transition between exclusive clips with the SAME joint targets.
// Travel adds a vertical offset. Charge, quiet actions and decorative
// channels each drive a different subset and need independent weights.
function channel(name){
  if(name==='dash'||name==='blink')return 'mobility';
  if(name==='dash_travel'||name==='blink_travel')return 'travel';
  if(/^(dash|blink|orb|smash)_/.test(name))return 'guardianAction';
  if(name==='appear'||name==='disperse')return 'summonAction';
  return name;
}
function animator(root,clips){
  root.addComponent('anim',{activate:false,playing:false});
  const anim=root.anim,base=anim.addLayer('Body');
  base.assignAnimation('bind',clips.get('bind'),1,false);
  const channels=new Map(),states=new Map();
  for(const [name,track] of clips){
    if(name==='bind')continue;
    const key=channel(name);
    let slot=channels.get(key);
    if(!slot){
      const layer=anim.addLayer(key,0,null,ANIM_LAYER_ADDITIVE);
      slot={layer,name,frame:0,time:-1};
      channels.set(key,slot);
    }
    slot.layer.assignAnimation(name,track,1,false);
    states.set(name,slot);
  }
  base.play('bind');
  for(const slot of channels.values())slot.layer.play(slot.name);
  let frame=1,changed=true,transition=true;
  function play(name,time,weight=1){
    if(!(weight>0))return;
    const slot=states.get(name);
    if(!slot)throw Error('Missing character action.');
    const layer=slot.layer;
    if(slot.name!==name){
      layer.transition(name,0);
      slot.name=name;slot.time=-1;transition=true;
    }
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
    // PlayCanvas retires the previous clip once elapsed time exceeds the
    // transition duration. Cross zero without advancing the encounter clock.
    if(changed)anim.update(transition?Number.EPSILON:0);
    frame++;changed=transition=false;
  }
  return {play,apply};
}

function createActor(app,model,material){
  const node=model.asset.resource.instantiateRenderEntity({castShadows:false,receiveShadows:false});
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
  let closed=false,bytes=0;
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
        (!clips.has('gait')&&!clips.has('appear'))||!clips.has('bind'))
        throw Error('Incomplete arena character.');
      models.set(name,{asset,radius,clips,slots:[],used:0});
      bytes+=meta.byteLength;
    }catch(e){release(asset);throw e;}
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
    if(!low)await loadPairs(detail,signal,([name,radius],abort)=>read(name,radius,models.get(name+'Low').clips,abort));
  }catch(e){dispose();throw e;}
  function begin(){
    for(const model of models.values())model.used=0;
  }
  function acquire(name,lite){
    const model=(!lite&&models.get(name))||models.get(name+'Low')||models.get(name);
    const i=model.used++;
    const actor=model.slots[i]??(model.slots[i]=createActor(app,model,material));
    if(!actor.render.layers.length)actor.resume();
    return actor;
  }
  // Warm one of each rig. The opening frame parks the unused skins.
  function prepareRoster(){
    for(const model of models.values()){
      if(!model.slots.length){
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
