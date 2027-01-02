import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {NullGraphicsDevice,type LightComponent,type RenderComponent,type StandardMaterial} from 'playcanvas';
import type {CompiledMultiFileRuntime} from '../../src/engine/multiFileBundler';
import type {AssetDescriptorEntry} from '../../src/engine/runtime/assets/scopedAssetBroker';
import {buildGuestCleanupHostScript,buildGuestModuleLoaderScript} from '../../src/engine/runtime/universal/sandboxBootstrap';

// Run the linked modules with their actual SDK, native app and local assets.
// The null device exercises scene submission without rasterizing pixels.
type Module = (path:string)=>any;
function canvasStub(){
  return Object.assign(new EventTarget(),{
    id:'scene',style:{visibility:''},clientWidth:640,clientHeight:360,width:640,height:360,
    getBoundingClientRect:()=>({width:640,height:360,left:0,top:0}),remove(){},
  });
}
class Artwork {
  onload?:()=>void;
  complete=false;
  naturalWidth=32;
  naturalHeight=32;
  set src(value:string){
    if (value) {this.complete=true;queueMicrotask(()=>this.onload?.());}
  }
}

async function openScene(game:string,mod:Module,canvas:ReturnType<typeof canvasStub>,signal:AbortSignal,mobile:boolean){
  const fail=(error:unknown)=>{throw error;};
  const availability:boolean[]=[];
  function status(ok:boolean,message:string,recovering:boolean){
    assert.ok(ok||recovering,message);
    availability.push(ok);
  }
  if (game.startsWith('breakwater-')) {
    const routeFor=mod('course').routeFor;
    const makeRunner=mod('simulation').runner;
    let runner=makeRunner(routeFor(0,null,()=>0));
    const scene=await mod('scene').createScene(canvas,signal,status,()=>{});
    const decks=()=>scene.app.root.findComponents('render').filter((c:RenderComponent)=>c.entity.name==='Course');
    const verifyRoute=()=>{
      const active:RenderComponent[]=decks();
      assert.equal(active.length,8);
      const maps=new Set(active.map(c=>(c.meshInstances[0].material as StandardMaterial).emissiveMap));
      assert.equal(maps.size,1);
      const wood=[...maps][0];
      assert.ok(wood);
      return wood;
    };
    const gauntlet=game==='breakwater-gauntlet';
    const bosses=gauntlet?mod('bosses').bosses:[];
    await scene.prepare(runner,bosses[0]);
    const wood=verifyRoute();
    for(let round=1;round<(gauntlet?bosses.length:3);round++){
      runner=makeRunner(routeFor(round,runner.route,()=>round===1?.999:0));
      await scene.prepare(runner,bosses[round]);
      assert.equal(verifyRoute(),wood);
    }
    if(gauntlet){
      const {battle,stepBattle,impact,movieLength}=mod('combat');
      assert.ok(impact>0 && impact<movieLength,'The HUD and arena share the impact frame');
      const state=battle(bosses.at(-1));
      assert.equal(scene.app.root.findComponents('anim').length,2);
      for(let tick=0;tick<172;tick++)stepBattle(state);
      scene.drawBattle(state,1/60,false);
      assert.equal(decks().filter((c:RenderComponent)=>c.entity.enabled).length,0);
      assert.ok(scene.app.root.findByName('Portcullis').enabled);
      return {app:scene.app,availability,draw:()=>scene.drawBattle(state,1/60,false),dispose:scene.dispose};
    }
    return {app:scene.app,availability,draw:()=>scene.draw(runner,1/60),dispose:scene.dispose};
  }
  if (game==='crystal-boss-arena') {
    const encounter=mod('session/encounter-state').createEncounter();
    const duel=mod('gameplay/duel').createDuel(encounter,()=>{});
    const assets=await mod('rendering/asset-loader').loadArenaAssets(signal);
    const scene=await mod('rendering/playcanvas-scene').createPlayCanvasScene({
      assets,canvas:{append(){}},layout:duel.layout,signal,
      onAvailability(ok:boolean){availability.push(ok);},onFailure:fail,
    });
    await scene.prepare(duel.view());
    const {app}=scene;
    const projectiles=app.root.findComponents('render').filter((c:RenderComponent)=>c.entity.name==='fireball');
    assert.equal(projectiles.length,mod('gameplay/fireballs').PROJECTILE_LIMIT);
    // Overlapping losses must not let an old callback resume the fight.
    // No gameplay loop is running, as when the guide or a question is open.
    for(let i=0;i<2;i++){
      app.graphicsDevice.fire('devicelost');
      app.renderNextFrame=false;
      app.graphicsDevice.fire('devicerestored');
      assert.equal(app.renderNextFrame,true);
    }
    assert.deepEqual(availability,[false]);
    app.tick(0);
    assert.deepEqual(availability,[false,true]);
    availability.length=0;
    assert.equal(duel.view().elapsed,0);
    return {app,availability,draw:()=>scene.draw(duel.view()),dispose:scene.dispose};
  }
  if (game==='crystal-arena') {
    const options=[{id:'x',text:'one'},{id:'y',text:'two'}];
    const question=mod('main').renderGame ? {options} : mod('questions/mode-registry').createQuestionMode({
      item_type:'multiple_select',content:{question:'Test',options},
    });
    // Simulate an input-only tick and a presentation spanning two further
    // physics ticks. No complete world copy should be needed between draws.
    const simulation=mod('arena-state').createArenaState(question);
    let tick!:(now:number,present:boolean)=>void;
    let snapshots=0,events=0;
    const times:number[]=[];
    const control=mod('arena-controller').createArenaController({
      state:{...simulation,view(){snapshots++;return simulation.view();}},
      renderer:{size:{revision:0},clock:{start(cb:typeof tick){tick=cb;},stop(){}},
        draw(view:{elapsed:number}){times.push(view.elapsed);}},
      root:{isConnected:true},onFrame(){events++;},onDisconnect:assert.fail,
    });
    control.start();
    tick(0,true);tick(1000/60,false);
    assert.equal(snapshots,1);
    tick(50,true);
    assert.equal(snapshots,2);
    assert.equal(events,3);
    assert.ok(Math.abs(times[1]-.05)<1e-6);
    control.resetClock();tick(2000,true);
    assert.equal(times[2],times[1],'resume should discard hidden time');
    control.dispose();
    const state=mod('arena-state').createArenaState(question);
    const assets=await mod('rendering/asset-loader').loadArenaAssets(signal);
    const scene=await mod('rendering/arena-backend').createArenaBackend({
      canvas,assets,layout:state.layout,signal,availability:status,
      camera:mod('rendering/camera').createArenaCamera(),quality:mod('rendering/graphics-quality').createGraphicsQuality(),
      labels:{clear(){},update(){},hide(){}},
    });
    await scene.prepare(state.view());
    const golems:RenderComponent[]=scene.app.root.findComponents('render')
      .filter((c:RenderComponent)=>c.entity.name.startsWith('golem'));
    const count=state.view().crystals.length;
    const shots=scene.app.root.findComponents('render').filter((c:RenderComponent)=>c.entity.name==='fireball');
    assert.equal(shots.length,2,'only two tower shots can overlap');
    assert.equal(golems.filter(c=>c.entity.name==='golemLow').length,count);
    assert.equal(golems.filter(c=>c.entity.name==='golem').length,mobile?0:count);
    assert.equal(golems.filter(c=>c.layers.length).length,count);
    if(state.replace){
      const holders=():RenderComponent[]=>scene.app.root.findComponents('render')
        .filter((c:RenderComponent)=>c.entity.name==='sessionHolder');
      const batches=holders().map(c=>c.meshInstances[0]);
      assert.equal(batches.length,2,'both holder poses must be ready before play');
      assert.ok(batches.every(m=>(m.material as StandardMaterial).useLighting));
      const counts=()=>batches.map(m=>m.instancingCount).sort();
      assert.deepEqual(counts(),[0,2]);
      assert.ok(state.crystals.restore([{id:options[0].id,holderId:state.layout.holders[0].id}]));
      scene.draw(state.view());
      assert.deepEqual(counts(),[1,1]);
      assert.equal(holders().length,2);
      state.crystals.resetDeposits();
      scene.draw(state.view());
      assert.deepEqual(counts(),[0,2]);
    }
    return {app:scene.app,availability,clock:scene.clock,draw(){state.step(1/60);scene.draw(state.view());},
      dispose(){scene.dispose();assets.dispose();}};
  }
  if (game==='boss-arena') {
    const stage=await mod('scene').openArena(canvas,(lost:boolean)=>availability.push(!lost),signal);
    const assets=await mod('arena-asset-store').loadArenaAssets(stage,signal);
    const scene=mod('scene').createScene(stage,assets);
    const player={x:0,z:3.8,heading:Math.PI},boss={x:0,z:-1.8,heading:0};
    const skills=mod('arena-skills').createArenaSkills({player,boss});
    const motion=mod('arena-motion').createArenaMotion({player,boss});
    const camera=mod('arena-camera').createArenaCamera();
    const encounter=mod('encounter-state').createEncounter();
    let t=0;
    function render(dt:number){
      scene.render({...motion.view(),...skills.view(),player,boss,t,presentationDt:dt,
        camera:camera.view(),reducedMotion:false,victory:0},encounter.view());
    }
    await scene.prepare(()=>render(0),signal);
    // A new loss supersedes any previous pending redraw. Resume once,
    // after the restored device has submitted the original scene.
    for(let i=0;i<2;i++){
      stage.app.graphicsDevice.fire('devicelost');
      assert.equal(stage.prepare(),null);
      stage.app.graphicsDevice.fire('devicerestored');
      assert.equal(stage.app.renderNextFrame,true);
      assert.equal(stage.prepare(),null);
    }
    assert.deepEqual(availability,[false]);
    stage.app.tick(0);
    assert.deepEqual(availability,[false,true]);
    availability.length=0;
    assert.ok(stage.prepare());
    assert.equal(stage.app.root.findComponents('anim').length,mobile?9:18);
    assert.equal(stage.app.root.findComponents('anim').filter((a:any)=>a.entity.findComponent('render').layers.length).length,2);
    return {app:stage.app,availability,clock:stage.clock,draw(){
      t+=1/60;render(1/60);
    },dispose(){scene.dispose();assets.dispose();}};
  }
  const stage=await mod('platform-display').openStage(canvas,signal,status,{zUp:true});
  const assets=await mod('study-assets').loadStudyAssets(stage.app,signal,()=>{});
  assert.equal(assets.high,undefined);
  if(!mobile){
    assets.high=await assets.loadHigh();
    assert.ok(assets.high['study-detail']);
  }
  const batches=mod('playcanvas-batches').createBatches(stage.app,assets);
  let first=true;
  const matrix=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  await stage.warm(signal,()=>stage.render(matrix,'#ababab'));
  return {app:stage.app,availability,clock:stage.clock,draw(){
    const view=stage.prepare({pixels:500000});
    batches.begin(matrix,{lod:mobile?Infinity:0,texture:!mobile},view);
    batches.model(0,0,0,1,1,1,['#a3433c','#010a21','#baa041'],0,Object.keys(assets.base)[0]);
    const stats=batches.flush();
    assert.ok(stats.triangles>0);
    assert.equal(stats.changed,first);
    first=false;
    stage.render(matrix,'#ababab');
  },dispose(){batches.dispose();stage.dispose();assets.dispose?.();}};
}

export async function checkScene(root:string,folder:string,compiled:CompiledMultiFileRuntime,
  assetSource:string,manifest:AssetDescriptorEntry[],mobile=false){
  const files=manifest.map(entry=>({...entry,mediaType:entry.mimeType,
    dataBase64:readFileSync(join(root,folder,entry.path)).toString('base64')}));
  const win=Object.assign(new EventTarget(),{devicePixelRatio:mobile?3:1,parent:{},name:'',matchMedia:()=>({matches:false})});
  const canvas=canvasStub();
  const doc=Object.assign(new EventTarget(),{hidden:false,getElementById:()=>({textContent:''}),createElement:()=>canvas});
  const bootstrap=buildGuestCleanupHostScript(true)+assetSource+';__installInlineAssets(files);'+
    buildGuestModuleLoaderScript(compiled.moduleFactories)+';return {load,cache,runRegisteredSdkCleanups};';
  let resize:undefined|(()=>void);
  const observer=class {
    constructor(notify:()=>void){resize=notify;}
    observe(){}
    disconnect(){resize=undefined;}
  };
  const guest=new Function('window','document','navigator','Image','files','ResizeObserver',bootstrap)(
    win,doc,mobile?{hardwareConcurrency:4,deviceMemory:4}:{hardwareConcurrency:4},Artwork,files,observer);
  const pc=guest.load('__builtin:playcanvas');
  const device=new NullGraphicsDevice(canvas);
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  guest.cache['__builtin:playcanvas'].exports={...pc,createGraphicsDevice:async()=>device};
  const controller=new AbortController();
  try {
    const entry=guest.load(compiled.entryModuleId);
    assert.equal(typeof entry[folder.startsWith('study-session-games/')?'renderSession':'renderGame'],'function');
    const prefix=compiled.entryModuleId.slice(0,-'main.js'.length);
    const game=folder.split('/')[1].replace(/-3d-playcanvas$/,'');
    const scene=await openScene(game,path=>guest.load(prefix+path+'.js'),canvas,controller.signal,mobile);
    const {app,draw}=scene;
    function suspend(suspended:boolean,advanced:Record<string,string>={}) {
      win.dispatchEvent(Object.assign(new Event('message'),{
        source:win.parent,data:{type:'STUDYVERSE_GRAPHICS_PRESET',mode:'auto',suspended,advanced},
        ports:[{postMessage(){},close(){}}],
      }));
    }
    let updates=0,frames=0;
    const clock=scene.clock??guest.load('__builtin:studyverse/sdk').createLoop(()=>{updates++;draw();});
    try {
      assert.equal(app.autoRender,false);
      assert.equal(app.scene.clusteredLightingEnabled,false);
      const lights:LightComponent[]=app.root.findComponents('light');
      assert.ok(lights.every(c=>c.type==='directional'));
      app.on('postrender',()=>frames++);
      if (scene.clock) clock.start((now:number,due:boolean)=>{updates++;if(due)draw();});
      else clock.start(app);
      for (let i=1;i<=5;i++) app.tick(i*1000/60);
      const expected=mobile?3:5;
      const ticks=mobile&&!scene.clock?3:5;
      assert.deepEqual([updates,frames],[ticks,expected]);
      const renders:RenderComponent[]=app.root.findComponents('render');
      const models=renders.flatMap(c=>c.meshInstances);
      const painted=models.map(m=>m.material as StandardMaterial).filter(m=>m.diffuseVertexColor||m.emissiveVertexColor);
      assert.ok(painted.length>0);
      if(game==='boss-arena'){
        const floor=renders.find(c=>c.entity.name==='Arena 0')?.meshInstances[0];
        assert.ok(floor?.visible && floor.mesh?.vertexBuffer.format.hasColor);
        assert.equal((floor.material as StandardMaterial).useLighting,!mobile);
        if(mobile)assert.ok((floor.material as StandardMaterial).emissiveVertexColor);
        assert.equal(lights.length,1);
        assert.equal(lights[0].intensity,1.12);
        assert.equal(lights[0].castShadows,false);
        assert.ok(renders.every(c=>!c.castShadows && !c.receiveShadows));
        assert.ok(models.filter(m=>m.skinInstance).every(m=>(m.material as StandardMaterial).useLighting));
        assert.equal(renders.find(c=>c.entity.name==='Ground contacts')?.meshInstances[0].instancingCount,2);
        assert.ok(renders.filter(c=>c.entity.name.startsWith('Effect ')).length===6);
      }
      assert.ok(painted.every(m=>m.vertexColorGamma),'Display-space vertex colors must be decoded before lighting');
      if(mobile){
        assert.ok(device.width>0&&device.width<=canvas.clientWidth);
        assert.ok(device.height>0&&device.height<=canvas.clientHeight);
        assert.ok(lights.every(c=>!c.castShadows));
      }
      const actor=game.startsWith('breakwater-')?app.root.findComponent('anim'):null;
      if (game.startsWith('breakwater-')){
        if(game==='breakwater-gauntlet'){
          assert.equal(lights.length,1);
          const bodies=models.filter(m=>m.skinInstance);
          assert.equal(bodies.length,2);
          assert.ok(bodies.every(m=>(m.material as StandardMaterial).useLighting));
        }
        assert.ok(actor?.playing);
        const material=(name:string)=>renders.find(c=>c.entity.name===name)!.meshInstances[0].material as StandardMaterial;
        assert.equal(material('Sky').useFog,false);
        assert.equal(material('Ripple').depthWrite,false);
        for(const name of ['Shadow','ShadowShore','ShadowCourse']){
          const shadow=material(name);
          assert.equal(shadow.opacityVertexColor,true);
          assert.equal(shadow.opacityVertexColorChannel,'a');
          assert.equal(shadow.depthWrite,false);
        }
      }else if(game.includes('arena')){
        if(game.includes('crystal')){
          for(const name of ['Temple','Inlays']){
            const material=renders.find(c=>c.entity.name===name)!.meshInstances[0].material as StandardMaterial;
            assert.equal(material.useLighting,!mobile);
            if(mobile)assert.ok(material.emissiveVertexColor);
          }
          assert.ok(models.filter(m=>m.skinInstance).every(m=>(m.material as StandardMaterial).useLighting));
          for(const name of ['dashEffect','blinkEffect','pulseImpact','fireball']){
            const prepared=renders.filter(c=>c.entity.name===name);
            assert.ok(prepared.length>0,name+' should be ready before combat');
            assert.ok(prepared.every(c=>!c.meshInstances[0].visible),name+' leaked into the opening frame');
          }
        }
        const actors=app.root.findComponents('anim');
        assert.ok(actors.length>=2,'Expected the player and at least one opponent');
        const bodies=renders.filter(c=>c.meshInstances[0]?.skinInstance);
        assert.equal(bodies.length,actors.length);
        assert.ok(bodies.every(c=>c.meshInstances.length===1&&c.meshInstances[0].skinInstance?.boneTexture));
        assert.ok(actors.every((a:any)=>a.baseLayer?.playing&&a.layers.length>0));
        if(game==='boss-arena'&&mobile)assert.ok(bodies.every(c=>c.entity.name.endsWith('Low')));
        if(game==='crystal-arena'&&mobile)assert.ok(renders.some(c=>c.entity.name==='heroLow'));
      }
      suspend(true);
      app.tick(100);
      assert.deepEqual([updates,frames],[ticks,expected]);
      if (actor) assert.equal(actor.playing,false);
      suspend(false);
      app.tick(120);
      assert.deepEqual([updates,frames],[ticks+1,expected+1]);
      if (actor) assert.equal(actor.playing,true);
      suspend(false,{fps:'60'});
      app.tick(140);app.tick(157);
      assert.deepEqual([updates,frames],[ticks+3,expected+3]);
      clock.stop();
      app.tick(175);
      assert.deepEqual([updates,frames],[ticks+3,expected+3]);
      // Phone chrome and rotation can resize the view with no draw due.
      // Preserve the existing pixels until the very next presentation.
      assert.ok(resize);
      const width=canvas.width;
      canvas.clientWidth=460;resize();
      canvas.clientWidth=350;resize();
      app.tick(190);
      assert.equal(canvas.width,width);
      assert.equal(frames,expected+3);
      app.renderNextFrame=true;
      app.tick(208);
      assert.ok(canvas.width<width);
      assert.equal(frames,expected+4);
      doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
      doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
      app.tick(225);
      assert.equal(frames,expected+5,'returning to a paused game must redraw');
      const beforePreset=canvas.width;
      suspend(true,{scale:'50',shadows:'low'});
      app.tick(245);
      assert.ok(canvas.width<beforePreset);
      assert.equal(frames,expected+6,'resolution changes must repaint a stopped game');
      if(game.includes('boss-arena'))assert.equal(lights[0].castShadows,false);
      app.tick(253);
      assert.equal(frames,expected+6,'a paused resize must request only one draw');
      for(let i=0;i<2;i++){
        app.graphicsDevice.fire('devicelost');
        assert.equal(canvas.style.visibility,'hidden');
        app.renderNextFrame=false;
        app.graphicsDevice.fire('devicerestored');
        assert.equal(app.renderNextFrame,true);
        assert.deepEqual(scene.availability,i?[false,true,false]:[false]);
        app.tick(265+i*20);
        assert.notEqual(canvas.style.visibility,'hidden');
      }
      assert.deepEqual(scene.availability,[false,true,false,true]);
      assert.equal(frames,expected+8);
      assert.equal(updates,ticks+3,'redraws must not step the game');
    } finally {
      if (!scene.clock) clock.dispose();
      scene.dispose();
    }
    assert.ok(!app.graphicsDevice);
    assert.equal(resize,undefined);
  } finally {
    controller.abort();
    guest.runRegisteredSdkCleanups();
  }
}
