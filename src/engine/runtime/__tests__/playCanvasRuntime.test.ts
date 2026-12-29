import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entity, EventHandler } from 'playcanvas';
import { buildGuestSdkFactoryCode } from '../universal/guestSdkSource';
import { loadGuestSdkInMockEnv, nativeAppTest, performanceApp } from './playCanvasHarness';

const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));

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

test('4.13 counts PlayCanvas memory and samples it once per device, through loss and teardown',()=>{
  const {sdk,stepRaf,runCleanups}=loadGuestSdkInMockEnv({deviceMemory:8});
  const tracker=sdk.createResourceTracker();
  const mib=1024**2;
  assert.equal(tracker.getStats().maxBytes,256*mib);
  const pc=sdk.bindGraphicsEngine('playcanvas',{Application:MemoryApp});
  const shared=memoryDevice(120*mib),independent=memoryDevice(120*mib);
  const a=new pc.Application(shared),b=new pc.Application(shared);
  a.render();b.render();
  assert.equal(shared.reads,1);
  assert.equal(tracker.getStats().memoryPressure,false);
  const c=new pc.Application(independent);
  c.render();
  assert.equal(tracker.getStats().memoryPressure,true);
  a.fire('destroy');
  assert.equal(tracker.getStats().memoryPressure,true);
  shared.fire('devicelost');
  assert.equal(tracker.getStats().memoryPressure,false);
  shared.fire('devicerestored');
  stepRaf(16);b.render();
  assert.equal(tracker.getStats().memoryPressure,true);
  b.fire('destroy');
  assert.equal(tracker.getStats().memoryPressure,false);
  c.fire('destroy');runCleanups();
});

test('Pressure cleanup samples the owning device once per allocation and stops at 75% without another draw',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {sdk,mockWindow,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const mib=1024**2;
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:16*mib};
  const cache=sdk.createResourceTracker();
  const pc=sdk.bindGraphicsEngine('playcanvas',{Application:MemoryApp});
  const primary=memoryDevice(15*mib),other=memoryDevice(mib/8);
  const a=new pc.Application(primary),b=new pc.Application(other);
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
  a.render();b.render();
  assert.equal(cache.getStats().memoryPressure,true);
  t.mock.timers.tick(100);
  assert.deepEqual(freed,[0,1,2]);
  assert.equal(cache.getStats().entryCount,8);
  assert.equal(cache.getStats().memoryPressure,false);
  // Initial draw and preflight per device, then one read per GPU destruction.
  assert.deepEqual([primary.reads,other.reads],[5,2]);
  t.mock.timers.tick(500);
  assert.deepEqual([primary.reads,other.reads],[5,2]);
  a.fire('destroy');b.fire('destroy');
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
  assert.doesNotMatch(buildGuestSdkFactoryCode(),/recordFrameTime|graphicsListeners|slowSamplesToDowngrade/);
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

test('4.13 reports native zero and nonzero GPU data without tracker overrides or browser clocks',()=>{
  const {sdk,app,mockWindow,runCleanups}=performanceApp();
  const tracker=sdk.createResourceTracker();
  assert.equal(tracker.setReportedGpuBytes,undefined);
  assert.doesNotMatch(buildGuestSdkFactoryCode(),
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
    assert.deepEqual(hooks(),[true,true,true]);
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
  const source=buildGuestSdkFactoryCode(false,['createResourceTracker']);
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

test('128 sprites and 128 particle systems use just two removal subscriptions',t=>{
  const {sdk,create,runCleanups}=nativeAppTest();
  const app=create({profile:'advanced-3d',audio:false});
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
  const second=sdk.registerGameplayMotion({sprites:[sprites[0]],particles:[particles[1]]});
  const subscriptions=[...spriteOn.mock.calls,...particleOn.mock.calls].filter(c=>c.arguments[0]==='beforeremove');
  assert.equal(subscriptions.length,2);
  assert.ok([...sprites,...particles].every(c=>!c.hasEvent('beforeremove')));
  for (const e of entities) e.destroy();
  assert.ok(subscriptions.every(c=>c.result?.removed));
  release();second();app.destroy();runCleanups();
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

test('An active rendering canvas takes over resolution from an inactive first app',()=>{
  for (const mode of ['paused','manual','on-demand','handoff','destroyed']) {
    const env=loadGuestSdkInMockEnv({launch:'sv-game:default:warm'});
    const {sdk,applyGraphics,runCleanups}=env;
    const menu=performanceApp(env), scene=performanceApp(env);
    const menuLoop=sdk.createLoop(()=>false,{requestRender:mode==='on-demand'});
    menuLoop.start(menu.app);
    applyGraphics('auto',{fps:'60',dynamic:'on'},true,false,true);
    if (mode==='handoff' || mode==='destroyed') {
      for(let i=0;i<90;i++) menu.app.step(1000/60);
    }
    if (mode==='manual') menu.app.autoRender=false;
    if (mode==='paused' || mode==='handoff') menuLoop.pause();
    if (mode==='destroyed') menu.app.fire('destroy');
    const loop=sdk.createLoop(()=>{});
    loop.start(scene.app);
    scene.app.stats.gpuFrameTime=27;
    for(let i=0;i<240;i++) {
      scene.app.step(1000/30);
      if (mode!=='destroyed') menu.app.step(0);
    }
    assert.equal(scene.device.maxPixelRatio,0.6,mode);
    assert.equal(loop.getStats().fps,30,mode);
    if (mode!=='destroyed') menu.app.fire('destroy');
    scene.app.fire('destroy');
    runCleanups();
  }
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
