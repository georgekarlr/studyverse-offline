import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PIXELFORMAT_DXT1, PIXELFORMAT_DXT3, PIXELFORMAT_DXT5, PIXELFORMAT_RGBA8, TextureUtils } from 'playcanvas';
import { validateUniversalAssetBytes } from '../assets/assetFormatRegistry';
import { assetLayout } from '../assets/assetLayout';
import { buildGuestAssetRuntimeScript,buildProjectAssetRuntime } from '../assets/guestAssetRuntime';
import { resolveModuleGraph } from '../universal/moduleGraphResolver';
import { loadGuestSdkInMockEnv, nativeAppTest, performanceApp } from './playCanvasHarness';

const MiB=1024**2;
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
function background(t:TestContext){
  t.mock.timers.enable({apis:['setTimeout']});
  return async()=>{t.mock.timers.tick(20);await turn();};
}

test('A custom image reader can prefetch and revisit a zone after a quality change without a native decoder',async t=>{
  const tick=background(t);
  const file={path:'star.png',mediaType:'image/png',dataBase64:'dGVzdA=='};
  const manifest=[{path:file.path,mimeType:file.mediaType,width:1,height:1,byteLength:4}];
  for(const progressive of [false,true]) {
    const content=`import {createWorldStreamer} from 'studyverse/sdk';
      const assets=window.StudyVerseAssets;
      export function start(options){
        assets.setTextureQuality('high');
        return createWorldStreamer({...options, loadAsset(path){
          ${progressive ? 'return assets.loadProgressive({required:[path],load:name=>assets.readBytes(name)});' :
            'return assets.readBytes(path);'}
        }});
      }`;
    const graph=resolveModuleGraph({entryFile:'main.js',files:[{path:'main.js',content}]});
    const source=buildProjectAssetRuntime(graph,'"test"',manifest,[file]);
    assert.doesNotMatch(source,/__decodeBitmap|__loadTexture|__textureSizes|__dispatchTx/);
    const env=nativeAppTest(source+'\n__installInlineAssets('+JSON.stringify([file])+');');
    const {create,device,mockWindow,sdk}=env;
    Object.assign(device,{maxTextureSize:4096});
    const app=create();
    const api=mockWindow.StudyVerseAssets as any;
    try {
      const calls:string[]=[];
      api.setTextureQuality('high');
      const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
        zones:[{id:'start',neighbors:['next']},{id:'next',requiredAssets:[file.path]}],
        async loadAsset(path:string,signal:AbortSignal,priority:string) {
          calls.push(priority);
          const load=(key:string)=>api.readBytes(key,{signal,priority});
          if(progressive)await api.loadProgressive({required:[path],signal,load});
          else await load(path);
          return {gpuSize:4,dispose(){}};
        }});
      await world.transitionTo('start');await tick();
      assert.deepEqual(calls,['background']);
      await world.transitionTo('next');
      api.setTextureQuality('performance');
      await world.transitionTo('start');await tick();
      await world.transitionTo('next');
      assert.deepEqual(calls,['background']);
      world.dispose();
    } finally {app.destroy();env.runCleanups();api.dispose();}
  }
});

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
      modelGpu:{geometryBytes:1024,uint8Indices:0,images:[{source:0,srgb:true,width:2048,height:1024,samplers:1,mipmaps:true}]}},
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

test('KTX2 prefetch charges selected decoded levels, including block padding and RGBA fallback',async t=>{
  const tick=background(t);
  const asset={path:'water.ktx2',width:2048,height:32,ktx2:{mipCount:3},byteLength:772,mimeType:'image/ktx2'};
  for(const compressed of [false,true]){
    const selected=compressed ? 16*(256*4+128*2) : 4*(1024*16+512*8);
    const {sdk,device,mockWindow,create,runCleanups}=nativeAppTest(buildGuestAssetRuntimeScript({
      tokenExpr:'"test"',basis:true,methods:[],manifest:[asset]
    }));
    Object.assign(device,{extCompressedTextureASTC:compressed});
    const app=create();
    try {
      (mockWindow.StudyVerseAssets as any).setTextureQuality('performance');
      for (const budget of [selected-1,selected]){
        mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:Math.ceil((budget+app.stats.vramTotalBytes)/.75)};
        const calls:string[]=[];
        const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
          zones:[{id:'shore',neighbors:['sea']},{id:'sea',requiredAssets:[asset.path]}],
          loadAsset(_path:string,_signal:AbortSignal,priority:string){
            calls.push(priority);return {gpuSize:selected,dispose(){}};
          }
        });
        await world.transitionTo('shore');await tick();
        await world.transitionTo('sea');
        assert.deepEqual(calls,[budget<selected?'required':'background']);
        world.dispose();
      }
    } finally {app.destroy();runCleanups();}
  }
});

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
    modelGpu:{geometryBytes:1024,uint8Indices:0,images:[{source:0,srgb:true,width:2048,height:2048,samplers:1,mipmaps:true}]}}];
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

function worldTextures(t:TestContext,edge=32,tile=edge){
  const manifest=['left.png','right.png','tile.png'].map(path=>{
    const size=path==='tile.png'?tile:edge;
    return {path,mimeType:'image/png',width:size,height:size,byteLength:path==='tile.png'?2:1};
  });
  const env=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest})+`
    window.deliver=__onAssetBrokerMessage;
    window.decodes=[];window.resizes=[];window.closedImages=[];
    const createImageBitmap=async(_source,options)=>{
      const width=options.resizeWidth??(_source.parts[0].byteLength===2?${tile}:${edge});
      window.decodes.push(width);
      if (!_source.width && window.onDecode) await window.onDecode();
      if (_source.width) {
        window.resizes.push(_source.width);
        if (window.onResize) await window.onResize();
      }
      return {width,height:width,close(){window.closedImages.push(width);}};
    };
  `);
  const {mockWindow,device,create,sdk}=env;
  Object.assign(device,{_isImageBrowserInterface:()=>true,supportsImageBitmap:false,maxTextureSize:4096});
  const requests:{type:string,path:string}[]=[];
  mockWindow.parent={postMessage(message:typeof requests[number]){
    if (message.type==='STUDYVERSE_ASSET_REQUEST') requests.push(message);
  }};
  const deliver=mockWindow.deliver as (event:unknown)=>void;
  function complete(index:number){
    const byteLength=requests[index].path==='tile.png'?2:1;
    deliver({source:mockWindow.parent,data:{...requests[index],
      type:'STUDYVERSE_ASSET_RESPONSE',byteLength,buffer:new ArrayBuffer(byteLength)}});
  }
  const app=create();
  const api=mockWindow.StudyVerseAssets as {
    loadTexture(app:object,path:string,opts:object):Promise<{texture:object,dispose():void}>;
    setTextureQuality(mode:string):void;
    dispose():void;
  };
  t.after(()=>{app.destroy();api.dispose();env.runCleanups();});
  const reads:string[]=[];
  const start=(path:string,opts:object={priority:'background'})=>api.loadTexture(app,path,opts);
  function world(options={}){
    return sdk.createWorldStreamer({app,manageGpuAssets:true,
      zones:[{id:'start',neighbors:['next']},{id:'next',requiredAssets:['tile.png']}],
      loadAsset(path:string,signal:AbortSignal,priority:string,revision:string){
        reads.push(priority);
        return start(path,{signal,priority,revision});
      },...options});
  }
  return {mockWindow,requests,complete,reads,world,start,app,api};
}

for (const joined of [false,true]) test(
  'Travel promotes a '+(joined?'shared':'queued')+' native texture before unrelated background reads finish',async t=>{
    const tick=background(t);
    const {world,requests,reads,start,complete,app}=worldTextures(t);
    const others=['left.png','right.png'].map(path=>start(path));
    if (joined) others.push(start('tile.png'));
    const w=world();
    await w.transitionTo('start');await tick();
    assert.deepEqual(requests.map(r=>r.path),['left.png','right.png']);
    const arriving=w.transitionTo('next');
    await turn();
    assert.deepEqual(requests.map(r=>r.path),['left.png','right.png','tile.png']);
    complete(2);await turn();
    assert.equal(w.getZoneState().activeZoneId,'next');
    await arriving;
    assert.deepEqual(reads,['background']);
    complete(0);complete(1);
    const handles=await Promise.all(others);
    if (joined) assert.equal(w.getResource('tile.png').texture,handles[2].texture);
    w.dispose();
    handles.forEach(h=>h.dispose());
    assert.equal(app.assets.list().length,0);
  });

test('Registry hits create independent texture handles and disappear after the last owner',async t=>{
  const tick=background(t);
  const {mockWindow,world,requests,complete,app}=worldTextures(t,1024);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
  const first=world(),second=world(),other=world({revision:'different'});
  const pending=first.transitionTo('next');
  await turn();complete(0);await pending;
  assert.ok(first.getZoneState().gpuBytes>5*MiB);
  await other.transitionTo('start');await tick();
  assert.deepEqual(other.getZoneState().loadedZones,['start']);
  other.dispose();
  await second.transitionTo('start');await tick();
  const a=first.getResource('tile.png'),b=second.getResource('tile.png');
  assert.ok(b);
  assert.notEqual(a,b);
  assert.equal(a.texture,b.texture);
  assert.equal(requests.length,1);
  first.dispose();
  assert.equal(second.getResource('tile.png'),b);
  second.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Changing size or revision during promotion never publishes stale results or restarts compatible reads',async t=>{
  const tick=background(t);
  const manifest=[{path:'small.png',mimeType:'image/png',byteLength:1,width:16,height:16},
    {path:'large.png',mimeType:'image/png',byteLength:1,width:2048,height:2048}];
  const {create,sdk,mockWindow,runCleanups}=nativeAppTest(
    buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest}));
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const api=mockWindow.StudyVerseAssets as {setTextureQuality(mode:string):void};
  for (const change of ['size','revision']){
    let version='initial';
    api.setTextureQuality('original');
    const closed:string[]=[],reads:string[]=[];
    let finish!:()=>void;
    const waiting=new Promise<void>(resolve=>{finish=resolve;});
    const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
      zones:[{id:'home',neighbors:['next']},{id:'next',requiredAssets:manifest.map(m=>m.path)}],
      revision:(path:string)=>path==='large.png'?version:'',
      async loadAsset(path:string,_signal:AbortSignal,priority:string,revision:string){
        reads.push(priority+' '+path);
        if (priority==='background') await waiting;
        return {revision,priority,gpuSize:128,dispose(){closed.push(path);}};
      },
    });
    await world.transitionTo('home');await tick();
    assert.equal(reads.length,2);
    if (change==='size') api.setTextureQuality('performance');
    else version='new';
    const travel=world.transitionTo('next');
    finish();await travel;
    assert.deepEqual(reads,['background small.png','background large.png','required large.png']);
    assert.deepEqual(closed,['large.png']);
    assert.equal(world.getResource('large.png').revision,version);
    assert.equal(world.getResource('large.png').priority,'required');
    assert.equal(world.getZoneState().gpuBytes,256);
    world.dispose();
    assert.equal(closed.length,3);
  }
});

test('Promoting a partially loaded neighbor replaces a stale early asset and waits for its unfinished sibling',async t=>{
  const tick=background(t);
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  let revision='one',finish!:()=>void;
  const gate=new Promise<void>(resolve=>{finish=resolve;});
  const reads:string[]=[],released:string[]=[];
  const w=sdk.createWorldStreamer({manageGpuAssets:true,
    zones:[{id:'start',neighbors:['next']},{id:'next',requiredAssets:['early','slow']}],
    revision:(path:string)=>path==='early'?revision:'',
    async loadAsset(path:string,_signal:AbortSignal,_priority:string,version:string){
      reads.push(path+version);
      if (path==='slow') await gate;
      return {version,gpuSize:64,dispose(){released.push(path+version);}};
    },
  });
  await w.transitionTo('start');await tick();
  assert.equal(w.getResource('early').version,'one');
  revision='two';
  const arriving=w.transitionTo('next');
  await turn();
  assert.equal(w.getZoneState().targetZoneId,'next');
  assert.deepEqual(reads,['earlyone','slow','earlytwo']);
  finish();await arriving;
  assert.equal(w.getResource('early').version,'two');
  assert.deepEqual(released,['earlyone']);
  assert.equal(w.getZoneState().residentAssets,2);
  w.dispose();
  assert.equal(released.length,3);
});

test('A continuously changing revision fails cleanly and a stable destination remains retryable',async t=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  let id=0,stable=false;
  const w=sdk.createWorldStreamer({manageGpuAssets:true,zones:[{id:'end',requiredAssets:['key']}],
    revision:()=>stable?'settled':String(++id),
    loadAsset(_path:string,_signal:AbortSignal,_priority:string,revision:string){
      return {revision,gpuSize:64,dispose(){}};
    },
  });
  await assert.rejects(w.transitionTo('end'),/kept changing/);
  assert.equal(w.getZoneState().activeReads,0);
  assert.equal(w.getResource('key'),null);
  stable=true;
  await w.transitionTo('end');
  assert.equal(w.getResource('key').revision,'settled');
  w.dispose();
});

for (const change of ['quality','revision']) test(
  'Adjacent zones select a new '+change+' without replacing a checkpoint texture',async t=>{
    const tick=background(t);
    const {world,api,app,complete,requests,mockWindow}=worldTextures(t,2048);
    mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:96*MiB};
    api.setTextureQuality('original');
    const path='tile.png';
    let revision='old';
    const w=world({revision:()=>revision,zones:[
      {id:'first',requiredAssets:[path],neighbors:['second']},
      {id:'second',requiredAssets:[path]},{id:'third',requiredAssets:[path]},
    ]});
    const first=w.transitionTo('first');
    await turn();complete(0);await first;
    const original=w.getResource(path);
    w.pinCheckpoint('first');
    await tick();
    assert.equal(requests.length,1);
    if (change==='quality') api.setTextureQuality('performance');
    else revision='new';
    const next=w.transitionTo('second');
    assert.equal(w.getResource(path),original);
    await turn();
    const transfers=change==='quality'?1:2;
    assert.equal(requests.length,transfers);
    if (change==='revision') complete(1);
    await next;await tick();
    const current=w.getResource(path);
    assert.notEqual(current.texture,original.texture);
    assert.equal(current.width,change==='quality'?1024:2048);
    assert.equal(w.getZoneState().gpuBytes,current.gpuBytes+original.gpuBytes);
    assert.equal(w.getZoneState().residentAssets,2);
    await w.transitionTo('third');await tick();
    assert.equal(w.getResource(path),current);
    w.pinCheckpoint(null);
    assert.equal(w.getZoneState().gpuBytes,current.gpuBytes);
    assert.equal(requests.length,transfers);
    assert.equal(app.assets.list().length,1);
    w.dispose();
    assert.equal(app.assets.list().length,0);
  });

test('A lower quality during a raster read decodes once under the new registry key',async t=>{
  const tick=background(t);
  const {mockWindow,world,api,requests,complete,start,app}=worldTextures(t,2048);
  api.setTextureQuality('original');
  const w=world();
  await w.transitionTo('start');await tick();
  assert.equal(requests.length,1);
  api.setTextureQuality('performance');
  const ready=w.transitionTo('next');
  complete(0);await turn();
  assert.equal(requests.length,1);
  assert.deepEqual(mockWindow.decodes,[1024]);
  await ready;
  const selected=w.getResource('tile.png');
  assert.equal(selected.width,1024);
  const warm=await start('tile.png');
  assert.equal(warm.texture,selected.texture);
  const full=start('tile.png',{original:true});
  await turn();assert.equal(requests.length,2);
  complete(1);
  const original=await full;
  assert.notEqual(original.texture,selected.texture);
  assert.deepEqual(mockWindow.decodes,[1024,2048]);
  original.dispose();warm.dispose();w.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Explicit and shared raster sizes survive a quality change during transport',async t=>{
  const {api,requests,complete,start,mockWindow}=worldTextures(t,2048);
  for (const opts of [{original:true},{maxSize:2048},{}]) {
    api.setTextureQuality('original');
    const first=start('tile.png',opts);
    const second='original' in opts || 'maxSize' in opts ? null : start('tile.png',{original:true});
    await turn();
    api.setTextureQuality('performance');
    complete(requests.length-1);
    const a=await first,b=await second;
    if (b) assert.equal(a.texture,b.texture);
    b?.dispose();a.dispose();
  }
  assert.deepEqual(mockWindow.decodes,[2048,2048,2048]);
});

for (const cancel of [false,true]) test(
  'Concurrent managed worlds reserve a pending native variant once'+(cancel?' through owner cancellation':''),async t=>{
    const tick=background(t);
    const {mockWindow,world,requests,reads,complete,app}=worldTextures(t,1024,128);
    mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
    const zones=(...paths:string[])=>[{id:'start',neighbors:['next']},{id:'next',requiredAssets:paths}];
    const a=world({zones:zones('left.png')}),b=world({zones:zones('left.png','tile.png')});
    const different=world({zones:zones('left.png'),revision:'other'});
    const custom=world({zones:zones('left.png'),gpuBytes:()=>5*MiB});
    await a.transitionTo('start');await tick();
    await b.transitionTo('start');await tick();
    if (cancel) {a.dispose();await turn();}
    await different.transitionTo('start');await custom.transitionTo('start');await tick();
    assert.deepEqual(reads,['background','background']);
    assert.deepEqual(b.getZoneState().loadingZones,['next']);
    assert.equal(requests.length,1);
    complete(0);await turn();
    assert.deepEqual(requests.map(r=>r.path),['left.png','tile.png']);
    complete(1);await turn();
    assert.deepEqual(b.getZoneState().loadedZones,['start','next']);
    if (!cancel) assert.equal(a.getResource('left.png').texture,b.getResource('left.png').texture);
    a.dispose();b.dispose();different.dispose();custom.dispose();
    assert.equal(app.assets.list().length,0);
  });

test('Compact prefetch reclaims outgoing textures before admission but preserves shared assets',async t=>{
  const tick=background(t);
  const {mockWindow,world,requests,complete,app}=worldTextures(t,1024,128);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
  const w=world({zones:[
    {id:'old',requiredAssets:['left.png','tile.png']},
    {id:'near',neighbors:['next']},{id:'next',requiredAssets:['right.png','tile.png']},
  ]});
  const first=w.transitionTo('old');
  await turn();complete(0);complete(1);await first;
  const shared=w.getResource('tile.png');
  await w.transitionTo('near');await tick();
  assert.deepEqual(requests.map(r=>r.path),['left.png','tile.png','right.png']);
  complete(2);await turn();
  assert.equal(w.getResource('tile.png'),shared);
  assert.deepEqual(w.getZoneState().loadedZones,['near','next']);
  await w.transitionTo('next');
  assert.equal(requests.length,3);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Promoted raster reads can increase in size or join an already loaded smaller texture',async t=>{
  const tick=background(t);
  const {mockWindow,world,api,requests,complete,start,app}=worldTextures(t,2048);
  api.setTextureQuality('performance');
  const small=start('tile.png');
  await turn();complete(0);
  const low=await small;
  api.setTextureQuality('original');
  const changing=start('tile.png');
  await turn();
  api.setTextureQuality('performance');
  complete(1);
  const reused=await changing;
  assert.equal(reused.texture,low.texture);
  assert.deepEqual(mockWindow.decodes,[1024]);
  low.dispose();reused.dispose();
  const w=world();
  await w.transitionTo('start');await tick();
  assert.equal(requests.length,3);
  api.setTextureQuality('original');
  const travel=w.transitionTo('next');
  complete(2);await turn();
  assert.deepEqual(mockWindow.decodes,[1024,2048]);
  assert.equal(requests.length,3);
  await travel;
  assert.equal(w.getResource('tile.png').width,2048);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A failed replacement or native unload cannot expose the wrong checkpoint version',async t=>{
  const tick=background(t);
  const {world,start,app,complete,requests}=worldTextures(t);
  let revision='one',fail=true;
  const path='tile.png';
  const w=world({zones:['A','B'].map(id=>({id,requiredAssets:[path]})),revision:()=>revision,
    loadAsset(key:string,signal:AbortSignal,priority:string,rev:string) {
      if (fail && rev==='two') throw Error('missing revision');
      return start(key,{signal,priority,revision:rev});
    },
  });
  const first=w.transitionTo('A');await turn();complete(0);await first;
  const pinned=w.getResource(path);
  w.pinCheckpoint('A');
  revision='two';
  await assert.rejects(w.transitionTo('B'),/missing revision/);
  assert.equal(w.getResource(path),pinned);
  fail=false;
  const retry=w.transitionTo('B');await turn();complete(1);await retry;await tick();
  const active=w.getResource(path);
  assert.notEqual(active.texture,pinned.texture);
  app.assets.list().find(a=>a.resource===active.texture)!.unload();
  assert.equal(w.getResource(path),null);
  assert.deepEqual(w.getZoneState().loadedZones,['A']);
  const recover=w.transitionTo('B');await turn();complete(2);await recover;
  assert.notEqual(w.getResource(path).texture,pinned.texture);
  revision='one';
  await w.transitionTo('A');
  assert.equal(w.getResource(path),pinned);
  assert.equal(requests.length,3);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

for (const next of ['next','old']) test(
  'Compact admission frees an outdated checkpoint revision before prefetching '+next,async t=>{
    const tick=background(t);
    const {mockWindow,world,requests,complete,app}=worldTextures(t,1024);
    mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
    let revision='one';
    const path='tile.png';
    const w=world({revision:()=>revision,zones:[
      {id:'old',requiredAssets:[path]}, {id:'near',neighbors:[next]}, {id:'next',requiredAssets:[path]},
    ]});
    const first=w.transitionTo('old');await turn();complete(0);await first;
    w.pinCheckpoint('old');
    revision='two';
    await w.transitionTo('near');await tick();
    assert.equal(requests.length,1);
    assert.equal(app.assets.list().length,1);
    w.pinCheckpoint(null);await turn();
    assert.equal(requests.length,2);
    complete(1);await turn();
    assert.deepEqual(w.getZoneState().loadedZones.sort(),['near',next]);
    assert.equal(app.assets.list().length,1);
    w.dispose();
  });

test('Required reads reserve the guest budget without blocking travel or charging a shared native job twice',async t=>{
  const tick=background(t);
  const {mockWindow,world,reads,complete,requests,app}=worldTextures(t,1024);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
  const first=world(),same=world(),different=world({revision:'other'});
  const travel=first.transitionTo('next');
  await turn();
  await different.transitionTo('start');await tick();
  await same.transitionTo('start');await tick();
  assert.deepEqual(same.getZoneState().loadingZones,['next']);
  assert.deepEqual(different.getZoneState().loadingZones,[]);
  assert.deepEqual(reads,['required','background']);
  assert.equal(requests.length,1);
  complete(0);await travel;await turn();
  assert.equal(first.getResource('tile.png').texture,same.getResource('tile.png').texture);
  // Even with no room for a background copy the player can enter immediately.
  const next=different.transitionTo('next');
  await turn();assert.equal(requests.length,2);
  assert.equal(reads.at(-1),'required');
  complete(1);await next;
  different.dispose();first.dispose();same.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A failed required load frees its reservation for another world',async t=>{
  const tick=background(t);
  const {sdk,mockWindow,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*MiB};
  const calls:string[]=[];
  let fail!:(e:Error)=>void;
  const zones=[{id:'base',neighbors:['end']},{id:'end',requiredAssets:['mesh']}];
  const opts={manageGpuAssets:true,zones,gpuBytes:()=>6*MiB};
  const a=sdk.createWorldStreamer({...opts,loadAsset:()=>new Promise((_,reject)=>{fail=reject;})});
  const b=sdk.createWorldStreamer({...opts,loadAsset:(p:string)=>{calls.push(p);return {dispose(){}};}});
  const pending=assert.rejects(a.transitionTo('end'),/unavailable/);
  await b.transitionTo('base');await tick();
  assert.deepEqual(calls,[]);
  fail(Error('unavailable'));await pending;
  b.predictNext('end');await tick();
  assert.deepEqual(calls,['mesh']);
  a.dispose();b.dispose();
});

for (const mode of ['shared','fixed leaves','fixed leaves first']) test(
  'Only live explicit requests constrain the raster decode when '+mode,async t=>{
    const tick=background(t);
    const {mockWindow,world,api,start,complete,requests,app}=worldTextures(t,2048);
    api.setTextureQuality('original');
    const a=world(),b=world(),path='tile.png',cancel=new AbortController();
    const fixed=()=>start(path,{original:true,signal:cancel.signal});
    let other=mode==='fixed leaves first'?fixed():null;
    await a.transitionTo('start');await tick();
    if (mode==='shared') {await b.transitionTo('start');await tick();}
    if (mode==='fixed leaves') other=fixed();
    if (other) {
      const cancelled=assert.rejects(other,/aborted/);
      cancel.abort();await cancelled;
    }
    api.setTextureQuality('performance');
    const next=a.transitionTo('next');
    const more=mode==='shared'?b.transitionTo('next'):null;
    complete(0);await turn();
    assert.deepEqual(mockWindow.decodes,[1024]);
    assert.equal(requests.length,1);
    await Promise.all([next,more]);
    if (more) assert.equal(a.getResource(path).texture,b.getResource(path).texture);
    assert.equal(app.assets.list().length,1);
    a.dispose();b.dispose();
    assert.equal(app.assets.list().length,0);
  });

test('A retained full-size image supplies smaller variants without another transfer',async t=>{
  const {world,api,requests,complete,start,app,mockWindow}=worldTextures(t,2048);
  const path='tile.png';
  api.setTextureQuality('original');
  const w=world();
  const load=w.transitionTo('next');await turn();complete(0);await load;
  const full=w.getResource(path);
  const smaller=start(path,{maxSize:512});
  await turn();
  assert.equal(requests.length,1);
  const scaled=await smaller;
  assert.equal(full.width,2048);
  assert.deepEqual(mockWindow.decodes,[2048,512]);
  assert.deepEqual(mockWindow.resizes,[2048]);
  w.dispose();
  assert.equal(app.assets.list().length,1);
  const privateCopy=start(path,{shared:false,maxSize:256});
  await turn();assert.equal(requests.length,2);
  complete(1);(await privateCopy).dispose();
  // Never cascade a second resize from a reduced source.
  const fresh=start(path,{maxSize:128});
  await turn();assert.equal(requests.length,3);
  complete(2);(await fresh).dispose();
  scaled.dispose();
  assert.equal(app.assets.list().length,0);
});

for (const timing of ['read','decode','smaller first']) test(
  'Overlapping raster sizes reuse one original during '+timing,async t=>{
    const {start,complete,mockWindow,requests,app}=worldTextures(t,2048);
    const path='tile.png';
    let resume!:()=>void;
    mockWindow.onDecode=()=>new Promise<void>(resolve=>{resume=resolve;});
    const medium=()=>start(path,{maxSize:1024,srgb:false});
    const first=timing==='smaller first' ? medium() : null;
    const original=start(path,{original:true});
    if (!first) await turn();
    if (timing==='decode') {complete(0);await turn();}
    const smaller=first || medium();
    const last=start(path,{maxSize:512,mipmaps:false});
    await turn();
    assert.equal(requests.length,1);
    if (timing!=='decode') {complete(0);await turn();}
    assert.deepEqual(mockWindow.decodes,[2048]);
    resume();
    const handles=await Promise.all([original,smaller,last]);
    assert.equal(requests.length,1);
    assert.deepEqual(mockWindow.resizes,[2048,2048]);
    assert.deepEqual(mockWindow.decodes.slice().sort((a:number,b:number)=>b-a),[2048,1024,512]);
    assert.equal(new Set(handles.map(h=>h.texture)).size,3);
    for (const handle of handles) handle.dispose();
    assert.deepEqual(mockWindow.closedImages,[2048,1024,512]);
    assert.equal(app.assets.list().length,0);
  });

test('Cancelling a waiting resize leaves the original and its other borrowers alive',async t=>{
  const {start,complete,mockWindow,requests,app}=worldTextures(t,2048);
  const controller=new AbortController();
  const original=start('tile.png',{original:true});
  const cancelled=assert.rejects(start('tile.png',{maxSize:512,signal:controller.signal}),/aborted/);
  const kept=start('tile.png',{maxSize:1024});
  await turn();
  controller.abort();await cancelled;
  complete(0);
  const handles=await Promise.all([original,kept]);
  assert.deepEqual(mockWindow.decodes,[2048,1024]);
  assert.deepEqual(mockWindow.resizes,[2048]);
  assert.equal(requests.length,1);
  for (const handle of handles) handle.dispose();
  assert.deepEqual(mockWindow.closedImages,[2048,1024]);
  assert.equal(app.assets.list().length,0);
});

test('A failed pending original releases its pixels and lets the smaller request retry',async t=>{
  const {start,complete,mockWindow,requests,app}=worldTextures(t,2048);
  mockWindow.onDecode=()=>{throw Error('Cannot decode original');};
  const original=assert.rejects(start('tile.png',{original:true}),/Cannot decode original/);
  const small=start('tile.png',{maxSize:512});
  await turn();complete(0);
  await original;await turn();
  assert.equal(requests.length,2);
  mockWindow.onDecode=null;
  complete(1);
  const handle=await small;
  assert.deepEqual(mockWindow.decodes,[2048,512]);
  assert.deepEqual(mockWindow.resizes,[]);
  handle.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Private and different-revision sizes never borrow a pending original',async t=>{
  const {start,complete,mockWindow,requests,app}=worldTextures(t,2048);
  const handles=Promise.all([
    start('tile.png',{original:true,revision:'a'}),
    start('tile.png',{maxSize:1024,revision:'a',shared:false}),
    start('tile.png',{maxSize:512,revision:'b'}),
  ]);
  await turn();
  assert.equal(requests.length,2);
  complete(0);complete(1);
  for (const handle of await handles) handle.dispose();
  assert.deepEqual(mockWindow.resizes,[]);
  assert.equal(app.assets.list().length,0);
});

test('A pending original retargeted by quality cannot supply a second reduction',async t=>{
  const {api,start,complete,mockWindow,requests,app}=worldTextures(t,2048);
  api.setTextureQuality('original');
  const pending=start('tile.png',{});
  const small=start('tile.png',{maxSize:512});
  await turn();
  api.setTextureQuality('performance');
  complete(0);
  const scaled=await pending;
  await turn();
  assert.equal(requests.length,2);
  complete(1);
  const other=await small;
  assert.deepEqual(mockWindow.decodes,[1024,512]);
  assert.deepEqual(mockWindow.resizes,[]);
  scaled.dispose();other.dispose();
  assert.equal(app.assets.list().length,0);
});

test('An in-flight resize keeps the original image alive until cancellation settles',async t=>{
  const {start,complete,mockWindow,app,requests}=worldTextures(t,2048);
  const original=start('tile.png',{original:true});
  await turn();complete(0);
  const handle=await original;
  const controller=new AbortController();
  let finish!:()=>void;
  mockWindow.onResize=()=>new Promise<void>(resolve=>{finish=resolve;});
  const pending=assert.rejects(start('tile.png',{maxSize:512,signal:controller.signal}),/aborted/);
  await turn();
  assert.deepEqual(mockWindow.resizes,[2048]);
  handle.dispose();
  controller.abort();await pending;
  assert.deepEqual(mockWindow.closedImages,[]);
  finish();await turn();
  assert.deepEqual(mockWindow.closedImages,[512,2048]);
  assert.equal(requests.length,1);
  assert.equal(app.assets.list().length,0);
});

test('An unsupported source resize falls back to declared bytes and leaves the original usable',async t=>{
  const {start,complete,mockWindow,app,requests}=worldTextures(t,2048);
  const original=start('tile.png',{original:true});
  await turn();complete(0);
  const handle=await original;
  mockWindow.onResize=()=>{throw Error('Unsupported image source');};
  const pending=start('tile.png',{maxSize:512});
  await turn();
  assert.deepEqual(mockWindow.resizes,[2048]);
  assert.equal(requests.length,2);
  complete(1);
  const smaller=await pending;
  assert.deepEqual(mockWindow.closedImages,[]);
  const again=await start('tile.png',{original:true});
  assert.equal(handle.texture,again.texture);
  smaller.dispose();again.dispose();
  assert.deepEqual(mockWindow.closedImages,[512]);
  handle.dispose();
  assert.deepEqual(mockWindow.closedImages,[512,2048]);
  assert.equal(app.assets.list().length,0);
});

test('Asset scheduling and SDK services share one set of browser hardware hints',t=>{
  const assets=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[
    {path:'tile.png',mimeType:'image/png',width:32,height:32,byteLength:1}
  ]});
  const {mockWindow,sdk,runCleanups}=loadGuestSdkInMockEnv({assetSource:`
    window.hintReads=0;
    Object.defineProperties(navigator,{
      deviceMemory:{get(){window.hintReads++;return 2;}},
      hardwareConcurrency:{get(){window.hintReads++;return 4;}}
    });
    ${assets}
    window.checkHints=()=>__smallWorkingSet() && __textureLimit()===1024;
  `});
  t.after(runCleanups);
  for (let i=0;i<16;i++) {
    assert.equal((mockWindow.checkHints as ()=>boolean)(),true);
    assert.equal(sdk.detectCapabilities().hardwareConcurrency,4);
    assert.equal(sdk.detectCapabilities().workingSetBudgetBytes,64*MiB);
    sdk.createResourceTracker().disposeAll();
  }
  assert.equal(mockWindow.hintReads,2);
});

for (const compact of [false,true]) test(
  'Idle originals '+(compact?'unload before travel on compact devices':'supply a smaller texture when capacity permits'),async t=>{
    const tick=background(t);
    const {world,api,complete,mockWindow,app,requests}=worldTextures(t,2048);
    mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:(compact?64:96)*MiB};
    api.setTextureQuality('original');
    const w=world({zones:[{id:'image',requiredAssets:['tile.png']},{id:'empty'}]});
    const first=w.transitionTo('image');await turn();complete(0);await first;
    await w.transitionTo('empty');await tick();
    assert.equal(app.assets.list().length,compact?0:1);
    api.setTextureQuality('performance');
    const next=w.transitionTo('image');await turn();
    assert.equal(requests.length,compact?2:1);
    if (compact) complete(1);
    await next;
    assert.deepEqual(mockWindow.resizes,compact?[]:[2048]);
    assert.equal(w.getResource('tile.png').width,1024);
    assert.equal(app.assets.list().length,1);
    w.dispose();
    assert.equal(app.assets.list().length,0);
  });

for (const other of [{mipmaps:false},{srgb:false}]) test(
  'Automatic quality follows the shared image across '+Object.keys(other)[0]+' variants',async t=>{
    const {api,start,complete,mockWindow,requests,app}=worldTextures(t,2048);
    api.setTextureQuality('original');
    const path='tile.png';
    const first=start(path),second=start(path,other);
    await turn();
    api.setTextureQuality('performance');
    complete(0);
    const [a,b]=await Promise.all([first,second]);
    assert.deepEqual(mockWindow.decodes,[1024]);
    assert.equal(requests.length,1);
    assert.notEqual(a.texture,b.texture);
    const firstTexture=a.texture as {getSource():unknown,format:number,mipmaps:boolean,gpuSize:number};
    const secondTexture=b.texture as typeof firstTexture;
    assert.equal(firstTexture.getSource(),secondTexture.getSource());
    if ('mipmaps' in other) {
      assert.equal(firstTexture.mipmaps,true);
      assert.equal(secondTexture.mipmaps,false);
      assert.equal(firstTexture.gpuSize+secondTexture.gpuSize,9786708);
    } else assert.notEqual(firstTexture.format,secondTexture.format);
    const again=await start(path,other);
    assert.equal(again.texture,b.texture);
    again.dispose();b.dispose();
    assert.deepEqual(mockWindow.closedImages,[]);
    a.dispose();
    assert.deepEqual(mockWindow.closedImages,[1024]);
    assert.equal(app.assets.list().length,0);
  });

for (const cancel of [false,true]) test(
  'An explicit sampler '+(cancel?'releases its cap on abort':'holds its cap during a shared load'),async t=>{
    const {api,start,complete,mockWindow,requests,app}=worldTextures(t,2048);
    api.setTextureQuality('original');
    const c=new AbortController(),path='tile.png';
    const first=start(path);
    const second=start(path,{mipmaps:false,original:true,signal:c.signal});
    const third=start(path,{srgb:false});
    await turn();
    if (cancel) {
      const rejected=assert.rejects(second,/aborted/);
      c.abort();await rejected;
    }
    api.setTextureQuality('performance');
    complete(0);
    const [a,b]=await Promise.all([first,third]);
    assert.equal(requests.length,1);
    assert.deepEqual(mockWindow.decodes,[cancel?1024:2048]);
    if (!cancel) (await second).dispose();
    a.dispose();b.dispose();
    assert.deepEqual(mockWindow.closedImages,[cancel?1024:2048]);
    assert.equal(app.assets.list().length,0);
  });

test('Pending sampler variants redirect to an already loaded smaller source',async t=>{
  const {api,start,complete,mockWindow,requests,app}=worldTextures(t,2048);
  const path='tile.png';
  const existing=start(path,{maxSize:1024});
  await turn();complete(0);
  const low=await existing;
  api.setTextureQuality('original');
  const first=start(path),second=start(path,{mipmaps:false});
  await turn();
  api.setTextureQuality('performance');
  complete(1);
  const [a,b]=await Promise.all([first,second]);
  assert.equal(requests.length,2);
  assert.deepEqual(mockWindow.decodes,[1024]);
  assert.equal(a.texture,low.texture);
  assert.notEqual(b.texture,a.texture);
  low.dispose();a.dispose();b.dispose();
  assert.deepEqual(mockWindow.closedImages,[1024]);
  assert.equal(app.assets.list().length,0);
});

type DdsHandle = {
  width:number; gpuBytes:number; dispose():void;
  texture:{numLevels:number; getSource(level:number):Uint8Array; device:unknown};
};

// Keep PlayCanvas's registry, DDS parser and texture implementation real.
// Choose when the broker replies so quality can change at either boundary.
function streamedDds(t:TestContext,edge=2048,format:number=PIXELFORMAT_DXT1) {
  const fourCC=format===PIXELFORMAT_DXT1?0x31545844:format===PIXELFORMAT_DXT3?0x33545844:0x35545844;
  const asset=ddsSurface(fourCC,format,edge,1+Math.log2(edge));
  const {path,bytes}=asset;
  for (let i=128;i<bytes.length;i++) bytes[i]=(i*7+(i>>16))%251;
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[asset]});
  const allocations:number[]=[];
  const byteType=new Proxy(Uint8Array,{construct(target,args){
    if (typeof args[0]==='number' && args[0]>=MiB) allocations.push(args[0]);
    return Reflect.construct(target,args);
  }});
  const {device,mockWindow,create,runCleanups,sdk}=nativeAppTest(
    source+';window.deliver=__onAssetBrokerMessage;','webgl2',byteType);
  Object.assign(device,{maxTextureSize:4096,extCompressedTextureS3TC:true});
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:128*MiB};
  const app=create(),calls:number[]=[],uploads:number[]=[];
  const api=mockWindow.StudyVerseAssets as {
    setTextureQuality(mode:string):void; dispose():void;
    loadTexture(app:unknown,path:string,opts:object):Promise<DdsHandle>;
    readBytes(path:string,opts:object):Promise<Uint8Array>;
  };
  const bus={afterRead:(_number:number)=>{},send:(fn:()=>void)=>queueMicrotask(fn)};
  const deliver=mockWindow.deliver as (evt:unknown)=>void;
  mockWindow.parent={postMessage(message:{type:string,offset:number,length:number,expectedRevision?:string}){
    if(message.type!=='STUDYVERSE_ASSET_RANGE_REQUEST') return;
    const {offset,length}=message;
    calls.push(length);
    bus.afterRead(calls.length);
    bus.send(()=>deliver({source:mockWindow.parent,data:{...message,type:'STUDYVERSE_ASSET_RANGE_RESPONSE',
      revision:message.expectedRevision,totalByteLength:bytes.length,buffer:bytes.slice(offset,offset+length).buffer}}));
  }};
  app.assets.on('load',asset=>{if (asset.type==='texture') uploads.push(asset.resource.width);});
  const load=(opts={})=>api.loadTexture(app,path,opts);
  const world=()=>sdk.createWorldStreamer({app,manageGpuAssets:true,zones:[{id:'in',requiredAssets:[path]},{id:'out'}],
    loadAsset:(_key:string,signal:AbortSignal,priority:string,revision:string)=>load({signal,priority,revision})});
  api.setTextureQuality('original');
  t.after(()=>{app.destroy();api.dispose();runCleanups();});
  return {app,api,load,world,calls,uploads,path,bus,bytes,allocations};
}

for(const at of [1,2]) test('Shared DDS quality drop during '+(at===1?'header':'full transfer')+' uploads once',async t=>{
  const {world,path,bus,uploads,calls,api,app}=streamedDds(t);
  const a=world(),b=world();
  bus.afterRead=n=>{if (n===at) api.setTextureQuality('performance');};
  await Promise.all([a.transitionTo('in'),b.transitionTo('in')]);
  assert.equal(a.getResource(path).texture,b.getResource(path).texture);
  assert.equal(a.getResource(path).width,1024);
  assert.deepEqual(uploads,[1024]);
  assert.deepEqual(calls,at===1 ? [128,699064] : [128,MiB,699064]);
  a.dispose();b.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A large DDS drops the rest of the full read and retries at full size without stale cache data',async t=>{
  const {load,api,bus,calls,uploads,bytes,app,allocations}=streamedDds(t,4096);
  bus.afterRead=n=>{if (n===2) api.setTextureQuality('performance');};
  const [a,b]=await Promise.all([load(),load()]);
  assert.equal(a.texture,b.texture);
  assert.deepEqual(uploads,[1024]);
  assert.deepEqual(calls,[128,MiB,a.gpuBytes]);
  assert.deepEqual(a.texture.getSource(0),bytes.subarray(bytes.length-a.gpuBytes,bytes.length-a.gpuBytes+MiB/2));
  a.dispose();b.dispose();
  const previous=calls.length;
  const retry=await load({original:true});
  assert.equal(calls.slice(previous).reduce((n,v)=>n+v,0),bytes.length);
  assert.equal(retry.width,4096);
  assert.deepEqual(allocations,[bytes.length]);
  retry.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A DDS downgrade from progress skips read-ahead and the abandoned full buffer',async t=>{
  const {load,api,calls,uploads,allocations}=streamedDds(t,4096);
  const progress:number[]=[];
  const handle=await load({onProgress:(offset:number)=>{
    progress.push(offset);
    api.setTextureQuality('performance');
  }});
  assert.deepEqual(progress,[MiB]);
  assert.deepEqual(allocations,[]);
  assert.deepEqual(calls,[128,MiB,handle.gpuBytes]);
  assert.deepEqual(uploads,[1024]);
  handle.dispose();
});

for (const rawFirst of [false,true]) test('Overlapping DDS caps allocate one full buffer and isolated mip tails, raw first '+rawFirst,async t=>{
  const {load,api,bytes,path,calls,allocations}=streamedDds(t,4096);
  const original=rawFirst ? api.readBytes(path,{progressive:true}) : load({original:true});
  const [full,small,tiny]=await Promise.all([original,load({maxSize:1024}),load({maxSize:512})]);
  assert.deepEqual(allocations,[bytes.length]);
  assert.equal(calls.reduce((n,v)=>n+v,0),bytes.length+(rawFirst?0:128));
  if (full instanceof Uint8Array) {
    assert.deepEqual(full,bytes);
    full.fill(0);
  } else {
    new Uint8Array(full.texture.getSource(0).buffer).fill(0);
    full.dispose();
  }
  assert.deepEqual([small.width,tiny.width],[1024,512]);
  for (const asset of [small,tiny]) {
    const tail=new Uint8Array(asset.texture.getSource(0).buffer);
    assert.equal(tail.length,asset.gpuBytes);
    assert.deepEqual(tail,bytes.subarray(-asset.gpuBytes));
    tail.fill(0);
    asset.dispose();
  }
});

for (const format of [PIXELFORMAT_DXT1,PIXELFORMAT_DXT3,PIXELFORMAT_DXT5]) test(
  'A mipmaps:false request reads one authored DDS level and keeps the full chain independent, format '+format,async t=>{
    const {load,bytes,calls,app}=streamedDds(t,1024,format);
    const size=TextureUtils.calcLevelGpuSize(512,512,1,format);
    const offset=128+TextureUtils.calcLevelGpuSize(1024,1024,1,format);
    const [first,alias]=await Promise.all([
      load({maxSize:512,mipmaps:false,onPreview(){assert.fail('no preview for one level');}}),
      load({maxSize:600,mipmaps:false})
    ]);
    assert.equal(first.texture,alias.texture);
    assert.deepEqual(calls,[128,size]);
    assert.equal(first.texture.numLevels,1);
    assert.equal(first.gpuBytes,size);
    const source=first.texture.getSource(0);
    assert.equal(source.buffer.byteLength,size);
    assert.deepEqual(source,bytes.subarray(offset,offset+size));
    const chain=await load({maxSize:512});
    assert.deepEqual(calls,[128,size,bytes.length-offset-size]);
    assert.notEqual(first.texture.getSource(0).buffer,chain.texture.getSource(0).buffer);
    assert.deepEqual(chain.texture.getSource(0),source);
    assert.notEqual(first.texture,chain.texture);
    assert.equal(chain.texture.numLevels,10);
    first.dispose();alias.dispose();
    const count=calls.length;
    const copy=await load({maxSize:512,mipmaps:false});
    const smaller=await load({maxSize:128,mipmaps:false});
    assert.equal(calls.length,count,'live chain supplies both sizes');
    assert.equal(smaller.texture.numLevels,1);
    assert.deepEqual(smaller.texture.getSource(0),chain.texture.getSource(2));
    copy.texture.getSource(0).fill(0);
    assert.deepEqual(chain.texture.getSource(0),bytes.subarray(offset,offset+size));
    chain.dispose();copy.dispose();smaller.dispose();
    assert.equal(app.assets.list().length,0);
  });

test('Upgrading a 4K DDS reads only the remaining levels even if its original handle closes',async t=>{
  const {load,bytes,app,bus,calls,allocations}=streamedDds(t,4096);
  const first=await load({mipmaps:false});
  const original=first.texture.getSource(0);
  const start=calls.length;
  bus.afterRead=n=>{
    if (n===start+1) {
      original.fill(0);
      first.dispose();
    }
  };
  const [chain,alias]=await Promise.all([load(),load({original:true})]);
  assert.equal(chain.texture,alias.texture);
  assert.equal(chain.texture.numLevels,13);
  assert.deepEqual(calls.slice(start),[699064,MiB,MiB]);
  assert.ok(!allocations.includes(bytes.length));
  let offset=128;
  for(let i=0;i<13;i++){
    const level=chain.texture.getSource(i);
    assert.deepEqual(level,bytes.subarray(offset,offset+level.length));
    offset+=level.length;
  }
  assert.equal(offset,bytes.length);
  chain.dispose();alias.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A higher DDS quality fills gaps around isolated levels without requesting those bytes again',async t=>{
  const {load,calls,bytes,app}=streamedDds(t,2048);
  const a=await load({mipmaps:false,maxSize:1024});
  const b=await load({mipmaps:false,maxSize:256});
  const start=calls.length;
  const full=await load();
  const extra=calls.slice(start);
  assert.equal(extra.reduce((sum,n)=>sum+n,0),bytes.length-128-a.gpuBytes-b.gpuBytes);
  assert.deepEqual(extra,[bytes.length-128-2*MiB-MiB/2-MiB/8-MiB/32,MiB/8,MiB,MiB]);
  let offset=128;
  for(let i=0;i<full.texture.numLevels;i++) {
    const level=full.texture.getSource(i);
    assert.deepEqual(level,bytes.subarray(offset,offset+level.length));
    offset+=level.length;
  }
  assert.equal(offset,bytes.length);
  full.dispose();a.dispose();b.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Live DDS levels and a lower resolution chain supply a complete upgrade without a transfer',async t=>{
  const {load,calls,bytes,app}=streamedDds(t,2048);
  const a=await load({mipmaps:false});
  const b=await load({mipmaps:false,maxSize:1024});
  const tail=await load({maxSize:512});
  const start=calls.length;
  const full=await load();
  assert.equal(calls.length,start);
  assert.equal(full.gpuBytes,bytes.length-128);
  for(const [i,donor] of [a,b,tail].entries()){
    const source=donor.texture.getSource(0);
    assert.deepEqual(full.texture.getSource(i),source);
    assert.notEqual(full.texture.getSource(i).buffer,source.buffer);
    donor.dispose();
  }
  full.dispose();
  assert.equal(app.assets.list().length,0);
});

for (const variant of [{shared:false},{revision:'new'},{onPreview(){}}]) test(
  'A DDS upgrade isolates a single level from '+Object.keys(variant)[0],async t=>{
    const {load,bytes,calls}=streamedDds(t,2048);
    const first=await load({mipmaps:false});
    first.texture.getSource(0).fill(0);
    const start=calls.length;
    const chain=await load(variant);
    assert.ok(calls.slice(start).reduce((a,b)=>a+b,0)>=bytes.length-128);
    assert.deepEqual(chain.texture.getSource(0),bytes.subarray(128,128+2*MiB));
    first.dispose();chain.dispose();
  });

test('Single-level DDS cancels a superseded range before allocating its entire level',async t=>{
  const {load,calls,uploads,allocations,bytes,bus,api}=streamedDds(t,4096);
  bus.afterRead=n=>{if(n===2) api.setTextureQuality('performance');};
  const texture=await load({mipmaps:false,onPreview(){assert.fail('no preview for one level');}});
  assert.deepEqual(uploads,[1024]);
  assert.deepEqual(calls,[128,MiB,MiB/2]);
  assert.deepEqual(allocations,[]);
  assert.equal(texture.gpuBytes,MiB/2);
  const start=128+10*MiB;
  assert.deepEqual(texture.texture.getSource(0),bytes.subarray(start,start+MiB/2));
  texture.dispose();
});

test('Single-level DDS shares a raw transfer without cloning or retaining the entire file',async t=>{
  const {api,load,path,bytes,allocations,calls}=streamedDds(t,4096);
  const [raw,full,small]=await Promise.all([api.readBytes(path,{progressive:true}),
    load({original:true,mipmaps:false}),load({maxSize:512,mipmaps:false})]);
  assert.deepEqual(allocations,[bytes.length]);
  assert.equal(calls.reduce((a,b)=>a+b,0),bytes.length);
  raw.fill(0);
  for (const [texture,start,size] of [[full,128,8*MiB],[small,128+10.5*MiB,MiB/8]] as const) {
    const level=texture.texture.getSource(0);
    assert.equal(level.buffer.byteLength,size);
    assert.deepEqual(level,bytes.subarray(start,start+size));
    texture.dispose();
  }
});

test('A known DDS layout isolates simultaneous raw readers and slices only the selected levels',async t=>{
  const {load,api,bytes,path,calls,allocations}=streamedDds(t,4096);
  (await load({maxSize:256})).dispose();
  calls.length=allocations.length=0;
  const read=()=>api.readBytes(path,{progressive:true,cache:false});
  const [first,small,last]=await Promise.all([read(),load({maxSize:512}),read()]);
  assert.deepEqual(allocations,[bytes.length,bytes.length]);
  assert.equal(calls.reduce((n,v)=>n+v,0),bytes.length);
  first.fill(0);
  assert.deepEqual(last,bytes);
  last.fill(1);
  assert.deepEqual(new Uint8Array(small.texture.getSource(0).buffer),bytes.subarray(-small.gpuBytes));
  small.dispose();
});

test('A simultaneous raw reader keeps every DDS byte after automatic quality drops',async t=>{
  const {load,api,bus,calls,uploads,bytes,path}=streamedDds(t,4096);
  let raw!:Promise<Uint8Array>;
  bus.afterRead=n=>{
    if (n===2) {
      raw=api.readBytes(path,{progressive:true});
      api.setTextureQuality('performance');
    }
  };
  const handle=await load();
  assert.deepEqual(await raw,bytes);
  assert.deepEqual(uploads,[1024]);
  assert.equal(calls.reduce((n,v)=>n+v,0),128+bytes.length);
  handle.dispose();
});

test('A fixed DDS request keeps the full stream during an automatic quality drop',async t=>{
  const {api,load,calls,uploads,bytes}=streamedDds(t,4096);
  const [a,b]=await Promise.all([load({onProgress:()=>api.setTextureQuality('performance')}),load({original:true})]);
  assert.deepEqual(uploads,[4096]);
  assert.equal(a.texture,b.texture);
  assert.equal(calls.reduce((n,v)=>n+v,0),128+bytes.length);
  a.dispose();b.dispose();
});

test('Streamed DXT3 skips remaining high levels after a quality drop',async t=>{
  const {load,bus,api,uploads,calls}=streamedDds(t,2048,PIXELFORMAT_DXT3);
  bus.afterRead=n=>{if(n===2) api.setTextureQuality('performance');};
  const a=await load();
  assert.deepEqual(uploads,[1024]);
  assert.equal(a.texture.numLevels,11);
  assert.equal(calls.reduce((sum,n)=>sum+n,0),a.gpuBytes+128);
  a.dispose();
});

for(const cancel of [false,true]) test('Only live explicit DDS requests keep the larger in-flight texture, cancellation '+cancel,async t=>{
  const {load,bus,api,uploads,calls,app}=streamedDds(t);
  let flush!:()=>void;
  const stop=new AbortController();
  const arrived=new Promise<void>(resolve=>{
    bus.send=send=>{
      if (calls.length===2) {flush=send;resolve();}
      else queueMicrotask(send);
    };
  });
  const first=load({original:true,signal:stop.signal});
  await arrived;
  const next=load();await turn();
  if(cancel){
    const rejected=assert.rejects(first,/aborted/);
    stop.abort();await rejected;
  }
  api.setTextureQuality('performance');
  flush();
  const handle=await next;
  assert.deepEqual(uploads,[cancel?1024:2048]);
  if (cancel) assert.deepEqual(calls,[128,MiB,handle.gpuBytes]);
  if (!cancel) {
    const fixed=await first;
    assert.equal(fixed.width,2048);
    assert.equal(fixed.texture,handle.texture);
    fixed.dispose();
  }
  handle.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A live PlayCanvas DDS supplies exact levels with independent storage across unload',async t=>{
  const {load,app,calls}=streamedDds(t);
  const high=await load({original:true});
  const count=calls.length;
  const small=await load({maxSize:1024}),tiny=await load({maxSize:256});
  assert.equal(calls.length,count);
  for (const item of [small,tiny]) {
    const offset=high.texture.numLevels-item.texture.numLevels;
    for(let i=0;i<item.texture.numLevels;i++) {
      const pixels=item.texture.getSource(i),source=high.texture.getSource(i+offset);
      assert.deepEqual(pixels,source);
      assert.notEqual(pixels.buffer,source.buffer);
      assert.equal(pixels.buffer.byteLength,item.gpuBytes);
    }
  }
  high.dispose();small.dispose();
  assert.ok(tiny.texture.device);
  tiny.dispose();
  assert.equal(app.assets.list().length,0);
});

for (const format of [PIXELFORMAT_DXT1,PIXELFORMAT_DXT3,PIXELFORMAT_DXT5]) test(
  'DDS promotion reads only missing levels and survives donor unload, format '+format,async t=>{
    const {load,calls,bytes,app}=streamedDds(t,2048,format);
    const small=await load({maxSize:1024});
    const start=calls.length;
    const high=await load({original:true});
    assert.equal(calls.slice(start).reduce((n,v)=>n+v,0),high.gpuBytes-small.gpuBytes);
    assert.equal(high.width,2048);
    assert.equal(high.texture.numLevels,12);
    assert.notEqual(high.texture.getSource(1).buffer,small.texture.getSource(0).buffer);
    small.texture.getSource(0).fill(0);
    small.dispose();
    let offset=128;
    for(let i=0;i<high.texture.numLevels;i++){
      const pixels=high.texture.getSource(i);
      assert.deepEqual(pixels,bytes.subarray(offset,offset+pixels.length));
      offset+=pixels.length;
    }
    assert.equal(offset,bytes.length);
    high.dispose();
    assert.equal(app.assets.list().length,0);
  });

test('Promoting a small DDS combines the missing smaller levels in a single range',async t=>{
  const {load,calls,bytes}=streamedDds(t);
  const tiny=await load({maxSize:64});
  const start=calls.length;
  const full=await load();
  assert.deepEqual(calls.slice(start),[699064-tiny.gpuBytes,MiB,MiB]);
  let offset=128;
  for (let i=0;i<full.texture.numLevels;i++) {
    const source=full.texture.getSource(i);
    assert.deepEqual(source,bytes.subarray(offset,offset+source.byteLength));
    offset+=source.byteLength;
  }
  assert.equal(offset,bytes.byteLength);
  tiny.dispose();full.dispose();
});

test('A raw reader keeps the entire file if a DDS decoder exits inside its progress callback',async t=>{
  const {load,api,bytes,path,uploads}=streamedDds(t,4096);
  let raw!:Promise<Uint8Array>;
  await assert.rejects(load({onProgress(){
    raw=api.readBytes(path,{progressive:true});
    api.setTextureQuality('performance');
    throw Error('Reader closed');
  }}),/Reader closed/);
  assert.deepEqual(await raw,bytes);
  assert.deepEqual(uploads,[]);
});

test('An idle world DDS supplies smaller levels when upgrading within the budget',async t=>{
  const {world,api,path,calls,app}=streamedDds(t);
  const w=world();
  api.setTextureQuality('performance');
  await w.transitionTo('in');
  const old=w.getResource(path);
  await w.transitionTo('out');
  const start=calls.length;
  api.setTextureQuality('original');
  await w.transitionTo('in');
  assert.deepEqual(calls.slice(start),[MiB,MiB]);
  assert.equal(w.getResource(path).width,2048);
  assert.ok(!old.texture.device);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

test('A DDS promotion returns to its live donor when quality drops mid-level',async t=>{
  const {api,load,bus,calls,uploads,app,allocations}=streamedDds(t,4096);
  const small=await load({maxSize:1024});
  const start=calls.length;
  bus.afterRead=n=>{if (n===start+1) api.setTextureQuality('performance');};
  const next=await load();
  assert.equal(small.texture,next.texture);
  assert.deepEqual(uploads,[1024]);
  assert.deepEqual(calls.slice(start),[MiB]);
  assert.deepEqual(allocations,[]);
  next.dispose();small.dispose();
  assert.equal(app.assets.list().length,0);
});

test('An incomplete DDS donor cannot supply a promotion',async t=>{
  const {load,calls,bytes}=streamedDds(t);
  const small=await load({maxSize:1024});
  t.mock.method(small.texture,'getSource',()=>null);
  const start=calls.length;
  const full=await load();
  assert.equal(calls.slice(start).reduce((n,v)=>n+v,0),bytes.length);
  assert.equal(full.width,2048);
  small.dispose();full.dispose();
});

test('World retains an eligible idle DDS until lower levels have transferred',async t=>{
  const {world,api,path,calls,app}=streamedDds(t);
  const w=world();
  await w.transitionTo('in');
  const high=w.getResource(path);
  await w.transitionTo('out');
  const previous=calls.length;
  api.setTextureQuality('performance');
  await w.transitionTo('in');
  assert.equal(calls.length,previous);
  assert.equal(w.getResource(path).width,1024);
  assert.ok(!high.texture.device);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Private and mismatched DDS requests never read a shared texture source',async t=>{
  const {load,calls}=streamedDds(t);
  const donor=await load();
  const start=calls.length;
  const copy=await load({maxSize:512,shared:false});
  const other=await load({maxSize:512,revision:'other'});
  assert.deepEqual(calls.slice(start),[copy.gpuBytes,128,other.gpuBytes]);
  assert.notEqual(copy.texture,other.texture);
  copy.dispose();other.dispose();donor.dispose();
});

test('World budgets the actual distinct GLB samplers without charging unused mipmaps',async t=>{
  const tick=background(t);
  for (const mipmaps of [false,true]) {
    const modelGpu={geometryBytes:1024,uint8Indices:0,images:[
      {source:0,srgb:true,width:1024,height:1024,samplers:2,mipmaps},
      {source:0,srgb:true,width:1024,height:1024,samplers:0,mipmaps:false},
    ]};
    const manifest=[{path:'plane.glb',byteLength:100,mimeType:'model/gltf-binary',modelGpu}];
    const {mockWindow,sdk,create,runCleanups}=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest}));
    const app=create();
    const size=1024+2*TextureUtils.calcGpuSize(1024,1024,1,PIXELFORMAT_RGBA8,mipmaps,false);
    try {
      for (const [budget,expected] of [[size,'background'],[size-1,'required']] as const) {
        mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:Math.ceil((budget+app.stats.vramTotalBytes)/.75)};
        const priorities:string[]=[];
        const w=sdk.createWorldStreamer({app,manageGpuAssets:true,zones:[{id:'a',neighbors:['b']},{id:'b',requiredAssets:['plane.glb']}],
          loadAsset(_key:string,_signal:AbortSignal,priority:string){priorities.push(priority);return {gpuSize:size,dispose(){}};}});
        await w.transitionTo('a');await tick();await w.transitionTo('b');
        assert.deepEqual(priorities,[expected]);
        w.dispose();
      }
    } finally {app.destroy();runCleanups();}
  }
});

test('A DDS downgrade joins an existing smaller registry entry during the full read',async t=>{
  const {load,api,app,calls,uploads,bus}=streamedDds(t);
  let release!:()=>void;
  const waiting=new Promise<void>(resolve=>{
    bus.send=send=>{
      if (calls.length===2) {release=send;resolve();}
      else queueMicrotask(send);
    };
  });
  const automatic=load();
  await waiting;
  const low=load({maxSize:1024});
  await turn();
  api.setTextureQuality('performance');
  release();
  const [first,second]=await Promise.all([automatic,low]);
  assert.equal(first.texture,second.texture);
  assert.deepEqual(uploads,[1024]);
  assert.equal(app.assets.list().length,1);
  first.dispose();second.dispose();
  assert.equal(app.assets.list().length,0);
});

test('Missing CPU levels fall back to one bounded DDS range',async t=>{
  const {load,calls}=streamedDds(t);
  const high=await load({original:true});
  const before=calls.length;
  const original=high.texture.getSource.bind(high.texture);
  t.mock.method(high.texture,'getSource',(i:number)=>i===3 ? null : original(i));
  const small=await load({maxSize:1024});
  assert.deepEqual(calls.slice(before),[small.gpuBytes]);
  assert.deepEqual(small.texture.getSource(2),original(3));
  small.dispose();high.dispose();
});
