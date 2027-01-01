import { resolveObjectURL } from 'node:buffer';
import { Worker as Thread } from 'node:worker_threads';
import {buildGuestSdkFactoryCode} from '../universal/guestSdkSource';
import {validateUniversalAssetBytes} from '../assets/assetFormatRegistry';
import { initializeNativeApp } from './playCanvasHarness';
import { playCanvasTemplate,sceneTypes,type SceneType } from '../playCanvasTemplate';
import {test} from 'node:test';
import createDecoder from 'draco3dgltf/draco_decoder_gltf_nodejs.js';
import {expandDraco} from '../assets/expandDraco';
import {usesDraco} from '../assets/dracoHeader';
import {prepareModelImport} from '../assets/dracoImport';
import {decodeSessionGlb} from '../sessionGlbCore.js';
import assert from 'node:assert/strict';
import * as PlayCanvas from 'playcanvas';
import {buildAmmoBundle, buildBasisBundle, buildLocalPlayCanvasBundle} from '../../../../scripts/build-renderer-packages.mjs';
import {buildMultiFileSandboxSrcDoc,compileMultiFileRuntime} from '../../multiFileBundler';
import {buildGuestAssetRuntimeScript} from '../assets/guestAssetRuntime';
import type {AssetDescriptorEntry} from '../assets/scopedAssetBroker';
import {buildPreparedRunnableApp,moduleEngineRequirements,prepareLocalEngineSource} from '../localEngineProject';
import {PLAYCANVAS_GUIDE_EXPORTS, AMMO_PATH, BASIS_PATH, LOCAL_PLAYCANVAS_PATH} from '../playCanvasPackage.js';
import {compiledSource,resolveModuleGraph} from '../universal/moduleGraphResolver';
import {linkPlayCanvas,preparePlayCanvas} from '../linkPlayCanvas';
import {buildIndependentSandboxDocument} from '../independentSandboxDocument';
import {buildAdventureSandboxDocument} from '../adventureSandboxDocument';
import {SESSION_PROTOCOL_VERSION} from '../sessionProtocol.js';
import {ADVENTURE_PROTOCOL_VERSION} from '../adventureProtocol';
import {INDEPENDENT_PROTOCOL_VERSION} from '../independentProtocol';
import {buildSessionSandboxDocument} from '../sessionSandboxDocument';
import {parseSessionRequirements,getStandaloneSessionModeOptions,makeContinuousSessionRequirements} from '../sessionCompatibility';
import {SessionRequirementsSchema} from '../../schemas';
import {buildGuestCleanupHostScript,buildGuestModuleLoaderScript,isStandaloneGuestDocument,standaloneHostPolicy} from '../universal/sandboxBootstrap';
import {loadGuestSdkInMockEnv, performanceApp} from './playCanvasHarness';

test('A managed viewport without effects keeps sizing and FPS controls without effect dispatch',t=>{
  const imports=['registerPlayCanvasApp','observeViewport'];
  const source=buildGuestSdkFactoryCode(imports,['AppBase','CameraFrame','LightComponentSystem'],[]);
  assert.doesNotMatch(source,/effectHandlers|appliedEffects|publishEffects|effectiveEffect|batchGraphics|pendingSizes/);
  const {applyGraphics,app,device,runCleanups}=performanceApp(loadGuestSdkInMockEnv({imports}));
  t.after(runCleanups);
  const {reply}=applyGraphics('performance',{shadows:'high',antiAliasing:'high'});
  assert.deepEqual((reply as {advanced:unknown}).advanced,{
    fps:true,scale:true,dynamic:true,texture:false,shadows:false,antiAliasing:false,
  });
  assert.equal(device.maxPixelRatio,0.75);
  for (let i=0;i<60;i++) app.step(1000/60);
  assert.equal(app.draws,30);
});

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
  assert.deepEqual(graph.playCanvasImports,['Lightmapper']);
  assert.equal(source(extension),graph);
  assert.ok(Object.isFrozen(graph.diagnostics));
  assert.ok(source(extension,false).diagnostics.length);
  for (const code of ["import * as pc from 'playcanvas';", "import pc from 'playcanvas';",
    "export * from 'playcanvas';", "export function load(){return import('playcanvas');}"])
    assert.ok(source(code).diagnostics.some(d=>d.severity==='error' && /named imports/.test(d.message)),code);
  assert.deepEqual(source("import {AmmoPhysicsWorld} from 'playcanvas'").requiredBundleIds,[]);
  for (const use of ["import {AmmoPhysicsWorld as World} from 'playcanvas'; export const create=()=>new World();",
    "export {AmmoPhysicsWorld as World} from 'playcanvas';",
    "import {AmmoPhysicsWorld as World} from 'playcanvas'; export {World};"])
    assert.deepEqual(source(use).requiredBundleIds,['ammo','playcanvas'],use);
});

test('Unused package names, properties and shadowed references request no factories or permissions',()=>{
  const sourceCode=[
    "import {CameraFrame, Entity as Actor, AmmoPhysicsWorld} from 'playcanvas';",
    "import {registerPlayCanvasApp, createWorker, loadKtx2} from 'studyverse/sdk';",
    '// registerPlayCanvasApp and AmmoPhysicsWorld are comments',
    'export function probe(Actor){',
    '  const obj={CameraFrame:42,createWorker:"loadKtx2"};',
    '  function inner(){return typeof AmmoPhysicsWorld; var AmmoPhysicsWorld;}',
    '  return `${Actor}:${obj.CameraFrame}:${obj.createWorker}:${inner()}`;',
    '}',
  ].join('\n');
  const compiled=compileMultiFileRuntime({framework:'vanilla',sourceCode,entryFile:'main.js'});
  const graph=compiled.resolvedGraph;
  assert.deepEqual(graph.builtinIds,[]);
  assert.deepEqual(graph.requiredBundleIds,[]);
  assert.deepEqual(graph.playCanvasImports,[]);
  assert.deepEqual(graph.sdkImports,[]);
  assert.equal(compiled.requiresWorkerBlob,false);
  const script=buildGuestModuleLoaderScript(compiled.moduleFactories,'missing');
  const load=new Function(script+';return load;')();
  assert.equal(load(compiled.entryModuleId).probe('local'),'local:42:loadKtx2:undefined');
});

test('Named imports stay live in nested template expressions, shorthand and computed keys',()=>{
  const content=[
    "import{Entity as Actor,/* simulation */AmmoPhysicsWorld as Physics,CameraFrame}from'playcanvas';",
    "import { // live decoder",
    "  loadKtx2 as decode, createWorker} from 'studyverse/sdk';",
    'export function probe(){',
    '  const local=Actor=>`${Actor}`;',
    '  return {Actor,[`${decode}`]:`Actor:${`${Physics}`}:${local(5)}`};',
    '}',
  ].join('\n');
  const graph=resolveModuleGraph({entryFile:'main.js',files:[{path:'main.js',content}],hasKtx2:true});
  assert.deepEqual(graph.diagnostics,[]);
  assert.deepEqual(graph.requiredBundleIds,['ammo','basis','playcanvas']);
  assert.deepEqual(graph.playCanvasImports.slice().sort(),['AmmoPhysicsWorld','Entity']);
  assert.deepEqual(graph.sdkImports,['loadKtx2']);
  const pc={Entity:1,AmmoPhysicsWorld:'first'}, sdk={loadKtx2:'a'}, entry:any={};
  new Function('exports','__require',compiledSource(graph,graph.entryFile)!)(entry,
    (id:string)=>id==='__builtin:playcanvas' ? pc : sdk);
  assert.deepEqual(entry.probe(),{Actor:1,a:'Actor:first:5'});
  pc.Entity=2; pc.AmmoPhysicsWorld='next'; sdk.loadKtx2='b';
  assert.deepEqual(entry.probe(),{Actor:2,b:'Actor:next:5'});
});

test('A cached project adds and removes Basis with its declared KTX2 textures',()=>{
  const files=[{path:'main.js',content:"import {loadKtx2 as open} from 'studyverse/sdk'; export function read(app,path){return open(app,path);}"}];
  const opts={entryFile:'main.js',files};
  const absent=resolveModuleGraph(opts);
  const present=resolveModuleGraph({...opts,hasKtx2:true},absent);
  const removed=resolveModuleGraph(opts,present);
  for (const graph of [absent,removed]) {
    assert.ok(!graph.requiredBundleIds.includes('basis'));
    assert.equal(graph.requiresWorkerBlob,false);
    assert.equal(graph.requiresWasm,false);
  }
  assert.ok(present.requiredBundleIds.includes('basis'));
  assert.equal(present.requiresWorkerBlob,true);
  assert.equal(present.requiresWasm,true);
});

test('Styles are stored once and explicit CSS imports read the applied stylesheet',()=>{
  const css='.hud{color:red}',other='.score{color:blue}';
  const sourceCode="import sheet from './hud.css'; export function read(){return sheet;}";
  const project={framework:'vanilla' as const,entryFile:'main.js',sourceCode,files:[
    {path:'main.js',content:sourceCode},{path:'hud.css',content:css},{path:'global.css',content:other}
  ]};
  const compiled=compileMultiFileRuntime(project);
  const html=buildMultiFileSandboxSrcDoc({...project,token:'test',publicItemPayload:{}});
  assert.doesNotMatch(html,/__STUDYVERSE_CSS__|<style data-file=/);
  assert.equal(html.split(css).length,2);
  assert.equal(html.split(other).length,2);
  assert.equal(compiled.moduleFactories.length,2);
  const id=compiled.cssTags[0].match(/id="([^"]+)"/)?.[1];
  assert.ok(id);
  const script=buildGuestModuleLoaderScript(compiled.moduleFactories,'missing');
  const load=new Function('document',script+';return load;')({
    getElementById(name:string){assert.equal(name,id);return {textContent:css};}
  });
  assert.equal(load(compiled.entryModuleId).read(),css);
});

test('Large launches reuse only an exact prepared source, even outside the bounded analysis cache',async()=>{
  const files=[{path:'main.js',content:"import './logic.js';/*"+'x'.repeat(1450000)+"*/"},
    {path:'logic.js',content:'export const number=0;'}];
  const input={framework:'vanilla' as const,entryFile:'main.js',files,sourceCode:''};
  const prepared=await prepareLocalEngineSource(input);
  const standard=moduleEngineRequirements({framework:'vanilla',files,entry_file:'main.js',source_code:''} as Parameters<typeof moduleEngineRequirements>[0]);
  assert.ok(standard.analysis);
  assert.equal(moduleEngineRequirements({framework:'vanilla',files:files.map(f=>({...f})),entry_file:'main.js',
    source_code:''} as Parameters<typeof moduleEngineRequirements>[0],standard.analysis).analysis,standard.analysis);
  assert.equal(compileMultiFileRuntime({...input,...standard}).resolvedGraph,standard.analysis);
  assert.ok(prepared.analysis);
  assert.equal(compileMultiFileRuntime({...input,...prepared,opaqueModuleIds:true}).resolvedGraph,prepared.analysis);
  files[1].content="import './missing.js';";
  assert.throws(()=>compileMultiFileRuntime({...input,...prepared}),/missing/);
  assert.throws(()=>compileMultiFileRuntime({...input,...standard}),/missing/);
});

test('Independent SDK queries keep their policy and listeners without binding devices or frame events',()=>{
  const imports=['reportGraphicsDiagnostic','getPerformanceProfile','onPerformanceProfileChange','detectCapabilities'];
  for(const name of imports) {
    const source=buildGuestSdkFactoryCode([name]);
    assert.doesNotMatch(source,/engineBinding|attachPlayCanvas|frameIntervals|bindNativeMotion/);
    assert.ok(source.length<8000);
  }
  const {sdk,applyGraphics,runCleanups,visibilityListeners}=loadGuestSdkInMockEnv({imports,deviceMemory:8,hardwareConcurrency:8});
  const levels:string[]=[];
  const off=sdk.onPerformanceProfileChange(({tier}:{tier:string})=>levels.push(tier));
  assert.equal(sdk.detectCapabilities({deviceType:'webgl2',maxTextureSize:2048}).maxTextureSize,2048);
  applyGraphics('performance');applyGraphics('battery');applyGraphics('balanced');
  assert.equal(sdk.getPerformanceProfile().tier,'medium');
  assert.deepEqual(levels,['high','low','medium']);
  assert.ok(visibilityListeners().every(n=>!n));
  off();runCleanups();
  applyGraphics('high');
  assert.equal(sdk.getPerformanceProfile().tier,'medium');
});

test('Native warmup and recovery work together without installing managed graphics',async()=>{
  const imports=['attachContextLossHandler','prewarmShaders'];
  const source=buildGuestSdkFactoryCode(imports);
  assert.doesNotMatch(source,/engineBinding|attachPlayCanvas|frameIntervals|bindNativeMotion/);
  assert.ok(source.length<10000);
  const {sdk,setHidden,runCleanups,visibilityListeners}=loadGuestSdkInMockEnv({imports,launch:'sv-game:default:warm'});
  const graphicsDevice=Object.assign(new PlayCanvas.EventHandler(),{deviceType:'webgl2'});
  let draws=0,resumes=0;
  class App extends PlayCanvas.EventHandler {
    graphicsDevice=graphicsDevice;
    scene={};
    frameRequestId=1;
    async precompile({frustumCulling=false}={}){draws++;this.fire('precompile:start');}
  }
  const app=new App();
  const recovery=sdk.attachContextLossHandler(app,{onResumeLoop:()=>resumes++});
  setHidden(true);
  assert.equal(await sdk.prewarmShaders(app,app.scene),false);
  graphicsDevice.fire('devicelost');graphicsDevice.fire('devicerestored');
  assert.equal(resumes,0);
  setHidden(false);
  assert.equal(resumes,1);
  assert.ok(await sdk.prewarmShaders(app,app.scene));
  assert.equal(draws,1);
  graphicsDevice.fire('devicelost');graphicsDevice.fire('devicerestored');
  assert.equal(resumes,2);
  recovery.dispose();runCleanups();
  assert.ok(visibilityListeners().every(n=>!n));
  assert.equal(await sdk.prewarmShaders(app,app.scene),false);
});

test('Queued device restoration is cancelled by disposal, destruction or a new loss',async()=>{
  for (const reason of ['dispose','destroy','devicelost','hide']) {
    const {sdk,setHidden,runCleanups}=loadGuestSdkInMockEnv({imports:['attachContextLossHandler']});
    const device=Object.assign(new PlayCanvas.EventHandler(),{deviceType:'webgl2'});
    const events:string[]=[];
    const recovery=sdk.attachContextLossHandler(device,{
      onRebuildResources:()=>events.push('rebuild'),
      onRestored:()=>events.push('restored'),
      onResumeLoop:()=>events.push('resume'),
    });
    device.fire('devicelost');
    device.fire('devicerestored');
    if (reason==='dispose') recovery.dispose();
    else if (reason==='hide') setHidden(true);
    else device.fire(reason);
    await new Promise<void>(resolve=>setImmediate(resolve));
    if (reason==='hide') {
      assert.deepEqual(events,['rebuild','restored']);
      setHidden(false);
      assert.deepEqual(events,['rebuild','restored','resume']);
    } else assert.deepEqual(events,[],reason);
    runCleanups();
  }
});

test('Standalone trackers and streaming keep pressure, visibility, host pause and cleanup without a renderer',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const name of ['createResourceTracker','createWorldStreamer']) {
    const source=buildGuestSdkFactoryCode([name]);
    assert.doesNotMatch(source,/attachPlayCanvas|bindNativeMotion|engineBinding|frameIntervals|pendingDevices/);
  }
  const {sdk,applyGraphics,setHidden,runCleanups,visibilityListeners,mockWindow}=loadGuestSdkInMockEnv({
    imports:['createResourceTracker','getPerformanceProfile','createWorldStreamer'],deviceMemory:8,hardwareConcurrency:8
  });
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:128*1024*1024};
  const tracker=sdk.createResourceTracker();
  const big={numBytes:123*1024*1024,destroy(){}};
  tracker.retain('image',big,{bytes:big.numBytes});
  t.mock.timers.tick(100);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  tracker.disposeAll();
  t.mock.timers.tick(100);
  assert.equal(sdk.getPerformanceProfile().tier,'high');
  const calls:string[]=[];
  const world=sdk.createWorldStreamer({zones:[{id:'room',requiredAssets:['a'],optionalAssets:['b']}],
    loadAsset:async(path:string)=>{calls.push(path);return path;}});
  applyGraphics('auto',{},false,true);
  await world.transitionTo('room');
  t.mock.timers.tick(25);
  setHidden(true);
  applyGraphics('auto');
  assert.deepEqual(calls,['a']);
  setHidden(false);
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['a','b']);
  world.dispose();
  runCleanups();
  assert.ok(visibilityListeners().every(n=>!n));
});

test('Only native input targets avoid the full asset runtime',()=>{
  const graph=(body:string)=>resolveModuleGraph({entryFile:'main.js',allowBundledPackages:true,
    files:[{path:'main.js',content:"import {Keyboard as Keys,Mouse,TouchDevice,Controller} from 'playcanvas';"+body}]});
  for(const name of ['Keys','Mouse','TouchDevice','Controller']){
    for(const code of ['new '+name+'(window);','const k=new '+name+'(); k.attach(window); k.detach();',
      'const k=new '+name+'(); k.attach(window); options.input=k;',
      'const w=self;new '+name+'()["attach"](w);']){
      assert.equal(graph(code).usesAssetApi,false,code);
      assert.deepEqual(graph(code+'window.StudyVerseAssets.getMetadata("tile.png");').assetMethods,['getMetadata']);
    }
  }
  assert.equal(graph('new Controller(window,{keyboard:new Keys(),mouse:new Mouse()});').usesAssetApi,false);
  for(const code of ['new Other(window);','other.attach(window);','const k=new Keys();k.custom(window);',
    'const k=new Keys();modify(k);k.attach(window);','const k=new Keys();function bind(){k.attach(window);}modify(k);bind();',
    'const k=new Keys(); k.attach=custom; k.attach(window);','function read(Keys){new Keys(window);}',
    'const k=new Controller(); k.attach(window[key]);','new Controller(window,{keyboard:custom});'])
    assert.equal(graph(code).assetMethods,undefined,code);
});

test('The same PlayCanvas roots share one assembly regardless of named import order',()=>{
  const graph=(names:string)=>resolveModuleGraph({entryFile:'main.js',allowBundledPackages:true,
    files:[{path:'main.js',content:'import {'+names+'} from "playcanvas"; export {'+names+'};'}]});
  const bundle={version:'test',script:'/* test */var StudyVersePlayCanvasModule='+JSON.stringify({
    entries:{Vec2:'a',Vec3:'b'},chunks:{a:[[],'exports.Vec2=2;'],b:[[],'exports.Vec3=3;']}})};
  preparePlayCanvas(bundle);
  const first=linkPlayCanvas(bundle,graph('Vec2,Vec3'),'');
  assert.equal(linkPlayCanvas(bundle,graph('Vec3,Vec2'),''),first);
  assert.notEqual(linkPlayCanvas(bundle,graph('Vec3'),''),first);
  assert.notEqual(linkPlayCanvas(bundle,graph('Vec2,Vec3'),'const Ammo={};'),first);
});

test('Worker permissions require a reachable physics call and a declared Wasm file',()=>{
  function worker(sourceCode:string,wasm=true) {
    return compileMultiFileRuntime({framework:'vanilla',entryFile:'main.js',sourceCode,
      assetManifest:wasm ? [{path:'job.wasm',mimeType:'application/wasm',byteLength:100}] : []}).requiresWorkerBlob;
  }
  const call='window.StudyVerseAssets /* worker */ ?.createPhysicsPool("job.wasm");';
  assert.ok(worker(call));
  assert.equal(worker(call,false),false);
  for(const name of ['runWasm','createPhysicsWorker','createPhysicsPool']){
    for (const code of [
      'const launch=window.StudyVerseAssets.'+name+'; const run=launch; run("job.wasm");',
      'const {'+name+':run}=StudyVerseAssets; run?.("job.wasm");',
      'const {StudyVerseAssets:{'+name+'}}=window; '+name+'("job.wasm");',
      'const a=window.StudyVerseAssets; const run=a?.["'+name+'"]; run("job.wasm");',
    ]) {
      assert.ok(worker(code),code);
      assert.equal(worker(code,false),false,code);
    }
    for (const code of ['const run=StudyVerseAssets.'+name+'; typeof run;',
      'const {'+name+':run}=StudyVerseAssets; function start(run){run("job.wasm");}',
      'const run=custom.'+name+'; run("job.wasm");','const run=StudyVerseAssets[key];run("job.wasm");'])
      assert.equal(worker(code),false,code);
  }
  const manifest=[{path:'job.wasm',mimeType:'application/wasm',byteLength:100}];
  assert.doesNotMatch(buildGuestAssetRuntimeScript({manifest,tokenExpr:'"test"',methods:[]}),/__compileProjectWasm/);
  assert.match(buildGuestAssetRuntimeScript({manifest,tokenExpr:'"test"',methods:['instantiateWasm']}),/__compileProjectWasm/);
  for (const source of ['// StudyVerseAssets.runWasm()', 'const desc="StudyVerseAssets.createPhysicsWorker()"',
    'const assets=StudyVerseAssets;', 'const read=StudyVerseAssets.readBytes;'])
    assert.equal(worker(source),false);
});

test('Standalone Wasm compilation and instantiation have no worker dependencies',async()=>{
  const manifest=[{path:'job.wasm',mimeType:'application/wasm',byteLength:8}];
  const build=(name:string)=>buildGuestAssetRuntimeScript({methods:[name],manifest,tokenExpr:'"t"'});
  for (const name of ['compileWasm','instantiateWasm']) {
    const source=build(name);
    assert.doesNotMatch(source,/__largeTasks|new Worker|__createPhysics|__runWasm|__physicsWorkers/);
    const api=new Function('window',source+`
      __installInlineAssets([{path:'job.wasm',mediaType:'application/wasm',dataBase64:'AGFzbQEAAAA='}]);
      return window.StudyVerseAssets;`)({});
    const result=await api[name]('job.wasm');
    if (name==='compileWasm') assert.ok(result instanceof WebAssembly.Module);
    else assert.ok(result.instance instanceof WebAssembly.Instance);
    assert.equal(api.getStats().compiledWasmCount,1);
    api.dispose();
    assert.equal(api.getStats().compiledWasmCount,0);
  }
  assert.doesNotMatch(build('runWasm'),/__createPhysics/);
  assert.doesNotMatch(build('createPhysicsWorker'),/__createPhysicsPool|__runWasm/);
  assert.match(build('createPhysicsPool'),/function __createPhysicsWorker/);
});

test('Only eligible large inputs pull streaming into each typed loader',()=>{
  const unrelated={path:'notes.txt',mimeType:'text/plain',byteLength:1048577};
  for (const [name,path,mimeType] of [
    ['loadSound','clip.wav','audio/wav'],['loadTexture','tile.png','image/png'],
    ['loadModel','mesh.glb','model/gltf-binary'],['compileWasm','job.wasm','application/wasm']
  ]) {
    const build=(byteLength:number)=>buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:[name],
      manifest:[{path,mimeType,byteLength},unrelated]});
    assert.doesNotMatch(build(16),/__streamAsset|__requestRangeFromHost|__readLargeAsset/,name);
    assert.match(build(1048577),/__readLargeAsset/,name);
    assert.doesNotMatch(build(1048577),/__readRanges/,name);
  }
  const build=(name:string)=>buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:[name],manifest:[unrelated]});
  assert.match(build('readBytes'),/__readLargeAsset/);
  assert.doesNotMatch(build('readRanges'),/__streamAsset|__collectStream|__readLargeAsset/);
  assert.doesNotMatch(build('streamBytes'),/__readRanges|__collectStream|__readLargeAsset/);
  for (const method of ['readRange','readRanges','streamBytes']) {
    assert.doesNotMatch(build(method),/__cachedEncodedEntries|__requestFromHost|__fullReadKey|__evictUnprotectedEncodedCache/);
  }
  assert.doesNotMatch(buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:['readRange','loadModel'],manifest:[unrelated]}),
    /__cachedEncodedEntries|__loadEngineAsset|__requestFromHost/);
  assert.match(buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:['readBytes','readRange'],manifest:[unrelated]}),
    /__cachedEncodedEntries/);
});

test('Asset metadata follows typed loaders, declared paths and explicit discovery',()=>{
  const layout={geometryBytes:4000,uint8Indices:0,images:[
    {source:0,srgb:true,samplers:1,mipmaps:true,width:512,height:512},
  ]};
  let inspections=0;
  const mesh={path:'scène.glb',mimeType:'model/gltf-binary',byteLength:1234567,digest:'model-digest',
    get modelGpu(){inspections++;return layout;}};
  const png={path:'tile.png',mimeType:'image/png',width:32,height:32,byteLength:128};
  const manifest=[mesh,png];
  const build=(methods?:readonly string[])=>buildGuestAssetRuntimeScript({tokenExpr:'"t"',manifest,methods});
  const run=(source:string)=>new Function('window',source+';return window.StudyVerseAssets;')({
    addEventListener(){},removeEventListener(){},
  });
  const textures=build(['loadTexture','getStats']);
  assert.doesNotMatch(textures,/scène|model-digest|1234567|geometryBytes/);
  assert.match(textures,/"width":32/);
  const api=run(textures);
  assert.equal(api.getStats().manifestCount,2);
  api.dispose();
  const listOnly=build(['list']);
  assert.doesNotMatch(listOnly,/new Set|new Map|__assetManifest|__normAssetPath/);
  const listing=run(listOnly);
  listing.list().pop();
  assert.deepEqual(listing.list(),[mesh.path,png.path]);
  listing.dispose();
  for (const methods of [['list','has'],['list','has','loadTexture','acquireLease']]) {
    const source=build(methods);
    assert.doesNotMatch(source,/model-digest|1234567|geometryBytes|model\/gltf-binary/);
    if (!methods.includes('loadTexture')) assert.doesNotMatch(source,/image\/png|byteLength|new Map/);
    const names=run(source);
    assert.deepEqual(names.list(),[mesh.path,png.path]);
    assert.equal(names.has(mesh.path.normalize('NFD')),true);
    assert.equal(names.has('../tile.png'),false);
    if (methods.includes('acquireLease')) assert.equal(names.acquireLease(mesh.path).release(),true);
    names.dispose();
  }
  const media=build(['getMediaType']);
  assert.doesNotMatch(media,/model-digest|1234567|geometryBytes/);
  const formats=run(media);
  assert.equal(formats.getMediaType(mesh.path),mesh.mimeType);
  formats.dispose();
  assert.match(build(['loadProgressive']),/1234567/);
  assert.doesNotMatch(build(['createStreamedLod']),/model-digest|1234567|geometryBytes/);
  assert.equal(inspections,0);
  assert.match(build(['loadModel']),/geometryBytes/);
  const world=resolveModuleGraph({entryFile:'main.js',files:[{path:'main.js',
    content:"import {createWorldStreamer} from 'studyverse/sdk'; export const stream=()=>createWorldStreamer;"}]});
  for (const methods of [['getMetadata'],['listManifest'],world.assetMethods,undefined]) {
    const all=run(build(methods));
    const meta=all.getMetadata(mesh.path);
    assert.deepEqual(meta.modelGpu,layout);
    assert.ok(Object.isFrozen(meta.modelGpu.images[0]));
    assert.equal(all.listManifest()[0].digest,mesh.digest);
    all.dispose();
  }
});

test('Path ownership validates leases and blocks release without a byte broker or descriptors',()=>{
  const path='models/mesh.glb';
  const manifest=[{path,mimeType:'model/gltf-binary',byteLength:5_000_000}];
  const build=(...methods:string[])=>buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods,manifest});
  const script=build('pin','unpin','release','acquireLease','releaseLease');
  assert.doesNotMatch(script,/__dispatchTx|__cachedEncodedEntries|__inlineAssetStore|5000000|model\/gltf-binary/);
  assert.doesNotMatch(build('pin','unpin'),/__assetManifest|mesh\.glb/);
  const api=new Function('window',script+';return window.StudyVerseAssets;')({});
  assert.throws(()=>api.acquireLease('missing.glb'),/Unknown/);
  const first=api.acquireLease(path), second=api.acquireLease(path);
  assert.equal(api.getStats().leasedCount,2);
  api.pin(path);
  assert.equal(first.release(),true);
  assert.equal(api.releaseLease(second),true);
  const third=api.acquireLease(path);
  assert.equal(api.releaseLease(first.token),false);
  assert.equal(api.releaseLease(third.token),true);
  assert.equal(api.releaseLease(third.token),false);
  assert.equal(api.release(path),false);
  assert.equal(api.unpin(path),true);
  assert.equal(api.release(path),true);
  const pending=api.acquireLease(path);
  assert.equal(api.release(path),false);
  api.dispose();
  assert.equal(api.getStats().leasedCount,0);
  assert.equal(pending.release(),false);
  assert.throws(()=>api.acquireLease(path),/disposed/);
  const resolve=new Function('window',build('resolvePath')+';return window.StudyVerseAssets.resolvePath;')({});
  assert.equal(resolve(path,'../texture.png'),'texture.png');
  assert.throws(()=>resolve(path,'../../texture.png'),/escapes/);
});

test('Native consumers omit encoded copies while raw readers and model variants keep them',()=>{
  const geometry={path:'mesh.glb',mimeType:'model/gltf-binary',byteLength:1024,
    modelGpu:{geometryBytes:120,uint8Indices:0,images:[]}};
  const build=(entry:AssetDescriptorEntry,...methods:string[])=>buildGuestAssetRuntimeScript({
    tokenExpr:'"t"',methods,manifest:[entry],basis:entry.mimeType==='image/ktx2'
  });
  for (const [loader,path,mimeType] of [
    ['loadTexture','map.png','image/png'],['loadTexture','map.dds','image/vnd-ms.dds'],
    ['loadSound','s.wav','audio/wav'],['compileWasm','app.wasm','application/wasm'],
    ['loadKtx2','map.ktx2','image/ktx2'],['loadModel','mesh.glb','model/gltf-binary']
  ]) {
    const entry=loader==='loadModel' ? geometry : {path,mimeType,byteLength:1024};
    const source=build(entry,loader,'pin','release');
    assert.match(source,/__dispatchTx/,path);
    assert.doesNotMatch(source,/__cachedEncodedEntries|__idleBytes|__trimCache|__cachedAssetUrls/,path);
    for (const reader of ['readBytes','readArrayBuffer'])
      assert.match(build(entry,loader,reader),/__cachedEncodedEntries/,path);
  }
  assert.match(build({...geometry,modelGpu:undefined},'loadModel'),/__cachedEncodedEntries/);
});

test('An object URL can be shared, protected and revoked without a separate encoded copy',async()=>{
  const path='clip.wav';
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:['getObjectUrl','acquireLease','release'],
    manifest:[{path,mimeType:'audio/wav',byteLength:3}]});
  assert.doesNotMatch(script,/__cachedEncodedEntries|__idleBytes/);
  const api=new Function('window',script+`
    __installInlineAssets([{path:'clip.wav',mediaType:'audio/wav',dataBase64:'AQID'}]);
    return window.StudyVerseAssets;`)({});
  const lease=api.acquireLease(path);
  const [a,b]=await Promise.all([api.getObjectUrl(path),api.getObjectUrl(path)]);
  assert.equal(a,b);
  assert.equal(api.getStats().cachedUrlCount,1);
  assert.equal(api.getStats().pinnedBytes,3);
  assert.equal(api.release(path),false);
  assert.equal(resolveObjectURL(a)?.size,3);
  lease.release();
  assert.equal(api.getStats().pinnedBytes,0);
  assert.equal(api.release(path),true);
  assert.equal(resolveObjectURL(a),undefined);
  const next=await api.getObjectUrl(path);
  api.dispose();
  assert.equal(resolveObjectURL(next),undefined);
});

test('Only reachable asset helpers select streaming, LOD, progressive and GPU work',async()=>{
  const manifest=[{path:'data.json',mimeType:'application/json',byteLength:2}];
  const compile=(content:string)=>{
    const graph=resolveModuleGraph({entryFile:'main.js',files:[{path:'main.js',content},
      {path:'unused.js',content:'StudyVerseAssets.createLod([]);'}]});
    return buildGuestAssetRuntimeScript({tokenExpr:'"t"',manifest,methods:graph.assetMethods});
  };
  const unused=compile('// StudyVerseAssets.createLod()\nconst text="StudyVerseAssets.loadProgressive";');
  assert.doesNotMatch(unused,/__assetLane|__streamAsset|__createLod|__dispatchTx/);
  assert.equal(compile('export const color=123;'),unused);
  const streamer=compile("import {createWorldStreamer} from 'studyverse/sdk'; export const stream=()=>createWorldStreamer;");
  assert.match(streamer,/data\.json/);
  assert.doesNotMatch(streamer,/__dispatchTx/);
  assert.equal(compile("import {createWorldStreamer} from 'studyverse/sdk';"),unused);
  const metadata:any={};
  const discovery=compile('StudyVerseAssets.list();StudyVerseAssets.getMetadata(path);');
  const paths=compile('StudyVerseAssets.list();');
  assert.doesNotMatch(paths,/application\/json|byteLength/);
  assert.doesNotMatch(unused,/__assetManifest|data\.json/);
  new Function('window',discovery+'\n__installInlineAssets([{path:"data.json",mediaType:"application/json",dataBase64:"e30="}]);')(metadata);
  assert.deepEqual(metadata.StudyVerseAssets.list(),['data.json']);
  assert.equal(metadata.StudyVerseAssets.getMetadata('data.json').byteLength,2);
  assert.equal(metadata.StudyVerseAssets.getStats().inlineCount,0);
  metadata.StudyVerseAssets.dispose();
  assert.equal(metadata.StudyVerseAssets.getStats().disposed,true);
  assert.equal(compile('const s=`StudyVerseAssets.createLod()`;const re=/StudyVerseAssets.loadModel/;'),unused);
  assert.match(compile('const s=`${StudyVerseAssets.createLod([])}`;'),/__createLod/);
  assert.match(compile('window?. /* gap */ [key]'),/__createLod/);
  const escaped=compile('window.StudyVerse\\u0041ssets /* test */ ?.readJson("data.json");');
  assert.doesNotMatch(escaped,/__createLod|__streamAsset/);
  assert.equal(compile('const {StudyVerseAssets:a}=window;'),unused);
  for(const code of ['const w=window; w.StudyVerseAssets[name]()','globalThis[method]','const {StudyVerseAssets:a}=window;a[method]()']){
    assert.match(compile(code),/__createLod/);
  }
  const small=compile('export const read=()=>window.StudyVerseAssets.readJson("data.json");');
  assert.doesNotMatch(small,/__createLod|__streamAsset|__loadProgressive|__queueBitmap|__registerPlayCanvasApp/);
  const host:any={addEventListener(){},removeEventListener(){}};
  new Function('window',small+'\n__installInlineAssets([{path:"data.json",mediaType:"application/json",dataBase64:"e30="}]);')(host);
  assert.deepEqual(await host.StudyVerseAssets.readJson('data.json'),{});
  host.StudyVerseAssets.dispose();
  for (const use of ['const a=StudyVerseAssets;','const a=window.StudyVerseAssets; a.getStats()',
    'const {getStats:stats}=StudyVerseAssets;stats()', 'StudyVerseAssets["getStats"]()',
    'if(typeof window.StudyVerseAssets!=="undefined") window.StudyVerseAssets.getStats()',
    'if(window.StudyVerseAssets) window.StudyVerseAssets.list()',
    'const a=StudyVerseAssets; if(a) a.list()', 'const a=self.StudyVerseAssets; if (!a) throw Error(); a.list()',
    'window.StudyVerseAssets ? window.StudyVerseAssets.list() : []',
    'const a=StudyVerseAssets; a && a.getStats()', 'typeof(globalThis.StudyVerseAssets)',
    'if(typeof StudyVerseAssets!=="undefined") StudyVerseAssets.getStats()',
    'if(typeof globalThis["StudyVerseAssets"]==="object") StudyVerseAssets.getStats()',
    'if(typeof window!=="undefined") StudyVerseAssets.getStats()', 'const a=StudyVerseAssets; const b=`${a.list()}`',
    'function info(){return a.getStats()} const a=StudyVerseAssets;'])
    assert.equal(compile(use),use.includes('.list()') ? paths : unused,use);
  for (const use of ['const a=StudyVerseAssets;doSomething(a)', 'window.StudyVerseAssets[method]();',
    'typeof (StudyVerseAssets)[method]', 'const a=StudyVerseAssets; if (fn(a)) a.list()',
    'StudyVerseAssets ?? fallback', 'const a=StudyVerseAssets; fn.if(a)',
    'typeof window.StudyVerseAssets[method]', 'typeof StudyVerseAssets?.[key]',
    'const a=StudyVerseAssets;a[method]()','export const a=StudyVerseAssets;', 'const {...rest}=StudyVerseAssets;']){
    assert.match(compile(use),/__createLod/);
    assert.match(compile(use),/__loadProgressive/);
  }
  const stats=compile('StudyVerseAssets.getStats()');
  assert.equal(stats,unused);
  const count=new Function('window',stats+';return window.StudyVerseAssets.getStats().manifestCount;')({});
  assert.equal(count,1);
  const resident=compile('StudyVerseAssets.createLod(levels,{app}); StudyVerseAssets.getStats()');
  assert.match(resident,/function __createLod/);
  assert.equal(compile('const {createLod}=StudyVerseAssets;'),resident);
  assert.equal(compile('const a=StudyVerseAssets; a.createLod(levels,{app});'),resident);
  assert.doesNotMatch(resident,/__createStreamedLod|__dispatchTx|__loadNativeSource|__textureLimit|__inlineAssetStore/);
  const streamed=compile('StudyVerseAssets.createStreamedLod(levels,callbacks)');
  assert.match(streamed,/function __createStreamedLod/);
  assert.doesNotMatch(streamed,/function __createLod|__registerPlayCanvasApp|__loadNativeSource|__textureLimit/);
  const mixed=compile('StudyVerseAssets.createLod(levels,{app}); StudyVerseAssets.readText(path)');
  assert.match(mixed,/function __createLod/);
  assert.doesNotMatch(mixed,/__loadEngineAsset|__loadNativeSource|__textureLimit|__createStreamedLod/);
  const progressive=compile('StudyVerseAssets.loadProgressive({});');
  assert.match(progressive,/__loadProgressive/);
  assert.doesNotMatch(progressive,/__createLod|__queueBitmap/);
  const controls=compile('StudyVerseAssets.getTextureLimit();StudyVerseAssets.setTextureQuality("high");');
  for (const source of [streamed,progressive,controls])
    assert.doesNotMatch(source,/__inlineAssetStore|__dispatchTx|__assetLane|__requestFromHost|__recordTextureReduction/);
  const policy=new Function('window',controls+';return window.StudyVerseAssets;')({});
  policy.setTextureQuality('high');
  assert.equal(policy.getTextureLimit(),4096);
  policy.dispose();
  const stage=new Function('window',progressive+';return window.StudyVerseAssets;')({});
  const seen:string[]=[];
  const job=await stage.loadProgressive({required:['data.json'],load:(path:string)=>seen.push(path)});
  assert.equal((await job.finished).loaded,1);
  assert.deepEqual(seen,['data.json']);
  stage.dispose();
  for(const method of ['loadSound','createLod','createStreamedLod','getObjectUrl','readRanges','streamBytes','loadProgressive']){
    const env:any={addEventListener(){},removeEventListener(){}};
    new Function('window',compile('StudyVerseAssets.'+method+'();'))(env);
    assert.equal(typeof env.StudyVerseAssets[method],'function');
    env.StudyVerseAssets.dispose();
  }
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
  async function build(names:readonly string[], sdk='',assetManifest?:AssetDescriptorEntry[],body=''){
    // These fixtures inspect the packaged exports directly. Make every
    // requested name observable to the linker, just like a game module.
    const source="import {"+names.join(',')+"} from 'playcanvas';"+
      (sdk ? "import {"+sdk+"} from 'studyverse/sdk';" : '')+
      "export {"+[...names,...sdk.split(',').filter(Boolean)].join(',')+"}; export function main(){"+body+"}";
    const project={framework:'vanilla' as const,entryFile:'main.js',sourceCode:source,assetManifest};
    const packages=await prepareLocalEngineSource(project);
    const header=packages.packageBundles!.get('playcanvas')!.script;
    assert.ok(header.startsWith('/*') && header.length<4096 && !header.includes('StudyVersePlayCanvasModule'));
    const compiled=compileMultiFileRuntime({...project,...packages,opaqueModuleIds:true});
    const script=buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing module');
    const load=new Function(script+'\nreturn load;')();
    return {pc:load('__builtin:playcanvas'),script,load,methods:compiled.resolvedGraph.assetMethods};
  }
  const named=Object.keys(PlayCanvas).filter(n=>n!=='Application' && n!=='AmmoPhysicsWorld');
  const all=await build(named);
  assert.equal(all.pc.Application,undefined);
  assert.equal(all.pc.version,PlayCanvas.version);
  for(const name of named) assert.ok(name in all.pc,name);
  const ui=await build(['Entity','AppBase','AppOptions','createGraphicsDevice','ElementComponentSystem','ScreenComponentSystem','FontHandler']);
  assert.ok(ui.script.length<all.script.length*0.6);
  assert.ok(ui.pc.ElementComponentSystem && !ui.pc.Lightmapper);
  assert.doesNotMatch(ui.script,/engineBinding|__connectPlayCanvas|StudyVerseAmmo/);
  const advisory=await build(['Entity','Vec3'],'getPerformanceProfile,detectCapabilities');
  assert.doesNotMatch(advisory.script,/__connectPlayCanvas|engineBinding|bindPlayCanvas/);
  assert.ok(advisory.load('__builtin:studyverse/sdk').getPerformanceProfile().tier);
  const small=await build(['Entity','Vec3']);
  assert.ok(small.script.length<100000);
  assert.deepEqual(Object.keys(small.pc).sort(),['Entity','Vec3']);
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH]);
  await assert.rejects(build(['UnrecognizedSystem']),/Unknown PlayCanvas export/);
  const models=[{path:'scene.glb',mimeType:'model/gltf-binary',byteLength:100}];
  const modelApi='return StudyVerseAssets.loadModel(app,"scene.glb");';
  const managed='registerPlayCanvasApp';
  const base=['AppBase','AppOptions','NullGraphicsDevice'];
  const unusedModel=await build(base,managed,models);
  assert.equal(unusedModel.pc.ContainerHandler,undefined);
  const withoutGlb=await build(base,managed,[{path:'raw.bin',mimeType:'application/octet-stream',byteLength:10}],modelApi);
  assert.equal(withoutGlb.pc.ContainerHandler,undefined);
  const withGlb=await build(base,managed,models,modelApi);
  assert.equal(typeof withGlb.pc.ContainerHandler,'function');

  await t.test('Native handlers only link direct texture exports for consumers that need them',async()=>{
    const textureApi='return StudyVerseAssets.loadTexture(app,path);';
    const png=[{path:'a.png',mimeType:'image/png',byteLength:68}];
    const raster=await build([...base,'TextureHandler'],managed,png,textureApi);
    for (const pc of [raster.pc,withGlb.pc]) {
      assert.ok(pc.Asset);
      for (const name of ['Texture','TextureUtils','PIXELFORMAT_RGBA8','PIXELFORMAT_DXT1','FILTER_LINEAR'])
        assert.equal(pc[name],undefined,name);
    }
    const world=await build(base,managed+',createWorldStreamer',png,textureApi);
    assert.ok(world.pc.TextureUtils);
    assert.equal(world.pc.PIXELFORMAT_RGBA8,PlayCanvas.PIXELFORMAT_RGBA8);
    assert.equal(world.pc.PIXELFORMAT_DXT1,undefined);
    const dds=await build(base,managed,[{path:'a.dds',mimeType:'image/vnd-ms.dds',byteLength:144}],textureApi);
    assert.ok(dds.pc.Texture && dds.pc.TextureUtils);
    for (const name of ['PIXELFORMAT_DXT1','PIXELFORMAT_DXT3','PIXELFORMAT_DXT5','FILTER_LINEAR','FILTER_LINEAR_MIPMAP_LINEAR'] as const)
      assert.equal(dds.pc[name],PlayCanvas[name]);
  });

  await t.test('A native-only project skips SDK, policy, diagnostics and menu bridges across categories',async()=>{
    const sourceCode=`import {Vec3} from 'playcanvas';
      export function renderGame(ctx){ctx.container.textContent=new Vec3().length();}
      export {renderGame as renderSession,renderGame as renderAdventure,renderGame as renderIndependent};`;
    const project={sourceCode,name:'Native',entryFile:'main.js',framework:'vanilla' as const,supportedType:'multiple_choice' as const};
    const prepared={...project,...await prepareLocalEngineSource(project)};
    for (const html of [buildMultiFileSandboxSrcDoc({...prepared,token:'t',publicItemPayload:{}}),
      await buildPreparedRunnableApp(project),buildSessionSandboxDocument(prepared,'t'),
      buildAdventureSandboxDocument(prepared,'t'),buildIndependentSandboxDocument(prepared,'t')]) {
      assert.match(html,/StudyVersePlayCanvasModule/);
      assert.doesNotMatch(html,/__STUDYVERSE_(?:POLICY|REPORT_DIAGNOSTIC|REGISTER_CLEANUP)__|__menuPause|runRegisteredSdkCleanups/);
    }
  });

  await t.test('Resident LOD links native targets without assets and restores inactive hierarchies',async()=>{
    for (const manifest of [[],models]) {
      const {script,methods}=await build(base,managed,manifest,'return StudyVerseAssets.createLod(levels,{app});');
      const assets=buildGuestAssetRuntimeScript({tokenExpr:'"t"',manifest,methods});
      assert.doesNotMatch(assets,/__dispatchTx|__assetLane|__loadEngineAsset|__loadNativeSource|__createStreamedLod/);
      const {load,api}=new Function('window',assets+'\n'+script+'\nreturn {load,api:window.StudyVerseAssets};')({});
      const pc=load('__builtin:playcanvas'),sdk=load('__builtin:studyverse/sdk');
      assert.ok(pc.MeshInstance && pc.Entity && pc.Component && pc.ComponentSystem);
      assert.equal(pc.ContainerHandler,undefined);
      assert.equal(api.createStreamedLod,undefined);
      const device=new pc.NullGraphicsDevice();
      Object.defineProperty(device,'deviceType',{value:'webgl2'});
      const app=new pc.AppBase(device.canvas);
      app.init(Object.assign(new pc.AppOptions(),{graphicsDevice:device,devtools:false}));
      sdk.registerPlayCanvasApp(app);
      const pool=new pc.Entity('pool',app), parent=new pc.Entity('group',app);
      app.root.addChild(pool);
      pool.addChild(parent);
      const near=new pc.Entity('near',app),far=new pc.Entity('far',app);
      parent.addChild(near);
      parent.addChild(far);
      far.enabled=false;
      const levels=[{distance:0,entity:near},{distance:10,entity:far}];
      const state=()=>[near.enabled,far.enabled];
      pool.enabled=false;
      const early=api.createLod(levels,{app});
      early.update(20);
      early.dispose();
      pool.enabled=true;
      assert.deepEqual(state(),[true,false]);
      assert.equal(parent.studyverseHierarchy,undefined);

      pool.enabled=false;
      const group=api.createLod(levels,{app});
      assert.equal(group.update(0),near);
      assert.equal(group.update(20),far);
      pool.enabled=true;
      assert.deepEqual(state(),[false,true]);
      assert.equal(parent.studyverseHierarchy,undefined);
      assert.equal(group.update(9.8,'high'),far);
      assert.equal(group.update(9,'high'),near);
      group.update(20);
      pool.enabled=false;
      group.dispose();
      pool.enabled=true;
      assert.deepEqual(state(),[true,false]);
      assert.throws(()=>group.update(0),/Invalid LOD/);

      near.remove();
      far.remove();
      const detached=api.createLod(levels,{app});
      detached.update(20);
      pool.enabled=false;
      pool.addChild(near);
      near.reparent(parent);
      parent.addChild(far);
      pool.enabled=true;
      assert.deepEqual(state(),[false,true]);
      assert.equal(pool.studyverseHierarchy,undefined);
      api.dispose();
      assert.deepEqual(state(),[true,false]);
      assert.equal(api.getStats().disposed,true);
      app.destroy();
    }
  });

  await t.test('Asset-free Standard preview, export and replay all install procedural LOD',async()=>{
    const sourceCode=`import {AppBase,AppOptions,NullGraphicsDevice,Entity} from 'playcanvas';
      import {registerPlayCanvasApp} from 'studyverse/sdk';
      export function renderGame(ctx){
        const device=new NullGraphicsDevice();
        Object.defineProperty(device,'deviceType',{value:'webgl2'});
        const app=new AppBase(device.canvas);
        app.init(Object.assign(new AppOptions(),{graphicsDevice:device,devtools:false}));
        registerPlayCanvasApp(app);
        const a=new Entity('a',app),b=new Entity('b',app);
        app.root.addChild(a);app.root.addChild(b);
        const levels=window.StudyVerseAssets.createLod([{distance:0,entity:a},{distance:5,entity:b}],{app});
        levels.update(10);
        if (b.enabled && !a.enabled) ctx.container.started++;
        return ()=>{levels.dispose();app.destroy();};
      }`;
    const project={sourceCode,name:'Scene',supportedType:'multiple_choice' as const,framework:'vanilla' as const,entryFile:'main.js'};
    const preview=buildMultiFileSandboxSrcDoc({...project,...await prepareLocalEngineSource(project),token:'test',publicItemPayload:{}});
    const exported=await buildPreparedRunnableApp(project);
    for (const html of [preview,exported]) {
      const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
      assert.doesNotMatch(script,/__dispatchTx|__loadNativeSource/);
      const errors:string[]=[],root={started:0};
      const reset={addEventListener(_name:string,fn:()=>void){click=fn;}};
      let click!:()=>void,hide!:()=>void;
      const doc={getElementById:(id:string)=>id==='game-root'?root:id==='sv-standalone-reset'?reset:null,
        addEventListener(){},removeEventListener(){}};
      const win={parent:{postMessage(m:any){if (m.type==='STUDYVERSE_ERROR') errors.push(m.message);}},
        addEventListener(n:string,f:()=>void){if (n==='pagehide') hide=f;},removeEventListener(){}};
      new Function('window','document','console',script)(win,doc,{});
      assert.deepEqual(errors,[]);
      assert.equal(root.started,1);
      if (html===exported) {
        click();
        assert.deepEqual(errors,[]);
        assert.equal(root.started,2);
      }
      hide();
    }
  });

  await t.test('Standalone menus hold native draws and managed updates without resuming a locally paused game',async()=>{
    for (const [name,build,version] of [
      ['Game',null,0],['Session',buildSessionSandboxDocument,SESSION_PROTOCOL_VERSION],
      ['Adventure',buildAdventureSandboxDocument,ADVENTURE_PROTOCOL_VERSION],
      ['Independent',buildIndependentSandboxDocument,INDEPENDENT_PROTOCOL_VERSION],
    ] as const) {
      const sourceCode=`
        import {AppBase,AppOptions,NullGraphicsDevice} from 'playcanvas';
        import {registerPlayCanvasApp,createLoop,isGameplayPaused} from 'studyverse/sdk';
        export function render${name}(ctx){
          const device=new NullGraphicsDevice();
          Object.defineProperty(device,'deviceType',{value:'webgl2'});
          const app=new AppBase(device.canvas);
          app.init(Object.assign(new AppOptions(),{graphicsDevice:device,devtools:false}));
          registerPlayCanvasApp(app);
          const root=ctx.container;
          root.app=app;
          root.paused=isGameplayPaused;
          root.loop=createLoop(()=>root.updates++);
          app.on('postrender',()=>root.draws++);
          root.loop.start(app);
          return ()=>{root.loop.dispose();app.destroy();};
        }`;
      const project={sourceCode,name,supportedType:'multiple_choice' as const,framework:'vanilla' as const,entryFile:'main.js'};
      const html=build ? build({...project,...await prepareLocalEngineSource(project)},'test') : await buildPreparedRunnableApp(project);
      const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
      const root:any={draws:0,updates:0,replaceChildren(){}};
      const elements:any[]=[];
      function element(tag:string){
        const node=Object.assign(new EventTarget(),{tag,open:false,setAttribute(){},append(){},classList:{add(){},remove(){}},
          showModal(){this.open=true;},close(){this.open=false;node.dispatchEvent(new Event('close'));}});
        elements.push(node);
        return node;
      }
      const doc=Object.assign(new EventTarget(),{documentElement:element('html'),body:element('body'),createElement:element,
        getElementById:(id:string)=>id==='game-root'?root:null});
      const win:any=new EventTarget();
      win.parent=build ? {postMessage:(d:any)=>{if(d.type.endsWith('_ERROR'))assert.fail(d.message);}} : win;
      new Function('window','document',script)(win,doc);
      function send(fields:object){
        win.dispatchEvent(Object.assign(new Event('message'),{source:win.parent,data:{token:'test',version,...fields}}));
      }
      if (build) send({type:'STUDYVERSE_'+name.toUpperCase()+'_STATE',state:{version,revision:1,worldRevision:1}});
      let time=1;
      function step(active:boolean){
        const {updates,draws}=root;
        for(let i=0;i<12;i++)root.app.tick(time+=1000/60);
        assert.deepEqual([root.paused(),root.updates-updates,root.draws-draws],active?[false,12,12]:[true,0,0],name);
      }
      const pause=(paused:boolean)=>{
        if(build) send({type:'STUDYVERSE_GAME_MENU',paused});
        else if(paused)elements.find(e=>e.id==='sv-standard-menu-open').onclick();
        else elements.find(e=>e.tag==='dialog').close(); // Escape
      };
      if(build) send({type:'STUDYVERSE_GAME_MENU',paused:true,token:'wrong'});
      step(true);
      pause(true);step(false);
      pause(false);step(true);
      root.loop.pause();
      pause(true);pause(false);step(false);
      root.loop.resume();step(true);
      win.dispatchEvent(new Event('pagehide'));
      assert.ok(!root.app.graphicsDevice);
    }
  });

  await t.test('An interrupted native shader scan cannot count as warmup of the replacement scene',async()=>{
    const {script}=await build([...base,'Entity'],managed+',createLoop');
    const load=new Function('window','requestAnimationFrame','cancelAnimationFrame',script+'\nreturn load;')(
      {name:'sv-game:default:warm',addEventListener(){},removeEventListener(){}},()=>1,()=>{});
    const pc=load('__builtin:playcanvas'),sdk=load('__builtin:studyverse/sdk');
    const device=new pc.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    const app=new pc.AppBase(device.canvas);
    app.init(Object.assign(new pc.AppOptions(),{graphicsDevice:device,devtools:false}));
    sdk.registerPlayCanvasApp(app);
    const scans:string[]=[],loop=sdk.createLoop(()=>{}),caller=new AbortController();
    app.on('precompile:start',()=>scans.push(app.root.children[0].name));
    app.start();
    const first=loop.prepare(app,()=>app.root.addChild(new pc.Entity('first',app)),caller.signal);
    const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
    await turn();app.tick(10);await turn();
    assert.deepEqual(scans,['first']);
    caller.abort();
    await assert.rejects(first,/interrupted/);
    const second=loop.prepare(app,()=>{
      app.root.children[0].destroy();
      app.root.addChild(new pc.Entity('second',app));
    });
    await turn();
    for(const time of [26,42,58,74]) {app.tick(time);await turn();}
    assert.equal(await second,true);
    assert.deepEqual(scans,['first','second']);

    // A direct PlayCanvas caller has already scanned the previous contents.
    const native=app.precompile({frustumCulling:true});
    app.tick(90);await turn();
    const third=loop.prepare(app,()=>{
      app.root.children[0].destroy();
      app.root.addChild(new pc.Entity('third',app));
    });
    await turn();
    for (const time of [106,122,138,154]) {app.tick(time);await turn();}
    await native;
    assert.equal(await third,true);
    assert.deepEqual(scans,['first','second','second','third']);

    // A native request can own the next scan before its start event fires.
    const scopes:boolean[]=[],scan=app.precompileScene.bind(app);
    app.precompileScene=(opts:{frustumCulling:boolean})=>{
      scopes.push(opts.frustumCulling);
      return scan(opts);
    };
    const narrow=app.precompile({frustumCulling:true});
    const full=loop.prepare(app,()=>{});
    await turn();
    for (const time of [170,186,202,218,234,250]) {app.tick(time);await turn();}
    await narrow;
    assert.equal(await full,true);
    assert.deepEqual(scopes,[true,false]);
    loop.dispose();app.destroy();
  });

  await t.test('Named camera, shadow and callback imports omit independent native effects',async()=>{
    const effects='registerPlayCanvasApp,registerGraphicsEffects';
    const cameras=['CameraFrame','CameraComponentSystem'];
    const lights=['LightComponentSystem'];
    for (const features of [[],cameras,lights,[...cameras,...lights]]) {
      const camera=features.includes('CameraFrame'), shadow=features.includes('LightComponentSystem');
      const {pc,script,load}=await build([...base,'Entity',...features],effects);
      const sdk=load('__builtin:studyverse/sdk');
      assert.equal(script.includes('function cameraAA('),camera);
      assert.equal(script.includes('function directCamera('),camera);
      assert.equal(script.includes('function commitCamera('),camera);
      assert.equal(script.includes('function shadowScheduler('),shadow);
      assert.equal(script.includes('function observeHierarchy('),shadow);
      assert.equal(script.includes('function manageEffect('),camera || shadow);
      assert.equal(pc.TONEMAP_LINEAR!==undefined,camera);
      assert.equal(pc.SHADOWUPDATE_THISFRAME!==undefined,shadow);
      const device=new pc.NullGraphicsDevice();
      Object.defineProperty(device,'deviceType',{value:'webgl2'});
      const app=new pc.AppBase(device.canvas);
      app.init(Object.assign(new pc.AppOptions(),{graphicsDevice:device,devtools:false,
        componentSystems:features.filter(name=>name.endsWith('System')).map(name=>pc[name])}));
      sdk.registerPlayCanvasApp(app);
      const entity=new pc.Entity('scene',app);
      app.root.addChild(entity);
      const frame=camera && new pc.CameraFrame(app,entity.addComponent('camera'));
      const light=shadow && entity.addComponent('light',{type:'directional',castShadows:true});
      const callbacks=sdk.registerGraphicsEffects({shadows(){},antiAliasing(){}});
      callbacks();
      if (camera || shadow) {
        const release=sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:light ? [light] : []});
        entity.enabled=false;
        entity.enabled=true;
        release();
        if (frame) frame.destroy();
      } else {
        assert.throws(()=>sdk.registerGraphicsEffects({shadowLights:[{}]}),/LightComponentSystem/);
      }
      app.destroy();
    }
    const fullSdk=buildGuestSdkFactoryCode(effects.split(','),['CameraFrame','LightComponentSystem']);
    assert.match(fullSdk,/function shadowScheduler/);
    assert.match(fullSdk,/function cameraAA/);
  });

  await t.test('Packaged particle holds use native activation without importing shadows',async()=>{
    const {pc,script,load}=await build([...base,'Entity','ParticleSystemComponentSystem'],
      'registerPlayCanvasApp,registerGameplayMotion,createLoop');
    assert.doesNotMatch(script,/function shadowScheduler|function cameraAA/);
    const sdk=load('__builtin:studyverse/sdk');
    const device=new pc.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    device.disableParticleSystem=false;
    const app=new pc.AppBase(device.canvas);
    app.init(Object.assign(new pc.AppOptions(),{graphicsDevice:device,devtools:false,
      componentSystems:[pc.ParticleSystemComponentSystem]}));
    sdk.registerPlayCanvasApp(app);
    const actor=new pc.Entity('pool',app);
    const p=actor.addComponent('particlesystem',{numParticles:2});
    const loop=sdk.createLoop(()=>{});
    loop.start(app);
    loop.pause();
    const release=sdk.registerGameplayMotion({particles:[p]});
    app.root.addChild(actor);
    app.update(1/60);
    assert.equal(p.emitter.simTimeTotal,0);
    loop.resume();app.update(1/60);
    assert.ok(p.emitter.simTimeTotal>0);
    release();loop.dispose();app.destroy();
  });

  // Test the actual named SDK and engine exports in the linked sandbox.
  const guarded=await build([...base,'Script','ScriptComponentSystem','Entity','AnimComponentSystem'],
    'registerPlayCanvasApp,createLoop,isGameplayPaused,registerGameplayMotion');
  assert.doesNotMatch(guarded.script,/studyverseHierarchy|function holdParticle|function evictIdle|binding.physicsScale/);
  const game=guarded.load('__builtin:studyverse/sdk'), engine=guarded.pc;
  const gpuDevice=new engine.NullGraphicsDevice();
  Object.defineProperty(gpuDevice,'deviceType',{value:'webgl2'});
  const runtimeApp=new engine.AppBase(gpuDevice.canvas);
  runtimeApp.init(Object.assign(new engine.AppOptions(),{graphicsDevice:gpuDevice,devtools:false,
    componentSystems:[engine.AnimComponentSystem,engine.ScriptComponentSystem]}));
  game.registerPlayCanvasApp(runtimeApp);
  const actor=new engine.Entity('actor',runtimeApp);
  runtimeApp.root.addChild(actor);
  actor.addComponent('anim',{playing:true});
  actor.addComponent('script');
  const release=game.registerGameplayMotion({animations:[actor.anim]});
  let moves=0;
  class Move extends engine.Script {
    static scriptName='move';
    update(){if (!game.isGameplayPaused()) moves++;}
  }
  const mover=actor.script.create(Move);
  runtimeApp.start();
  const clock=game.createLoop(()=>{});
  clock.start(runtimeApp);
  const before=moves;
  for(let i=0;i<50;i++){
    clock.pause();
    runtimeApp.update(1/60);
    assert.equal(actor.anim.playing,false);
    assert.equal(moves,before+i);
    clock.resume();
    runtimeApp.update(1/60);
    assert.ok(actor.anim.playing);
    assert.equal(moves,before+i+1);
    assert.ok(!mover.hasEvent('preInitialize'));
  }
  release();clock.dispose();runtimeApp.destroy();
  assert.ok(game.isGameplayPaused());
  const rigid=await build(['AmmoPhysicsWorld','RigidBodyComponentSystem','CollisionComponentSystem','AppBase','AppOptions','NullGraphicsDevice','Entity'],
    'registerPlayCanvasApp,createLoop',undefined,'return AmmoPhysicsWorld;');
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH, AMMO_PATH]);
  const physics=rigid.pc;
  const device=new physics.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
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
  assert.equal(typeof rigid.load('__builtin:studyverse/sdk').registerPlayCanvasApp,'function');
  const env=loadGuestSdkInMockEnv({imports:['registerPlayCanvasApp','createLoop']});
  t.after(env.runCleanups);
  env.bindPlayCanvas(physics);
  const manager=env.sdk;
  manager.registerPlayCanvasApp(scene);
  const loop=manager.createLoop(()=>{});
  scene.systems.rigidbody.timeScale=0.4;
  loop.start(scene);
  const y=body.getPosition().y;
  env.applyGraphics('auto',{},false,true);
  for(let i=0;i<60;i++) scene.update(1/60);
  assert.equal(body.getPosition().y,y);
  loop.pause();
  env.applyGraphics('auto');
  env.setHidden(true);
  loop.resume();
  for(let i=0;i<60;i++) scene.update(1/60);
  assert.equal(body.getPosition().y,y);
  env.setHidden(false);
  assert.equal(scene.systems.rigidbody.timeScale,0.4);
  for(let i=0;i<8;i++) scene.update(1/60);
  assert.ok(body.getPosition().y<y);
  loop.dispose();
  scene.destroy();
  const optional=['AppBase','AppOptions','NullGraphicsDevice'];
  const helpers='registerPlayCanvasApp,loadKtx2,createWorldStreamer';
  const dataBase64='q0tUWCAyMLsNChoKAAAAAAEAAAAQAAAAEAAAAAAAAAAAAAAAAQAAAAUAAAACAAAAyAAAACwAAAD0AAAAJAAAAAAAAAAAAAAAAAAAAAAAAAB9AQAAAAAAABwAAAAAAAAAAAEAAAAAAABjAQAAAAAAABoAAAAAAAAAQAAAAAAAAABKAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAxAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAYAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAsAAAAAAAAAAIAKACmAQIAAwMAABAAAAAAAAAAAAB/AAAAAAAAAAAA/////x8AAABLVFh3cml0ZXIAQmFzaXMgVW5pdmVyc2FsIDIuNTAAACi1L/0gEIEAAPf///8ffO8BAAAAAAAAAAAotS/9IBCBAAD3////H3zvAQAAAAAAAAAAKLUv/SAQgQAA9////x987wEAAAAAAAAAACi1L/0gQI0AAEj3////H3zvAQACAM2MIANHKLUv/WAAAJUAAEj3////H3zvAQACAO2ZFGTgCA==';
  const manifest=[{path:'color.ktx2',mimeType:'image/ktx2',byteLength:atob(dataBase64).length,width:16,height:16}];
  const unusedHelper=await prepareLocalEngineSource({framework:'vanilla',entryFile:'main.js',assetManifest:manifest,
    sourceCode:"import {loadKtx2} from 'studyverse/sdk';export function main(){}"});
  assert.equal(unusedHelper.packageBundles,undefined);
  const absent=await build(optional,helpers,[],'return loadKtx2;');
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH,AMMO_PATH]);
  await assert.rejects(absent.load('__builtin:studyverse/sdk').loadKtx2(null,'color.ktx2'),/declared KTX2/);
  const ktx=await build(optional,helpers,manifest,'return loadKtx2;');
  assert.deepEqual(requests,[LOCAL_PLAYCANVAS_PATH,AMMO_PATH,BASIS_PATH]);
  const session={framework:'vanilla' as const,entryFile:'main.js',assetManifest:manifest,
    sourceCode:"import {AppBase} from 'playcanvas'; import {registerPlayCanvasApp,loadKtx2} from 'studyverse/sdk'; export function renderSession(){return [AppBase,registerPlayCanvasApp,loadKtx2];}"};
  const document=buildSessionSandboxDocument({...session,...await prepareLocalEngineSource(session)},'test');
  assert.ok(isStandaloneGuestDocument(document));
  assert.match(standaloneHostPolicy(document),/'wasm-unsafe-eval'/);
  assert.match(standaloneHostPolicy(document),/connect-src 'none'/);
  assert.doesNotMatch(standaloneHostPolicy(document),/'unsafe-eval'/);
  assert.match(standaloneHostPolicy(document),/worker-src blob:;/);
  assert.equal(isStandaloneGuestDocument(document.replace('"__builtin:basis":function','"unknown":function')),false);
  const wide='q0tUWCAyMLsNChoKAAAAAAEAAAAACAAAIAAAAAAAAAAAAAAAAQAAAAwAAAACAAAAcAEAACwAAACcAQAAJAAAAAAAAAAAAAAAAAAAAAAAAADnAgAAAAAAAB0AAAAAAAAAAAABAAAAAADKAgAAAAAAAB0AAAAAAAAAAEAAAAAAAACuAgAAAAAAABwAAAAAAAAAABAAAAAAAACSAgAAAAAAABwAAAAAAAAAAAQAAAAAAAB2AgAAAAAAABwAAAAAAAAAAAIAAAAAAABaAgAAAAAAABwAAAAAAAAAAAEAAAAAAAA/AgAAAAAAABsAAAAAAAAAgAAAAAAAAAAlAgAAAAAAABoAAAAAAAAAQAAAAAAAAAALAgAAAAAAABoAAAAAAAAAIAAAAAAAAADyAQAAAAAAABkAAAAAAAAAEAAAAAAAAADZAQAAAAAAABkAAAAAAAAAEAAAAAAAAADAAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAsAAAAAAAAAAIAKACmAQIAAwMAABAAAAAAAAAAAAB/AAAAAAAAAAAA/////x8AAABLVFh3cml0ZXIAQmFzaXMgVW5pdmVyc2FsIDIuNTAAACi1L/0gEIEAAPf///8ffO8BAAAAAAAAAAAotS/9IBCBAAD3////H3zvAQAAAAAAAAAAKLUv/SAQgQAA9////x987wEAAAAAAAAAACi1L/0gII0AAEj3////H3zvAQACADMRyMARKLUv/SBAjQAASPf///8ffO8BAAIAzYwgA0cotS/9IICVAABI9////x987wEAAgBtZgIuOAIotS/9YAAAlQAASPf///8ffO8BAAIA7ZkUZOAIKLUv/WAAAZUAAEj3////H3zvAQACAO0zFXDBESi1L/1gAAOVAABI9////x987wEAAgDtZ1aQgSMotS/9YAAPlQAASPf///8ffO8BAAIA7Z/pgQuOKLUv/WAAP50AAEj3////H3zvAQACAO1/JgcuOAIotS/9YAD/nQAASPf///8ffO8BAAIA7f+ZGrjgCA==';
  const host={addEventListener(){},removeEventListener(){}};
  const validated=validateUniversalAssetBytes('wide.ktx2',Uint8Array.from(Buffer.from(wide,'base64')));
  assert.deepEqual(validated.ktx2,{mipCount:12});
  const runtime=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest:[...manifest,
    validated],basis:true});
  const load=new Function('window',runtime+`
    __installInlineAssets([{path:'color.ktx2',mediaType:'image/ktx2',dataBase64:'${dataBase64}'},
      {path:'wide.ktx2',mediaType:'image/ktx2',dataBase64:'${wide}'}]);
    ${ktx.script}
    return load;
  `)(host);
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
  rgba.dispose();
  gpu.maxTextureSize=4096;
  let calls=0;
  const assets=(host as any).StudyVerseAssets;
  assert.ok(Object.isFrozen(assets.getMetadata('wide.ktx2').ktx2));
  // Hold the transcode lane busy while a lower preset overtakes an automatic
  // request. Both handles must own the same native asset and release separately.
  for (const join of [false,true]) {
    assets.setTextureQuality('high');
    const busy=sdk.loadKtx2(textured,'color.ktx2');
    const old=sdk.loadKtx2(textured,'wide.ktx2',{priority:'background'});
    assert.equal(assets.getStats().queuedTranscodes,1);
    assets.setTextureQuality('performance');
    const current=join && sdk.loadKtx2(textured,'wide.ktx2');
    (await busy).dispose();
    const a=await old;
    const b=await (current || sdk.loadKtx2(textured,'wide.ktx2'));
    assert.equal(a.width,1024);
    assert.equal(a.texture,b.texture);
    a.dispose();
    assert.equal(b.texture.width,1024);
    b.dispose();
  }
  // Fixed callers can share the original placeholder. A cancelled request
  // must relinquish that size before the automatic job starts.
  for (const cancel of [true,false]) {
    assets.setTextureQuality('high');
    const busy=sdk.loadKtx2(textured,'color.ktx2');
    const old=sdk.loadKtx2(textured,'wide.ktx2',{mipmaps:false});
    const controller=new AbortController();
    const fixed=sdk.loadKtx2(textured,'wide.ktx2',{mipmaps:false,original:true,signal:controller.signal});
    assets.setTextureQuality('performance');
    if (cancel) {
      controller.abort();
      await assert.rejects(fixed,/aborted/);
    }
    (await busy).dispose();
    const a=await old;
    assert.equal(a.width,cancel ? 1024 : 2048);
    assert.equal(a.texture.numLevels,1);
    if (!cancel) {
      const exact=await fixed;
      assert.equal(exact.texture,a.texture);
      exact.dispose();
    }
    a.dispose();
  }
  const world=sdk.createWorldStreamer({app:textured,manageGpuAssets:true,maxPrefetch:0,
    loadAsset:(path:string,signal:AbortSignal,priority:string,revision:string)=>{
      calls++;
      return sdk.loadKtx2(textured,path,{signal,priority,revision});
    },zones:['A','B','C'].map(id=>({id,requiredAssets:['wide.ktx2']}))});
  assets.setTextureQuality('balanced');
  await world.transitionTo('A');
  assert.equal(world.getResource('wide.ktx2').texture.width,2048);
  assets.setTextureQuality('performance');
  await world.transitionTo('B');
  assert.equal(world.getResource('wide.ktx2').texture.width,1024);
  await world.transitionTo('C');
  assert.equal(calls,2);
  world.dispose();
  textured.destroy();assets.dispose();
  // Keep the worker busy. Waiting requests must hold only metadata and
  // required or promoted work must jump ahead before reading any bytes.
  {
    const files=Array.from({length:37},(_,i)=>({...validated,path:'tex'+i+'.ktx2'}));
    const script=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest:files,basis:true,methods:[]});
    const reads:string[]=[], w:any={addEventListener(){},removeEventListener(){}};
    let channel:any;
    class BlockedWorker {
      constructor(){channel=this;}
      postMessage(){} terminate(){}
    }
    const queued=new Function('Worker','window','files','reads',script+`
      __installInlineAssets(files);
      const read=__readAssetBuffer;
      __readAssetBuffer=(path,...args)=>{reads.push(path);return read(path,...args);};
      ${ktx.script}
      return load;
    `)(BlockedWorker,w,files.map(m=>({...m,mediaType:m.mimeType,dataBase64:wide})),reads);
    const p=queued('__builtin:playcanvas'), api=queued('__builtin:studyverse/sdk');
    const d=new p.NullGraphicsDevice();
    Object.defineProperty(d,'deviceType',{value:'webgl2'});
    d.maxTextureSize=4096;
    const app=new p.AppBase(d.canvas);
    app.init(Object.assign(new p.AppOptions(),{graphicsDevice:d,devtools:false}));
    api.registerPlayCanvasApp(app);
    const controllers=files.map(()=>new AbortController());
    const start=(i:number,priority:string)=>api.loadKtx2(app,files[i].path,{priority,signal:controllers[i].signal}).catch((e:Error)=>e);
    const jobs=files.slice(0,12).map((_,i)=>start(i,i===11?'required':'background'));
    const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
    try {
      await flush();
      assert.deepEqual(reads,['tex0.ktx2']);
      assert.equal(w.StudyVerseAssets.getStats().queuedTranscodes,11);
      controllers[1].abort();
      await flush();
      assert.equal(w.StudyVerseAssets.getStats().queuedTranscodes,10);
      channel.onmessage({data:{error:'decode failed'}});
      await flush();
      assert.deepEqual(reads,['tex0.ktx2','tex11.ktx2']);
      jobs.push(start(9,'required'));
      controllers[11].abort();
      await flush();
      assert.deepEqual(reads,['tex0.ktx2','tex11.ktx2','tex9.ktx2']);
      const extra=files.slice(12).map((_,i)=>start(i+12,'background'));
      jobs.push(...extra);
      await flush();
      const stats=w.StudyVerseAssets.getStats();
      assert.deepEqual([stats.activeTranscodes,stats.queuedTranscodes],[1,32]);
      const overflow=await Promise.race([jobs.at(-1),flush()]);
      assert.match(overflow?.message ?? '',/Too many pending loads/);
      // A new required load takes a slot from the newest prefetch. Promoted
      // jobs are protected and no queued request has read any bytes yet.
      jobs.push(start(34,'required'));
      jobs.push(start(36,'required'));
      await flush();
      assert.match((await Promise.race([extra.at(-2),flush()]))?.message ?? '',/displaced/);
      assert.equal(w.StudyVerseAssets.getStats().queuedTranscodes,32);
      assert.equal(reads.length,3);
      controllers[9].abort();
      await flush();
      assert.equal(reads.at(-1),'tex34.ktx2');
      controllers[34].abort();
      await flush();
      assert.equal(reads.at(-1),'tex36.ktx2');
      w.StudyVerseAssets.dispose();
      await flush();
      assert.equal(w.StudyVerseAssets.getStats().queuedTranscodes,0);
    } finally {
      controllers.forEach(c=>c.abort());
      await Promise.all(jobs);
      app.destroy();w.StudyVerseAssets.dispose();
    }
  }
  // Exercise the exact browser Blob source on a separate thread with
  // transferable input and output, independent of the workerless path.
  let created=0,terminated=0,transfers=0;
  class BrowserWorker {
    thread:Promise<Thread>;
    onmessage?: (event:{data:unknown})=>void;
    onerror?: (error:unknown)=>void;
    constructor(url:string){
      const blob=resolveObjectURL(url)!;
      created++;
      this.thread=blob.text().then(source=>{
        const worker=new Thread(`
          const {parentPort}=require('node:worker_threads');
          globalThis.self=globalThis;
          globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
          parentPort.on('message',data=>globalThis.onmessage({data}));
          ${source}
        `,{eval:true});
        worker.on('message',data=>this.onmessage?.({data}));
        worker.on('error',error=>this.onerror?.(error));
        return worker;
      });
    }
    postMessage(data:unknown,transfer:ArrayBuffer[]){
      const input=structuredClone(data,{transfer}) as {bytes:ArrayBuffer};
      assert.equal(transfer[0].byteLength,0);
      transfers++;
      void this.thread.then(worker=>worker.postMessage(input,[input.bytes]));
    }
    terminate(){terminated++;void this.thread.then(worker=>worker.terminate());}
  }
  const cleanup:(()=>void)[]=[];
  const workerLoad=new Function('Worker','window',ktx.script+'\nreturn load;')(BrowserWorker,{
    __STUDYVERSE_REGISTER_CLEANUP__:(fn:()=>void)=>cleanup.push(fn)
  });
  const {openBasis}=workerLoad('__builtin:basis');
  const decode=(signal:AbortSignal,cap=1024)=>openBasis(PlayCanvas,textureDevice,
    Uint8Array.from(Buffer.from(wide,'base64')).buffer,cap,{signal},8*1024*1024);
  const textureDevice=new PlayCanvas.NullGraphicsDevice();
  const active=new AbortController();
  try {
    const [a,b]=await Promise.all([decode(active.signal),decode(active.signal,2048)]);
    assert.deepEqual([a.texture.width,b.texture.width,created,transfers],[1024,2048,1,2]);
    a.texture.destroy();b.texture.destroy();
    const abort=new AbortController();
    const interrupted=decode(abort.signal);
    await Promise.resolve();
    abort.abort();
    await assert.rejects(interrupted,{name:'AbortError'});
    assert.equal(terminated,1);
    const restored=await decode(active.signal);
    assert.equal(restored.texture.width,1024);
    restored.texture.destroy();
  } finally {for (const stop of cleanup) stop();textureDevice.destroy();}
  assert.equal(created,2);
  assert.equal(terminated,created);
  const {pc:core}=await build(PLAYCANVAS_GUIDE_EXPORTS.filter(n=>n!=='AmmoPhysicsWorld'));
  assert.equal(core.version,PlayCanvas.version);
  // Exercise real bundled systems and handlers on a CPU-only device.
  for (const options of [
    {scene:'sprites'}, {unlit:true},
    {scene:'lit',sprites:true,animation:true,particles:true,batching:true,audio:true},
  ]) {
    const env=loadGuestSdkInMockEnv();
    t.after(env.runCleanups);
    const device=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    device.disableParticleSystem=false;
    const pc=env.bindPlayCanvas({...core,createGraphicsDevice:async()=>device});
    const graphicsDevice=await pc.createGraphicsDevice(device.canvas);
    const app=initializeNativeApp(env.sdk,pc,graphicsDevice,options);
    assert.ok(app instanceof core.AppBase);
    assert.equal(!!app.systems.light,options.scene==='lit');
    assert.equal(!!app.systems.sprite,options.scene==='sprites' || !!options.sprites);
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
  for(const scene of Object.keys(sceneTypes) as SceneType[]){
    const sourceCode=playCanvasTemplate(scene);
    const project={framework:'vanilla' as const,entryFile:'main.js',sourceCode};
    const compiled=compileMultiFileRuntime({...project,...await prepareLocalEngineSource(project)});
    const script=buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing module');
    let changed!:()=>void,disconnected=false;
    const load=new Function('window','ResizeObserver',script+'\nreturn load;')(
      {devicePixelRatio:1,addEventListener(){},removeEventListener(){}},
      class {constructor(callback:()=>void){changed=callback;} observe(){} disconnect(){disconnected=true;}});
    const pc=load('__builtin:playcanvas');
    assert.equal(typeof pc.CameraComponentSystem,'function');
    assert.equal(!!pc.LightComponentSystem,scene==='lit');
    assert.equal(!!pc.SpriteComponentSystem,scene==='sprites');
    assert.equal(pc.ParticleSystemComponentSystem,undefined);
    assert.equal(pc.SoundManager,undefined);
    assert.equal(load('__builtin:studyverse/sdk').createPlayCanvasApp,undefined);
    const device=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    const exports:any={};
    const engine={...pc,createGraphicsDevice:async()=>device};
    new Function('exports','__require',compiledSource(compiled.resolvedGraph,compiled.resolvedGraph.entryFile)!)(
      exports,(id:string)=>id==='__builtin:playcanvas' ? engine : load(id));
    const canvas=Object.assign(device.canvas,{width:300,height:150,clientWidth:1280,clientHeight:720,
      style:{width:'100%',height:'100%'}});
    const sizes:number[][]=[];
    const app=await exports.createScene(canvas,undefined,(view:any)=>sizes.push([view.backingWidth,view.backingHeight]));
    assert.deepEqual([canvas.width,canvas.height],[1280,720],scene);
    Object.assign(canvas,{clientWidth:1600,clientHeight:900});
    changed();
    assert.deepEqual(sizes,[[1280,720],[1600,900]]);
    assert.deepEqual([canvas.width,canvas.height],[1600,900]);
    assert.equal(app.constructor,pc.AppBase);
    assert.equal(app.scene.clusteredLightingEnabled,scene==='lit');
    assert.equal(app.systems.camera.constructor,pc.CameraComponentSystem);
    assert.equal(app.systems.light?.constructor,pc.LightComponentSystem);
    for (const name of ['container','material','cubemap','json','binary'])
      assert.equal(app.loader.getHandler(name),undefined);
    if (scene==='procedural') {
      assert.equal(pc.TextureHandler,undefined);
      assert.equal(pc.RenderHandler,undefined);
      assert.equal(app.loader.getHandler('texture'),undefined);
      assert.equal(app.loader.getHandler('render'),undefined);
      const box=app.root.clone();
      app.root.addChild(box);
      box.addComponent('render',{type:'box'});
      assert.equal(box.render.meshInstances.length,1);
    } else {
      assert.ok(app.loader.getHandler('texture'));
      assert.ok(app.loader.getHandler(scene==='sprites' ? 'sprite' : 'render'));
    }
    assert.doesNotMatch(script,/studyverseHierarchy|function syncMotion|function gameplayMotion|function evictIdle|function sweepMemory/);
    app.destroy();
    assert.ok(disconnected);

    const fallback=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(fallback,'deviceType',{value:'webgl2'});
    engine.createGraphicsDevice=async()=>fallback;
    const fallbackWidths:number[]=[];
    const auto=await exports.createScene(Object.assign(fallback.canvas,{clientWidth:800,clientHeight:600,style:{}}),
      undefined,(v:{backingWidth:number})=>fallbackWidths.push(v.backingWidth));
    assert.equal(auto.resolutionMode,pc.RESOLUTION_AUTO);
    auto.updateCanvasSize();
    assert.deepEqual([fallback.canvas.width,fallback.canvas.height],[800,600]);
    Object.assign(fallback.canvas,{clientWidth:920});
    auto.updateCanvasSize();
    assert.deepEqual(fallbackWidths,[800,920]);
    auto.destroy();

    // Width and height can come from a stylesheet without inline sizing.
    disconnected=false;
    const styled=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(styled,'deviceType',{value:'webgl2'});
    engine.createGraphicsDevice=async()=>styled;
    let width=1280,reads=0;
    const target=Object.assign(styled.canvas,{style:{},clientHeight:720,
      computedStyleMap:()=>new Map([['width','100%'],['height','100%']])});
    Object.defineProperty(target,'clientWidth',{get(){reads++;return width;}});
    const widths:number[]=[];
    const managed=await exports.createScene(target,undefined,(v:{backingWidth:number})=>widths.push(v.backingWidth));
    assert.equal(managed.resolutionMode,pc.RESOLUTION_FIXED);
    reads=0;
    for (let i=0;i<120;i++) managed.updateCanvasSize();
    assert.equal(reads,0,scene);
    width=1600;
    changed();
    assert.deepEqual(widths,[1280,1600]);
    managed.destroy();
    assert.ok(disconnected);
    changed();
    assert.equal(widths.length,2);
  }
});

test('A saturated byte queue makes room for required reads without displacing shared foreground work',async t=>{
  const manifest=Array.from({length:38},(_,i)=>({path:i+'.bin',mimeType:'application/octet-stream',byteLength:1}));
  const sent:string[]=[];
  const window:any={addEventListener(){},removeEventListener(){},parent:{postMessage(message:any){
    if (message.type==='STUDYVERSE_ASSET_REQUEST') sent.push(message.path);
  }}};
  new Function('window',buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest,methods:['readBytes']}))(window);
  const api=window.StudyVerseAssets;
  t.after(()=>api.dispose());
  const controllers=manifest.map(()=>new AbortController());
  const read=(i:number,priority:string)=>api.readBytes(manifest[i].path,{priority,signal:controllers[i].signal})
    .catch((error:Error)=>error);
  const jobs=manifest.slice(0,36).map((_,i)=>read(i,'background'));
  const promoted=read(35,'required');
  const required=read(36,'required');
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(api.getStats().queuedRequests,32);
  assert.deepEqual(sent,['0.bin','1.bin','2.bin','3.bin']);
  assert.match((await Promise.race([jobs[34],new Promise<void>(resolve=>setImmediate(resolve))]))?.message ?? '',/displaced/);
  controllers[0].abort();
  controllers[1].abort();
  assert.deepEqual(sent.slice(4),['35.bin','36.bin']);
  api.dispose();
  await Promise.all([...jobs,promoted,required]);
});

test('Registration preserves native constructors without loading optional systems',async t=>{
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
  const app=new pc.AppBase(device.canvas);
  app.init(Object.assign(new pc.AppOptions(),{graphicsDevice,devtools:false,componentSystems:[pc.RenderComponentSystem]}));
  env.sdk.registerPlayCanvasApp(app);
  assert.deepEqual(reads,['AppBase','AppBase']);
  assert.equal(app.constructor,PlayCanvas.AppBase);
  assert.ok(app.systems.render && !app.systems.light);
  for(const name of ['AnimComponentSystem','ParticleSystemComponentSystem','LightComponentSystem'] as const){
    assert.equal(pc[name],PlayCanvas[name]);
    assert.equal(reads.filter(n=>n===name).length,1);
  }
  assert.throws(()=>env.sdk.registerPlayCanvasApp({}),/active PlayCanvas/);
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
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"empty"',manifest:[],methods:[]});
  assert.ok(source.length<1000);
  assert.doesNotMatch(source,/addEventListener|__requestFromHost|__registerPlayCanvasApp/);
  const dynamic=buildGuestAssetRuntimeScript({tokenExpr:'"empty"',manifest:[]});
  assert.match(dynamic,/__createLod/);
  assert.doesNotMatch(dynamic,/__assetJobs|__loadProgressive|__createStreamedLod|__requestFromHost/);
  const compiled=compileMultiFileRuntime({framework:'vanilla',entryFile:'main.js',
    sourceCode:'export function info(method,value){return window.StudyVerseAssets[method](value);}'});
  assert.equal(compiled.assetBytes,false);
  assert.equal(compiled.resolvedGraph.assetMethods,undefined);
  const info=new Function('window',dynamic+buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing')+
    ';return load('+JSON.stringify(compiled.entryModuleId)+').info;')({});
  info('setTextureQuality','high');
  assert.equal(info('getTextureLimit'),4096);
  info('dispose');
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
