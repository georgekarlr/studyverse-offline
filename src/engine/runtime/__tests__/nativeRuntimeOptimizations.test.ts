import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as PlayCanvas from 'playcanvas';
import {buildCompactPlayCanvasBundle, buildLocalPlayCanvasBundle} from '../../../../scripts/build-renderer-packages.mjs';
import {compileMultiFileRuntime} from '../../multiFileBundler';
import {buildGuestAssetRuntimeScript} from '../assets/guestAssetRuntime';
import type {AssetDescriptorEntry} from '../assets/scopedAssetBroker';
import {prepareLocalEngineSource} from '../localEngineProject';
import {emitPlayCanvasModuleFactory} from '../localPackageBundles';
import {COMPACT_PLAYCANVAS_EXPORTS, COMPACT_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_PATH} from '../playCanvasPackage.js';
import {resolveModuleGraph} from '../universal/moduleGraphResolver';
import {buildGuestModuleLoaderScript} from '../universal/sandboxBootstrap';
import {loadGuestSdkInMockEnv, performanceApp} from './playCanvasHarness';

test('Only statically bounded PlayCanvas imports across the entire graph select the compact renderer',()=>{
  const compact=(content:string,other='')=>resolveModuleGraph({
    entryFile:'main.js',allowBundledPackages:true,
    files:[{path:'main.js',content},{path:'other.js',content:other}],
  }).compactPlayCanvas;
  const imports="import {Entity as Object3D} from 'playcanvas'; import './other.js';";
  assert.equal(compact(imports,"export { Vec3 as Position } from 'playcanvas';"),true);
  assert.equal(compact("import { createLoop } from 'studyverse/sdk';"),false);
  for (const code of [
    "import * as pc from 'playcanvas';", "import pc from 'playcanvas';",
    "export * from 'playcanvas';", "export { Lightmapper as Bake } from 'playcanvas';",
    "import { Lightmapper } from 'playcanvas';", "export function load(){return import('playcanvas');}",
  ]) assert.equal(compact(imports,code),false,code);
});

test('Real renderer builds keep full offline fallback and reject stale compact bundles after edits',async t=>{
  const [small,full]=await Promise.all([buildCompactPlayCanvasBundle(),buildLocalPlayCanvasBundle()]);
  assert.ok(Buffer.byteLength(small)<Buffer.byteLength(full)*0.7);
  const core=new Function(small+'\nreturn StudyVersePlayCanvasCore;')();
  for (const name of COMPACT_PLAYCANVAS_EXPORTS) assert.notEqual(core[name],undefined,name);
  assert.equal(core.Application,undefined);
  assert.equal(core.Lightmapper,undefined);
  assert.equal(core.version,PlayCanvas.version);
  // Exercise real bundled systems and handlers on a CPU-only device.
  for (const options of [
    {profile:'lightweight-2d'}, {unlit:true},
    {profile:'standard-3d',sprites:true,animation:true,particles:true,batching:true,audio:true},
  ]) {
    const env=loadGuestSdkInMockEnv();
    t.after(env.runCleanups);
    const device=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    device.disableParticleSystem=false;
    const pc=env.bindPlayCanvas({...core,createGraphicsDevice:async()=>device});
    const graphicsDevice=await pc.createGraphicsDevice(device.canvas);
    const app=env.sdk.createPlayCanvasApp(device.canvas,{graphicsDevice,...options});
    assert.ok(app instanceof core.AppBase);
    assert.equal(!!app.systems.light,options.profile==='standard-3d');
    assert.equal(!!app.systems.sprite,options.profile==='lightweight-2d' || !!options.sprites);
    let ticks=0;
    const loop=env.sdk.createLoop(()=>{ticks++;});
    loop.start(app);
    env.applyGraphics('high',{fps:'unlimited'});
    app.update(1/60);
    loop.pause();app.update(1/60);
    loop.resume();app.update(1/60);
    assert.equal(ticks,2);
    loop.dispose();app.destroy();
  }
  const requests:string[]=[];
  let available=false;
  t.mock.method(globalThis,'fetch',async (path:string)=>{
    requests.push(path);
    if (path===LOCAL_PLAYCANVAS_PATH) return new Response(full);
    assert.equal(path,COMPACT_PLAYCANVAS_PATH);
    return available ? new Response(small) : new Response('',{status:503});
  });
  const project={
    framework:'vanilla' as const,entryFile:'main.js',sourceCode:'',
    files:[{path:'main.js',content:`
      import {Entity, Vec3, createGraphicsDevice} from 'playcanvas';
      import {createPlayCanvasApp} from 'studyverse/sdk';
      export function renderGame(){return [new Entity('demo').name,new Vec3(1,2,3).z,typeof createGraphicsDevice,typeof createPlayCanvasApp];}
    `}],
  };
  const fallback=await prepareLocalEngineSource(project);
  assert.deepEqual(requests,[COMPACT_PLAYCANVAS_PATH,LOCAL_PLAYCANVAS_PATH]);
  assert.equal(fallback.packageBundles?.get('playcanvas')?.script===full,true);
  available=true;
  const compact=await prepareLocalEngineSource(project);
  assert.equal(compact.packageBundles?.get('playcanvas')?.script===small,true);
  assert.throws(()=>emitPlayCanvasModuleFactory(compact.packageBundles!),/complete PlayCanvas/);
  const compiled=compileMultiFileRuntime({...project,...compact,opaqueModuleIds:true});
  const source=buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing module',false);
  const load=new Function(source+'\nreturn load;')();
  assert.deepEqual(load(compiled.entryModuleId).renderGame(),['demo',3,'function','function']);
  const extended=await prepareLocalEngineSource({...project,files:[{
    path:'main.js',content:"import * as pc from 'playcanvas'; export function renderGame(){return pc.Lightmapper;}",
  }]});
  assert.equal(extended.packageBundles?.get('playcanvas'),fallback.packageBundles?.get('playcanvas'));
  assert.equal(requests.length,3);
});

test('Profile creation uses native AppBase directly and binds optional systems only on first use',async t=>{
  const env=loadGuestSdkInMockEnv();
  t.after(env.runCleanups);
  const device=new PlayCanvas.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  const reads:string[]=[];
  const library={...PlayCanvas,createGraphicsDevice:async()=>device};
  for(const name of ['AppBase','AnimComponentSystem','ParticleSystemComponentSystem','LightComponentSystem'] as const)
    Object.defineProperty(library,name,{get(){reads.push(name);return PlayCanvas[name];}});
  const pc=env.bindPlayCanvas(library);
  assert.deepEqual(reads,[]);
  const graphicsDevice=await pc.createGraphicsDevice(device.canvas);
  const app=env.sdk.createPlayCanvasApp(device.canvas,{graphicsDevice,unlit:true});
  assert.deepEqual(reads,['AppBase']);
  assert.equal(app.constructor,PlayCanvas.AppBase);
  assert.ok(app.systems.render && !app.systems.light);
  for(const name of ['AnimComponentSystem','ParticleSystemComponentSystem','LightComponentSystem'] as const){
    assert.equal(pc[name],pc[name]);
    assert.ok(pc[name].prototype instanceof PlayCanvas[name]);
    assert.equal(reads.filter(n=>n===name).length,1);
  }
  assert.throws(()=>env.sdk.createPlayCanvasApp(device.canvas,{graphicsDevice}),/graphics device/);
  app.destroy();
});

test('Low and Off share the direct path for lazy AA without changing registered native frames',t=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  t.after(runCleanups);
  const levels:(string|null)[]=[];
  const frame={app,rendering:{samples:4,renderTargetScale:1},update(){}};
  const offFrame=sdk.registerGraphicsEffects({cameraFrame:frame});
  const off=sdk.registerGraphicsEffects({antiAliasing(level:string|null){levels.push(level);}});
  applyGraphics('performance');
  applyGraphics('battery');
  applyGraphics('balanced',{antiAliasing:'off'});
  assert.deepEqual(levels,['off']);
  assert.equal(frame.rendering.samples,1);
  applyGraphics('balanced',{antiAliasing:'high'});
  assert.equal(frame.rendering.samples,4);
  applyGraphics('balanced',{antiAliasing:'low'});
  assert.equal(frame.rendering.samples,1);
  applyGraphics('balanced');
  assert.equal(frame.rendering.samples,4);
  assert.deepEqual(levels,['off','high','off',null]);
  off();offFrame();app.fire('destroy');
});

test('Idle profiling preserves mark calls without timing them and expires independently of menu history',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let reads=0,ticks=0;
  const {sdk,app,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({clockRead:()=>reads++}));
  t.after(runCleanups);
  const loop=sdk.createLoop((_dt:number,_elapsed:number,mark:(name:string)=>void)=>{
    ticks++;
    mark('physics');mark('effects');mark('render');
  },{profile:true});
  applyGraphics('high',{fps:'unlimited'});
  loop.start(app);
  reads=0;
  for(let i=0;i<120;i++) app.step(16);
  assert.equal(ticks,120);
  assert.equal(reads,0);
  assert.equal(app.hasEvent('prerender'),false);
  applyGraphics('high',{fps:'unlimited'},false,false,true,true);
  reads=0;
  for(let i=0;i<120;i++) app.step(16);
  assert.equal(reads,120);
  assert.equal(loop.getStats().physicsMs,null);
  app.step(16);
  assert.equal(loop.getStats().physicsMs,0);
  app.step(3000);t.mock.timers.tick(3000);
  assert.equal(app.hasEvent('prerender'),false);
  assert.equal(app.hasEvent('frameend'),true);
  applyGraphics('high',{fps:'unlimited'},true);
  assert.equal(app.hasEvent('prerender'),true);
  applyGraphics('high',{fps:'unlimited'});
  assert.equal(app.hasEvent('frameend'),false);
  assert.equal(loop.getStats().physicsMs,null);
  loop.dispose();app.fire('destroy');
});

test('Fixed observed views drop redundant pre-render checks and reattach for active consumers',t=>{
  class Observer {observe(){} disconnect(){}}
  const {sdk,app,device,applyGraphics,runCleanups}=performanceApp(loadGuestSdkInMockEnv({observer:Observer}));
  t.after(runCleanups);
  Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600});
  Object.assign(device,{resizeCanvas(){}});
  Object.assign(app,{setCanvasResolution(mode:string){app.resolutionMode=mode;}});
  applyGraphics('performance');
  const loop=sdk.createLoop(()=>false,{requestRender:true});
  loop.start(app);
  assert.equal(app.hasEvent('framerender'),true);
  const viewport=sdk.observeViewport(app,()=>{});
  const pre=()=>app.hasEvent('framerender');
  assert.equal(app.resolutionMode,'fixed');
  assert.equal(pre(),false);
  assert.equal(app.autoRender,false);
  app.renderNextFrame=true;
  app.step(16);app.step(16);
  assert.equal(app.draws,1);
  device.fire('resizecanvas');
  app.step(16);
  assert.equal(app.draws,2);
  applyGraphics('performance',{},true);
  assert.equal(pre(),true);
  applyGraphics('performance');
  assert.equal(pre(),false);
  const continuous=sdk.createLoop(()=>{});
  continuous.start(app);
  assert.equal(pre(),true);
  continuous.dispose();
  assert.equal(pre(),false);
  viewport.dispose();
  assert.equal(pre(),true);
  loop.dispose();app.fire('destroy');
});

test('Guest assets emit decoders only for declared texture formats and embedded GLB images',()=>{
  const script=(...manifest:AssetDescriptorEntry[])=>buildGuestAssetRuntimeScript({manifest,tokenExpr:'"test"'});
  const binary={path:'level.bin',byteLength:1024,mimeType:'application/octet-stream'};
  const model={...binary,path:'level.glb',mimeType:'model/gltf-binary'};
  const geometry={...model,modelGpu:{geometryBytes:128,uint8Indices:0,images:[]}};
  const dds={...binary,path:'level.DDS',mimeType:'image/vnd-ms.dds'};
  const png={...binary,path:'level.png',mimeType:'image/png'};
  for (const source of [script(binary),script(geometry),script({...binary,path:'music.wav',mimeType:'audio/wav'})])
    assert.doesNotMatch(source,/function __(?:openDds|loadTexture|decodeBitmap|loadRasterSource)\(/);
  assert.match(script(dds),/function __openDds\(/);
  assert.doesNotMatch(script(dds),/function __(?:loadRasterSource|decodeBitmap)\(/);
  assert.match(script(png),/function __decodeBitmap\(/);
  assert.doesNotMatch(script(png),/function __openDds\(/);
  assert.match(script(model),/function __decodeBitmap\(/);
  assert.doesNotMatch(script(model),/function __(?:openDds|loadRasterSource)\(/);
  assert.match(script(png,dds),/function __loadRasterSource\(/);
  assert.match(script(png,dds),/function __openDds\(/);
});
