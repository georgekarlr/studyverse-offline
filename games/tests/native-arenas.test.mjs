import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {
  AppBase,AppOptions,Asset,ContainerHandler,AnimComponentSystem,AnimComponent,
  RenderComponentSystem,RenderHandler,NullGraphicsDevice,Vec3,Mat4,Frustum
} from 'playcanvas';
import {createCrowd} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/crowd.js';
import {loadActors} from '../standard-study-games/crystal-arena-3d-playcanvas/src/native-actors.js';
import {loadPairs} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/asset-stream.js';
import {presentCharacter} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/character.js';
import {loadActors as loadBossActors} from '../study-session-games/boss-arena-3d-playcanvas/src/native-actors.js';
import {animateCharacter,ROSTER} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-characters.js';

const folder=game=>new URL('../'+game+'-3d-playcanvas/',import.meta.url);
const crystal=folder('standard-study-games/crystal-arena');
const duel=folder('study-session-games/crystal-boss-arena');
const boss=folder('study-session-games/boss-arena');

async function arena(dir,roster,low,run){
  const device=new NullGraphicsDevice();
  const app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,devtools:false,
    componentSystems:[RenderComponentSystem,AnimComponentSystem],
    resourceHandlers:[ContainerHandler,RenderHandler]}));
  const controller=new AbortController(),reads=[];
  const previous=globalThis.window;
  globalThis.window={StudyVerseAssets:{
    getMetadata(path){return {byteLength:statSync(new URL(path,dir)).size};},
    async loadModel(app,path){
      reads.push(path);
      const contents=Uint8Array.from(readFileSync(new URL(path,dir))).buffer;
      const asset=new Asset(path,'container',{url:path,filename:path,contents});
      return new Promise((resolve,reject)=>{
        asset.once('load',()=>resolve(asset));
        asset.once('error',reject);app.assets.add(asset);app.assets.load(asset);
      });
    },
  }};
  let models;
  try{
    models=await (dir===boss?loadBossActors:loadActors)(app,controller.signal,roster,loadPairs,low);
    models.begin(low);
    await run(models,reads,app);
    models.finish();
    models.dispose();models.dispose();
    assert.equal(app.root.findComponents('anim').length,0);
    assert.equal(app.assets.list().filter(a=>a.type==='container').length,0);
  }finally{
    controller.abort();models?.dispose();app.destroy();
    if(previous===undefined)delete globalThis.window;else globalThis.window=previous;
  }
}
function pose(actor){
  const {node,render}=actor;
  assert(node.anim instanceof AnimComponent);
  assert.equal(render.meshInstances.length,1);
  const bones=render.meshInstances[0].skinInstance.bones;
  const values=bones.flatMap(b=>Array.from(b.getWorldTransform().data));
  assert(values.length>0&&values.every(Number.isFinite));
  return values;
}
function near(a,b,epsilon=1e-5){
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<=epsilon,'Unexpected pose at '+i+' ('+a[i]+' vs '+b[i]+')');
}
test('low power reads only the small rigs and shares geometry, material and clips across animated copies',async()=>{
  await arena(crystal,[['hero',2,true],['golem',2,true]],true,(models,reads)=>{
    assert.deepEqual(reads.sort(),['assets/golemLow.glb','assets/heroLow.glb']);
    const first=models.acquire('golem',true),second=models.acquire('golem',true);
    const a=first.render.meshInstances[0],b=second.render.meshInstances[0];
    assert.equal(a.mesh,b.mesh);assert.equal(a.material,b.material);
    assert.notEqual(a.skinInstance,b.skinInstance);
    first.animation.gait(0);second.animation.gait(.25);
    const initial=pose(first);assert.notDeepEqual(initial,pose(second));
    first.animation.gait(.25);near(pose(second),pose(first));
    first.animation.gait(0);near(initial,pose(first));
  });
});

test('compact crowds reuse lit walking poses and keep individual rigs for interactions',async()=>{
  await arena(crystal,[['golem',2,true]],true,(models,reads,app)=>{
    const crowd=createCrowd(app,models,20);
    const poses=app.root.findComponents('render').filter(c=>c.entity.name==='Distant golems')
      .map(c=>c.meshInstances[0]);
    assert.equal(app.root.findComponents('anim').length,20);
    models.begin(true);
    const source=models.acquire('golem',true).render.meshInstances[0];
    assert.equal(poses.length,16);
    for(const body of poses){
      assert.equal(body.material,source.material);
      assert.ok(body.material.useLighting&&body.material.vertexColorGamma);
      assert.equal(body.mesh.vertexBuffer.numVertices,source.mesh.vertexBuffer.numVertices);
      assert.equal(body.mesh.primitive[0].count,source.mesh.primitive[0].count);
    }
    const eye=new Vec3(0,10,18),viewMatrix=new Mat4().setLookAt(eye,new Vec3(),Vec3.UP).invert();
    const camera={entity:{getPosition:()=>eye},viewMatrix,fov:60,nearClip:.1,farClip:512};
    const view={player:{x:0,z:8},crystals:Array(20)};
    const size={width:360,height:640,lowPower:true};
    const frustum=new Frustum();
    function submit(commands,viewport=size,warm=false){
      const projection=new Mat4().setPerspective(camera.fov,viewport.width/viewport.height,camera.nearClip,camera.farClip);
      frustum.setFromMat4(new Mat4().mul2(projection,viewMatrix));
      crowd.submit(commands,view,camera,viewport,warm,frustum);
    }
    const golem=(x,z,extra={})=>({x,y:0,z,sx:1,sy:1,sz:1,angle:0,golem:{gait:0,...extra}});
    const keep=[golem(0,7),golem(-2,0,{aimed:true}),golem(2,0,{flash:true}),{hero:{}}];
    // A projected 66px golem is still full detail on a medium phone.
    const medium={width:480,height:900,lowPower:false};
    const nearer=golem(0,0),mixed=[nearer,golem(0,-12)];
    submit(mixed,medium);
    assert.deepEqual(mixed,[nearer]);
    assert.equal(poses[0].instancingCount,1);
    submit([nearer],{...medium,lowPower:true});
    assert.equal(poses[0].instancingCount,1);
    const staged=[golem(0,0),golem(1,0)];
    submit(staged,size,true);
    assert.equal(staged.length,1);
    assert.ok(poses[0].visible);
    const commands=[golem(0,0),...keep,golem(1,0),golem(100,0)];
    submit(commands);
    assert.deepEqual(commands,keep);
    assert.equal(poses.filter(p=>p.visible).length,1);
    assert.equal(poses[0].instancingCount,2);
    submit([golem(1,0,{gait:Math.PI/2})]);
    assert.equal(poses[0].visible,false);
    assert.equal(poses[4].instancingCount,1);
    const first=[],next=[];
    poses[0].mesh.getPositions(first);poses[4].mesh.getPositions(next);
    assert.notDeepEqual(first,next);
    submit([]);
    assert.ok(poses.every(p=>!p.visible));
    crowd.dispose();
    assert.ok(!app.root.findByName('Distant golems'));
  });
});

test('moving a Warden projectile with the same pose reuses its painted vertex buffer',async()=>{
  const {createDuel}=await import(new URL('src/gameplay/duel.js',duel));
  const {createEncounter}=await import(new URL('src/session/encounter-state.js',duel));
  const {createAssetPresentation}=await import(new URL('src/rendering/asset-scene.js',duel));
  const {createEffectMesh}=await import(new URL('src/rendering/mesh-stream.js',duel));
  const {OBJECTS}=await import(new URL('src/rendering/asset-manifest.js',duel));
  const {decodeObject,PART_FLOATS}=await import(new URL('src/rendering/composite-format.js',duel));
  const {samplePalette}=await import(new URL('src/rendering/animation-playback.js',duel));
  const bytes=entry=>Uint8Array.from(readFileSync(new URL(entry.path,duel))).buffer;
  const desc=OBJECTS.fireball,mesh=decodeObject(bytes(desc),desc,bytes(desc.motion));
  const device=new NullGraphicsDevice(),stream=createEffectMesh(device,mesh);
  const view=createDuel(createEncounter(),()=>{}).view(),presentation=createAssetPresentation();
  const pose=new Float32Array(mesh.slots*PART_FLOATS);
  const orb={x:0,z:0,dx:1,dz:0,angle:0,age:.1,fromTower:false};
  view.bolts.push(orb);
  let writes=0;
  const update=stream.mesh.update.bind(stream.mesh);
  stream.mesh.update=(...args)=>{writes++;return update(...args);};
  function draw(){
    const shot=presentation.frame(view,false,.5).find(item=>item.mesh==='fireball');
    samplePalette(mesh,shot,pose,0);
    shot.pose=pose;
    stream.update(shot);
  }
  try{
    draw();orb.x=1;draw();
    assert.equal(writes,1);
    orb.fromTower=true;draw();
    assert.equal(writes,2,'a new tint must still update');
    orb.age=.3;draw();
    assert.equal(writes,3,'a new animation sample must still update');
  }finally{stream.mesh.destroy();device.destroy();}
});

test('raising quality keeps the compact character visible until detail arrives and never reloads it',async()=>{
  await arena(crystal,[['hero',2,true]],true,async(models,reads)=>{
    const compact=models.acquire('hero',true);
    const skin=compact.render.meshInstances[0].skinInstance;
    const texture=skin.boneTexture;
    const layers=compact.render.layers.slice();
    assert.ok(texture&&layers.length);
    models.finish();
    const api=window.StudyVerseAssets,read=api.loadModel;
    let pending;
    api.loadModel=(...args)=>(pending=read(...args));
    models.begin(false);
    assert.equal(models.acquire('hero',false),compact);
    models.finish();
    await pending;
    models.begin(false);
    const detailed=models.acquire('hero',false);
    assert.notEqual(detailed,compact);
    models.finish();
    assert.equal(compact.render.layers.length,0);
    assert.equal(compact.render.meshInstances[0].skinInstance,skin);
    models.begin(true);
    assert.equal(models.acquire('hero',true),compact);
    models.finish();
    assert.equal(detailed.render.layers.length,0);
    assert.deepEqual(compact.render.layers,layers);
    assert.equal(compact.render.meshInstances[0].skinInstance.boneTexture,texture);
    models.begin(false);
    assert.equal(models.acquire('hero',false),detailed);
    assert.deepEqual(reads,['assets/heroLow.glb','assets/hero.glb']);
  });
});

test('distant golems skip decorative poses but targeting and hit feedback update immediately',async()=>{
  await arena(crystal,[['golem',2,true]],true,models=>{
    const golem={id:1,slot:0,gait:0,reduced:false};
    const item={mesh:'golem',x:0,y:0,z:100,sy:1,golem};
    function draw(tick){
      models.begin(true);
      const actor=presentCharacter(models,item,[0,0,0],720,48,true,tick,4);
      models.finish();
      return pose(actor);
    }
    const rest=draw(1);
    golem.gait=Math.PI/2;
    near(draw(2),rest);
    golem.aimed=true;
    const step=draw(3);
    assert.notDeepEqual(step,rest);
    golem.aimed=false;golem.gait=0;
    near(draw(4),rest);
    golem.gait=Math.PI/2;golem.flash=1;
    near(draw(5),step);
    golem.flash=0;golem.reduced=true;
    near(draw(6),rest);
  });
});

test('two detail levels play the same arm and leg motion without duplicate clips',async()=>{
  await arena(crystal,[['hero',2,true]],false,models=>{
    const low=models.acquire('hero',true),high=models.acquire('hero',false);
    for(const hero of [low,high]){
      hero.animation.play('gait',.24,.9);
      hero.animation.play('cast3',.42);
      hero.animation.apply();
    }
    assert.notEqual(low.render.meshInstances[0].mesh,high.render.meshInstances[0].mesh);
    near(pose(low),pose(high));
  });
});

for(const [game,name] of [[crystal,'hero'],[duel,'knight']]){
  test(name+' returns to the same pose after all five casts and reduced-motion poses',async()=>{
    await arena(game,[[name,2,game===crystal]],true,models=>{
      const hero={gait:.37,elapsed:.18,run:.5,dash:0,blink:0,hit:0,reduced:false};
      function draw(){
        models.begin(true);
        const actor=presentCharacter(models,{mesh:name,hero},null,720,0,true,1,4);
        models.finish();
        return pose(actor);
      }
      const idle=draw();
      for(let i=0;i<5;i++){
        hero.cast={combo:i,progress:.45};
        const cast=draw();
        assert.notDeepEqual(cast,idle);
        near(draw(),cast);
        hero.reduced=true;assert.notDeepEqual(draw(),cast);
        hero.reduced=false;hero.cast=null;
        near(draw(),idle);
      }
    });
  });
}
test('the warden plays warning, release and idle clips independently of rendering cadence',async()=>{
  await arena(duel,[['warden',3]],true,models=>{
    const warden={gait:0,reduced:false,warning:null,release:null,elapsed:.2};
    function draw(){
      models.begin(true);
      return pose(presentCharacter(models,{mesh:'warden',warden,color:[1,1,1],glow:0},null,720,0,true,1,4));
    }
    const idle=draw();
    warden.warning={left:0,duration:1};
    const charge=draw();assert.notDeepEqual(charge,idle);
    warden.warning=null;warden.release=0;near(charge,draw());
    warden.release=null;near(idle,draw());
  });
});

for(const low of [true,false])test('boss phases, spell anchors and summons at '+(low?'low':'full')+' detail',async()=>{
  await arena(boss,ROSTER,low,(models,reads)=>{
    assert.equal(reads.length,ROSTER.length*(low?1:2));
    if(low)assert(reads.every(p=>p.endsWith('Low.glb')));
    for(const [name] of ROSTER){
      const rig=models.acquire(name,low),kind=name.slice(0,-1);
      const actor={state:'roam',id:1,gait:.25,clock:.12,age:.5};
      const world={t:.2,phase:Number(name.at(-1)),moving:1,bossMoving:1,awaken:name==='hero1'?1:0};
      function draw(){
        animateCharacter(rig,kind,actor,world,1,1);
        return pose(rig);
      }
      const initial=draw();
      for(const reducedMotion of [false,true]){
        world.reducedMotion=reducedMotion;
        if(kind==='hero'){
          const socket=rig.socket.getPosition().clone();
          world.swing={progress:.45};assert.notDeepEqual(initial,draw());
          assert(rig.socket.getPosition().distance(socket)>.01);
          world.swing=null;
          for(const type of ['dash','blink']){
            world.dashing=type==='dash';world.effects=[{kind:type,remaining:.08,duration:.22}];draw();
          }
          world.dashing=false;world.effects=[];
        }else if(kind==='guardian'){
          assert(rig.socket);
          for(const action of ['dash_warning','dash_travel','blink_warning','blink_travel',
            'orb_warning','orb_release','smash_warning','smash_effect']){
            world.guardianAction={kind:action,progress:.52};draw();
          }
          world.guardianAction=null;world.victory=.5;world.phaseTransition=.3;draw();
          world.victory=world.phaseTransition=0;
        }else{
          for(const state of ['appear','charge','roam','disperse']){actor.state=state;draw();}
          actor.state='roam';
        }
      }
      world.reducedMotion=false;
      near(initial,draw());
    }
  });
});

test('native transitions leave no travel offset, charge scale or cast motion in the next pose',async()=>{
  await arena(boss,ROSTER,true,async(models,reads)=>{
    const loaded=reads.length;
    models.begin(false);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(reads.length,loaded,'the startup profile must not trigger detail reads during play');
    for(const [kind,name] of [['guardian','guardian1'],['hero','hero0'],['crystal','crystal0']]){
      const original=models.acquire(name,true),fresh=models.acquire(name,true);
      const actor={state:'appear',id:2,clock:.12,age:.55,gait:.32};
      const world={t:.45,phase:1,moving:1,bossMoving:1,swing:{progress:.48},
        guardianAction:{kind:'dash_travel',progress:.6}};
      animateCharacter(original,kind,actor,world,1,1);
      world.guardianAction={kind:'blink_travel',progress:.4};
      animateCharacter(original,kind,actor,world,1,2);
      if(kind==='guardian'){
        const layer=original.node.anim.findLayer('travel');
        assert.equal(layer.activeState,'blink_travel');
        assert.equal(layer.transitioning,false);
      }
      world.guardianAction={kind:'orb_warning',progress:.37};
      actor.state='charge';world.reducedMotion=true;
      for(const rig of [original,fresh])animateCharacter(rig,kind,actor,world,1,3);
      near(pose(original),pose(fresh));
    }
  });
});

test('the camera keeps partial bounds and updates before the first frame after rotation',async()=>{
  const {createVisibility}=await import(new URL('src/rendering/visibility.js',crystal));
  const camera={fov:60,nearClip:.1,farClip:100,viewMatrix:new Mat4()};
  const {update,visible}=createVisibility();
  update(camera,360,720);
  assert.equal(visible(0,0,-10,1),true);
  assert.equal(visible(3,0,-10,.5),true);
  assert.equal(visible(7,0,-10,1),false);
  update(camera,720,360);
  assert.equal(visible(7,0,-10,1),true);
  assert.equal(visible(0,0,10,1),false);
});

test('compacted draws reuse slots without leaking hero, golem, glow or pose state',async()=>{
  const {createCommands}=await import(new URL('src/rendering/commands.js',crystal));
  const {add,commands,golem}=createCommands();
  const first=add('hero',0,0,0,0,1,1,1,{hero:{},loop:true,actor:{},time:.5,glow:1});
  first.pose=new Float32Array(32);
  golem({x:1,z:2,id:22,slot:3,gait:.8},true,false);
  commands[0]=commands[2];
  commands.length=0;
  const next=add('target',1,0,1);
  assert.equal(next,first);
  assert.ok(!next.hero&&!next.actor&&!next.loop&&!next.pose&&!next.glow&&!next.time);
  add('shadow',2,0,2);
  const last=add('pulse',1,2,0);
  assert.equal(last.golem,null);
  assert.equal(new Set(commands).size,3);
});

test('a hidden golem skips draw work but still reacts, transfers and reappears at its current gait',async()=>{
  const {createAssetPresentation}=await import(new URL('src/rendering/asset-scene.js',crystal));
  const {createCrystalPresentation}=await import(new URL('src/rendering/crystal-visuals.js',crystal));
  const answerCrystal={slots:1,clips:{transfer:{count:1,start:0}},palette:new Float32Array(32)};
  const visuals=createCrystalPresentation({answerCrystal}),presentation=createAssetPresentation();
  const g={id:'g',letter:'A',slot:0,owner:'world',x:5,z:6,gait:1};
  const view={crystals:[g],player:{x:0,z:0,speed:0,gait:0,effects:[]},elapsed:0};
  const draw=visible=>presentation.frame(view,false,visuals.frame(view,false),true,()=>visible);
  assert.equal(draw(false).some(c=>c.golem||c.mesh==='answerCrystal'),false);
  g.flash=true;
  assert.equal(draw(false).some(c=>c.golem?.flash),true);
  g.flash=false;view.attackTarget={id:g.id};
  assert.equal(draw(false).some(c=>c.golem?.aimed),true);
  view.attackTarget=null;g.gait=2;
  assert.equal(draw(true).find(c=>c.golem).golem.gait,2);
  g.owner='core';
  const items=visuals.frame(view,false);
  assert.equal(items[0].transferring,true);
  assert.equal(presentation.frame(view,false,items,true,()=>false).filter(c=>c.mesh==='answerCrystal').length,1);
  assert.equal(visuals.frame(view,true)[0].transferring,false);
  assert.equal(g.x,5);
});

test('ordinary golems share lighting and changing a live actor tint updates the native parameter',async()=>{
  const {createActorTint}=await import(new URL('src/actor-tint.js',crystal));
  const colors=[];
  const mesh={
    setParameter(name,value){assert.equal(name,'material_diffuse');colors.push([...value]);},
    deleteParameter(name){assert.equal(name,'material_diffuse');colors.push(null);},
  };
  const golem=createActorTint(mesh,false);
  golem();assert.equal(colors.length,0);
  golem(2.1,2.1,2.1);golem(2.1,2.1,2.1);golem();
  assert.equal(colors.length,2);
  assert.equal(colors[0][0],Math.fround(2.1));
  assert.equal(colors[1],null);
  const hero=createActorTint(mesh,true);
  hero(1,1.5,2);hero(1,1.5,2);hero();
  assert.deepEqual(colors.slice(2),[[1,1,1],[1,1.5,2],[1,1,1]]);
});
