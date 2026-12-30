import {test} from 'node:test';
import createDecoder from 'draco3dgltf/draco_decoder_gltf_nodejs.js';
import {expandDraco} from '../assets/expandDraco';
import {usesDraco} from '../assets/dracoHeader';
import {prepareModelImport} from '../assets/dracoImport';
import {decodeSessionGlb} from '../sessionGlbCore.js';
import assert from 'node:assert/strict';
import * as PlayCanvas from 'playcanvas';
import {buildAmmoBundle, buildBasisBundle, buildLocalPlayCanvasBundle} from '../../../../scripts/build-renderer-packages.mjs';
import {compileMultiFileRuntime} from '../../multiFileBundler';
import {buildGuestAssetRuntimeScript} from '../assets/guestAssetRuntime';
import type {AssetDescriptorEntry} from '../assets/scopedAssetBroker';
import {prepareLocalEngineSource} from '../localEngineProject';
import {PLAYCANVAS_GUIDE_EXPORTS, AMMO_PATH, BASIS_PATH, LOCAL_PLAYCANVAS_PATH} from '../playCanvasPackage.js';
import {resolveModuleGraph} from '../universal/moduleGraphResolver';
import {buildSessionSandboxDocument} from '../sessionSandboxDocument';
import {parseSessionRequirements,getStandaloneSessionModeOptions,makeContinuousSessionRequirements} from '../sessionCompatibility';
import {SessionRequirementsSchema} from '../../schemas';
import {buildGuestCleanupHostScript,buildGuestModuleLoaderScript,isStandaloneGuestDocument,standaloneHostPolicy} from '../universal/sandboxBootstrap';
import {loadGuestSdkInMockEnv, performanceApp} from './playCanvasHarness';

test('Compiler caches validated analysis and distinguishes static exports, changed dependencies and policy',()=>{
  function source(other:string, allowBundledPackages=true) {
    return resolveModuleGraph({
      entryFile:'main.js',allowBundledPackages, files:[
        {path:'main.js',content:"import {Entity as Actor} from 'playcanvas'; import './other.js';"},
        {path:'other.js',content:other}
      ]
    });
  }
  const extension="export { Lightmapper as Bake } from 'playcanvas';";
  const graph=source(extension);
  assert.deepEqual(graph.playCanvasImports,['Entity','Lightmapper']);
  assert.equal(source(extension),graph);
  assert.ok(Object.isFrozen(graph.diagnostics));
  assert.ok(source(extension,false).diagnostics.length);
  for (const code of ["import * as pc from 'playcanvas';", "import pc from 'playcanvas';",
    "export * from 'playcanvas';", "export function load(){return import('playcanvas');}"])
    assert.equal(source(code).playCanvasImports,undefined);
  assert.deepEqual(source("import {AmmoPhysicsWorld} from 'playcanvas'").requiredBundleIds,['ammo','playcanvas']);
});

test('Offline PlayCanvas links exactly the requested APIs and native rigid bodies are opt-in',async t=>{
  const [ammo,full]=await Promise.all([buildAmmoBundle(),buildLocalPlayCanvasBundle()]);
  const requests:string[]=[];
  t.mock.method(globalThis,'fetch',async (path:string)=>{
    requests.push(path);
    if (path===BASIS_PATH) return new Response(await buildBasisBundle());
    assert.ok([LOCAL_PLAYCANVAS_PATH,AMMO_PATH].includes(path));
    return new Response(path===AMMO_PATH ? ammo : full);
  });
  async function build(names?:readonly string[], sdk=''){
    const source="import "+(names ? '{'+names.join(',')+'}' : '* as pc')+" from 'playcanvas';"+
      (sdk ? "import {"+sdk+"} from 'studyverse/sdk';" : '')+"export function main(){}";
    const project={framework:'vanilla' as const,entryFile:'main.js',sourceCode:source};
    const compiled=compileMultiFileRuntime({...project,...await prepareLocalEngineSource(project),opaqueModuleIds:true});
    const script=buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing module');
    const load=new Function(script+'\nreturn load;')();
    return {pc:load('__builtin:playcanvas'),script,load};
  }
  const all=await build();
  assert.equal(all.pc.Application,undefined);
  assert.equal(all.pc.version,PlayCanvas.version);
  for(const name of Object.keys(PlayCanvas).filter(n=>n!=='Application')) assert.ok(name in all.pc,name);
  const ui=await build(['Entity','AppBase','AppOptions','createGraphicsDevice','ElementComponentSystem','ScreenComponentSystem','FontHandler']);
  assert.ok(ui.script.length<all.script.length*0.6);
  assert.ok(ui.pc.ElementComponentSystem && !ui.pc.Lightmapper);
  assert.doesNotMatch(ui.script,/engineBinding|__connectPlayCanvas|StudyVerseAmmo/);
  const small=await build(['Entity','Vec3']);
  assert.ok(small.script.length<100000);
  assert.deepEqual(Object.keys(small.pc).sort(),['Entity','Vec3']);
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH]);
  await assert.rejects(build(['UnrecognizedSystem']),/Unknown PlayCanvas export/);
  const rigid=await build(['AmmoPhysicsWorld','RigidBodyComponentSystem','CollisionComponentSystem','AppBase','AppOptions','NullGraphicsDevice','Entity']);
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH, AMMO_PATH]);
  const physics=rigid.pc;
  const device=new physics.NullGraphicsDevice();
  const scene=new physics.AppBase(device.canvas);
  scene.init(Object.assign(new physics.AppOptions(),{graphicsDevice:device,devtools:false,
    componentSystems:[physics.RigidBodyComponentSystem,physics.CollisionComponentSystem],
    physicsWorld:new physics.AmmoPhysicsWorld()}));
  const body=new physics.Entity('falling',scene);
  scene.root.addChild(body);
  body.addComponent('collision',{type:'box'});
  body.addComponent('rigidbody',{type:'dynamic'});
  for (let i=0;i<8;i++) scene.update(1/60);
  assert.ok(body.getPosition().y<0);
  scene.destroy();
  const ktx=await build(['AppBase','AppOptions','NullGraphicsDevice'],'registerPlayCanvasApp,loadKtx2');
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH,AMMO_PATH,BASIS_PATH]);
  const dataBase64='q0tUWCAyMLsNChoKAAAAAAEAAAAQAAAAEAAAAAAAAAAAAAAAAQAAAAUAAAACAAAAyAAAACwAAAD0AAAAJAAAAAAAAAAAAAAAAAAAAAAAAAB9AQAAAAAAABwAAAAAAAAAAAEAAAAAAABjAQAAAAAAABoAAAAAAAAAQAAAAAAAAABKAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAxAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAYAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAsAAAAAAAAAAIAKACmAQIAAwMAABAAAAAAAAAAAAB/AAAAAAAAAAAA/////x8AAABLVFh3cml0ZXIAQmFzaXMgVW5pdmVyc2FsIDIuNTAAACi1L/0gEIEAAPf///8ffO8BAAAAAAAAAAAotS/9IBCBAAD3////H3zvAQAAAAAAAAAAKLUv/SAQgQAA9////x987wEAAAAAAAAAACi1L/0gQI0AAEj3////H3zvAQACAM2MIANHKLUv/WAAAJUAAEj3////H3zvAQACAO2ZFGTgCA==';
  const manifest=[{path:'color.ktx2',mimeType:'image/ktx2',byteLength:atob(dataBase64).length,width:16,height:16}];
  const session={framework:'vanilla' as const,entryFile:'main.js',assetManifest:manifest,
    sourceCode:"import {AppBase} from 'playcanvas'; import {registerPlayCanvasApp,loadKtx2} from 'studyverse/sdk'; export function renderSession(){}"};
  const document=buildSessionSandboxDocument({...session,...await prepareLocalEngineSource(session)},'test');
  assert.ok(isStandaloneGuestDocument(document));
  assert.match(standaloneHostPolicy(document),/'wasm-unsafe-eval'/);
  assert.match(standaloneHostPolicy(document),/connect-src 'none'/);
  assert.doesNotMatch(standaloneHostPolicy(document),/'unsafe-eval'|worker-src/);
  assert.equal(isStandaloneGuestDocument(document.replace('"__builtin:basis":function','"unknown":function')),false);
  const runtime=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest,basis:true});
  const load=new Function('window',runtime+`
    __installInlineAssets([{path:'color.ktx2',mediaType:'image/ktx2',dataBase64:'${dataBase64}'}]);
    ${ktx.script}
    return load;
  `)({addEventListener(){},removeEventListener(){}});
  const pc=load('__builtin:playcanvas'), sdk=load('__builtin:studyverse/sdk');
  const gpu=new pc.NullGraphicsDevice();
  Object.defineProperty(gpu,'deviceType',{value:'webgl2'});
  Object.assign(gpu,{maxTextureSize:8,extCompressedTextureS3TC:true});
  const textured=new pc.AppBase(gpu.canvas);
  textured.init(Object.assign(new pc.AppOptions(),{graphicsDevice:gpu,devtools:false}));
  sdk.registerPlayCanvasApp(textured);
  const first=await sdk.loadKtx2(textured,'color.ktx2',{srgb:false});
  const second=await sdk.loadKtx2(textured,'color.ktx2',{srgb:false});
  assert.equal(first.texture,second.texture);
  assert.equal(first.texture.width,8);
  assert.equal(first.texture.numLevels,4);
  assert.equal(first.texture.format,PlayCanvas.PIXELFORMAT_DXT5);
  first.dispose();second.dispose();
  gpu.extCompressedTextureS3TC=false;
  const rgba=await sdk.loadKtx2(textured,'color.ktx2',{srgb:false,mipmaps:false});
  assert.equal(rgba.texture.numLevels,1);
  assert.equal(rgba.texture.format,PlayCanvas.PIXELFORMAT_RGBA8);
  rgba.dispose();textured.destroy();
  const {pc:core}=await build(PLAYCANVAS_GUIDE_EXPORTS.filter(n=>n!=='AmmoPhysicsWorld'));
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
  const managed=await build(['createGraphicsDevice','NullGraphicsDevice'],'createPlayCanvasApp');
  const native=new managed.pc.NullGraphicsDevice();
  Object.defineProperty(native,'deviceType',{value:'webgl2'});
  const app=managed.load('__builtin:studyverse/sdk').createPlayCanvasApp(native.canvas,{graphicsDevice:native});
  assert.ok(app.systems.camera && app.loader.getHandler('container'));
  app.destroy();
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
    assert.equal(pc[name],PlayCanvas[name]);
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

test('Draco is expanded once at import and stored as validated self-contained geometry',async()=>{
  // A single indexed triangle encoded with the glTF Draco encoder.
  const source=Buffer.from('Z2xURgIAAADIAgAAYAIAAEpTT057ImFzc2V0Ijp7ImdlbmVyYXRvciI6ImdsVEYtVHJhbnNmb3JtIHY0LjUuMSIsInZlcnNpb24iOiIyLjAifSwiYWNjZXNzb3JzIjpbeyJ0eXBlIjoiU0NBTEFSIiwiY29tcG9uZW50VHlwZSI6NTEyMywiY291bnQiOjN9LHsidHlwZSI6IlZFQzMiLCJjb21wb25lbnRUeXBlIjo1MTI2LCJjb3VudCI6MywibWF4IjpbMSwxLDBdLCJtaW4iOlswLDAsMF19XSwiYnVmZmVyVmlld3MiOlt7ImJ1ZmZlciI6MCwiYnl0ZU9mZnNldCI6MCwiYnl0ZUxlbmd0aCI6NzV9XSwiYnVmZmVycyI6W3siYnl0ZUxlbmd0aCI6NzV9XSwibWVzaGVzIjpbeyJwcmltaXRpdmVzIjpbeyJhdHRyaWJ1dGVzIjp7IlBPU0lUSU9OIjoxfSwibW9kZSI6NCwiaW5kaWNlcyI6MCwiZXh0ZW5zaW9ucyI6eyJLSFJfZHJhY29fbWVzaF9jb21wcmVzc2lvbiI6eyJidWZmZXJWaWV3IjowLCJhdHRyaWJ1dGVzIjp7IlBPU0lUSU9OIjowfX19fV19XSwibm9kZXMiOlt7Im1lc2giOjB9XSwic2NlbmVzIjpbeyJub2RlcyI6WzBdfV0sImV4dGVuc2lvbnNVc2VkIjpbIktIUl9kcmFjb19tZXNoX2NvbXByZXNzaW9uIl0sImV4dGVuc2lvbnNSZXF1aXJlZCI6WyJLSFJfZHJhY29fbWVzaF9jb21wcmVzc2lvbiJdfSAgIEwAAABCSU4ARFJBQ08CAgEBAAAAAwEAAQAAAQf/AREB/wAAAQAJAwAAAgEBAQADA1UVrSoDBHCBMRAAAAAA/z8AAAAAAAAAAAAAAAAAAAAAgD8OAA==','base64');
  const decoder=await createDecoder();
  const decoded=expandDraco(source,decoder);
  assert.equal(usesDraco(decoded),false);
  assert.equal(await prepareModelImport(decoded),decoded);
  assert.equal(decodeSessionGlb(decoded,'universal').sceneTriangles,1);
  const corrupt=(from:string,to:string)=>Buffer.from(source.toString('latin1').replace(from,to),'latin1');
  assert.throws(()=>expandDraco(corrupt('"count":3','"count":9'),decoder));
  assert.throws(()=>expandDraco(corrupt('"generator"','"uri"      '),decoder));
  assert.throws(()=>expandDraco(corrupt('DRACO','xxxxx'),decoder));
});

test('Unused modules cannot expand the engine, SDK, workers or WASM permissions',()=>{
  const compiled=compileMultiFileRuntime({framework:'vanilla',entryFile:'main.js',sourceCode:'',
    files:[
      {path:'main.js',content:"import {createFixedStep,createSettings} from 'studyverse/sdk'; export function check(){return [createFixedStep(()=>{}).update(1/60),createSettings({a:1}).get().a];}"},
      {path:'unused.js',content:"import {AmmoPhysicsWorld} from 'playcanvas'; import {loadKtx2,createWorker} from 'studyverse/sdk'; export const spareCode=()=>createWorker('');"},
    ]});
  assert.deepEqual(compiled.resolvedGraph.requiredBundleIds,[]);
  assert.equal(compiled.requiresWorkerBlob,false);
  assert.equal(compiled.requiresWasm,false);
  const source=buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing');
  assert.doesNotMatch(source,/spareCode|bindPlayCanvas|createWorker|loadKtx2|engineBinding/);
  assert.deepEqual(new Function(source+'\nreturn load("main.js").check();')(),[1,1]);
});

test('A game with no assets installs no byte broker and has safe discovery and disposal',()=>{
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"empty"',manifest:[]});
  assert.ok(source.length<1000);
  assert.doesNotMatch(source,/addEventListener|__requestFromHost|__registerPlayCanvasApp/);
  const api=new Function('window',source+';return window.StudyVerseAssets;')({});
  assert.deepEqual(api.list(),[]);
  assert.equal(api.has('sample'),false);
  api.dispose();
  assert.equal(api.getStats().disposed,true);
});

test('The worker shim is installed only for a project with worker access, including named aliases',()=>{
  const files=[{path:'main.js',content:"import {createWorker as background} from 'studyverse/sdk'; export function make(){return background('');}"}];
  const graph=resolveModuleGraph({entryFile:'main.js',files});
  assert.equal(graph.requiresWorkerBlob,true);
  assert.match(buildGuestCleanupHostScript(graph.requiresWorkerBlob),/globalThis.Worker=StudyVerseTrackedWorker/);
  assert.doesNotMatch(buildGuestCleanupHostScript(false),/Worker/);
});

test('Session metadata and standalone play agree on continuous progression',()=>{
  const supported=makeContinuousSessionRequirements();
  assert.deepEqual(SessionRequirementsSchema.parse(supported),parseSessionRequirements(supported));
  assert.deepEqual(getStandaloneSessionModeOptions().options.map(o=>o.value),['encounter_completion','encounter_mastery']);
  assert.equal(getStandaloneSessionModeOptions(makeContinuousSessionRequirements(['mastery'])).defaultValue,'encounter_mastery');
  for (const invalid of [
    {...supported,progressionPolicy:'any'},
    {...supported,allowedEncounterModes:['standard','completion']},
    {...supported,requiredCheckMode:undefined},
  ]) {
    assert.equal(SessionRequirementsSchema.safeParse(invalid).success,false);
    assert.throws(()=>parseSessionRequirements(invalid));
  }
});
