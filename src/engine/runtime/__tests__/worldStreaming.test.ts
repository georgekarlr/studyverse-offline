import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PIXELFORMAT_DXT1, PIXELFORMAT_DXT3, PIXELFORMAT_DXT5, TextureUtils } from 'playcanvas';
import { validateUniversalAssetBytes } from '../assets/assetFormatRegistry';
import { assetLayout } from '../assets/assetLayout';
import { buildGuestAssetRuntimeScript } from '../assets/guestAssetRuntime';
import { loadGuestSdkInMockEnv, nativeAppTest, performanceApp } from './playCanvasHarness';

const MiB=1024**2;
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
function background(t:TestContext){
  t.mock.timers.enable({apis:['setTimeout']});
  return async()=>{t.mock.timers.tick(20);await turn();};
}

test('Neighbors and scenery share one allowance, charge a common path once and skip large items',async t=>{
  const tick=background(t);
  const {sdk,mockWindow,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:32*MiB};
  const reads:string[]=[],estimates:string[]=[];
  const world=sdk.createWorldStreamer({
    manageGpuAssets:true,
    zones:[
      {id:'base',neighbors:['next'],optionalAssets:['shared','huge','tree','small','rock']},
      {id:'next',requiredAssets:['shared','gate']},
      {id:'end',requiredAssets:['huge']},
    ],
    gpuBytes(path:string){
      estimates.push(path);
      return ({huge:32,small:3}[path] ?? 7)*MiB;
    },
    loadAsset(path:string,_signal:AbortSignal,priority:string){
      reads.push(priority+' '+path);
      return {dispose(){}};
    },
  });
  await world.transitionTo('base');
  await tick();
  assert.equal(world.getZoneState().compactMode,true);
  assert.deepEqual(reads.sort(),['background gate','background shared','background small','background tree']);
  assert.deepEqual(estimates.sort(),['gate','huge','rock','shared','small','tree']);
  assert.equal(world.getZoneState().gpuBytes,24*MiB);
  assert.equal(world.getZoneState().residentAssets,4);
  await world.transitionTo('end');
  assert.equal(reads.at(-1),'required huge');
  world.dispose();
});

test('Background reservations cover overlapping worlds and survive cancellation until settlement',async t=>{
  const tick=background(t);
  const {sdk,mockWindow,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:32*MiB};
  const reads:string[]=[];
  let finish!:()=>void;
  function makeWorld(path:string){
    return sdk.createWorldStreamer({
      manageGpuAssets:true,maxPrefetch:0,gpuBytes:()=>16*MiB,
      zones:[{id:'base',optionalAssets:[path]},{id:'away'}],
      async loadAsset(key:string){
        reads.push(key);
        if (key==='first') await new Promise<void>(resolve=>{finish=resolve;});
        return {dispose(){}};
      },
    });
  }
  const a=makeWorld('first'),b=makeWorld('second');
  await Promise.all([a.transitionTo('base'),b.transitionTo('base')]);
  await tick();
  assert.deepEqual(reads,['first']);
  a.dispose();
  await b.transitionTo('away');await tick();
  await b.transitionTo('base');await tick();
  assert.deepEqual(reads,['first']);
  finish();await turn();
  await b.transitionTo('away');await tick();
  await b.transitionTo('base');await tick();
  assert.deepEqual(reads,['first','second']);
  b.dispose();
});

test('A paused scenery queue rechecks current native memory and keeps required travel available',async t=>{
  const tick=background(t);
  const {sdk,app,setHidden,runCleanups}=performanceApp();
  t.after(()=>{app.fire('destroy');runCleanups();});
  const reads:string[]=[];
  const world=sdk.createWorldStreamer({app,manageGpuAssets:true,gpuBytes:()=>8*MiB,
    zones:[{id:'base',optionalAssets:['statue']},{id:'hall',requiredAssets:['statue']}],
    loadAsset(_path:string,_signal:AbortSignal,priority:string){
      reads.push(priority);return {dispose(){}};
    },
  });
  setHidden(true);
  await world.transitionTo('base');await tick();
  assert.equal(world.getZoneState().queuedReads,1);
  app.stats.vramTotalBytes=sdk.detectCapabilities().workingSetBudgetBytes*.75-1;
  setHidden(false);await turn();
  assert.deepEqual(reads,[]);
  assert.equal(world.getZoneState().queuedReads,0);
  await world.transitionTo('hall');
  assert.deepEqual(reads,['required']);
  world.dispose();
});

test('Idle GPU hits have zero incremental cost without leaking claims or refreshing skipped entries',async t=>{
  const tick=background(t);
  const {sdk,mockWindow,runCleanups,stepRaf}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:96*MiB};
  const calls:string[]=[],closed:string[]=[];
  const world=sdk.createWorldStreamer({manageGpuAssets:true,
    zones:[
      {id:'start',requiredAssets:['model','other']},{id:'empty'},
      {id:'near',neighbors:['next','tooLarge']},{id:'next',requiredAssets:['model','tile']},
      {id:'tooLarge',requiredAssets:['other','extra']},
    ],
    gpuBytes:(p:string)=>(p==='tile'?1:p==='other'?10:40)*MiB,
    loadAsset(path:string,_signal:AbortSignal,priority:string){
      calls.push(priority+' '+path);return {dispose(){closed.push(path);}};
    },
  });
  await world.transitionTo('start');
  const original=world.getResource('model');
  await world.transitionTo('empty');await tick();
  assert.equal(world.getResource('model'),null);
  stepRaf(20000);
  await world.transitionTo('near');await tick();
  assert.deepEqual(calls,['required model','required other','background tile']);
  assert.equal(world.getResource('model'),original);
  assert.equal(world.getZoneState().gpuBytes,51*MiB);
  assert.deepEqual(world.getZoneState().loadedZones,['near','next']);
  stepRaf(11000);t.mock.timers.tick(31000);await turn();
  assert.deepEqual(closed,['other']);
  assert.equal(world.getZoneState().gpuBytes,41*MiB);
  await world.transitionTo('next');
  assert.equal(calls.length,3);
  world.dispose();
});

test('Managed cache reuses compatible sizes and protects checkpoints across quality and revision changes',async t=>{
  const tick=background(t);
  const manifest=[
    {path:'large.glb',mimeType:'model/gltf-binary',byteLength:524,
      modelGpu:{geometryBytes:1024,uint8Indices:0,textureSizes:[2048,1024]}},
    {path:'small.png',mimeType:'image/png',byteLength:22,width:512,height:256},
  ];
  const {sdk,device,mockWindow,create,runCleanups}=nativeAppTest(
    buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest}));
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:96*MiB};
  Object.assign(device,{maxTextureSize:4096});
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const api=mockWindow.StudyVerseAssets as {setTextureQuality(value:string):void};
  const loaded:string[]=[],released:string[]=[];
  let revision='a';
  const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
    zones:[{id:'models',requiredAssets:manifest.map(m=>m.path)},{id:'empty'},{id:'near',neighbors:['models']}],
    revision:(path:string)=>path==='large.glb'?revision:'',
    loadAsset(path:string,_signal:AbortSignal,_priority:string,rev:string){
      loaded.push([path,rev].join('@'));
      return {gpuSize:1024,dispose(){released.push([path,rev].join('@'));}};
    },
  });
  api.setTextureQuality('original');
  await world.transitionTo('models');
  const initial=world.getResource('large.glb'),small=world.getResource('small.png');
  await world.transitionTo('empty');await tick();
  api.setTextureQuality('balanced');
  await world.transitionTo('models');
  assert.equal(world.getResource('large.glb'),initial);
  world.pinCheckpoint('models');
  api.setTextureQuality('performance');
  await world.transitionTo('empty');await tick();
  assert.equal(world.getResource('large.glb'),initial);
  assert.deepEqual(released,[]);
  world.pinCheckpoint(null);
  await world.transitionTo('models');
  assert.notEqual(world.getResource('large.glb'),initial);
  assert.equal(world.getResource('small.png'),small);
  assert.deepEqual(released,['large.glb@a']);
  await world.transitionTo('near');await tick();
  revision='b';
  await world.transitionTo('models');
  assert.deepEqual(loaded,['large.glb@a','small.png@','large.glb@a','large.glb@b']);
  assert.deepEqual(released,['large.glb@a','large.glb@a']);
  world.dispose();
  assert.equal(released.length,4);
});

function ddsSurface(fourCC:number,format:number,edge:number,count:number){
  let size=128;
  for (let level=0;level<count;level++) {
    const n=Math.max(1,edge>>level);
    size+=TextureUtils.calcLevelGpuSize(n,n,1,format);
  }
  const bytes=new Uint8Array(size),header=new DataView(bytes.buffer);
  for (const [offset,value] of [[0,0x20534444],[4,124],[12,edge],[16,edge],[28,count],
    [76,32],[80,4],[84,fourCC]]) header.setUint32(offset,value,true);
  return validateUniversalAssetBytes('water.dds',bytes);
}

test('DDS prefetch charges exactly the authored levels selected by PlayCanvas on each backend',async t=>{
  const tick=background(t);
  for (const [fourCC,format,count,renderer] of [
    [0x31545844,PIXELFORMAT_DXT1,12,'webgl2'],
    [0x33545844,PIXELFORMAT_DXT3,3,'webgpu'],
    [0x35545844,PIXELFORMAT_DXT5,12,'webgpu'],
  ] as const) {
    const asset=ddsSurface(fourCC,format,2048,count);
    assert.deepEqual(assetLayout(asset).dds,{fourCC,mipCount:count});
    const selected=asset.byteLength-128-TextureUtils.calcLevelGpuSize(2048,2048,1,format);
    const env=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[asset]}),renderer);
    const {sdk,device,mockWindow,create,runCleanups}=env;
    Object.assign(device,{extCompressedTextureS3TC:{}});
    const app=create();
    const api=mockWindow.StudyVerseAssets as {setTextureQuality(value:string):void};
    try {
      for (const [budget,quality,expected] of [
        [selected,'performance','background'],[selected-1,'performance','required'],[selected,'original','required'],
      ] as const) {
        mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:Math.ceil((budget+app.stats.vramTotalBytes)/.75)};
        api.setTextureQuality(quality);
        const calls:string[]=[];
        const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
          zones:[{id:'shore',neighbors:['sea']},{id:'sea',requiredAssets:[asset.path]}],
          loadAsset(_path:string,_signal:AbortSignal,priority:string){
            calls.push(priority);return {gpuSize:selected,dispose(){}};
          },
        });
        await world.transitionTo('shore');await tick();
        await world.transitionTo('sea');
        assert.deepEqual(calls,[expected]);
        world.dispose();
      }
    } finally {app.destroy();runCleanups();}
  }
});

test('DDS preflight never substitutes for header validation or guesses the cost of unsupported surfaces',async t=>{
  const tick=background(t);
  const asset=ddsSurface(0x35545844,PIXELFORMAT_DXT5,16,5);
  const {path,byteLength,mimeType,width,height}=asset;
  const manifest=[asset,{...asset,path:'truncated.dds',byteLength:byteLength-1},
    {path:'unknown.dds',byteLength,mimeType,width,height}];
  assert.equal(assetLayout({...asset,dds:{fourCC:1,mipCount:5}}).dds,undefined);
  assert.equal(assetLayout({...asset,dds:{fourCC:0x35545844,mipCount:6}}).dds,undefined);
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest});
  const inline=[{path,mediaType:mimeType,dataBase64:Buffer.alloc(byteLength).toString('base64')}];
  const env=nativeAppTest(script+'\n__installInlineAssets('+JSON.stringify(inline)+');');
  const {sdk,device,mockWindow,create,runCleanups}=env;
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const api=mockWindow.StudyVerseAssets as {loadTexture(app:object,path:string):Promise<unknown>};
  for (const supported of [false,true]){
    Object.assign(device,{extCompressedTextureS3TC:supported?{}:null});
    const calls:string[]=[];
    const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
      zones:[{id:'shore',optionalAssets:manifest.map(m=>m.path)},{id:'sea',requiredAssets:[path]}],
      loadAsset(key:string,_signal:AbortSignal,priority:string){
        calls.push(priority+' '+key);
        return api.loadTexture(app,key);
      },
    });
    await world.transitionTo('shore');await tick();
    assert.deepEqual(calls,supported?['background '+path]:[]);
    await assert.rejects(world.transitionTo('sea'),supported?/flat DXT1/:/fallback/);
    assert.equal(calls.at(-1),'required '+path);
    world.dispose();
  }
});

test('Queued work reselects mip sizes after a quality change and releases its reservation on failure',async t=>{
  const tick=background(t);
  const path='statue.glb';
  const manifest=[{path,byteLength:200,mimeType:'model/gltf-binary',
    modelGpu:{geometryBytes:1024,uint8Indices:0,textureSizes:[2048,2048]}}];
  const {sdk,device,mockWindow,create,runCleanups,setHidden}=nativeAppTest(
    buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest}));
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
  Object.assign(device,{maxTextureSize:4096});
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const api=mockWindow.StudyVerseAssets as {setTextureQuality(value:string):void};
  const calls:string[]=[];
  const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
    zones:[{id:'a',optionalAssets:[path]},{id:'b',optionalAssets:[path]},{id:'c',optionalAssets:[path]}],
    loadAsset(_path:string,_signal:AbortSignal,priority:string){
      calls.push(priority);
      if (calls.length===1) throw Error('scenery unavailable');
      return {gpuSize:5*MiB,dispose(){}};
    },
  });
  api.setTextureQuality('performance');
  setHidden(true);
  await world.transitionTo('a');await tick();
  assert.equal(world.getZoneState().queuedReads,1);
  api.setTextureQuality('original');
  setHidden(false);await turn();
  assert.deepEqual(calls,[]);
  api.setTextureQuality('performance');
  await world.transitionTo('b');await tick();
  assert.equal(world.getZoneState().residentAssets,0);
  await world.transitionTo('c');await tick();
  assert.deepEqual(calls,['background','background']);
  assert.equal(world.getZoneState().residentAssets,1);
  world.dispose();
});
