import { testSdkFactory, initOptions } from './playCanvasHarness';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity, EventHandler, LightComponent, Script, ScriptComponentSystem, LAYERID_UI } from 'playcanvas';
import { buildGuestAssetRuntimeScript } from '../assets/guestAssetRuntime';
import { createRuntimeDiagnosticsStore } from '../graphicsDiagnostics';
import { gameFrameName } from '../../../runtime/gameMode';
import { buildGuestPolicyAndDiagnosticsScript } from '../universal/sandboxBootstrap';
import { buildGuestSdkFactoryCode } from '../universal/guestSdkSource';
import { loadGuestSdkInMockEnv, nativeAppTest, performanceApp } from './playCanvasHarness';

const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));

test('A failed preparation aborts other required reads before reporting the original error',async()=>{
  const assetSource=buildGuestAssetRuntimeScript({tokenExpr:'"token"',methods:['readBytes'],
    manifest:[{path:'tile.png',mimeType:'image/png',byteLength:4}]});
  const {app,sdk,mockWindow,runCleanups}=performanceApp(loadGuestSdkInMockEnv({
    imports:['registerPlayCanvasApp','createLoop'],assetSource}));
  const loop=sdk.createLoop(()=>{}),api=mockWindow.StudyVerseAssets as any,messages:string[]=[];
  mockWindow.parent={postMessage:(message:{type:string})=>messages.push(message.type)};
  let stage!:AbortSignal;
  await assert.rejects(loop.prepare(app,async(_:unknown,signal:AbortSignal)=>{
    stage=signal;
    await Promise.all([api.readBytes('tile.png',{signal}),Promise.reject(Error('required resource failed'))]);
  }),/required resource failed/);
  assert.equal(stage.aborted,true);
  assert.equal(api.getStats().pendingRequests,0);
  assert.deepEqual(messages,['STUDYVERSE_ASSET_REQUEST','STUDYVERSE_ASSET_CANCEL']);
  loop.dispose();
  api.dispose();
  runCleanups();
});

function memoryDevice(bytes:number){
  return Object.assign(new EventHandler(),{deviceType:'webgpu',canvas:{},bytes,reads:0});
}
class MemoryApp extends EventHandler {
  autoRender=true;
  constructor(readonly graphicsDevice:ReturnType<typeof memoryDevice>){super();}
  get stats(){
    const d=this.graphicsDevice;
    return {get vramTotalBytes(){d.reads++;return d.bytes;}};
  }
  render(){this.fire('postrender');this.fire('frameend');}
}

test('A single native owner samples memory once and releases it across loss and teardown',()=>{
  const {sdk,bindPlayCanvas,stepRaf,runCleanups}=loadGuestSdkInMockEnv({deviceMemory:8});
  const tracker=sdk.createResourceTracker();
  const mib=1024**2;
  assert.equal(tracker.getStats().maxBytes,256*mib);
  const pc=bindPlayCanvas({AppBase:MemoryApp});
  const device=memoryDevice(240*mib);
  const app=new pc.AppBase(device), other=new pc.AppBase(device);
  assert.equal(sdk.registerPlayCanvasApp(app),app);
  assert.equal(sdk.registerPlayCanvasApp(app),app);
  assert.throws(()=>sdk.registerPlayCanvasApp(other),/active PlayCanvas/);
  app.render();
  assert.equal(device.reads,1);
  assert.equal(tracker.getStats().memoryPressure,true);
  device.fire('devicelost');
  assert.equal(tracker.getStats().memoryPressure,false);
  device.fire('devicerestored');
  stepRaf(16);app.render();
  assert.equal(tracker.getStats().memoryPressure,true);
  app.fire('destroy');
  assert.equal(tracker.getStats().memoryPressure,false);
  sdk.registerPlayCanvasApp(other);
  other.fire('destroy');
  runCleanups();
});

test('Pressure cleanup samples the owning device once per allocation and stops at 75% without another draw',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {sdk,bindPlayCanvas,mockWindow,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const mib=1024**2;
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:16*mib};
  const cache=sdk.createResourceTracker();
  const pc=bindPlayCanvas({AppBase:MemoryApp});
  const primary=memoryDevice(15*mib+mib/8);
  const a=sdk.registerPlayCanvasApp(new pc.AppBase(primary));
  const freed:number[]=[];
  for(let i=0;i<10;i++){
    const buffer={device:primary,numBytes:1.5*mib,destroy(){
      primary.bytes-=this.numBytes;
      freed.push(i);
    }};
    cache.retain(i,buffer,{category:'gpu'});
    if (!i) {
      cache.retain('alias',buffer,{category:'gpu'});
      cache.release('alias');
    }
    cache.release(i);
  }
  cache.retain('unrelated',{}, {category:'decoded',bytes:1024});
  cache.release('unrelated');
  a.render();
  assert.equal(cache.getStats().memoryPressure,true);
  t.mock.timers.tick(100);
  assert.deepEqual(freed,[0,1,2]);
  assert.equal(cache.getStats().entryCount,8);
  assert.equal(cache.getStats().memoryPressure,false);
  // Initial draw and preflight per device, then one read per GPU destruction.
  assert.equal(primary.reads,5);
  t.mock.timers.tick(500);
  assert.equal(primary.reads,5);
  a.fire('destroy');
});

test('An external native unload before the sweep prevents stale pressure eviction',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {sdk,app,runCleanups}=performanceApp();
  t.after(runCleanups);
  const cache=sdk.createResourceTracker();
  cache.retain('spare',{}, {category:'gpu',bytes:4096});
  cache.release('spare');
  app.stats.vramTotalBytes=1024**3;
  app.step(16);
  assert.equal(cache.getStats().memoryPressure,true);
  app.stats.vramTotalBytes=4096;
  t.mock.timers.tick(100);
  assert.equal(cache.getStats().memoryPressure,false);
  assert.equal(cache.getStats().entryCount,1);
  app.fire('destroy');
});

test('One shared profile respects low-power launch, overrides and listener teardown',()=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({
    launch:'sv-game:low-power:warm',deviceMemory:8,hardwareConcurrency:8,
  }));
  assert.equal(sdk.createQualityHelper,undefined);
  assert.doesNotMatch(testSdkFactory(),/recordFrameTime|graphicsListeners|slowSamplesToDowngrade/);
  assert.throws(()=>sdk.onPerformanceProfileChange(null),/listener/);
  let attempts=0;
  assert.throws(()=>sdk.onPerformanceProfileChange(()=>{attempts++;throw Error('setup');}),/setup/);
  const snapshots:unknown[]=[];
  const off=sdk.onPerformanceProfileChange((profile:unknown)=>snapshots.push(profile));
  const low=sdk.getPerformanceProfile();
  assert.equal(low.tier,'low');
  applyGraphics('high');
  const high=sdk.getPerformanceProfile();
  assert.equal(high.tier,'high');
  applyGraphics('high',{fps:'120'});
  applyGraphics('auto');
  off();off();
  applyGraphics('balanced');
  assert.deepEqual(snapshots,[low,high,low]);
  assert.equal(attempts,1);
  app.fire('destroy');runCleanups();
});

test('4.14 reports native zero and nonzero GPU data without tracker overrides or browser clocks',()=>{
  const {sdk,app,mockWindow,runCleanups}=performanceApp();
  const tracker=sdk.createResourceTracker();
  assert.equal(tracker.setReportedGpuBytes,undefined);
  assert.doesNotMatch(testSdkFactory(),
    /resourceReports|browserFrameClock|standaloneAudioContext|getGpuElapsedMs|setGpuElapsedMs|requestAnimationFrame/);
  const bytes:number[]=[];
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(p:{metrics?:Record<string,number>})=>{
    if (p.metrics?.fps) bytes.push(p.metrics.reportedGpuBytes);
  };
  for (const value of [4096,0]) {
    app.stats.vramTotalBytes=value;
    for(let i=0;i<65;i++) app.step(1000/60);
  }
  assert.deepEqual(bytes,[4096,0]);
  app.fire('destroy');runCleanups();
});

test('Idle sampling detaches from the native clock and preserves unrelated subscriptions',()=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  function hooks(){
    return ['frameupdate','update','prerender'].map(event=>app.hasEvent(event));
  }
  sdk.setAutomaticGraphics(false);
  assert.deepEqual(hooks(),[false,false,false]);
  for(let i=0;i<120;i++) app.step(1000/60);
  assert.equal(app.draws,120);
  // A previous manual draw cannot authorize a fresh sample on a skipped tick.
  const tracker=sdk.createResourceTracker();
  app.autoRender=false;
  app.stats.vramTotalBytes=1024**3;
  app.step(1100);
  assert.equal(tracker.getStats().memoryPressure,false);
  app.renderNextFrame=true;
  app.step(16);
  assert.equal(tracker.getStats().memoryPressure,true);
  app.autoRender=true;
  app.stats.vramTotalBytes=0;
  app.step(1100);
  const loop=sdk.createLoop(()=>{});
  for (let i=0;i<3;i++) {
    applyGraphics('high',{},true);
    assert.deepEqual(hooks(),[true,false,true]);
    applyGraphics('high');
    assert.deepEqual(hooks(),[false,false,false]);
    loop.start(app);
    loop.getStats();
    assert.deepEqual(hooks(),[true,true,false]);
    loop.pause();
    assert.deepEqual(hooks(),[false,false,false]);
    loop.resume();
    for(let j=0;j<4;j++) app.step(1000/60);
    assert.equal(loop.getStats().fps,60);
    loop.stop();
    assert.deepEqual(hooks(),[false,false,false]);
  }
  const project=app.on('prerender',()=>{});
  sdk.setAutomaticGraphics(true);
  sdk.setAutomaticGraphics(false);
  assert.equal(project.removed,false);
  project.off();
  app.fire('destroy');runCleanups();
});

test('Capacity and pressure eviction avoid full scans and sorting during asset turnover',t=>{
  let visits=0;
  class MeteredMap<K,V> extends Map<K,V>{
    override forEach(...args:Parameters<Map<K,V>['forEach']>){visits+=this.size;super.forEach(...args);}
    override values(){visits+=this.size;return super.values();}
    override entries(){visits+=this.size;return super.entries();}
    override [Symbol.iterator](){visits+=this.size;return super[Symbol.iterator]();}
  }
  const {sdk,setHidden,runCleanups}=loadGuestSdkInMockEnv({mapType:MeteredMap});
  t.after(runCleanups);
  const cache=sdk.createResourceTracker({maxEntries:256});
  const evicted:number[]=[];
  const add=(i:number)=>{
    cache.retain(i,{destroy(){evicted.push(i);}},{bytes:256,category:'gpu'});
    cache.release(i);
  };
  for(let i=0;i<256;i++) add(i);
  const source=buildGuestSdkFactoryCode(['createResourceTracker']);
  assert.doesNotMatch(source.slice(source.indexOf('function sweepMemory')),/\.sort\(/);
  visits=0;
  cache.pin(0);
  cache.get(1);
  for(let i=256;i<512;i++) add(i);
  assert.equal(evicted.length,256);
  assert.deepEqual(evicted.slice(0,3),[2,3,4]);
  assert.deepEqual(evicted.slice(-2),[1,256]);
  assert.ok(cache.get(0));
  setHidden(true);
  assert.equal(evicted.length,268);
  assert.equal(visits,0);
  runCleanups();
  assert.equal(new Set(evicted).size,512);
});

test('Global cleanup rechecks shared aliases, pins, replacements and reentrant disposal',async t=>{
  const {sdk,setHidden,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const a=sdk.createResourceTracker(),b=sdk.createResourceTracker({autoTrim:false});
  const freed:string[]=[];
  const shared={gpuSize:16,destroy(){freed.push('shared');}};
  const meta={category:'gpu',bytes:16};
  a.retain('first',{destroy(){freed.push('first');a.pin('next');}},meta);
  a.retain('next',{destroy(){freed.push('next');}},meta);
  a.retain('shared',shared,meta);
  b.retain('other',shared,meta);
  for (const key of ['first','next','shared']) a.release(key);
  b.release('other');
  setHidden(true);
  assert.deepEqual(freed,['first']);
  setHidden(false);
  b.dispose('other');
  a.unpin('next');
  a.retain('next',{destroy(){freed.push('replacement');}},meta);
  setHidden(true);
  assert.deepEqual(freed,['first','next','shared']);
  a.release('next');a.trim();
  assert.deepEqual(freed,['first','next','shared','replacement']);
  const pending=a.acquire('racing',()=>Promise.reject(Error('cancelled')),meta);
  a.retain('racing',shared,meta);a.release('racing');
  assert.equal(a.trim(),0);
  await assert.rejects(pending,/cancelled/);
  assert.equal(a.trim(),16);
  assert.equal(a.getStats().entryCount,0);
  runCleanups();
});

test('Native lighting capacity is authored directly and independent of graphics presets',()=>{
  for (const backend of ['webgl2','webgpu'] as const) {
    for (const [total,cell] of [[255,255],[16,16],[32,8],[255,12],[512,255]]) {
      const {create,applyGraphics,runCleanups}=nativeAppTest('',backend);
      const app=create();
      app.scene.lighting.maxLights=total;
      app.scene.lighting.maxLightsPerCell=cell;
      const limits=()=>[app.scene.lighting.maxLights,app.scene.lighting.maxLightsPerCell];
      assert.deepEqual(limits(),[total,cell]);
      for (const mode of ['battery','high']) {
        applyGraphics(mode);
        assert.deepEqual(limits(),[total,cell]);
      }
      app.destroy();runCleanups();
    }
  }
  const {pc,device,sdk,runCleanups}=nativeAppTest();
  const options=Object.assign(new pc.AppOptions(),{
    graphicsDevice:device,componentSystems:[pc.LightComponentSystem],devtools:false
  });
  const app=initOptions(sdk,pc,options);
  assert.equal(app.scene.lighting.maxLights,255);
  assert.equal(app.scene.lighting.maxLightsPerCell,255);
  app.destroy();runCleanups();
});

test('Particle suspension covers native additions and removals, preserving UI and paused components',t=>{
  const {sdk,create,pc,setHidden,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({particles:true});
  function effect(options={}){
    const e=new Entity('effect',app);
    e.addComponent('particlesystem',{numParticles:2,loop:true,...options});
    app.root.addChild(e);
    return e.particlesystem!;
  }
  const world=effect(), ui=effect({layers:[pc.LAYERID_UI]}), menu=effect();
  const manual=effect(), stopped=effect({autoPlay:false});
  manual.pause();
  sdk.registerGameplayMotion({particles:[world,manual,stopped]});
  const pause=t.mock.method(world,'pause');
  const check=(active:boolean)=>{
    const effects=[world,ui,menu,manual,stopped];
    const times=effects.map(c=>c.emitter!.simTimeTotal);
    app.update(1/60);
    assert.deepEqual(effects.map((c,i)=>c.emitter!.simTimeTotal>times[i]),[active,true,true,false,false]);
    assert.equal(world.isPlaying(),active);
    assert.ok(ui.isPlaying() && menu.isPlaying());
    assert.ok(!manual.isPlaying() && !stopped.isPlaying());
  };
  check(true);
  applyGraphics('high',{},false,true);
  check(false);
  const late=effect(), lateMenu=effect(), removed=effect();
  const resume=t.mock.method(removed,'resume');
  sdk.registerGameplayMotion({particles:[late,removed]});
  assert.ok(!late.isPlaying() && lateMenu.isPlaying());
  removed.entity.removeComponent('particlesystem');
  const removedUi=effect();
  removedUi.entity.removeComponent('particlesystem');
  setHidden(true);
  applyGraphics('auto');
  check(false);
  assert.equal(pause.mock.callCount(),1);
  assert.equal(late.emitter!.simTimeTotal,0);
  assert.ok(lateMenu.emitter!.simTimeTotal>0);
  setHidden(false);
  check(true);
  assert.ok(late.emitter!.simTimeTotal>0);
  assert.equal(resume.mock.callCount(),0);
  setHidden(true);
  app.destroy();runCleanups();
});

test('First particle activation during suspension respects autoplay, manual pause and ownership',t=>{
  const {sdk,create,applyGraphics,setHidden,runCleanups}=nativeAppTest();
  const app=create({particles:true});
  t.after(()=>{app.destroy();runCleanups();});
  const parent=new Entity('pool',app);
  parent.enabled=false;
  app.root.addChild(parent);
  function effect(root=app.root,enabled=false,autoPlay=true){
    const e=new Entity('effect',app);
    root.addChild(e);
    e.addComponent('particlesystem',{numParticles:2,loop:true,enabled,autoPlay});
    return e.particlesystem!;
  }
  const component=effect(), child=effect(parent,true), both=effect(parent);
  const manual=effect(parent,true), stopped=effect(parent,true,false), ui=effect(parent,true);
  const removed=effect(parent,true), released=effect(parent,true);
  manual.pause();
  const systems=app.systems.list.slice();
  const release=sdk.registerGameplayMotion({particles:[component,child,both,manual,stopped,removed]});
  applyGraphics('high',{},false,true);
  const extra=sdk.registerGameplayMotion({particles:[released,child]});
  removed.entity.removeComponent('particlesystem');
  extra();
  component.enabled=both.enabled=true;
  parent.enabled=true;
  const effects=[component,child,both,manual,stopped,ui,released];
  const advanced=()=>effects.map(c=>c.emitter!.simTimeTotal>0);
  setHidden(true);
  applyGraphics('high');
  for(let i=0;i<60;i++) app.update(1/60);
  assert.deepEqual(advanced(),[false,false,false,false,false,true,true]);
  setHidden(false);
  app.update(1/60);
  assert.deepEqual(advanced(),[true,true,true,false,false,true,true]);
  assert.deepEqual(app.systems.list,systems);
  release();
});

test('Dormant particles and shadows share one hierarchy observer and release it independently',t=>{
  const {sdk,create,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({particles:true});
  t.after(()=>{app.destroy();runCleanups();});
  const count=app.systems.list.length;
  const actor=new Entity('lamp',app);
  actor.enabled=false;
  app.root.addChild(actor);
  actor.addComponent('light',{type:'directional',castShadows:true,shadowResolution:2048});
  actor.addComponent('particlesystem',{numParticles:2});
  const light=actor.light!, effect=actor.particlesystem!;
  const shadows=sdk.registerGraphicsEffects({shadowLights:[light]});
  const release=sdk.registerGameplayMotion({particles:[effect]});
  applyGraphics('performance',{},false,true);
  assert.equal(app.systems.list.length,count+1);
  const clone=actor.clone();
  assert.deepEqual(Object.keys(clone.c).sort(),['light','particlesystem']);
  clone.destroy();
  actor.enabled=true;
  app.update(1/60);
  assert.equal(effect.emitter!.simTimeTotal,0);
  assert.equal(light.shadowResolution,512);
  actor.enabled=false;
  assert.equal(light.shadowResolution,2048);
  shadows();
  assert.equal(app.systems.list.length,count);
  actor.enabled=true;
  assert.equal(effect.isPlaying(),false);
  release();
  assert.equal(effect.isPlaying(),true);
});

test('Particle play and resume wait for the last hold and preserve manual pause and stop',()=>{
  const {sdk,create,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({particles:true});
  const effect=(autoPlay=true)=>{
    const e=new Entity('world',app);
    app.root.addChild(e);
    e.addComponent('particlesystem',{numParticles:2,loop:true,autoPlay});
    return e.particlesystem!;
  };
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  const playing=effect(), waiting=effect(false), manual=effect(), stopped=effect();
  const release=sdk.registerGameplayMotion({particles:[playing,waiting,manual,stopped]});
  loop.pause();
  const added=effect(false);
  // Re-author the group with the public PlayCanvas controls before the
  // next update, then capture its new playback intent under the same hold.
  release();
  waiting.play();
  playing.resume();
  manual.pause();
  stopped.stop();
  added.play();
  const effects=[playing,waiting,manual,stopped,added];
  sdk.registerGameplayMotion({particles:effects});
  const times=()=>effects.map(c=>c.emitter!.simTimeTotal);
  const before=times();
  for(let i=0;i<30;i++) app.update(1/60);
  applyGraphics('balanced',{},false,true);
  loop.resume();
  assert.equal(playing.isPlaying(),false);
  for(let i=0;i<30;i++) app.update(1/60);
  assert.deepEqual(times(),before);
  applyGraphics('auto');
  app.update(1/60);
  // PlayCanvas drains particles after stop() with looping disabled.
  assert.deepEqual(times().map((n,i)=>n>before[i]),[true,true,false,true,true]);
  assert.ok(!manual.isPlaying() && !stopped.emitter!.loop);
  loop.dispose();app.destroy();runCleanups();
});

test('Player status stays stable across frame reports and immediately publishes recovery and errors',()=>{
  let now=10000;
  const store=createRuntimeDiagnosticsStore(()=>now);
  store.setLaunchPhase('active');
  const initial=store.getStatus();
  let changes=0,frames=0;
  const off=store.subscribeStatus(()=>changes++);
  const unsubscribe=store.subscribe(()=>frames++);
  const report={stage:'render',severity:'info',code:'unknown_error'} as const;
  for (let i=1;i<=60;i++) {
    now+=1000;
    store.recordGuestDiagnostic({...report,metrics:{fps:i}});
  }
  assert.equal(frames,61);
  assert.equal(store.getSnapshot().fps,60);
  assert.equal(store.getStatus(),initial);
  assert.equal(changes,0);
  store.recordGuestDiagnostic({...report,recoveryStatus:'restoring'});
  assert.equal(store.getStatus().launchPhase,'restoring_graphics');
  store.recordGuestDiagnostic({...report,recoveryStatus:'restored'});
  assert.equal(store.getStatus().launchPhase,'active');
  store.recordGuestDiagnostic({...report,severity:'error'});
  assert.ok(store.getStatus().lastError);
  store.recordHostFailure({code:'capability_unsupported'});
  assert.equal(store.getStatus().launchPhase,'failed');
  store.reset();
  assert.equal(store.getStatus().lastError,null);
  assert.equal(changes,5);
  off();unsubscribe();
  store.setLaunchPhase('active');
  assert.equal(changes,5);
  assert.equal(store.getStatus().launchPhase,'active');
});

test('128 sprites and 128 particle systems share two native removal subscriptions across pauses',t=>{
  const {sdk,create,runCleanups,applyGraphics}=nativeAppTest();
  const app=create({sprites:true,particles:true});
  const spriteOn=t.mock.method(app.systems.sprite!,'on');
  const particleOn=t.mock.method(app.systems.particlesystem!,'on');
  const entities=Array.from({length:128},()=>{
    const e=new Entity('actor',app);
    app.root.addChild(e);
    e.addComponent('sprite');e.addComponent('particlesystem',{enabled:false});
    return e;
  });
  const sprites=entities.map(e=>e.sprite!),particles=entities.map(e=>e.particlesystem!);
  const release=sdk.registerGameplayMotion({sprites,particles});
  const second=sdk.registerGameplayMotion({sprites:[sprites[0]]});
  assert.equal(particleOn.mock.callCount(),1,'one removal subscription for the whole group');
  applyGraphics('high',{},false,true);
  applyGraphics('battery',{},false,true);
  const subscriptions=[...spriteOn.mock.calls,...particleOn.mock.calls].filter(c=>c.arguments[0]==='beforeremove');
  assert.equal(subscriptions.length,2);
  assert.ok([...sprites,...particles].every(c=>!c.hasEvent('beforeremove')));
  for (const e of entities) e.destroy();
  applyGraphics('high');
  assert.ok(subscriptions.every(c=>c.result?.removed));
  release();second();app.destroy();runCleanups();
});

test('Paused worlds defer optional reads until visible and still admit the destination',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {app,sdk,applyGraphics,setHidden,runCleanups}=performanceApp();
  t.after(runCleanups);
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  for (const manageGpuAssets of [false,true]) {
    const reads:string[]=[];
    const world=sdk.createWorldStreamer({app,manageGpuAssets,
      zones:[{id:'base',requiredAssets:['start'],optionalAssets:['scene'],neighbors:['next']},
        {id:'next',requiredAssets:['bridge','road'],optionalAssets:['birds']}],
      loadAsset(path:string,_signal:AbortSignal,priority:string){
        reads.push(priority+' '+path);
        return {gpuSize:4,destroy(){}};
      }
    });
    applyGraphics('auto',{},false,true);
    await world.transitionTo('base');
    t.mock.timers.tick(20);
    await turn();
    assert.deepEqual(reads,['required start']);
    assert.equal(world.getZoneState().activeReads,0);
    assert.equal(world.getZoneState().prefetchPaused,true);
    setHidden(true);
    applyGraphics('auto');
    await turn();
    assert.deepEqual(reads,['required start']);
    setHidden(false);
    // Pause between the queue waking and the loader actually starting.
    loop.pause();
    await turn();
    assert.deepEqual(reads,['required start']);
    await world.transitionTo('next');
    t.mock.timers.tick(20);
    await turn();
    assert.deepEqual(reads.slice(1).sort(),['required bridge','required road']);
    assert.equal(world.getZoneState().prefetchPaused,true);
    loop.resume();
    await turn();
    assert.equal(world.getZoneState().prefetchPaused,false);
    assert.deepEqual(reads.slice(3),['background birds']);
    assert.equal(world.getZoneState().queuedReads,0);
    world.dispose();
  }
  loop.dispose();app.fire('destroy');
});

test('Paused prefetch finishes in-flight reads, resumes once and cannot restart a disposed world',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {sdk,setHidden,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  let finish!:()=>void;
  const reads:string[]=[];
  const world=sdk.createWorldStreamer({
    zones:[{id:'base',optionalAssets:['first','later','last']}],
    loadAsset(path:string){
      reads.push(path);
      if (path==='first') return new Promise<void>(resolve=>{finish=resolve;});
      setHidden(true);
    }
  });
  await world.transitionTo('base');
  t.mock.timers.tick(20);
  await turn();
  setHidden(true);
  finish();
  await turn();
  assert.deepEqual(reads,['first']);
  assert.equal(world.getZoneState().residentAssets,1);
  setHidden(false);
  await turn();
  assert.deepEqual(reads,['first','later']);
  world.dispose();
  setHidden(false);
  await turn();
  assert.deepEqual(reads,['first','later']);
});

test('Staged loading waits without polling, handles cancellation and skips optional work under pressure',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const manifest=['a','b','c'].map(path=>({path,mimeType:'image/png',byteLength:1}));
  const assetSource=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest});
  const {sdk,app,mockWindow,setHidden,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({assetSource}));
  t.after(runCleanups);
  const assets=mockWindow.StudyVerseAssets as any;
  const reads:string[]=[];
  const load=(path:string,{priority}:{priority:string})=>reads.push(priority+' '+path);
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  loop.pause();
  const stage=await assets.loadProgressive({required:['a'],background:['b','c'],load});
  const advance=async()=>{t.mock.timers.tick(250);await turn();};
  await advance();
  assert.deepEqual(reads,['required a']);
  loop.resume();
  setHidden(true);
  await advance();
  assert.deepEqual(reads,['required a']);
  setHidden(false);
  await advance();
  assert.deepEqual(reads,['required a','background b']);
  applyGraphics('auto',{},false,true);
  await advance();
  assert.equal(reads.length,2);
  const other=await assets.loadProgressive({background:['a'],load});
  other.cancel();
  assert.equal((await other.finished).phase,'cancelled');
  assets.setMemoryPressure(true);
  assert.equal((await stage.finished).skipped,1);
  assets.setMemoryPressure(false);
  const final=await assets.loadProgressive({background:['c'],load});
  applyGraphics('auto');
  await advance();
  assert.equal((await final.finished).loaded,1);
  assert.deepEqual(reads,['required a','background b','background c']);
  loop.pause();
  const stopped=await assets.loadProgressive({background:['c'],load});
  assets.dispose();
  assert.equal((await stopped.finished).phase,'cancelled');
  loop.dispose();app.fire('destroy');
});

test('The destination fills the available read slots and never exceeds compact or pressure limits',async()=>{
  for (const [ram,pressure,expected] of [[8,0,4],[2,0,2],[8,1,2]]) {
    const {sdk,app,runCleanups}=performanceApp(loadGuestSdkInMockEnv({deviceMemory:ram}));
    if (pressure) {app.stats.vramTotalBytes=1024**3;app.step(16);}
    let active=0,peak=0;
    const world=sdk.createWorldStreamer({
      zones:[{id:'start',requiredAssets:Array.from({length:32},(_,i)=>'asset'+i)}],
      async loadAsset(_path:string,_signal:AbortSignal,priority:string) {
        assert.equal(priority,'required');
        peak=Math.max(peak,++active);await turn();active--;
      }
    });
    await world.transitionTo('start');
    assert.equal(peak,expected);
    assert.equal(world.getZoneState().residentAssets,32);
    world.dispose();app.fire('destroy');runCleanups();
  }
});

test('Interrupting parallel loads preserves the checkpoint, aborts siblings and permits retry',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const aborted:string[]=[],freed:string[]=[];
  let fail=true;
  const world=sdk.createWorldStreamer({
    zones:[{id:'start',requiredAssets:['bridge']},{id:'end',requiredAssets:['bridge','a','b','c','d','e']}],
    manageGpuAssets:true,maxPrefetch:0,
    async loadAsset(path:string,signal:AbortSignal){
      if (path!=='bridge' && fail) {
        if (path==='a') {await turn();throw Error('broken');}
        await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>{
          aborted.push(path);reject(Error('aborted'));
        },{once:true}));
      }
      return {gpuSize:4,destroy(){freed.push(path);}};
    }
  });
  await world.transitionTo('start');
  world.pinCheckpoint('start');
  await assert.rejects(world.transitionTo('end'),/broken/);
  await turn();
  assert.deepEqual(aborted.sort(),['b','c','d']);
  assert.equal(world.getZoneState().activeZoneId,'start');
  assert.equal(world.getZoneState().checkpointZoneId,'start');
  assert.equal(world.getZoneState().activeReads,0);
  assert.deepEqual(freed,[]);
  fail=false;
  await world.transitionTo('end');
  assert.equal(world.getZoneState().residentAssets,6);
  world.dispose();runCleanups();
  assert.deepEqual(freed.sort(),['a','b','bridge','c','d','e']);
});

test('Promoting a prefetched zone fills its remaining slots without restarting shared reads',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const requests=new Map<string,{priority:string,finish:()=>void}>();
  let started!:()=>void;
  const prefetch=new Promise<void>(resolve=>{started=resolve;});
  const world=sdk.createWorldStreamer({
    zones:[{id:'base',neighbors:['next']},{id:'next',requiredAssets:['a','b','c','d']}],
    loadAsset(path:string,_signal:AbortSignal,priority:string){
      assert.ok(!requests.has(path));
      return new Promise<void>(finish=>{
        requests.set(path,{priority,finish});
        if (requests.size===2) started();
      });
    }
  });
  await world.transitionTo('base');
  await prefetch;
  assert.equal(world.getZoneState().activeReads,2);
  assert.equal(world.getZoneState().queuedReads,2);
  const ready=world.transitionTo('next');
  await turn();
  assert.deepEqual(Array.from(requests.values(),r=>r.priority),['background','background','required','required']);
  assert.equal(world.getZoneState().activeReads,4);
  for(const path of ['c','b','d']) requests.get(path)!.finish();
  await turn();
  assert.equal(world.getZoneState().activeZoneId,'base');
  requests.get('a')!.finish();
  await ready;
  assert.equal(world.getZoneState().activeZoneId,'next');
  assert.equal(world.getZoneState().residentAssets,4);
});

test('Promoting a neighbor also waits for a queued dependency acquired by a later prefetch',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  let started!:()=>void;
  const prefetched=new Promise<void>(resolve=>{started=resolve;});
  const requests=new Map<string,()=>void>();
  const world=sdk.createWorldStreamer({
    zones:[{id:'base',neighbors:['next','other']},{id:'next',requiredAssets:['a','b','c','d','shared']},
      {id:'other',requiredAssets:['shared']}],
    loadAsset(path:string){
      assert.ok(!requests.has(path));
      return new Promise<void>(finish=>{
        requests.set(path,finish);
        if (requests.size===2) started();
      });
    }
  });
  await world.transitionTo('base');
  await prefetched;
  assert.equal(world.getZoneState().queuedReads,3);
  const next=world.transitionTo('next');
  await turn();
  for (const path of ['a','b','c','d']) requests.get(path)!();
  await turn();
  assert.equal(requests.size,5);
  assert.deepEqual(world.getZoneState().loadedZones,['base']);
  assert.equal(world.getZoneState().activeReads,1);
  requests.get('shared')!();
  await next;
  assert.equal(world.getZoneState().activeZoneId,'next');
  assert.equal(world.getZoneState().residentAssets,5);
});

test('A newer destination cancels abandoned reads, keeps shared work and admits no fifth load',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  let active=0,peak=0;
  const reads:string[]=[],aborts:string[]=[];
  const finish=new Map<string,()=>void>();
  const world=sdk.createWorldStreamer({
    zones:[{id:'a',requiredAssets:['common','b','c','d','e']},
      {id:'f',requiredAssets:['common','g','h','i']}],
    async loadAsset(path:string,signal:AbortSignal){
      reads.push(path);
      peak=Math.max(peak,++active);
      try {
        await new Promise<void>((resolve,reject)=>{
          finish.set(path,resolve);
          signal.addEventListener('abort',()=>{
            aborts.push(path);
            setImmediate(()=>reject(Error('aborted')));
          },{once:true});
        });
      } finally {active--;}
    }
  });
  const first=assert.rejects(world.transitionTo('a'),/aborted|cancelled/);
  await turn();
  const second=world.transitionTo('f');
  assert.deepEqual(reads,['common','b','c','d']);
  await first;
  await turn();
  assert.deepEqual(aborts,['b','c','d']);
  assert.deepEqual(reads,['common','b','c','d','g','h','i']);
  for(const path of ['g','h','i','common']) finish.get(path)!();
  await second;
  assert.equal(peak,4);
  assert.equal(world.getZoneState().activeZoneId,'f');
  assert.equal(world.getZoneState().residentAssets,4);
});

test('A destination waits for a shared read beyond its first window without restarting it',async t=>{
  for (const deviceMemory of [1,8]) {
    const {sdk,runCleanups}=loadGuestSdkInMockEnv({deviceMemory});
    t.after(runCleanups);
    const reads:string[]=[],aborted:string[]=[];
    let finish!:()=>void;
    const pending=new Promise<void>(resolve=>{finish=resolve;});
    const world=sdk.createWorldStreamer({
      zones:[{id:'old',requiredAssets:['common','unused']},
        {id:'new',requiredAssets:['a','b','c','d','common']}],
      async loadAsset(path:string,signal:AbortSignal){
        reads.push(path);
        if (path==='common' || path==='unused') await new Promise<void>((resolve,reject)=>{
          signal.addEventListener('abort',()=>{aborted.push(path);reject(Error('cancelled'));},{once:true});
          if (path==='common') pending.then(resolve);
        });
      }
    });
    const old=assert.rejects(world.transitionTo('old'),/cancelled/);
    await turn();
    const next=world.transitionTo('new');
    await old;
    await turn();
    assert.deepEqual(aborted,['unused']);
    assert.deepEqual(reads,['common','unused','a','b','c','d']);
    assert.equal(world.getZoneState().activeZoneId,null);
    assert.equal(world.getZoneState().activeReads,1);
    finish();
    await next;
    assert.equal(world.getZoneState().activeZoneId,'new');
    assert.equal(world.getZoneState().residentAssets,5);
    world.dispose();
  }
});

test('A shared failure outside the worker window immediately cancels the destination and allows retry',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const aborted:string[]=[];
  let fail!:(error:Error)=>void, retry=false;
  const world=sdk.createWorldStreamer({
    zones:[{id:'a',requiredAssets:['shared','unused']},{id:'b',requiredAssets:['w','x','y','z','shared']}],
    async loadAsset(path:string,signal:AbortSignal){
      if (retry) return;
      await new Promise<void>((_,reject)=>{
        if (path==='shared') fail=reject;
        signal.addEventListener('abort',()=>{aborted.push(path);reject(Error('cancelled'));},{once:true});
      });
    }
  });
  const old=assert.rejects(world.transitionTo('a'),/cancelled/);
  await turn();
  const next=assert.rejects(world.transitionTo('b'),/broken/);
  await old;
  await turn();
  fail(Error('broken'));
  await turn();
  assert.equal(world.getZoneState().pausedOnError,true);
  await next;
  assert.equal(world.getZoneState().activeReads,0);
  assert.ok(aborted.includes('unused') && aborted.includes('w'));
  retry=true;
  await world.transitionTo('b');
  assert.equal(world.getZoneState().residentAssets,5);
});

test('Compact transitions retain a ready shared upload in the last slot and release it once',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv({deviceMemory:1});
  t.after(runCleanups);
  const reads:string[]=[],freed:string[]=[];
  const world=sdk.createWorldStreamer({
    zones:[{id:'old',requiredAssets:['shared','unused']},{id:'new',requiredAssets:['a','b','shared']}],
    manageGpuAssets:true,
    async loadAsset(path:string,signal:AbortSignal){
      reads.push(path);
      if (path==='unused') await new Promise<void>((_,reject)=>
        signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true}));
      return {gpuSize:4,destroy(){freed.push(path);}};
    }
  });
  const old=assert.rejects(world.transitionTo('old'),/cancelled/);
  await turn();
  const original=world.getResource('shared');
  assert.ok(original);
  await world.transitionTo('new');
  await old;
  assert.equal(world.getResource('shared'),original);
  assert.deepEqual(reads,['shared','unused','a','b']);
  assert.deepEqual(freed,[]);
  world.dispose();
  assert.deepEqual(freed.sort(),['a','b','shared']);
});

test('A replacement canvas starts with fresh resolution timing after teardown',()=>{
  const env=loadGuestSdkInMockEnv({launch:'sv-game:default:warm'});
  const {sdk,applyGraphics,runCleanups}=env;
  const menu=performanceApp(env);
  applyGraphics('auto',{fps:'60',dynamic:'on'},true,false,true);
  for(let i=0;i<90;i++) menu.app.step(1000/60);
  assert.throws(()=>performanceApp(env),/already registered/);
  menu.app.fire('destroy');
  const scene=performanceApp(env);
  const loop=sdk.createLoop(()=>{});
  loop.start(scene.app);
  scene.app.stats.gpuFrameTime=27;
  for(let i=0;i<240;i++) scene.app.step(1000/30);
  assert.equal(scene.device.maxPixelRatio,0.6);
  assert.equal(loop.getStats().fps,30);
  scene.app.fire('destroy');
  runCleanups();
});

test('Live FPS avoids percentile sorting until a report or an explicit sample',()=>{
  let sorts=0;
  class Counter extends Float64Array {
    sort(){sorts++;return super.sort();}
  }
  const {sdk,app,runCleanups}=performanceApp(loadGuestSdkInMockEnv({floatType:Counter}));
  const loop=sdk.createLoop(()=>{},{emitTelemetry:false});
  loop.start(app);
  for(let i=0;i<180;i++) {
    app.step(1000/60);
    const stats=loop.getStats();
    if (i>0) assert.equal(stats.fps,60);
    assert.equal(stats.frameIntervalP95Ms,null);
  }
  assert.equal(sorts,0);
  for(let i=0;i<5;i++) assert.equal(loop.getStats({percentiles:true}).frameIntervalP95Ms,16.67);
  assert.equal(sorts,1);
  for(let i=0;i<120;i++) app.step(1000/30);
  assert.equal(loop.getStats().fps,30);
  assert.equal(loop.getStats().frameIntervalP95Ms,16.67);
  assert.equal(sorts,1);
  assert.equal(loop.getStats({percentiles:true}).frameIntervalP95Ms,33.33);
  assert.equal(sorts,2);
  loop.pause();
  loop.resume();
  assert.equal(loop.getStats().frameIntervalP95Ms,null);
  loop.dispose();
  const reporting=sdk.createLoop(()=>{});
  reporting.start(app);
  for(let i=0;i<65;i++) app.step(1000/60);
  assert.equal(reporting.getStats().frameIntervalP95Ms,16.67);
  assert.equal(sorts,3);
  app.fire('destroy');
  runCleanups();
});

test('Automatic uses a stable low-end target and respects explicit frame and quality choices',()=>{
  for(const [device,low] of [
    [{hardwareConcurrency:4,deviceMemory:4},true],
    [{hardwareConcurrency:4},false],
    [{hardwareConcurrency:8,deviceMemory:8},false],
    [{hardwareConcurrency:8,deviceMemory:8,launch:'sv-game:low-power:warm'},true],
  ] as const){
    const {app,sdk,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv(device));
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    function frames(){
      const initial=app.draws;
      for(let i=0;i<120;i++)app.step(1000/120);
      return app.draws-initial;
    }
    assert.equal(frames(),low?30:120);
    applyGraphics('auto',{fps:'unlimited'});
    assert.equal(frames(),120);
    applyGraphics('balanced');
    assert.equal(frames(),60);
    applyGraphics('auto');
    assert.equal(frames(),low?30:120);
    app.fire('destroy');runCleanups();
  }
});

test('Native requests cap a 120 Hz PlayCanvas clock without toggling automatic rendering each tick',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  let auto=true,writes=0,updates=0,callbacks=0;
  Object.defineProperty(app,'autoRender',{get:()=>auto,set:value=>{writes++;auto=value;}});
  app.on('update',()=>updates++);
  const loop=sdk.createLoop(()=>callbacks++);
  loop.start(app);
  applyGraphics('performance');
  loop.getStats();
  for (let i=0;i<240;i++) app.step(1000/120);
  assert.deepEqual([updates,callbacks,app.draws,writes,auto],[240,60,60,1,false]);
  assert.equal(loop.getStats().fps,30);
  loop.pause();
  app.step(20);
  assert.equal(app.draws,60);
  app.renderNextFrame=true;
  app.step(20);
  app.step(20);
  assert.equal(app.draws,61);
  loop.resume();
  app.step(20);
  assert.equal(app.draws,62);
  applyGraphics('auto',{fps:'unlimited'});
  assert.deepEqual([auto,writes],[true,2]);
  applyGraphics('balanced');
  sdk.setAutomaticGraphics(false);
  assert.deepEqual([auto,writes],[true,4]);
  app.fire('destroy');runCleanups();
});

test('A manual canvas created under a cap retains exclusive control of native draw requests',()=>{
  const env=loadGuestSdkInMockEnv();
  env.applyGraphics('performance');
  const {sdk,app,applyGraphics,runCleanups}=performanceApp(env);
  app.autoRender=false;
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  for (let i=0;i<12;i++) app.step(34);
  assert.equal(app.draws,0);
  app.renderNextFrame=true;
  app.step(34);
  applyGraphics('auto');
  app.step(34);
  assert.equal(app.draws,1);
  assert.equal(app.autoRender,false);
  app.fire('destroy');runCleanups();
});

test('Only a visible overlay or active profile reader measures scene preparation',()=>{
  let reads=0;
  const {app,sdk,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({clockRead:()=>reads++}));
  const normal=sdk.createLoop(()=>{},{emitTelemetry:false});
  normal.start(app);
  applyGraphics('high');
  app.step(17);
  const measure=()=>{
    reads=0;
    for (let i=0;i<120;i++) app.step(1000/60);
    return reads;
  };
  assert.equal(measure(),0);
  assert.equal(normal.getStats().cpuSubmissionMs,null);
  assert.equal(measure(),120);
  assert.equal(app.hasEvent('prerender'),false);
  applyGraphics('high',{},true);
  assert.equal(measure(),360);
  assert.equal(normal.getStats().cpuSubmissionMs,0);
  const profiled=sdk.createLoop(()=>{},{profile:true});
  profiled.start(app);
  applyGraphics('high');
  app.step(17);
  assert.equal(profiled.getStats().cpuSubmissionMs,null);
  app.step(17);
  assert.equal(profiled.getStats().cpuSubmissionMs,0);
  profiled.pause();
  assert.equal(app.hasEvent('prerender'),false);
  assert.equal(normal.getStats().cpuSubmissionMs,null,'do not publish stale profiling data');
  assert.equal(measure(),120);
  profiled.resume();
  assert.equal(app.hasEvent('prerender'),true);
  profiled.dispose();
  assert.equal(app.hasEvent('prerender'),false);
  app.fire('destroy');runCleanups();
});

test('Overlapping light groups keep one shadow schedule until the final release',t=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const light=Object.assign(new EventHandler(),{system:{app},type:'spot',enabled:true,
    shadowResolution:256,castShadows:true,shadowUpdateMode:2});
  const watch=t.mock.method(light,'once');
  let updates=0;
  app.on('postrender',()=>{
    if (light.shadowUpdateMode!==0) updates++;
    if (light.shadowUpdateMode===1) light.shadowUpdateMode=0;
  });
  const count=()=>{
    updates=0;
    for (let i=0;i<12;i++) app.render();
    return updates;
  };
  const options={shadowLights:[light,light],shadowInterval:3};
  const first=sdk.registerGraphicsEffects(options);
  applyGraphics('high',{shadows:'low'});
  app.render();
  const second=sdk.registerGraphicsEffects(options);
  assert.equal(watch.mock.callCount(),1);
  assert.equal(count(),4);
  first();first();
  assert.equal(count(),4);
  assert.equal(light.shadowResolution,256);
  applyGraphics('high',{shadows:'medium'});
  assert.equal(light.shadowResolution,1024);
  second();
  assert.deepEqual([count(),light.shadowResolution,light.shadowUpdateMode],[12,256,2]);
  assert.equal(light.hasEvent('beforeremove'),false);

  const stale=sdk.registerGraphicsEffects(options),alsoStale=sdk.registerGraphicsEffects(options);
  light.fire('beforeremove');
  assert.equal(light.shadowResolution,256);
  const current=sdk.registerGraphicsEffects(options);
  stale();alsoStale();
  assert.equal(light.shadowResolution,1024);
  app.fire('destroy');
  assert.equal(light.hasEvent('beforeremove'),false);
  current();
});

test('Sharing a CameraFrame preserves authored sampling and scale in either release order',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const camera=new EventHandler(),watch=t.mock.method(camera,'once');
  let commits=0;
  const rendering={samples:1,renderTargetScale:.8};
  const frame={app,cameraComponent:camera,rendering,update(){commits++;}};
  for (const reverse of [true,false]) {
    const a=sdk.registerGraphicsEffects({cameraFrame:frame});
    applyGraphics('performance',{scale:'50',antiAliasing:'high'});
    const before=commits,calls=watch.mock.callCount();
    const b=sdk.registerGraphicsEffects({cameraFrame:frame});
    assert.throws(()=>sdk.registerGraphicsEffects({cameraFrame:frame,sceneScale:false}),/same graphics settings/);
    const light={system:{app},shadowUpdateMode:2,shadowResolution:512,castShadows:true};
    const off=sdk.registerGraphicsEffects({shadowLights:[light],shadowInterval:1});
    assert.throws(()=>sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:[light],shadowInterval:3}),
      /same graphics settings/);
    off();
    const [first,last]=reverse ? [b,a] : [a,b];
    first();
    assert.equal(watch.mock.callCount(),calls);
    assert.equal(commits,before);
    assert.deepEqual(rendering,{samples:4,renderTargetScale:.4});
    applyGraphics('high',{antiAliasing:'off'});
    assert.equal(commits,before+1);
    applyGraphics('performance',{scale:'50',antiAliasing:'high'});
    last();last();
    assert.deepEqual(rendering,{samples:1,renderTargetScale:.8});
    assert.equal(camera.hasEvent('beforeremove'),false);
    assert.equal(commits,before+3);
  }
  app.fire('destroy');
});

test('Host pause unbinds SDK update and input handles without touching native listeners or reviving a paused sibling',t=>{
  const {app,sdk,applyGraphics,setHidden,runCleanups}=performanceApp();
  t.after(runCleanups);
  const keyboard=new EventHandler();
  Object.assign(app,{keyboard});
  let ticks=0,siblingTicks=0,uiTicks=0;
  const loop=sdk.createLoop(()=>ticks++,{inputEvents:{keydown:()=>1}});
  const sibling=sdk.createLoop(()=>siblingTicks++);
  loop.start(app);
  const pause=(paused:boolean)=>applyGraphics('auto',{},false,paused);
  for(let i=0;i<3;i++){
    pause(true);
    if (!i) {sibling.start(app);sibling.pause();}
    assert.equal(app.hasEvent('update'),false);
    assert.equal(keyboard.hasEvent('keydown'),false);
    const ui=app.on('update',()=>uiTicks++);
    for(let j=0;j<30;j++) app.step(17);
    ui.off();
    assert.equal(uiTicks,30*(i+1));
    setHidden(true);
    pause(false);
    assert.equal(app.hasEvent('update'),false);
    setHidden(false);
    pause(false);
    assert.ok(keyboard.hasEvent('keydown'));
    app.step(17);
    assert.equal(ticks,i+1);
    assert.equal(siblingTicks,0);
  }
  loop.dispose();sibling.dispose();
  assert.ok(!app.hasEvent('update') && !keyboard.hasEvent('keydown'));
  app.fire('destroy');
});

test('Only Live Test and an open player overlay submit periodic frame reports',t=>{
  let sorts=0,reports=0;
  class Counter extends Float64Array {
    sort(){sorts++;return super.sort();}
  }
  const {app,sdk,applyGraphics,profiler,runCleanups,mockWindow}=performanceApp(
    loadGuestSdkInMockEnv({floatType:Counter}));
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(payload:{stage:string})=>{
    if(payload.stage==='render') reports++;
  };
  const run=()=>{for(let i=0;i<130;i++) app.step(16);};
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  run();
  assert.deepEqual([reports,sorts],[2,2]);
  applyGraphics('high',{fps:'unlimited'});
  assert.equal(app.hasEvent('frameend'),false);
  run();
  assert.deepEqual([reports,sorts],[2,2]);
  applyGraphics('high',{fps:'unlimited'},true);
  assert.equal(profiler.enabled,true);
  run();
  assert.deepEqual([reports,sorts],[4,4]);
  applyGraphics('high',{fps:'unlimited'});
  assert.equal(profiler.enabled,false);
  assert.equal(app.hasEvent('frameend'),false);
  run();
  assert.equal(loop.getStats().fps,0);
  run();
  assert.equal(loop.getStats().fps,62.5);
  assert.deepEqual([reports,sorts],[4,4]);
  assert.equal(loop.getStats({percentiles:true}).frameIntervalP95Ms,16);
  assert.equal(sorts,5);
  loop.dispose();
  run();
  assert.equal(app.hasEvent('frameend'),false);
  assert.equal(reports,4);
  app.fire('destroy');
});

for(const selfPause of [false,true]) test('A session menu receives one bounded, pre-pause frame snapshot, game paused '+selfPause,t=>{
  let sorts=0,reports=0;
  class Counter extends Float64Array {
    sort(){sorts++;return super.sort();}
  }
  const {app,sdk,applyGraphics,profiler,runCleanups,mockWindow}=performanceApp(
    loadGuestSdkInMockEnv({floatType:Counter}));
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=()=>reports++;
  const preset=(paused:boolean)=>applyGraphics('performance',{},false,paused,true,true).reply as
    {menuStats?:{fps:number,frameIntervalP95Ms:number,engineFps?:number}};
  Object.assign(app.stats,{fps:60,drawCallCount:9});
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  preset(false);
  for(let i=0;i<240;i++) app.step(1000/60);
  assert.deepEqual([app.draws,reports,sorts,profiler.enabled],[120,0,0,false]);
  if(selfPause) loop.pause();
  const stats=preset(true).menuStats!;
  assert.equal(stats.fps,30);
  assert.equal(stats.frameIntervalP95Ms,33.33);
  if(!selfPause) assert.equal(stats.engineFps,60);
  assert.equal(app.hasEvent('frameend'),false);
  assert.equal(preset(true).menuStats,undefined);
  assert.deepEqual([reports,sorts],[0,1]);
  app.step(6000);
  preset(false);
  if(selfPause) loop.resume();
  for(let i=0;i<12;i++) app.step(40);
  assert.equal(preset(true).menuStats?.fps,25);
  assert.deepEqual([reports,sorts],[0,2]);
  loop.dispose();app.fire('destroy');
});

test('Manual graphics without telemetry keep only the native postrender memory sample',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const hooks=()=>['framerender','frameend','frameupdate','postrender'].map(event=>app.hasEvent(event));
  app.autoRender=false;
  sdk.setAutomaticGraphics(false);
  assert.deepEqual(hooks(),[false,false,false,true]);
  const before=app.draws;
  for (let i=0;i<20;i++) app.step(16);
  assert.equal(app.draws,before);
  app.renderNextFrame=true;
  app.step(16);
  assert.equal(app.draws,before+1);
  applyGraphics('auto',{},false,true);
  assert.deepEqual(hooks(),[false,false,false,false]);
  applyGraphics('auto',{},false,false);
  assert.deepEqual(hooks(),[false,false,false,true]);
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  assert.deepEqual(hooks(),[false,false,false,true]);
  loop.getStats();
  assert.deepEqual(hooks(),[true,true,true,true]);
  loop.dispose();
  assert.deepEqual(hooks(),[false,false,false,true]);
  sdk.setAutomaticGraphics(true);
  assert.deepEqual(hooks(),[true,false,false,true]);
  applyGraphics('auto',{},true);
  assert.deepEqual(hooks(),[true,true,true,true]);
  app.fire('destroy');
  assert.ok(!hooks().some(Boolean));
});

test('Suspension releases presentation events and leaves native one-shot UI draws alone',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const events=['framerender','postrender','frameend','frameupdate'];
  const hooks=()=>events.map(event=>app.hasEvent(event));
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  loop.getStats();
  for (const host of [true,false,true]) {
    const pause=(on:boolean)=>host ? applyGraphics('auto',{},false,on) : on ? loop.pause() : loop.resume();
    const before=app.draws;
    pause(true);
    assert.deepEqual(hooks(),[false,false,false,false]);
    let native=0;
    const handle=app.on('frameend',()=>native++);
    app.renderNextFrame=true;
    for(let i=0;i<30;i++)app.step(17);
    assert.equal(native,30);
    assert.equal(app.draws,before+1);
    pause(false);
    assert.deepEqual(hooks(),[true,true,true,true]);
    app.step(17);
    assert.equal(native,31);
    assert.equal(app.draws,before+2);
    handle.off();
  }
  loop.dispose();
  app.fire('destroy');
  assert.ok(!hooks().some(Boolean));
});

test('The guest owns one message listener only while broker transfers are pending',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const manifest=Array.from({length:5},(_,i)=>({
    path:'data'+i+'.bin',mimeType:'application/octet-stream',byteLength:4
  }));
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest});
  const handlers=new Set<(event:unknown)=>void>();
  const requests:Record<string,unknown>[]=[];
  let adds=0,removes=0,fail=false;
  const win={
    __STUDYVERSE_POLICY__:{v2RangeSupported:true},
    addEventListener(name:string,fn:(event:unknown)=>void){
      if (name==='message') {adds++;handlers.add(fn);}
    },
    removeEventListener(name:string,fn:(event:unknown)=>void){
      if (name==='message') {removes++;handlers.delete(fn);}
    },
    parent:{postMessage(msg:Record<string,unknown>){
      if (fail) throw Error('Disconnected');
      if (msg.type!=='STUDYVERSE_ASSET_CANCEL') requests.push(msg);
    }}
  };
  const api=new Function('window',script+';return window.StudyVerseAssets;')(win);
  t.after(()=>api.dispose());
  const deliver=(i:number,fields={})=>{
    const data={...requests[i],type:'STUDYVERSE_ASSET_RESPONSE',byteLength:4,buffer:new ArrayBuffer(4),...fields};
    for (const handle of handlers) handle({source:win.parent,data});
  };
  assert.equal(adds,0);
  const reads=manifest.map(({path})=>api.readBytes(path));
  const same=api.readBytes(manifest[0].path);
  assert.deepEqual([requests.length,adds,handlers.size],[4,1,1]);
  deliver(0,{token:'wrong'});
  assert.equal(requests.length,4);
  deliver(0);
  assert.deepEqual([requests.length,adds,removes],[5,1,0]);
  for (let i=1;i<5;i++) deliver(i);
  await Promise.all([...reads,same]);
  assert.deepEqual([adds,removes,handlers.size],[1,1,0]);
  const {path}=manifest[0];
  await api.readBytes(path);
  await api.readRange(path,0,2);
  assert.equal(adds,1);
  const range=api.readRange(path,0,2,{cache:false});
  deliver(5,{type:'STUDYVERSE_ASSET_RANGE_RESPONSE',totalByteLength:4,buffer:new ArrayBuffer(2)});
  assert.equal((await range).length,2);
  assert.equal(handlers.size,0);
  const controller=new AbortController();
  const cancelled=api.readBytes(path,{cache:false,signal:controller.signal});
  controller.abort();
  await assert.rejects(cancelled,/aborted/);
  assert.equal(handlers.size,0);
  const timeout=api.readBytes(path,{cache:false});
  t.mock.timers.tick(30000);
  await assert.rejects(timeout,/timed out/);
  assert.equal(handlers.size,0);
  fail=true;
  await assert.rejects(api.readBytes(path,{cache:false}),/Unable to request/);
  fail=false;
  const pending=api.readBytes(path,{cache:false});
  api.dispose();
  await assert.rejects(pending,/disposed/);
  assert.deepEqual([adds,removes,handlers.size],[6,6,0]);
});

test('Streaming defers speculative chunks across host, visibility and loop pauses while serving explicit demand',async t=>{
  const mib=1024**2;
  const assetSource=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest:[
    {path:'map.bin',mimeType:'application/octet-stream',byteLength:6*mib}
  ]})+'window.deliver=__onAssetBrokerMessage;';
  const {sdk,app,mockWindow,applyGraphics,setHidden,runCleanups}=performanceApp(
    loadGuestSdkInMockEnv({assetSource,deviceMemory:8}));
  t.after(runCleanups);
  const assets=mockWindow.StudyVerseAssets as any;
  t.after(()=>assets.dispose());
  const offsets:number[]=[];
  const parent=mockWindow.parent as {postMessage:(msg:any)=>void};
  parent.postMessage=msg=>{
    if (msg.type!=='STUDYVERSE_ASSET_RANGE_REQUEST') return;
    offsets.push(msg.offset/mib);
    queueMicrotask(()=> (mockWindow.deliver as Function)({source:parent,data:{...msg,
      type:'STUDYVERSE_ASSET_RANGE_RESPONSE',buffer:new ArrayBuffer(msg.length),totalByteLength:6*mib}}));
  };
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  const stream=assets.streamBytes('map.bin',{readAhead:true});
  applyGraphics('auto',{},false,true);
  await stream.next();await turn();
  assert.deepEqual(offsets,[0]);
  setHidden(true);
  applyGraphics('auto');
  await stream.next();await turn();
  assert.deepEqual(offsets,[0,1]);
  loop.pause();
  setHidden(false);
  await stream.next();await turn();
  assert.deepEqual(offsets,[0,1,2]);
  loop.resume();
  await stream.next();await turn();
  assert.deepEqual(offsets,[0,1,2,3,4]);
  loop.pause();
  await stream.next();await turn();
  assert.equal(offsets.length,5);
  await stream.return();
  loop.dispose();app.fire('destroy');
});

test('A delayed PlayCanvas device answers only the latest preset after scene setup',async t=>{
  const env=loadGuestSdkInMockEnv();
  t.after(env.runCleanups);
  const previous=env.applyGraphics('performance');
  const current=env.applyGraphics('battery',{antiAliasing:'high'});
  assert.deepEqual(previous,{closed:true,reply:undefined});
  await turn();
  assert.equal(current.closed,false);
  const {sdk,app}=performanceApp(env);
  const rendering={renderTargetScale:1,samples:1};
  const release=sdk.registerGraphicsEffects({cameraFrame:{app,rendering,update(){}}});
  await turn();
  assert.deepEqual(current,{closed:true,reply:{status:'applied',fps:true,resolution:true,
    advanced:{fps:true,scale:true,dynamic:true,texture:false,shadows:false,antiAliasing:true}}});
  assert.deepEqual(rendering,{renderTargetScale:.6,samples:4});
  release();
  app.fire('destroy');
  const pending=env.applyGraphics('auto');
  env.runCleanups();
  assert.deepEqual(pending,{closed:true,reply:undefined});
});

test('Performance presets apply Low only to registered effects and restore each authored value',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const lighting={shadowAtlasResolution:4096};
  Object.assign(app.scene,{clusteredLightingEnabled:true,lighting});
  const sun={system:{app},type:'directional',castShadows:true,shadowResolution:2048};
  const small={...sun,castShadows:false,shadowResolution:256};
  const spot={...sun,type:'spot'};
  const other={...sun};
  const frame={app,rendering:{samples:4,renderTargetScale:1},update(){}};
  const changes:(string|null)[]=[];
  const observer=sdk.registerGraphicsEffects({shadows:(level:string|null)=>changes.push(level)});
  const release=sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:[sun,small,spot]});
  const values=()=>[frame.rendering.samples,sun.shadowResolution,lighting.shadowAtlasResolution];
  const authored=[4,2048,4096],low=[1,512,512];
  applyGraphics('performance');
  assert.deepEqual(values(),low);
  assert.equal(other.shadowResolution,2048);
  assert.equal(spot.shadowResolution,2048);
  assert.deepEqual([small.castShadows,small.shadowResolution],[false,256]);
  applyGraphics('battery');
  assert.deepEqual(values(),low);
  assert.deepEqual(changes,['low'],'switching presets does not reapply identical effects');
  applyGraphics('battery',{antiAliasing:'high'});
  assert.deepEqual(values(),[4,512,512]);
  applyGraphics('performance',{shadows:'high'});
  assert.deepEqual(values(),[1,2048,2048]);
  applyGraphics('performance',{shadows:'off'});
  assert.equal(sun.castShadows,false);
  applyGraphics('performance');
  assert.equal(sun.castShadows,true);
  assert.deepEqual(values(),low);
  sdk.setAutomaticGraphics(false);
  assert.deepEqual(values(),authored);
  sdk.setAutomaticGraphics(true);
  assert.deepEqual(values(),low);
  applyGraphics('balanced');
  assert.deepEqual(values(),authored);
  applyGraphics('battery');
  release();observer();
  assert.deepEqual(values(),authored);
  app.fire('destroy');
});

for(const mode of ['battery','performance']) test('Late camera registration preserves existing SMAA on '+mode,t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics(mode);
  const taa={enabled:true},smaa={enabled:true};
  const frame={app,rendering:{samples:4},taa,getEffect:()=>smaa,update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[1,false,true]);
  applyGraphics(mode,{antiAliasing:'off'});
  assert.equal(smaa.enabled,false);
  applyGraphics('high');
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[4,true,true]);
  off();app.fire('destroy');
});

test('Graphics presets return structured capabilities and apply Battery Saver directly',t=>{
  const {app,device,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  assert.deepEqual(applyGraphics('unknown').reply,{status:'unsupported'});
  assert.deepEqual(applyGraphics('battery').reply,{status:'applied',fps:true,resolution:true,
    advanced:{fps:true,scale:true,dynamic:true,texture:false,shadows:false,antiAliasing:false}});
  assert.equal(device.maxPixelRatio,.6);
  for (let i=0;i<120;i++) app.step(1000/120);
  assert.equal(app.draws,30);
  applyGraphics('performance');
  assert.equal(device.maxPixelRatio,.75);
  app.fire('destroy');
});

test('Six managed spotlights warm together and then refresh in pairs on rendered frames only',()=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  applyGraphics('high');
  const lights=Array.from({length:6},()=>({system:{app},type:'spot',shadowResolution:512,
    enabled:true,castShadows:true,shadowUpdateMode:2}));
  const cached={...lights[0],shadowUpdateMode:0}, once={...lights[0],shadowUpdateMode:1};
  const release=sdk.registerGraphicsEffects({shadowLights:[...lights,cached,once],shadowInterval:3});
  const draws:number[][]=[];
  // Read the submitted modes after all prerender hooks, including reattached ones.
  app.on('postrender',()=>{
    const indices:number[]=[];
    lights.forEach((light,i)=>{
      if (light.shadowUpdateMode===1) {
        indices.push(i);
        light.shadowUpdateMode=0;
      }
    });
    draws.push(indices);
  });
  for(let i=0;i<20;i++) app.step(1000/120);
  const phase=[[1,4],[2,5],[0,3]];
  assert.deepEqual(draws,[[0,1,2,3,4,5],...phase,...phase,...phase]);
  assert.equal(cached.shadowUpdateMode,0);
  assert.equal(once.shadowUpdateMode,1);
  sdk.setAutomaticGraphics(false);
  assert.ok(lights.every(l=>l.shadowUpdateMode===2));
  sdk.setAutomaticGraphics(true);
  app.step(17);
  assert.deepEqual(draws.at(-1),[0,1,2,3,4,5]);
  release();
  assert.ok(lights.every(l=>l.shadowUpdateMode===2));
  app.fire('destroy');runCleanups();
});

test('Workers release cleanup and owned URLs once, including failure and sandbox shutdown',()=>{
  const {sdk,cleanupCount,runCleanups,revokedUrls,createdWorkers,TrackedWorker}=
    loadGuestSdkInMockEnv({withWorkerMock:true});
  const base=cleanupCount();
  for (let i=0;i<100;i++) {
    const worker=sdk.createWorker('self.onmessage=()=>{}');
    assert.equal(cleanupCount(),base+1);
    worker.terminate();
    worker.terminate();
  }
  assert.equal(cleanupCount(),base);
  sdk.createWorker('blob:project-owned').terminate();
  new TrackedWorker('blob:project-direct');
  sdk.createWorker('self.onmessage=()=>{}');
  assert.equal(cleanupCount(),base+2);
  runCleanups();
  assert.ok(createdWorkers.every(worker=>worker.terminated));
  assert.equal(revokedUrls.length,101);
  assert.equal(new Set(revokedUrls).size,101);
  assert.ok(revokedUrls.every(url=>url.startsWith('blob:null/mock-')));
  const bad=loadGuestSdkInMockEnv({withWorkerMock:true,failWorker:true});
  const initial=bad.cleanupCount();
  for (const script of ['self.close()','blob:owned-by-caller'])
    assert.throws(()=>bad.sdk.createWorker(script),/creation failed/);
  assert.equal(bad.cleanupCount(),initial);
  bad.runCleanups();
  assert.equal(bad.revokedUrls.length,1);
});

test('Pools release empty registrations and reacquire safely during disposal',()=>{
  const {sdk,cleanupCount,runCleanups}=loadGuestSdkInMockEnv();
  const initial=cleanupCount();
  for(let i=0;i<100;i++) {
    const pool=sdk.createObjectPool(()=>({}));
    assert.equal(cleanupCount(),initial);
    pool.acquire();pool.releaseAll();
    assert.equal(cleanupCount(),initial+1);
    pool.clear();pool.clear();
    assert.equal(cleanupCount(),initial);
  }
  let freed=0;
  const pool=sdk.createObjectPool(()=>({}),{disposeItem(){if (++freed===1) pool.acquire();}});
  pool.acquire();
  pool.clear();
  assert.equal(cleanupCount(),initial+1);
  assert.equal(pool.stats().active,1);
  runCleanups();
  assert.equal(freed,2);
  assert.equal(cleanupCount(),0);
});

test('A failed resize notification keeps the native app registered through pause and shutdown',t=>{
  const {sdk,device,applyGraphics,runCleanups,create,mockWindow}=nativeAppTest();
  mockWindow.devicePixelRatio=1;
  Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600,style:{width:'100%',height:'100%'}});
  const app=create({scene:'procedural'});
  t.after(()=>{runCleanups();if(app.graphicsDevice)app.destroy();});
  app.start();
  let destroyed=0,ticks=0,warnings=0;
  const widths:number[]=[];
  app.on('destroy',()=>destroyed++);
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(m:{severity:string})=>{
    if(m.severity==='warn') warnings++;
    return true;
  };
  applyGraphics('high');
  const loop=sdk.createLoop(()=>ticks++);
  loop.start(app);
  sdk.observeViewport(app,({backingWidth}:{backingWidth:number})=>{
    widths.push(backingWidth);
    if(widths.length===2) throw Error('Game resize failed');
  });
  app.update(1/60);
  assert.equal(applyGraphics('battery').closed,true);
  assert.equal(sdk.isGameplayPaused(),false);
  assert.equal(warnings,1);
  applyGraphics('battery',{},false,true);
  app.update(1/60);
  assert.equal(ticks,1);
  applyGraphics('high');
  app.update(1/60);
  assert.equal(ticks,2);
  assert.deepEqual(widths,[800,480,800]);
  runCleanups();
  assert.equal(destroyed,1);
  assert.ok(!app.graphicsDevice);
  assert.equal(device.hasEvent('resizecanvas'),false);
});

test('Hidden and lost surfaces defer preset, limits and observer resizes to one visible draw',t=>{
  let notify!:()=>void;
  class Observer {constructor(callback:()=>void){notify=callback;} observe(){} disconnect(){}}
  const {app,device,sdk,applyGraphics,runCleanups,setHidden}=performanceApp(loadGuestSdkInMockEnv({
    observer:Observer,devicePixelRatio:1
  }));
  t.after(runCleanups);
  app.autoRender=false;
  const canvas=Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600});
  const calls:number[]=[],sizes:number[]=[];
  Object.assign(device,{resizeCanvas(w:number,h:number){
    canvas.width=Math.floor(w*device.maxPixelRatio);
    canvas.height=Math.floor(h*device.maxPixelRatio);
    calls.push(canvas.width);
  }});
  Object.assign(app,{setCanvasResolution(mode:string){app.resolutionMode=mode;}});
  const view=sdk.observeViewport(app,({backingWidth}:{backingWidth:number})=>sizes.push(backingWidth),{resizeOnDraw:true});
  calls.length=0;
  setHidden(true);
  applyGraphics('auto',{scale:'75'});
  canvas.clientWidth=640;notify();
  assert.equal(view.setLimits({scale:.8}),null);
  app.renderNextFrame=true;app.step(16);
  assert.deepEqual(calls,[]);
  device.contextLost=true;
  setHidden(false);
  applyGraphics('auto',{scale:'50'});
  canvas.clientWidth=500;notify();
  assert.deepEqual(sizes,[800]);
  device.contextLost=false;
  app.step(16);
  assert.equal(canvas.width,800);
  app.renderNextFrame=true;app.step(16);
  assert.deepEqual(calls,[200]);
  assert.deepEqual(sizes,[800,200]);
  device.contextLost=true;
  applyGraphics('auto',{scale:'100'});
  assert.deepEqual(calls,[200]);
  device.contextLost=false;
  app.renderNextFrame=true;app.step(16);
  assert.deepEqual(calls,[200,400]);
  view.dispose();
  app.fire('destroy');
});

test('Deferred viewport changes coalesce until a real draw and clean up on disposal',t=>{
  let notify!:()=>void;
  class Observer {constructor(callback:()=>void){notify=callback;} observe(){} disconnect(){}}
  const {sdk,app,device,runCleanups}=performanceApp(loadGuestSdkInMockEnv({observer:Observer}));
  t.after(runCleanups);
  const canvas=Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600});
  let resizes=0;
  Object.assign(device,{resizeCanvas(w:number,h:number){canvas.width=w;canvas.height=h;resizes++;}});
  Object.assign(app,{setCanvasResolution(mode:string){app.resolutionMode=mode;}});
  app.autoRender=false;
  const sizes:number[]=[];
  const view=sdk.observeViewport(app,({backingWidth}:{backingWidth:number})=>sizes.push(backingWidth),{resizeOnDraw:true});
  const before=resizes;
  canvas.clientWidth=640;notify();app.step(16);
  canvas.clientWidth=480;notify();app.step(16);
  assert.equal(canvas.width,800);
  assert.equal(resizes,before);
  device.contextLost=true;app.renderNextFrame=true;app.step(16);
  assert.equal(canvas.width,800);
  device.contextLost=false;app.renderNextFrame=true;app.step(16);
  assert.deepEqual(sizes,[800,480]);
  assert.equal(resizes,before+1);
  canvas.clientWidth=320;notify();view.dispose();
  app.renderNextFrame=true;app.step(16);
  assert.deepEqual(sizes,[800,480]);
  app.fire('destroy');
});

test('Adaptive viewports retain the last rendered image until the next real draw',t=>{
  for (const manual of [false,true]){
    const {device,applyGraphics,runCleanups,sdk,create,stepRaf,mockWindow}=nativeAppTest();
    t.after(runCleanups);
    mockWindow.devicePixelRatio=1;
    const canvas=device.canvas;
    Object.assign(canvas,{width:800,height:600,clientWidth:800,clientHeight:600,style:{width:'100%',height:'100%'}});
    const app=create({scene:'procedural'});
    app.autoRender=!manual;
    sdk.observeViewport(app,()=>{});
    applyGraphics('auto',{fps:'30'},false,false,true);
    app.start();
    let due=false;
    const loop=sdk.createLoop(()=>{due=true;});
    loop.start(app);
    if(manual)app.on('framerender',()=>{
      if(due)app.renderNextFrame=true;
      due=false;
    });
    let lastImage=canvas.width,draws=0;
    app.on('postrender',()=>{lastImage=canvas.width;draws++;});
    Object.defineProperty(app.stats,'vramTotalBytes',{get:()=>1024**3});
    for(let tick=1;tick<=360;tick++){
      stepRaf(1000/60);
      app.tick(tick*1000/60);
      assert.equal(canvas.width,lastImage,'A scale change cleared the most recent image');
    }
    assert.ok(draws>=179&&draws<=181);
    assert.ok(lastImage<800,'Sustained memory pressure must still lower the resolution');
    app.destroy();
    assert.equal(app.hasEvent('framerender'),false);
  }
});

test('Native ticks distinguish a display limit from dropped draws and variable submission time',t=>{
  for (const [fps,hz] of [['120',60],['90',60],['120',90],['60',72],['45',60]] as const) {
    const {device,applyGraphics,runCleanups,sdk,create,stepRaf,mockWindow}=nativeAppTest();
    t.after(runCleanups);
    mockWindow.devicePixelRatio=1;
    Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600,style:{width:'100%',height:'100%'}});
    const app=create({scene:'procedural'});
    sdk.observeViewport(app,()=>{});
    applyGraphics('auto',{fps},false,false,true);
    app.start();
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    loop.getStats();
    let draws=0, work=0, time=1;
    app.on('postrender',()=>{work=++draws%2 ? 1 : 3;stepRaf(work);});
    function step(ms:number) {
      stepRaf(ms-work);
      work=0;
      app.tick(time+=ms);
    }
    step(1000/hz);
    step(9); // An unusually fast startup tick must not set a lasting baseline.
    const initial=draws;
    for (let i=0;i<hz*8;i++) step(1000/hz);
    assert.ok(Math.abs(draws-initial-Math.min(hz,Number(fps))*8)<=1);
    const stats=loop.getStats({percentiles:true});
    assert.equal(stats.droppedFrames,0,fps);
    assert.equal(device.canvas.width,800,fps);
    assert.ok(stats.worstFrameIntervalMs>1000/hz+1,'presentation times include variable render work');
    step(120);
    assert.ok(loop.getStats().droppedFrames>0,'a genuine stall still counts');
  }
});

test('Auto counts consecutive native draws even when submissions finish less than 2 ms apart',t=>{
  for (const hz of [60,90,120]) {
    const {device,applyGraphics,runCleanups,sdk,create,stepRaf,mockWindow}=nativeAppTest();
    t.after(runCleanups);
    mockWindow.devicePixelRatio=1;
    Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600,style:{width:'100%',height:'100%'}});
    const app=create({scene:'procedural'});
    sdk.observeViewport(app,()=>{});
    applyGraphics('auto',{fps:String(hz)},false,false,true);
    app.start();
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    loop.getStats();
    const period=1000/hz;
    // Include equal completion timestamps on the 90 Hz clock.
    const [early,late]=hz===90 ? [0,period] : [1,Math.floor(period)];
    let draws=0,work=0,time=1;
    // Vary submission time after PlayCanvas measures the CPU render cost.
    const submit=device.frameEnd.bind(device);
    device.frameEnd=()=>{submit();stepRaf(work);};
    app.on('postrender',()=>{draws++;});
    for (let i=0;i<hz*12;i++) {
      stepRaf(period-work);
      work=i<hz*3 || i%2===0 ? early : late;
      app.tick(time+=period);
    }
    const stats=loop.getStats({percentiles:true});
    assert.equal(draws,hz*12);
    assert.equal(stats.fps,hz);
    assert.equal(stats.droppedFrames,0);
    assert.ok(stats.frameIntervalP50Ms<2);
    assert.ok(stats.worstFrameIntervalMs>period+4);
    assert.equal(device.canvas.width,800);
  }
});

test('Resolution and Game Mode recover after pressure clears below the requested FPS',t=>{
  for (const [cause,hz] of [
    ['memory',60],['slow',60],['gpu',60],['probe',60],['memory',108],['probe',108],
  ] as const) {
    const {app,sdk,device,profiler,applyGraphics,runCleanups}=performanceApp(
      loadGuestSdkInMockEnv({telemetry:false,deviceMemory:8,hardwareConcurrency:8}));
    t.after(runCleanups);
    applyGraphics('auto',{fps:'120'},cause==='gpu',false,true);
    const step=(seconds:number,pressure=false)=>{
      const ms=pressure && cause==='slow' ? 45 : 1000/(pressure && cause==='probe' ? 60 : hz);
      app.stats.vramTotalBytes=pressure && cause==='memory' ? 1024**3 : 0;
      for (let i=0;i<seconds*1000/ms;i++) {
        app.stats.gpuFrameTime=cause==='gpu' || (cause==='probe' && profiler.enabled) ? (pressure ? 14 : 2) : undefined;
        app.step(ms);
      }
    };
    step(6);
    step(11,true);
    assert.equal(device.maxPixelRatio,.6,cause);
    assert.equal(sdk.getPerformanceProfile().tier,'low',cause);
    step(3);
    assert.equal(device.maxPixelRatio,.6,'recovery observes the cooldown');
    step(45);
    assert.equal(device.maxPixelRatio,1,cause);
    assert.equal(sdk.getPerformanceProfile().tier,'high',cause);
  }
});

test('A steady display below the selected cap preserves detail without GPU timings',t=>{
  for(const [fps,hz,queries] of [['120',60,false],['90',60,true],['120',90,false]] as const) {
    const {app,sdk,device,applyGraphics,runCleanups}=performanceApp(
      loadGuestSdkInMockEnv({telemetry:false,deviceMemory:8,hardwareConcurrency:8}));
    t.after(runCleanups);
    device.extDisjointTimerQuery=queries;
    applyGraphics('auto',{fps},false,false,true);
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    for(let i=0;i<hz*12;i++)app.step(1000/hz+(i%2 ? .4 : -.4));
    assert.equal(device.maxPixelRatio,1,fps);
    assert.equal(sdk.getPerformanceProfile().tier,'high');
    assert.equal(app.draws,hz*12);
    // A sustained decline from a faster observed cadence is actionable.
    for(let i=0;i<120;i++)app.step(1000/30);
    assert.ok(device.maxPixelRatio<1);
  }
});

test('Unsteady frames, measured GPU load and VRAM pressure still reduce automatic resolution',t=>{
  for (const reason of ['jitter','gpu','memory']) {
    const {app,device,applyGraphics,runCleanups}=performanceApp();
    t.after(runCleanups);
    applyGraphics('auto',{fps:'120',dynamic:'on'},reason==='gpu');
    for (let i=0;i<200;i++)app.step(1000/60);
    assert.equal(device.maxPixelRatio,1);
    if (reason==='gpu') app.stats.gpuFrameTime=14;
    if (reason==='memory') app.stats.vramTotalBytes=1024**3;
    for (let i=0;i<240;i++)app.step(reason==='jitter' ? (i%2 ? 22 : 11) : 1000/60);
    assert.ok(device.maxPixelRatio<1,reason);
  }
});

test('Gaps between native GPU probes never hide measured overload at a steady cadence',t=>{
  const {app,device,profiler,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('auto',{fps:'120'});
  for (let i=0;i<300;i++) {
    app.stats.gpuFrameTime=profiler.enabled ? 16 : undefined;
    app.step(1000/60);
  }
  assert.equal(profiler.enabled,false);
  assert.ok(device.maxPixelRatio<=.8);
});

test('Automatic counts manual scene preparation once with or without an overlay',t=>{
  for(const profile of [false,true])for(const cost of [0,18,38]){
    const {app,device,sdk,applyGraphics,runCleanups,stepRaf,time:initial}=performanceApp(
      loadGuestSdkInMockEnv({hardwareConcurrency:4,deviceMemory:4,launch:'sv-game:default:warm'}));
    t.after(runCleanups);
    app.autoRender=false;
    device.extDisjointTimerQuery=false;
    Object.assign(device.canvas,{width:360,height:720,clientWidth:360,clientHeight:720});
    sdk.observeViewport(app,()=>{},{maxDpr:1,resizeOnDraw:true});
    applyGraphics('auto',{},profile,false,true,true);
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    // The game asks to draw from framerender. PlayCanvas's native update
    // and render counters each report 1 ms and exclude this preparation.
    let now=initial;
    app.on('framerender',()=>{
      Object.assign(app.stats.frame,{updateStart:now-1});
      stepRaf(cost);
      app.renderNextFrame=true;
    });
    for(let i=0;i<220;i++){
      now+=50-cost;
      stepRaf(50-cost);
      app.fire('frameupdate',50);
      app.fire('update',.05);
      app.fire('framerender');
      if(app.renderNextFrame)app.render();
      app.renderNextFrame=false;
      app.fire('frameend');
      now+=cost;
    }
    assert.equal(app.draws,220);
    assert.equal(device.maxPixelRatio,cost===38?1:.6,'preparation '+cost+' ms, profile '+profile);
    assert.equal(loop.getStats().cpuSubmissionMs,profile?cost:null);
    app.fire('destroy');
  }
});

test('Sustained slow draws adapt on either side of 250 ms while measured CPU pressure keeps resolution',t=>{
  for (const [ms,cpu] of [[250,1],[251,1],[400,1],[400,30]]) {
    const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
    t.after(runCleanups);
    applyGraphics('auto',{},false,false,true);
    app.stats.cpuRenderTime=cpu;
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    loop.getStats();
    app.step(16);
    app.step(ms);
    assert.equal(device.maxPixelRatio,1);
    for (let elapsed=ms;elapsed<12000;elapsed+=ms) app.step(ms);
    assert.equal(device.maxPixelRatio,cpu===30 ? 1 : .6);
    assert.equal(loop.getStats({percentiles:true}).worstFrameIntervalMs,ms);
  }
});

test('Long active presentations keep their full timing and diagnostics across one-second boundaries',t=>{
  const {app,sdk,device,mockWindow,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('auto',{},true,false,true);
  let reports=0;
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(m:{stage:string,metrics?:{fps?:number}})=>{
    if (m.stage==='render' && m.metrics?.fps!=null) reports++;
  };
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  for (let i=0;i<12;i++) app.step(1100);
  const stats=loop.getStats({percentiles:true});
  assert.equal(stats.fps,.9);
  assert.equal(stats.avgFrameMs,1100);
  assert.equal(stats.worstFrameIntervalMs,1100);
  assert.equal(stats.longFrameCount,11);
  assert.ok(stats.droppedFrames>0);
  assert.equal(reports,11);
  assert.ok(device.maxPixelRatio<1);
});

test('Hidden, suspended, XR and restored device intervals are excluded from presentation timing',t=>{
  const {app,sdk,device,setHidden,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const loop=sdk.createLoop(()=>{});
  const xr={active:false};
  Object.assign(app,{xr});
  loop.start(app);
  app.step(16);
  for (const interrupt of [
    setHidden,
    (paused:boolean)=>applyGraphics('auto',{},false,paused),
    (active:boolean)=>{xr.active=active;},
    (lost:boolean)=>{
      device.contextLost=lost;
      device.fire(lost ? 'devicelost' : 'devicerestored');
    }
  ]) {
    interrupt(true);
    app.step(4000);
    app.step(4000);
    assert.equal(loop.getStats().longFrameCount,0);
    interrupt(false);
    app.step(16);
    app.step(16);
    const stats=loop.getStats({percentiles:true});
    assert.equal(stats.worstFrameIntervalMs,16);
    assert.equal(stats.longFrameCount,0);
    assert.equal(stats.droppedFrames,0);
  }
});

test('Manual loops skip unused timing, keep memory checks and enable history on first request',t=>{
  let reads=0,ticks=0;
  const {app,sdk,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({
    launch:'sv-game:default:warm',clockRead:()=>reads++
  }));
  t.after(runCleanups);
  const tracker=sdk.createResourceTracker();
  const timing=()=>['frameupdate','framerender','frameend'].map(event=>app.hasEvent(event));
  const off=[false,false,false],on=[true,true,true];
  sdk.setAutomaticGraphics(false);
  const loop=sdk.createLoop(()=>{ticks++;},{adaptive:false,emitTelemetry:false});
  loop.start(app);
  const setup=reads;
  for (let i=0;i<600;i++) app.step(16);
  assert.equal(ticks,600);
  assert.equal(app.draws,600);
  assert.equal(reads,setup);
  assert.deepEqual(timing(),off);
  assert.ok(app.hasEvent('postrender'));
  app.stats.vramTotalBytes=1024**3;
  app.step(1010);
  assert.equal(tracker.getStats().memoryPressure,true);
  applyGraphics('auto',{},true);
  assert.deepEqual(timing(),on);
  applyGraphics('auto');
  assert.deepEqual(timing(),off);
  assert.equal(loop.getStats().fps,0);
  assert.deepEqual(timing(),on);
  app.step(16);
  app.step(16);
  assert.equal(loop.getStats({percentiles:true}).worstFrameIntervalMs,16);
  loop.stop();
  loop.start(app);
  assert.deepEqual(timing(),off);
});

test('Manual on-demand rendering shares timing only while a consumer needs it',t=>{
  const {app,sdk,runCleanups}=performanceApp();
  t.after(runCleanups);
  sdk.setAutomaticGraphics(false);
  const manual={adaptive:false,emitTelemetry:false,requestRender:true};
  let draw=false,slow=0;
  const loop=sdk.createLoop(()=>draw,manual);
  loop.start(app);
  app.step(16);
  draw=true;
  app.step(16);
  assert.equal(app.draws,1);
  assert.equal(app.hasEvent('frameupdate'),false);
  const watch=sdk.createLoop(()=>false,{...manual,slowFrameBurstLimit:1,onSlowFrame:()=>slow++});
  watch.start(app);
  app.step(16);
  app.step(100);
  assert.equal(slow,1);
  watch.pause();
  assert.equal(app.hasEvent('frameupdate'),false);
  watch.resume();
  assert.equal(app.hasEvent('frameupdate'),true);
  watch.dispose();
  const profile=sdk.createLoop(()=>false,{...manual,profile:true});
  profile.start(app);
  assert.equal(app.hasEvent('prerender'),false);
  assert.equal(app.hasEvent('frameend'),false);
  profile.getStats();
  assert.ok(app.hasEvent('prerender') && app.hasEvent('frameend'));
  profile.dispose();
  assert.equal(app.hasEvent('frameend'),false);
  assert.equal(app.hasEvent('prerender'),false);
});

test('The private PlayCanvas connection attaches only one set of frame and teardown listeners',()=>{
  let reads=0,reports=0,destroys=0;
  const env=loadGuestSdkInMockEnv({clockRead:()=>reads++});
  const {sdk,bindPlayCanvas,mockWindow,runCleanups}=env;
  const device=Object.assign(new EventHandler(),{deviceType:'webgl2',canvas:{}});
  class App extends EventHandler {
    graphicsDevice=device;
    autoRender=true;
    stats={frame:{renderStart:0},vramTotalBytes:0};
    render(){this.fire('postrender');}
    destroy(){destroys++;this.fire('destroy');}
  }
  const library={AppBase:App};
  const pc=bindPlayCanvas(library);
  assert.equal(bindPlayCanvas(library),pc);
  assert.equal(bindPlayCanvas(pc),pc);
  const app=sdk.registerPlayCanvasApp(new pc.AppBase());
  app.fire('start');
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(report:{stage:string})=>{
    if (report.stage==='render') reports++;
  };
  const before=reads;
  for(let i=0;i<600;i++){
    env.stepRaf(16);
    app.fire('frameupdate',16);
    app.fire('update',.016);
    app.fire('framerender');
    app.render();
    app.fire('frameend');
  }
  assert.equal(reads-before,600);
  assert.equal(reports,9);
  runCleanups();
  assert.equal(destroys,1);
});

test('Fixed graphics skip unused presentation timing across caps, overlay and dynamic resolution changes',t=>{
  for (const adaptive of [false,true]) {
    let reads=0,ticks=0;
    const {app,sdk,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({
      clockRead:()=>reads++,launch:'sv-game:default:warm'
    }));
    t.after(runCleanups);
    const loop=sdk.createLoop(()=>{ticks++;},{adaptive,emitTelemetry:false});
    loop.start(app);
    const hooks=()=>['frameupdate','framerender','frameend','postrender'].map(event=>app.hasEvent(event));
    const silent=[false,false,false,true],timed=[true,true,true,true];
    for (const mode of ['auto','high']) {
      applyGraphics(mode,{dynamic:'off',fps:'unlimited'});
      assert.deepEqual(hooks(),silent);
      const start=reads,draws=app.draws,updates=ticks;
      for(let i=0;i<600;i++) app.step(16);
      assert.deepEqual([reads-start,app.draws-draws,ticks-updates],[0,600,600]);
    }
    applyGraphics('performance');
    assert.deepEqual(hooks(),[true,true,false,true]);
    const start=reads,draws=app.draws,updates=ticks;
    for(let i=0;i<240;i++) app.step(1000/120);
    assert.deepEqual([reads-start,app.draws-draws,ticks-updates],[0,60,adaptive?60:240]);
    app.renderNextFrame=true;
    app.step(1);
    assert.equal(app.draws,draws+61);
    applyGraphics('performance',{},true);
    assert.deepEqual(hooks(),timed);
    applyGraphics('performance',{},false,true);
    assert.deepEqual(hooks(),[false,false,false,false]);
    applyGraphics('auto');
    assert.deepEqual(hooks(),[false,true,true,true]);
    applyGraphics('auto',{dynamic:'off'});
    assert.deepEqual(hooks(),silent);
    assert.equal(loop.getStats().fps,0);
    assert.deepEqual(hooks(),timed);
    app.step(16);app.step(16);
    assert.equal(loop.getStats().fps,62.5);
    loop.stop();loop.start(app);
    assert.deepEqual(hooks(),silent);
  }
});

test('Enabling timing midway through a capped interval preserves native draw deadlines',t=>{
  for (const change of ['stats','overlay','second loop']) {
    const {app,sdk,applyGraphics,runCleanups}=performanceApp();
    t.after(runCleanups);
    const loop=sdk.createLoop(()=>{},{emitTelemetry:false}),reporting=sdk.createLoop(()=>{});
    loop.start(app);
    applyGraphics('performance');
    const drawn=[];
    for (let tick=1;tick<=16;tick++) {
      if (change==='stats' && tick===2) loop.getStats();
      if (change==='overlay' && tick%2===0) applyGraphics('performance',{},tick%4===2);
      if (change==='second loop' && tick%2===0) {
        if (tick%4===2) reporting.start(app);
        else reporting.stop();
      }
      const before=app.draws;
      app.step(1000/120);
      if (app.draws>before) drawn.push(tick);
    }
    assert.deepEqual(drawn,[1,5,9,13],change);
  }
});

test('Automatic quality skips history and draw counters and follows a change in canvas sizing',t=>{
  let reads=0,buffers=0,drawReads=0;
  class CountIntervals extends Float64Array {
    constructor(size:number){
      super(size);
      if (size===120) buffers++;
    }
  }
  const {sdk,app,device,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({
    clockRead:()=>reads++,floatType:CountIntervals as Float64ArrayConstructor
  }));
  t.after(runCleanups);
  Object.defineProperty(app.stats,'drawCallCount',{get(){drawReads++;return 4;}});
  const loop=sdk.createLoop(()=>{},{emitTelemetry:false});
  loop.start(app);
  app.resolutionMode='fixed';
  assert.equal((applyGraphics('auto').reply as {resolution:boolean}).resolution,false);
  const start=reads;
  for (let i=0;i<600;i++) app.step(16);
  assert.deepEqual([app.draws,reads-start,drawReads,buffers],[600,0,0,0]);
  assert.ok(!app.hasEvent('frameend') && !app.hasEvent('frameupdate'));
  applyGraphics('auto',{fps:'30'});
  const before=reads;
  for (let i=0;i<240;i++) app.step(1000/120);
  assert.deepEqual([app.draws-600,reads-before,drawReads,buffers],[60,0,0,0]);
  applyGraphics('auto');
  app.resolutionMode='auto';
  app.stats.gpuFrameTime=29;
  for (let i=0;i<240;i++) app.step(1000/30);
  assert.ok(device.maxPixelRatio<1);
  assert.ok(app.hasEvent('frameend') && !app.hasEvent('frameupdate'));
  assert.deepEqual([drawReads,buffers],[0,0]);
  assert.equal(loop.getStats().fps,0);
  app.step(16);app.step(16);
  assert.equal(loop.getStats().fps,62.5);
  assert.equal(buffers,1);
  assert.ok(drawReads>0);
  loop.stop();loop.start(app);
  app.resolutionMode='fixed';
  app.step(16);
  const restored=reads;
  for(let i=0;i<120;i++) app.step(16);
  assert.equal(reads,restored);
  assert.equal(app.hasEvent('frameend'),false);
});

test('Standalone hosts skip periodic reports while retaining game mode, adaptation and local stats',async t=>{
  const setup=new Function('window','send',buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType:'diagnostic',sendExpr:'send'
  }));
  for (const monitored of [true,false]){
    let reports=0;
    const win={name:gameFrameName(monitored)} as {name:string,__STUDYVERSE_REPORT_DIAGNOSTIC__?:unknown};
    setup(win,()=>reports++);
    const telemetry=typeof win.__STUDYVERSE_REPORT_DIAGNOSTIC__==='function';
    assert.equal(telemetry,monitored);
    const {app,sdk,mockWindow,applyGraphics,runCleanups,device}=performanceApp(
      loadGuestSdkInMockEnv({launch:win.name,telemetry})
    );
    t.after(runCleanups);
    // Detect attempts to emit even if the real host has no message receiver.
    mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=()=>{reports++;};
    assert.ok(await sdk.prewarmShaders(app,app.scene));
    applyGraphics('high',{fps:'unlimited'},monitored);
    for(let i=0;i<130;i++) app.step(16);
    assert.equal(app.hasEvent('frameend'),monitored);
    assert.equal(reports,monitored?2:0);
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    for(let i=0;i<130;i++) app.step(16);
    assert.equal(reports,monitored?4:0);
    assert.equal(app.hasEvent('frameend'),monitored);
    applyGraphics('auto',{},monitored);
    app.stats.gpuFrameTime=29;
    for(let i=0;i<200;i++) app.step(1000/30);
    assert.ok(device.maxPixelRatio<1);
    assert.equal(loop.getStats().fps,monitored?30:0);
    app.step(1000/30);app.step(1000/30);
    assert.equal(loop.getStats().fps,30);
    if (!monitored) assert.equal(reports,0);
    app.fire('destroy');
  }
});

test('Fill lights create no shadow listeners, atlas changes or per-frame checks',()=>{
  const {create,applyGraphics,sdk,runCleanups}=nativeAppTest();
  const app=create();
  const lighting=app.scene.lighting;
  lighting.shadowAtlasResolution=2048;
  let reads=0;
  const shadowLights=Array.from({length:128},()=>{
    const e=new Entity('fill',app);
    app.root.addChild(e);
    e.addComponent('light',{type:'spot',castShadows:false});
    const light=e.light!;
    const get=Object.getOwnPropertyDescriptor(LightComponent.prototype,'castShadows')!.get!;
    Object.defineProperty(light,'castShadows',{configurable:true,get(){reads++;return get.call(light);}});
    return light;
  });
  applyGraphics('performance');
  const off=sdk.registerGraphicsEffects({shadowLights});
  assert.equal(lighting.shadowAtlasResolution,2048);
  assert.ok(shadowLights.every(light=>!light.hasEvent('beforeremove')));
  reads=0;
  for(let i=0;i<60;i++) app.fire('prerender');
  applyGraphics('balanced',{shadows:'medium'});
  for(let i=0;i<60;i++) app.fire('prerender');
  assert.equal(reads,0);
  assert.equal(lighting.shadowAtlasResolution,2048);
  off();off();
  app.destroy();runCleanups();
});

test('Native component and hierarchy changes retire and reactivate only enabled shadow casters',()=>{
  const {pc,create,applyGraphics,sdk,runCleanups}=nativeAppTest();
  const app=create(),group=new Entity('group',app);
  app.root.addChild(group);
  const lighting=app.scene.lighting;
  lighting.shadowAtlasResolution=2048;
  applyGraphics('performance');
  let reads=0;
  const cast=Object.getOwnPropertyDescriptor(LightComponent.prototype,'castShadows')!;
  const lights=Array.from({length:128},()=>{
    const e=new Entity('lamp',app);
    group.addChild(e);
    e.addComponent('light',{type:'spot',enabled:false,castShadows:true});
    const light=e.light!;
    Object.defineProperty(light,'castShadows',{configurable:true,
      get(){reads++;return cast.get!.call(light);},set:cast.set});
    return light;
  });
  const count=app.systems.list.length;
  const enable=lights[0].onEnable,disable=lights[0].onDisable;
  const off=sdk.registerGraphicsEffects({shadowLights:lights});
  assert.equal(lights[0].onEnable,enable);
  assert.equal(lights[0].onDisable,disable);
  assert.equal(app.systems.list.length,count+1);
  const copy=lights[0].entity.clone();
  assert.deepEqual(Object.keys(copy.c),['light']);
  copy.destroy();
  const second=sdk.registerGraphicsEffects({shadowLights:[lights[0]]});
  function draw(expected:number){
    reads=0;
    for(let i=0;i<60;i++)app.fire('prerender');
    assert.equal(reads,expected*60);
  }
  draw(0);
  assert.equal(lighting.shadowAtlasResolution,2048);
  group.enabled=false;
  for (const light of lights) light.enabled=true;
  draw(0);
  assert.equal(lighting.shadowAtlasResolution,2048);
  group.enabled=true;
  assert.equal(lighting.shadowAtlasResolution,512);
  draw(128);
  group.enabled=false;
  draw(0);
  assert.ok(lights.every(l=>l.shadowUpdateMode===pc.SHADOWUPDATE_REALTIME));
  assert.equal(lighting.shadowAtlasResolution,2048);
  for(const light of lights.slice(3))light.enabled=false;
  group.enabled=true;
  draw(3);
  off();draw(1);
  lights[0].enabled=false;draw(0);
  lights[0].enabled=true;draw(1);
  group.destroy();draw(0);
  assert.equal(app.systems.list.length,count);
  second();app.destroy();runCleanups();
});

test('A disabled clustered shadow pass leaves a quiet application asleep during preset changes',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const lighting={shadowAtlasResolution:2048,shadowsEnabled:false};
  Object.assign(app.scene,{clusteredLightingEnabled:true,lighting});
  const spot={system:{app},type:'spot',shadowUpdateMode:2,castShadows:true,enabled:true};
  const loop=sdk.createLoop(()=>false,{requestRender:true});
  applyGraphics('auto',{dynamic:'off'});
  loop.start(app);
  const off=sdk.registerGraphicsEffects({shadowLights:[spot]});
  for(const shadows of ['low','off','medium']){
    applyGraphics('auto',{dynamic:'off',shadows});
    app.step(17);
  }
  assert.equal(app.draws,0);
  assert.equal(lighting.shadowAtlasResolution,1024);
  lighting.shadowsEnabled=true;
  app.renderNextFrame=true;app.step(17);
  assert.equal(app.draws,1);
  assert.equal(spot.shadowUpdateMode,1);
  off();loop.dispose();app.fire('destroy');runCleanups();
});

test('Clustered shadow suspension leaves directional maps live and warms local maps on reactivation',()=>{
  const {pc,create,applyGraphics,sdk,runCleanups}=nativeAppTest();
  const app=create();
  function caster(type:string){
    const e=new Entity(type,app);
    app.root.addChild(e);
    e.addComponent('light',{type,castShadows:true});
    return e.light!;
  }
  const sun=caster('directional'),spot=caster('spot'),point=caster('omni');
  const lighting=app.scene.lighting;
  lighting.shadowsEnabled=false;
  applyGraphics('performance');
  const release=sdk.registerGraphicsEffects({shadowLights:[sun,spot,point]});
  app.fire('prerender');
  assert.equal(sun.shadowUpdateMode,pc.SHADOWUPDATE_THISFRAME);
  assert.ok([spot,point].every(l=>l.shadowUpdateMode===pc.SHADOWUPDATE_REALTIME));
  lighting.shadowsEnabled=true;
  app.fire('prerender');
  for(const light of [spot,point]){
    assert.equal(light.shadowUpdateMode,pc.SHADOWUPDATE_THISFRAME);
    light.shadowUpdateMode=pc.SHADOWUPDATE_NONE;
  }
  lighting.shadowsEnabled=false;
  for(let i=0;i<60;i++)app.fire('prerender');
  assert.ok([spot,point].every(l=>l.shadowUpdateMode===pc.SHADOWUPDATE_NONE));
  lighting.shadowsEnabled=true;
  app.fire('prerender');
  assert.ok([spot,point].every(l=>l.shadowUpdateMode===pc.SHADOWUPDATE_THISFRAME));
  release();app.destroy();runCleanups();
});

test('Every native shadow quality preserves non-casters, authored changes and shared registrations',()=>{
  const {create,applyGraphics,sdk,runCleanups}=nativeAppTest();
  const app=create();
  const shadowLights=Array.from({length:6},(_,i)=>{
    const e=new Entity('spot',app);
    app.root.addChild(e);
    e.addComponent('light',{type:'spot',castShadows:i===0});
    return e.light!;
  });
  const release=sdk.registerGraphicsEffects({shadowLights});
  const current=()=>shadowLights.map(light=>light.castShadows);
  const original=[true,false,false,false,false,false];
  for (const shadows of ['medium','high','low','off','high']) {
    applyGraphics('balanced',{shadows});
    assert.deepEqual(current(),shadows==='off'?Array(6).fill(false):original);
  }
  shadowLights[0].castShadows=false;
  shadowLights[2].castShadows=true;
  applyGraphics('balanced',{shadows:'medium'});
  const changed=[false,false,true,false,false,false];
  assert.deepEqual(current(),changed);
  applyGraphics('high',{shadows:'off'});
  assert.deepEqual(current(),changed,'a newly enabled fill stays under game control');
  const first=sdk.registerGraphicsEffects({shadowLights:[shadowLights[2]]});
  assert.deepEqual(current(),Array(6).fill(false));
  const second=sdk.registerGraphicsEffects({shadowLights:shadowLights.slice(1)});
  release();first();
  assert.deepEqual(current(),Array(6).fill(false),'a suppressed caster still has a second owner');
  second();
  assert.deepEqual(current(),changed);
  app.destroy();runCleanups();
});

test('Volumetric fog follows camera presets, pressure, authored caps and final ownership',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  let updates=0;
  const fog={enabled:true,scale:.5,steps:24,localSteps:12,density:.012};
  const frame={app,rendering:{samples:1,renderTargetScale:1},volumetricFog:fog,update(){updates++;}};
  const snapshot=()=>[fog.enabled,fog.scale,fog.steps,fog.localSteps];
  const original=snapshot();
  const release=sdk.registerGraphicsEffects({cameraFrame:frame});
  const other=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('performance');
  assert.deepEqual(snapshot(),[true,.25,12,6]);
  applyGraphics('performance');
  release();
  assert.equal(updates,1);
  applyGraphics('battery');
  assert.deepEqual(snapshot(),[false,.5,24,12]);
  applyGraphics('performance');
  assert.deepEqual(snapshot(),[true,.25,12,6]);
  applyGraphics('balanced');
  assert.deepEqual(snapshot(),original);
  assert.equal(updates,4);
  fog.steps=7;fog.localSteps=3;
  applyGraphics('performance');
  assert.deepEqual(snapshot(),[true,.25,7,3]);
  sdk.setAutomaticGraphics(false);
  assert.deepEqual(snapshot(),[true,.5,7,3]);
  sdk.setAutomaticGraphics(true);
  applyGraphics('battery');
  other();
  assert.deepEqual(snapshot(),[true,.5,7,3]);
  assert.equal(fog.density,.012);
  const unmanaged=sdk.registerGraphicsEffects({cameraFrame:frame,postProcessing:false});
  applyGraphics('performance');
  applyGraphics('battery');
  assert.deepEqual(snapshot(),[true,.5,7,3]);
  unmanaged();
  fog.enabled=false;
  const disabled=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('performance');
  applyGraphics('ultra');
  assert.deepEqual(snapshot(),[false,.5,7,3]);
  disabled();app.fire('destroy');
});

test('CameraFrame presets batch native effects and restore the authored configuration',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  let updates=0;
  const frame={
    app,rendering:{samples:4,renderTargetScale:1},dof:{enabled:true},ssao:{enabled:true},
    bloom:{enabled:true,blurLevel:6,highQuality:true,intensity:.2},grading:{enabled:true},
    update(){updates++;}
  };
  const snapshot=()=>[frame.dof.enabled,frame.ssao.enabled,frame.bloom.enabled,frame.bloom.blurLevel,
    frame.bloom.highQuality,frame.rendering.samples,frame.rendering.renderTargetScale];
  const original=snapshot(),options={cameraFrame:frame};
  const first=sdk.registerGraphicsEffects(options),second=sdk.registerGraphicsEffects(options);
  applyGraphics('performance');
  assert.deepEqual(snapshot(),[false,false,true,2,false,1,.75]);
  assert.equal(updates,1);
  applyGraphics('performance');
  first();
  assert.equal(updates,1);
  assert.throws(()=>sdk.registerGraphicsEffects({...options,postProcessing:false}),/same graphics settings/);
  applyGraphics('battery');
  assert.deepEqual(snapshot(),[false,false,false,6,true,1,.6]);
  assert.equal(frame.bloom.intensity,.2);
  assert.equal(frame.grading.enabled,true);
  assert.equal(updates,2);
  applyGraphics('ultra');
  assert.deepEqual(snapshot(),original);
  assert.equal(updates,3);
  frame.bloom.blurLevel=1;
  frame.ssao.enabled=false;
  applyGraphics('performance',{antiAliasing:'high'});
  assert.deepEqual(snapshot(),[false,false,true,1,false,4,.75]);
  sdk.setAutomaticGraphics(false);
  assert.deepEqual(snapshot(),[true,false,true,1,true,4,1]);
  sdk.setAutomaticGraphics(true);
  second();
  assert.deepEqual(snapshot(),[true,false,true,1,true,4,1]);
  const unmanaged=sdk.registerGraphicsEffects({...options,postProcessing:false});
  applyGraphics('battery');
  assert.deepEqual(snapshot(),[true,false,true,1,true,1,.6]);
  unmanaged();
  app.fire('destroy');
});

test('Automatic pressure relief without resource tracking suppresses optional camera effects until recovery',t=>{
  const env=loadGuestSdkInMockEnv({imports:['registerPlayCanvasApp','registerGraphicsEffects']});
  const {app,sdk,applyGraphics,runCleanups}=performanceApp(env);
  t.after(runCleanups);
  const frame={app,rendering:{samples:1,renderTargetScale:1},bloom:{enabled:true},
    volumetricFog:{enabled:true,steps:24},update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('auto',{},false,false,true);
  app.stats.vramTotalBytes=300*1024*1024;
  for(let i=0;i<40;i++) app.step(16);
  assert.equal(frame.bloom.enabled,false);
  assert.equal(frame.volumetricFog.enabled,false);
  app.stats.vramTotalBytes=0;
  for(let i=0;i<1300;i++) app.step(16);
  assert.equal(frame.bloom.enabled,true);
  assert.equal(frame.volumetricFog.enabled,true);
  off();app.fire('destroy');
});

function stageGate(){
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {promise,resolve};
}

test('Paused script clones keep the authored setting and mesh changes still rebind suspended animations',t=>{
  const {create,sdk,pc,runCleanups}=nativeAppTest();
  const app=create({animation:true,componentSystems:[ScriptComponentSystem]});
  t.after(()=>{app.destroy();runCleanups();});
  const count=app.systems.list.length;
  class Mover extends Script {
    static scriptName='mover';
    ticks=0;
    update(){if (!sdk.isGameplayPaused()) this.ticks++;}
  }
  pc.registerScript(Mover,'mover',app);
  const actor=new Entity('actor',app);
  app.root.addChild(actor);
  actor.addComponent('anim',{playing:true});
  actor.addComponent('script');
  actor.script!.create(Mover);
  sdk.registerGameplayMotion({animations:[actor.anim]});
  const disabled=actor.clone();
  disabled.script!.enabled=false;
  app.root.addChild(disabled);
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  loop.pause();
  const enabledCopy=actor.clone(),disabledCopy=disabled.clone();
  app.root.addChild(enabledCopy);
  app.root.addChild(disabledCopy);
  const clip=actor.anim!;
  const calls=t.mock.method(clip,'rebind');
  t.mock.method(clip,'animatesEntity',()=>true);
  app.systems.fire('meshInstancesChange',{entity:actor});
  assert.equal(calls.mock.callCount(),1);
  app.update(1/60);
  const ticks=()=>[actor,disabled,enabledCopy,disabledCopy].map(e=>(e.script!.get(Mover) as Mover).ticks);
  assert.deepEqual(ticks(),[0,0,0,0]);
  loop.resume();app.update(1/60);
  assert.deepEqual(ticks(),[1,0,1,0]);
  assert.equal(app.systems.list.length,count);
  loop.dispose();
});

test('Registration preserves native particle-before-script order and holds gameplay scripts only',async t=>{
  const {create,sdk,setHidden,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({particles:true,componentSystems:[ScriptComponentSystem]});
  t.after(()=>{app.destroy();runCleanups();});
  const actor=new Entity('actor',app);
  app.root.addChild(actor);
  actor.addComponent('particlesystem',{numParticles:2,loop:true});
  const emitter=actor.particlesystem!.emitter!;
  class Controller extends Script {
    static scriptName='controller';
    ticks=0;posts=0;seen=0;
    update(){if (sdk.isGameplayPaused()) return;this.ticks++;this.seen=emitter.simTimeTotal;}
    postUpdate(){if (!sdk.isGameplayPaused()) this.posts++;}
  }
  class Menu extends Script {
    static scriptName='menu';
    ticks=0;posts=0;
    update(){this.ticks++;}
    postUpdate(){this.posts++;}
  }
  function add(e:Entity,enabled=true){
    e.addComponent('script',{enabled});
    return e.script!.create(Controller)!;
  }
  function spawn(ui='',enabled=true){
    const e=new Entity('actor',app);
    if(ui==='layer') e.addComponent('render',{type:'box',layers:[LAYERID_UI]});
    if(ui==='particle') e.addComponent('particlesystem',{numParticles:2,layers:[LAYERID_UI]});
    app.root.addChild(e);
    if (!ui) return add(e,enabled);
    e.addComponent('script');
    return e.script!.create(Menu)!;
  }
  sdk.registerGameplayMotion({particles:[actor.particlesystem]});
  const game=add(actor),menu=spawn('menu'),hud=spawn('layer'),fx=spawn('particle'),sleeping=spawn('',false);
  const loop=sdk.createLoop(()=>{});
  await loop.prepare(app,()=>{app.update(1/60);assert.equal(game.ticks,0);});
  loop.start(app);
  for(let i=0;i<10;i++) app.update(1/60);
  assert.equal(game.seen,emitter.simTimeTotal);
  assert.equal(game.ticks,10);
  applyGraphics('auto',{},false,true);
  const late=spawn(),disabled=spawn(),replacement=spawn();
  replacement.entity.removeComponent('script');
  const next=add(replacement.entity);
  disabled.entity.script!.enabled=false;
  late.entity.script!.enabled=true;
  setHidden(true);
  applyGraphics('auto');
  for(let i=0;i<60;i++) app.update(1/60);
  assert.deepEqual([game.ticks,game.posts,late.ticks,next.posts,menu.ticks,hud.posts],[10,10,0,0,71,71]);
  assert.equal(fx.ticks,71);
  loop.pause();setHidden(false);app.update(1/60);
  assert.equal(game.ticks,10);
  loop.resume();app.update(1/60);
  assert.deepEqual([game.ticks,game.posts,late.ticks,next.posts,disabled.ticks,sleeping.ticks],[11,11,1,1,0,0]);
  loop.dispose();
});

test('Repeated holds retain no new script listeners or components and keep the native registries visible',t=>{
  const {create,sdk,setHidden,applyGraphics,runCleanups}=nativeAppTest();
  assert.ok(sdk.isGameplayPaused());
  const app=create({particles:true,animation:true,componentSystems:[ScriptComponentSystem]});
  t.after(()=>{app.destroy();runCleanups();});
  let ticks=0,posts=0;
  class Mover extends Script {
    static scriptName='mover';
    update(){if (!sdk.isGameplayPaused()) ticks++;}
    postUpdate(){if (!sdk.isGameplayPaused()) posts++;}
  }
  const actors=Array.from({length:256},()=>{
    const e=new Entity('actor',app);
    app.root.addChild(e);
    e.addComponent('script');
    return e.script!.create(Mover)!;
  });
  const e=actors[0].entity;
  e.addComponent('anim',{playing:true});
  e.addComponent('particlesystem',{numParticles:2});
  sdk.registerGameplayMotion({animations:[e.anim],particles:[e.particlesystem]});
  app.start();
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  const before=app.systems.list.slice();
  const listenerCount=()=>actors.reduce((n,s)=>n+((s as any)._callbacks?.get('preInitialize')?.length ?? 0),0);
  const baseline=listenerCount();
  ticks=posts=0;
  for(let i=0;i<50;i++){
    loop.pause();
    setHidden(true);
    loop.resume();
    assert.ok(sdk.isGameplayPaused());
    assert.ok(actors.every(s=>s.enabled && s.entity.script!.enabled));
    assert.deepEqual(app.systems.list,before);
    for (const system of [app.systems.anim,app.systems.particlesystem])
      assert.deepEqual(Object.keys((system as any).store),[e.guid]);
    app.update(1/60);
    assert.equal(ticks,i*256);
    assert.equal(posts,i*256);
    applyGraphics('auto',{},false,true);
    setHidden(false);
    assert.ok(sdk.isGameplayPaused());
    applyGraphics('auto');
    assert.ok(!sdk.isGameplayPaused());
    app.update(1/60);
    assert.equal(listenerCount(),baseline);
  }
  assert.equal(ticks,12800);
  assert.equal(posts,12800);
  loop.dispose();
});

test('Native motion keeps its original position in the update phases across preparation and pauses',async t=>{
  const {create,sdk,setHidden,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({particles:true,animation:true});
  const e=new Entity('actor',app);
  app.root.addChild(e);
  e.addComponent('anim',{playing:true});
  e.addComponent('particlesystem',{numParticles:2,loop:true});
  const emitter=e.particlesystem!.emitter!;
  sdk.registerGameplayMotion({animations:[e.anim],particles:[e.particlesystem]});
  let observedTime=-1,observedIndex=-1;
  app.systems.on('update',()=>{observedTime=emitter.simTimeTotal;});
  app.systems.on('animationUpdate',()=>{observedIndex=app.systems.anim!.updateIndex;});
  const subscribe=t.mock.method(app.systems,'on'),unsubscribe=t.mock.method(app.systems,'off');
  const step=(active:boolean)=>{
    const before=emitter.simTimeTotal,index=app.systems.anim!.updateIndex;
    app.update(1/60);
    assert.equal(observedIndex,index+1);
    assert.equal(observedTime,emitter.simTimeTotal);
    assert.equal(observedTime>before,active);
    assert.equal(app.stats.frame.animEvaluated,active?1:0);
  };
  const loop=sdk.createLoop(()=>{});
  step(true);
  await loop.prepare(app,()=>step(false));
  loop.start(app);step(true);
  for(let i=0;i<3;i++){
    loop.pause();step(false);
    setHidden(true);loop.resume();step(false);
    applyGraphics('auto',{},false,true);setHidden(false);step(false);
    applyGraphics('auto');step(true);
  }
  assert.equal(subscribe.mock.callCount(),0);
  assert.equal(unsubscribe.mock.callCount(),0);
  loop.dispose();app.destroy();runCleanups();
});

test('Native presentation caps hold with every-update callbacks, on-demand and continuous siblings',t=>{
  const {sdk,create,applyGraphics,runCleanups}=nativeAppTest();
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  applyGraphics('performance',{fps:'30',dynamic:'off'});
  let draws=0,updates=0,ticks=0;
  app.on('postrender',()=>draws++);
  const loop=sdk.createLoop(()=>{updates++;return true;},{adaptive:false,requestRender:true,emitTelemetry:false});
  const sibling=sdk.createLoop(()=>{ticks++;},{emitTelemetry:false});
  loop.start(app);
  for (let i=0;i<240;i++){
    if (i===120) sibling.start(app);
    app.tick(1000+i*1000/120);
  }
  assert.deepEqual([updates,ticks,draws],[240,30,60]);
  loop.dispose();sibling.dispose();
});

test('Capped on-demand requests persist to the next draw, including one-off native draws',t=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  t.after(()=>{app.fire('destroy');runCleanups();});
  applyGraphics('high',{fps:'30',dynamic:'off'});
  let dirty=false;
  const opts={requestRender:true,adaptive:false,emitTelemetry:false};
  const a=sdk.createLoop(()=>dirty,opts), b=sdk.createLoop(()=>dirty,opts);
  a.start(app);b.start(app);
  const step=(changed=false)=>{dirty=changed;app.step(1000/120);};
  step();step(true);step(true);step();
  assert.equal(app.draws,0);
  step();
  assert.equal(app.draws,1);
  step(true);
  app.renderNextFrame=true;
  step();step();step();
  assert.equal(app.draws,2);
  step(true);
  a.pause();b.pause();
  step();step();
  assert.equal(app.draws,2);
  b.resume();step();
  assert.equal(app.draws,3);
  step(true);
  applyGraphics('high',{fps:'unlimited',dynamic:'off'});
  step();step();
  assert.equal(app.draws,4);
  applyGraphics('high',{fps:'30',dynamic:'off'});
  const continuous=sdk.createLoop(()=>{});
  continuous.start(app);
  step();step(true);
  continuous.dispose();
  step();step();
  assert.equal(app.draws,5);
  step();
  assert.equal(app.draws,6);
  step(true);app.graphicsDevice.fire('resizecanvas');
  step();
  assert.equal(app.draws,7);
  step();step();
  assert.equal(app.draws,7,'the resize already presented the pending change');
  a.dispose();b.dispose();
});

test('Redundant pause and resume preserve the running clock, fixed steps and input edges',t=>{
  const {sdk,app,runCleanups}=performanceApp();
  t.after(()=>{app.fire('destroy');runCleanups();});
  let elapsed=0,steps=0,taps=0,edge=1;
  const loop=sdk.createLoop((dt:number)=>{elapsed+=dt;},{
    adaptive:false,fixedDt:1/60,input:()=>{const bits=edge;edge=0;return bits;},
    simulate:(_dt:number,actions:number)=>{steps++;taps+=actions;}
  });
  loop.start(app);
  for(let i=0;i<61;i++){loop.resume();app.step(1000/60);}
  assert.deepEqual([Math.round(elapsed*1000),steps,taps],[1000,60,1]);
  loop.pause();loop.pause();app.step(100);
  loop.resume();app.step(100);app.step(1000/60);
  assert.equal(steps,61);
  loop.dispose();
});

test('Visibility status and notifications follow each loop setting and the host hold',t=>{
  const {sdk,app,setHidden,restorePage,applyGraphics,runCleanups}=performanceApp();
  t.after(()=>{app.fire('destroy');runCleanups();});
  const changes:boolean[]=[];
  const main=sdk.createLoop(()=>false);
  const background=sdk.createLoop(()=>false,{pauseOnHidden:false,onVisibilityChange:(hidden:boolean)=>changes.push(hidden)});
  main.start(app);background.start(app);
  function check(loop:typeof main,active:boolean){
    const stats=loop.getStats();
    assert.deepEqual([loop.isRunning(),stats.running,stats.paused],[active,active,!active]);
  }
  setHidden(true);
  check(main,false);check(background,true);
  applyGraphics('high',{},false,true);
  check(main,false);check(background,false);
  restorePage(false);
  check(main,false);check(background,false);
  main.pause();applyGraphics('high');
  check(main,false);check(background,true);
  main.resume();check(main,true);
  main.dispose();background.dispose();
  setHidden(true);
  assert.deepEqual(changes,[true,false]);
});

test('Multiple simulation loops share a visibility snapshot across ticks, tab switches and cached page restores',()=>{
  const env=loadGuestSdkInMockEnv();
  const {app,sdk,runCleanups,applyGraphics}=performanceApp(env);
  const changes:boolean[]=[], recovery:boolean[]=[];
  let steps=0, independent=0;
  applyGraphics('auto',{dynamic:'off'});
  const loops=Array.from({length:4},()=>sdk.createLoop(()=>false,{
    input:()=>0,simulate:()=>{steps++;},onVisibilityChange:(hidden:boolean)=>changes.push(hidden)
  }));
  const background=sdk.createLoop(()=>{independent++;},{pauseOnHidden:false});
  const detach=sdk.attachContextLossHandler(app,{onResume:(restored:boolean)=>recovery.push(restored)});
  for(const loop of loops)loop.start(app);
  background.start(app);
  assert.deepEqual(env.visibilityListeners(),[1,1]);
  app.step(1000/60);
  const baseline=env.visibilityReads;
  for(let i=0;i<60;i++)app.step(1000/60);
  assert.equal(steps,240);
  assert.equal(env.visibilityReads,baseline);
  env.setHidden(true);
  const count=independent;
  for(let i=0;i<8;i++)app.step(1000/60);
  assert.equal(steps,240);
  assert.equal(independent,count+8);
  assert.equal(env.visibilityReads,baseline+1);
  env.restorePage(false);
  app.step(1000/60);app.step(1000/60);
  assert.equal(steps,244);
  assert.equal(env.visibilityReads,baseline+2);
  assert.deepEqual(changes,[true,true,true,true,false,false,false,false]);
  assert.deepEqual(recovery,[true]);
  detach.dispose();
  for(const loop of loops)loop.dispose();
  background.dispose();app.fire('destroy');runCleanups();
  assert.deepEqual(env.visibilityListeners(),[0,0]);
});

test('Staging freezes gameplay systems only while no sibling loop needs them',async()=>{
  const {create,sdk,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({animation:true,particles:true});
  function actor(menu=false){
    const e=new Entity('actor',app);
    app.root.addChild(e);
    e.addComponent('anim',{playing:true});
    e.addComponent('particlesystem',{numParticles:2,loop:true});
    if (!menu) sdk.registerGameplayMotion({animations:[e.anim],particles:[e.particlesystem]});
    return e.particlesystem!.emitter!;
  }
  const game=actor(),ui=actor(true);
  const check=(active:boolean)=>{
    const before=game.simTimeTotal, menuBefore=ui.simTimeTotal;
    app.update(1/60);
    assert.equal(app.stats.frame.animEvaluated,active?2:1);
    assert.equal(game.simTimeTotal>before,active);
    assert.ok(ui.simTimeTotal>menuBefore);
  };
  const a=sdk.createLoop(()=>{}), b=sdk.createLoop(()=>{}), sibling=sdk.createLoop(()=>{});
  const gate=stageGate(),controller=new AbortController();
  const one=a.prepare(app,()=>gate.promise,controller.signal);
  const two=b.prepare(app,()=>gate.promise);
  for(let i=0;i<60;i++) check(false);
  sibling.start(app);check(true);
  sibling.stop();check(false);
  controller.abort();check(false);
  applyGraphics('high',{},false,true);
  gate.resolve();
  await Promise.all([assert.rejects(one,/interrupted/),two]);
  check(false);
  applyGraphics('auto');check(true);
  await assert.rejects(a.prepare(app,()=>{check(false);throw Error('stage failed');}),/stage failed/);
  check(true);
  a.dispose();b.dispose();sibling.dispose();app.destroy();runCleanups();
});

test('Loading only draws on demand through staging and shader warmup, even with a frame cap',async t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('performance');
  let updates=0;
  app.on('update',()=>updates++);
  const loop=sdk.createLoop(()=>{});
  const staged=stageGate(),warm=stageGate();
  const compile=t.mock.method(app,'precompile',({frustumCulling=false}={})=>{app.fire('precompile:start');return warm.promise;});
  const loading=loop.prepare(app,()=>staged.promise);
  for(let i=0;i<30;i++){
    if (i===15) app.renderNextFrame=true;
    app.step(40);
  }
  assert.deepEqual([updates,app.draws],[30,1]);
  staged.resolve();await turn();
  assert.equal(compile.mock.callCount(),1);
  app.step(40);
  assert.equal(app.draws,1);
  warm.resolve();
  assert.equal(await loading,true);
  loop.start(app);app.step(40);
  assert.equal(app.draws,2);
  loop.dispose();app.fire('destroy');
});

test('Concurrent staging respects other loops, cancellation, errors and manual rendering',async t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('high',{fps:'unlimited'});
  const a=sdk.createLoop(()=>{}),b=sdk.createLoop(()=>{}),ui=sdk.createLoop(()=>{});
  const gate=stageGate(),controller=new AbortController();
  const one=a.prepare(app,()=>gate.promise,controller.signal);
  const two=b.prepare(app,()=>gate.promise);
  assert.equal(app.autoRender,false);
  ui.start(app);
  assert.equal(app.autoRender,true);
  ui.stop();
  assert.equal(app.autoRender,false);
  controller.abort();
  assert.equal(app.autoRender,false);
  b.stop();
  assert.equal(app.autoRender,true);
  gate.resolve();
  await Promise.all([assert.rejects(one,/interrupted/),assert.rejects(two,/interrupted/)]);
  await assert.rejects(a.prepare(app,()=>{throw Error('failed load');}),/failed load/);
  assert.equal(app.autoRender,true);
  app.autoRender=false;
  await a.prepare(app,()=>{app.renderNextFrame=true;app.step(16);});
  assert.equal(app.draws,1);
  assert.equal(app.autoRender,false);
  const end=stageGate(),signal=new AbortController().signal;
  const detach=t.mock.method(signal,'removeEventListener');
  const pending=b.prepare(app,()=>end.promise,signal);
  app.fire('destroy');
  assert.equal(detach.mock.callCount(),1);
  end.resolve();
  await assert.rejects(pending,/interrupted/);
});

test('Interruption releases preparation immediately even if the loader ignores its signal',async t=>{
  for (const reason of ['abort','stop','dispose','destroy','devicelost']) {
    const {app,device,sdk,applyGraphics,runCleanups}=performanceApp();
    t.after(runCleanups);
    applyGraphics('high',{fps:'unlimited'});
    const loop=sdk.createLoop(()=>{});
    const external=new AbortController(),gate=stageGate();
    let staged!:AbortSignal;
    const pending=loop.prepare(app,(_:unknown,signal:AbortSignal)=>{staged=signal;return gate.promise;},external.signal);
    const rejected=assert.rejects(pending,/interrupted/);
    assert.equal(app.autoRender,false);
    if (reason==='abort') external.abort();
    else if (reason==='destroy') app.fire('destroy');
    else if (reason==='devicelost') device.fire('devicelost');
    else loop[reason]();
    assert.ok(staged.aborted,reason);
    assert.equal(external.signal.aborted,reason==='abort');
    if (reason!=='destroy') assert.equal(app.autoRender,true);
    if (reason!=='destroy' && reason!=='dispose') {
      loop.start(app);
      loop.stop();
    }
    await rejected;
    gate.resolve();
    await turn();
    assert.equal(app.compiled,0);
    loop.dispose();
    if (reason!=='destroy') app.fire('destroy');
  }
});

test('Resident and streamed LOD share live thresholds independently of texture settings',async()=>{
  const manifest=['near','far'].map(path=>({path,mimeType:'application/octet-stream',byteLength:5}));
  const assetSource=buildGuestAssetRuntimeScript({tokenExpr:'"t"',manifest,
    methods:['createLod','createStreamedLod','setTextureQuality','getTextureLimit']});
  const {create,pc,mockWindow,applyGraphics,runCleanups}=nativeAppTest(assetSource);
  mockWindow.parent={postMessage(){}};
  const app=create({unlit:true}),api=mockWindow.StudyVerseAssets as any;
  const near=new pc.Entity('near',app),far=new pc.Entity('far',app);
  app.root.addChild(near);app.root.addChild(far);
  const resident=api.createLod([{entity:near,distance:0},{entity:far,distance:10}],{app});
  const streamed=api.createStreamedLod([{path:'near',distance:0},{path:'far',distance:10}],
    {load:(p:string)=>p,show(){},unload(){}});
  async function both(distance:number,expected:string,tier?:string){
    assert.equal(resident.update(distance,tier).name,expected);
    assert.equal(await streamed.update(distance,tier),expected);
  }
  applyGraphics('balanced');await both(8,'near');
  applyGraphics('performance');await both(8,'far');
  applyGraphics('high',{texture:'low'});await both(7,'near');
  assert.equal(api.getTextureLimit(),1024);
  applyGraphics('high',{texture:'high'});await both(7,'near');
  assert.equal(api.getTextureLimit(),4096);
  await both(8,'far','low');await both(8,'near','high');
  resident.dispose();streamed.dispose();api.dispose();app.destroy();runCleanups();
});

test('Late native warmup cannot release a replacement stage or block restart',async t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('high',{fps:'unlimited'});
  const loop=sdk.createLoop(()=>{});
  const warm=stageGate(),replacement=stageGate();
  const compile=t.mock.method(app,'precompile',({frustumCulling=false}={})=>{app.fire('precompile:start');return warm.promise;});
  const caller=new AbortController();
  let signal!:AbortSignal;
  const first=loop.prepare(app,(_:unknown,s:AbortSignal)=>{signal=s;},caller.signal);
  await turn();
  assert.equal(compile.mock.callCount(),1);
  caller.abort();
  assert.ok(signal.aborted);
  assert.equal(app.autoRender,true);
  const second=loop.prepare(app,()=>replacement.promise);
  await assert.rejects(first,/interrupted/);
  warm.resolve();
  await turn();
  assert.equal(app.autoRender,false);
  assert.throws(()=>loop.start(app),/Wait for scene preparation/);
  replacement.resolve();
  assert.equal(await second,true);
  assert.equal(compile.mock.callCount(),2);
  assert.equal(app.autoRender,true);
  loop.start(app);
  loop.dispose();
  app.fire('destroy');
});

test('A local statistics reader expires independently of other readers and host snapshots',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  applyGraphics('high',{fps:'unlimited'});
  const a=sdk.createLoop(()=>{}),b=sdk.createLoop(()=>{});
  a.start(app);b.start(app);
  const timed=()=>app.hasEvent('frameend');
  const advance=(ms:number)=>{app.step(ms);t.mock.timers.tick(ms);};
  assert.equal(timed(),false);
  a.getStats();advance(1500);a.getStats();advance(1500);
  assert.equal(timed(),true);
  b.getStats();advance(1500);
  assert.equal(timed(),true);
  advance(1500);
  assert.equal(timed(),false);
  assert.equal(app.hasEvent('frameupdate'),false);
  assert.equal(a.getStats().fps,0);
  applyGraphics('high',{fps:'unlimited'},false,false,true,true);
  advance(3000);
  assert.equal(timed(),true);
  applyGraphics('high',{fps:'unlimited'});
  assert.equal(timed(),false);
  a.getStats();a.stop();
  assert.equal(timed(),false);
  const profiled=sdk.createLoop(()=>{},{profile:true});
  profiled.start(app);
  assert.equal(timed(),false);
  profiled.getStats();
  assert.equal(timed(),true);
  advance(5000);
  assert.equal(timed(),false);
  assert.equal(app.hasEvent('prerender'),false);
  profiled.dispose();
  assert.equal(timed(),false);
  app.fire('destroy');
});

test('Hiding the overlay cancels queued memory and texture notifications without muting errors',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const assetSource=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest:[
    {path:'small.png',mimeType:'image/png',byteLength:16},
  ]})+'window.reduceTexture=__recordTextureReduction;window.assetReport=__emitAssetDiagnostic;';
  const {sdk,app,mockWindow,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({assetSource}));
  t.after(runCleanups);
  const assets=mockWindow.StudyVerseAssets as any;
  t.after(()=>assets.dispose());
  const reports:string[]=[];
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(d:{stage:string,severity:string})=>reports.push(d.stage+'-'+d.severity);
  const cache=sdk.createResourceTracker();
  const reduce=mockWindow.reduceTexture as (amount:number)=>void;
  const report=mockWindow.assetReport as (code:string,stage:string,severity:string)=>void;
  cache.retain('one',{}, {bytes:100});
  reduce(100);
  applyGraphics('high');
  t.mock.timers.tick(1200);
  assert.deepEqual(reports,[]);
  cache.retain('two',{}, {bytes:200});
  reduce(200);
  report('unknown_error','stream','info');
  report('asset_missing','stream','error');
  t.mock.timers.tick(1200);
  assert.deepEqual(reports,['stream-error']);
  assert.equal(cache.getStats().trackedBytes,300);
  assert.equal(assets.getStats().avoidedTextureBytes,300);
  applyGraphics('high',{},true);
  reduce(300);
  cache.dispose('one');
  t.mock.timers.tick(1200);
  assert.deepEqual(reports,['stream-error','decode-info','render-info']);
  cache.disposeAll();app.fire('destroy');
});

test('Preset cascade limits use native light settings and preserve manual shadow choices', t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const sun={system:{app},type:'directional',castShadows:true,shadowResolution:2048,
    numCascades:4,shadowUpdateMode:2,shadowUpdateOverrides:null as number[]|null};
  const small={...sun,numCascades:1};
  const fixed={...sun,shadowBounds:{}}, spot={...sun,type:'spot'};
  const custom={...sun,shadowUpdateOverrides:[2,0,0,0]}, cached={...sun,shadowUpdateMode:0};
  const once={...sun,shadowUpdateMode:1}, manual={...sun};
  const untouched=[fixed,spot,custom,cached,once,manual];
  const options={shadowLights:[sun,small,fixed,spot,custom,cached,once]};
  const off=sdk.registerGraphicsEffects(options), shared=sdk.registerGraphicsEffects({shadowLights:[sun]});
  const explicit=sdk.registerGraphicsEffects({shadowLights:[manual],shadowInterval:2});
  applyGraphics('performance');app.step(34);
  assert.equal(sun.numCascades,2);
  assert.deepEqual(sun.shadowUpdateOverrides,[2,2]);
  assert.equal(small.numCascades,1);
  applyGraphics('battery');app.step(34);
  assert.equal(sun.numCascades,1);
  assert.equal(sun.shadowUpdateOverrides,null);
  assert.ok(untouched.every(light=>light.numCascades===4));
  applyGraphics('battery',{shadows:'low'});app.step(34);
  assert.equal(sun.numCascades,4);
  assert.deepEqual(sun.shadowUpdateOverrides,[2,2,2,2]);
  for(const mode of ['balanced','high','ultra']){
    applyGraphics('performance');app.step(34);
    applyGraphics(mode);app.step(34);
    assert.equal(sun.numCascades,4);
  }
  sun.numCascades=3;
  applyGraphics('performance');
  sdk.setAutomaticGraphics(false);
  assert.equal(sun.numCascades,3);
  sdk.setAutomaticGraphics(true);
  assert.equal(sun.numCascades,2);
  off();assert.equal(sun.numCascades,2);
  shared();explicit();assert.equal(sun.numCascades,3);
  assert.equal(sun.shadowUpdateOverrides,null);
  app.fire('destroy');
});

test('Automatic load relief restores real-time cascade counts on recovery',t=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const sun={system:{app},type:'directional',castShadows:true,shadowResolution:1024,
    numCascades:3,shadowUpdateMode:2};
  const release=sdk.registerGraphicsEffects({shadowLights:[sun]});
  applyGraphics('auto',{},false,false,true);
  app.stats.vramTotalBytes=300*1024*1024;
  for(let i=0;i<40;i++) app.step(16);
  assert.equal(sun.numCascades,1);
  app.stats.vramTotalBytes=0;
  for(let i=0;i<1300;i++) app.step(16);
  assert.equal(sun.numCascades,3);
  release();app.fire('destroy');
});

for (const backend of ['webgl2','webgpu'] as const) test('Direct rendering is opt-in and restores native camera passes on '+backend,t=>{
  const {pc,device,create,sdk,applyGraphics,runCleanups}=nativeAppTest('',backend);
  Object.assign(device,{samples:1,maxSamples:4});
  const app=create();
  const entity=new pc.Entity('camera',app);
  app.root.addChild(entity);
  entity.addComponent('camera',{clearColor:new pc.Color(0,0,0,1)});
  const camera=entity.camera!;
  const frame=new pc.CameraFrame(app,camera);
  t.after(()=>{frame.destroy();app.destroy();runCleanups();});
  const options={cameraFrame:frame,bypassEmptyFrame:true};
  function draw(enabled:boolean){
    app.fire('prerender');
    assert.equal(frame.enabled,enabled);
    assert.equal(camera.framePasses.length,enabled?1:0);
  }
  const formats=frame.rendering.renderFormats;
  frame.rendering.renderFormats=[];
  const normal=sdk.registerGraphicsEffects({cameraFrame:frame});
  draw(true);
  assert.throws(()=>sdk.registerGraphicsEffects(options),/same graphics settings/);
  normal();
  const off=sdk.registerGraphicsEffects(options);
  draw(false);
  frame.rendering.renderFormats=formats;draw(true);
  frame.rendering.renderFormats=[];
  camera.clearColor=new pc.Color(.75,.75,.75,1);draw(true);
  camera.clearColor=new pc.Color(0,0,0,1);draw(false);
  frame.rendering.sceneColorMap=true;draw(true);
  frame.rendering.sceneColorMap=false;draw(false);
  frame.rendering.sceneDepthMap=true;draw(true);
  frame.rendering.sceneDepthMap=false;draw(false);
  frame.rendering.stencil=true;draw(true);
  frame.rendering.stencil=false;draw(false);
  frame.grading.enabled=true;draw(true);
  frame.grading.enabled=false;draw(false);
  applyGraphics('performance');draw(true);
  assert.equal(frame.rendering.renderTargetScale,.75);
  applyGraphics('high');draw(false);
  applyGraphics('high',{antiAliasing:'high'});draw(true);
  applyGraphics('high');draw(false);
  sdk.setAutomaticGraphics(false);draw(true);
  sdk.setAutomaticGraphics(true);draw(false);
  off();draw(true);
  frame.enabled=false;
  const disabled=sdk.registerGraphicsEffects(options);
  draw(false);disabled();draw(false);
});
