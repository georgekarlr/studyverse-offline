import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Asset, AssetRegistry, EventHandler, PIXELFORMAT_DXT1, PIXELFORMAT_DXT3, PIXELFORMAT_DXT5, TextureUtils } from 'playcanvas';
import { buildGuestAssetRuntimeScript } from '../guestAssetRuntime';

class Entity {enabled=true;}
class MeshInstance {visible=false;}

function makeGuest(fourCC = 'DXT1', decode?: (input:unknown,options?:ImageBitmapOptions)=>Promise<unknown>,
  singleLevel=false, broker=false, {edge=8,ranges=true,cacheBudget=0,workingSetBudgetBytes=0,tileBytes=0,modelBytes=0}={}) {
  const mipCount=singleLevel ? 1 : 1+Math.log2(edge);
  let blocks=0;
  for (let i=0;i<mipCount;i++) blocks+=Math.max(1,(edge>>i)/4)**2;
  const dds = Buffer.alloc(128 + blocks * (fourCC==='DXT1' ? 8 : 16));
  for (const [at, value] of [[0,0x20534444],[4,124],[12,edge],[16,edge],[28,mipCount],[76,32],[80,4],[84,0x31545844]]) {
    dds.writeUInt32LE(value, at);
  }
  dds.write(fourCC,84);
  const files = [
    {path:'model.glb', mediaType:'model/gltf-binary', dataBase64:'AQIDBA=='},
    {path:'clip.wav', mediaType:'audio/wav', dataBase64:'AA=='},
    {path:'tile.png', mediaType:'image/png', dataBase64:'AQI='},
    {path:'tiles.dds', mediaType:'image/vnd-ms.dds', dataBase64:dds.toString('base64')},
  ];
  const script = buildGuestAssetRuntimeScript({
    tokenExpr: '"token"',
    inlineOnly:!broker,
    manifest: files.map(f => ({path:f.path, mimeType:f.mediaType, byteLength:
      (f.path==='tile.png' && tileBytes) || (f.path==='model.glb' && modelBytes) || Buffer.byteLength(f.dataBase64,'base64')})),
  });
  assert.doesNotMatch(script, /decodeGlbModel|compressedTexImage2D|gl\.bindTexture/);
  const messages:Array<{type:string,path:string,requestId:string,offset:number,length:number,expectedRevision?:string}>=[];
  const win = {__STUDYVERSE_POLICY__:{workingSetBudgetBytes,v2RangeSupported:ranges,encodedCacheBudgetBytes:cacheBudget},
    addEventListener(){}, removeEventListener(){}, parent:{postMessage(message:typeof messages[number]){
    if (['STUDYVERSE_ASSET_REQUEST','STUDYVERSE_ASSET_CANCEL','STUDYVERSE_ASSET_RANGE_REQUEST'].includes(message.type))
      messages.push(message);
  }}};
  const attach = new Function('window','files','createImageBitmap', script + `
    __installInlineAssets(files);
    return {api:window.StudyVerseAssets, register:__registerPlayCanvasApp, deliver:${broker?'__onAssetBrokerMessage':'null'}};
  `)(win, broker ? [] : files, decode);
  function deliver(index:number) {
    const request=messages[index];
    const file=files.find(item=>item.path===request.path)!;
    const source=request.path==='model.glb' && modelBytes
      ? Buffer.alloc(modelBytes,42) : Buffer.from(file.dataBase64,'base64');
    if (request.type==='STUDYVERSE_ASSET_RANGE_REQUEST') {
      const buffer=Uint8Array.from(source.subarray(request.offset,request.offset+request.length)).buffer;
      attach.deliver({source:win.parent,data:{...request,revision:request.expectedRevision,type:'STUDYVERSE_ASSET_RANGE_RESPONSE',buffer,totalByteLength:source.length}});
      return buffer;
    }
    const buffer=Uint8Array.from(source).buffer;
    attach.deliver({source:win.parent,data:{...request,type:'STUDYVERSE_ASSET_RESPONSE',buffer,byteLength:buffer.byteLength}});
    return buffer;
  }

  const requests: Array<{type:string, complete:(error:string|null, resource?:object)=>void}> = [];
  const parsers = new Set<any>();
  const textures = {
    addParser(p:unknown){parsers.add(p);},
    removeParser(p:unknown){parsers.delete(p);},
    open(url:string,image:unknown,asset:Asset){return this.imgParser.open(url,image,undefined,asset.data);},
    imgParser:{open:(_url:string,image:unknown,_device:unknown,options:unknown)=>({image,options,getSource:()=>image})},
  };
  const nativeDds:Asset[]=[];
  const loader = {
    getHandler(type:string) {return type==='texture' ? textures : type==='audio' || type==='container' ? {} : undefined;},
    load(url:string, type:string, complete:(error:string|null, resource?:object)=>void,asset:Asset) {
      if (type==='texture') {
        const parser=[...parsers].find(p=>p.canParse({asset}));
        if (!parser) {
          // Mirror the native DDS handler's asynchronous use of file.contents.
          nativeDds.push(asset);
          setImmediate(()=>{
            const contents=(asset.file as {contents:ArrayBuffer}).contents;
            assert.ok(contents instanceof ArrayBuffer);
            assert.equal(Buffer.from(contents).toString('ascii',84,88),fourCC);
            const texture=new Texture(null,{width:edge,height:edge,levels:[new Uint8Array(contents,128)]});
            complete(null,Object.assign(texture,{format:fourCC==='DXT1'?PIXELFORMAT_DXT1:PIXELFORMAT_DXT5}));
          });
          return;
        }
        parser.load(url,(error:string|null,data:unknown)=>complete(error,error ? undefined : parser.open(url,data,undefined,asset.data)),asset);
        return;
      }
      requests.push({type,complete});
    },
    patch() {}, clearCache() {},
  };
  const createApp=()=>Object.assign(new EventHandler(), {
    assets:new AssetRegistry(loader as unknown as ConstructorParameters<typeof AssetRegistry>[0]),
    graphicsDevice:{deviceType:'webgpu', maxTextureSize:2048, extCompressedTextureS3TC:true},
  });
  class Texture {
    destroyed = 0;
    constructor(_device:unknown, public options:{levels:Uint8Array[],width:number,height:number}) {}
    get width(){return this.options.width;}
    get height(){return this.options.height;}
    destroy() {this.destroyed++;}
  }
  let levelSizes=0;
  const utils={calcLevelGpuSize(...args:Parameters<typeof TextureUtils.calcLevelGpuSize>){
    levelSizes++;return TextureUtils.calcLevelGpuSize(...args);
  }};
  const register=(instance:ReturnType<typeof createApp>)=>attach.register(instance,
    {Entity,MeshInstance,Asset,Texture,TextureUtils:utils,PIXELFORMAT_DXT1,PIXELFORMAT_DXT3,PIXELFORMAT_DXT5});
  const app=createApp();
  register(app);
  return {api:attach.api, app, createApp,register,requests,parsers,deliver,messages,nativeDds,levelSizes:()=>levelSizes};
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('Native model and sound loads take prefetched buffers once and leave protected bytes intact',async()=>{
  for (const protect of [false,true]) {
    const {api,app,requests,messages,deliver}=makeGuest('DXT1',undefined,false,true);
    const lease=protect && api.acquireLease('clip.wav');
    if (protect) api.pin('model.glb');
    const read=Promise.all([api.readBytes('model.glb'),api.readBytes('clip.wav')]);
    const original=[deliver(0),deliver(1)];
    for (const bytes of await read) bytes.fill(99);
    const loaded=Promise.all([api.loadModel(app,'model.glb'),api.loadSound(app,'clip.wav')]);
    await flush();
    assert.equal(messages.length,2);
    assert.equal(api.getStats().encodedCachedBytes,protect?5:0);
    for (const [i,asset] of app.assets.list().entries()) {
      const buffer=(asset.file as {contents:ArrayBuffer}).contents;
      assert.equal(buffer===original[i],!protect);
      assert.equal(new Uint8Array(buffer)[0],i===0?1:0);
      structuredClone(buffer,{transfer:[buffer]}); // Simulate a decoder consuming ownership.
      requests[i].complete(null,{});
    }
    await loaded;
    if (protect) {
      assert.equal((await api.readBytes('clip.wav'))[0],0);
      assert.equal((await api.readBytes('model.glb'))[0],1);
      assert.equal(messages.length,2);
      lease.release();api.unpin('model.glb');
    }
    api.dispose();
  }
});

test('Simultaneous raw and native reads share only matching revisions and isolate cancellation',async()=>{
  const {api,app,requests,messages,deliver}=makeGuest('DXT1',undefined,false,true);
  const first=api.readBytes('model.glb',{revision:'a'});
  const native=api.loadModel(app,'model.glb',{revision:'a'});
  assert.equal(messages.length,1);
  deliver(0);
  (await first).fill(0);
  await flush();
  assert.equal(api.getStats().encodedCachedBytes,0);
  assert.equal(new Uint8Array((app.assets.list()[0].file as {contents:ArrayBuffer}).contents)[0],1);
  requests[0].complete(null,{});
  await native;
  const stop=new AbortController();
  const second=api.loadModel(app,'model.glb',{revision:'b',signal:stop.signal});
  const prefetch=api.readBytes('model.glb',{revision:'b'});
  stop.abort();
  await assert.rejects(second,/aborted/);
  assert.equal(messages.length,2);
  deliver(1);
  await prefetch;
  assert.equal(api.getStats().encodedCachedBytes,4);
  const third=api.loadModel(app,'model.glb',{revision:'c'});
  assert.equal(messages.length,3);
  deliver(2);await flush();
  requests[1].complete(null,{});
  assert.notEqual(await third,await native);
  api.dispose();
});

test('A progressive prefetch and native model share one transfer with independent progress, cancellation and bytes',async()=>{
  const chunk=1024**2, modelBytes=2*chunk+8;
  const {api,app,requests,messages,deliver}=makeGuest('DXT1',undefined,false,true,{modelBytes});
  const progress:number[]=[];
  const stop=new AbortController();
  const opts={progressive:true,revision:'a',cache:false};
  const cancelled=assert.rejects(api.readBytes('model.glb',{...opts,signal:stop.signal,priority:'background'}),/aborted/);
  const prefetch=api.readBytes('model.glb',{...opts,onProgress:(offset:number)=>{
    progress.push(offset);
    stop.abort();
  }});
  const failed=assert.rejects(api.readBytes('model.glb',{...opts,onProgress(){throw Error('Bad observer');}}),/Bad observer/);
  const buffer=api.readArrayBuffer('model.glb',{revision:'a'});
  const native=api.loadModel(app,'model.glb',{revision:'a'});
  await flush();
  for (let index=0;index<3;index++) {
    assert.equal(messages[index].type,'STUDYVERSE_ASSET_RANGE_REQUEST');
    assert.equal(messages[index].expectedRevision,'a');
    assert.equal(messages[index].offset,index*chunk);
    deliver(index);
    await flush();
  }
  await Promise.all([cancelled,failed]);
  assert.deepEqual(progress,[chunk,chunk*2,modelBytes]);
  assert.equal(messages.length,3);
  assert.equal(api.getStats().streamedBytes,modelBytes);
  (await prefetch).fill(0);
  const raw=new Uint8Array(await buffer);
  assert.equal(raw[0],42);
  raw.fill(1);
  const source=(app.assets.list()[0].file as {contents:ArrayBuffer}).contents;
  assert.equal(source.byteLength,modelBytes);
  assert.equal(new Uint8Array(source)[0],42);
  assert.equal(requests.length,1);
  requests[0].complete(null,{});
  await native;
  api.dispose();
});

test('Completed progressive prefetch uses the normal cache budget and hands off isolated bytes once',async()=>{
  const modelBytes=1024**2+8;
  for (const [cache,cacheBudget,retained] of [[true,modelBytes*2,true],[false,modelBytes*2,false],[true,modelBytes,false]] as const) {
    const {api,app,requests,messages,deliver}=makeGuest('DXT1',undefined,false,true,{modelBytes,cacheBudget});
    const prefetch=api.readBytes('model.glb',{revision:'a',progressive:true,cache});
    await flush();
    deliver(0);await flush();deliver(1);
    (await prefetch).fill(0);
    assert.equal(api.getStats().encodedCachedBytes,retained?modelBytes:0);
    const native=api.loadModel(app,'model.glb',{revision:'a'});
    if (!retained) deliver(2);
    await flush();
    assert.equal(messages.length,retained?2:3);
    assert.equal(api.getStats().encodedCachedBytes,0);
    assert.equal(new Uint8Array((app.assets.list()[0].file as {contents:ArrayBuffer}).contents)[0],42);
    requests[0].complete(null,{});
    await native;
    api.dispose();
  }
});

test('Cancelling all progressive owners stops the active range and frees the transfer for a revision-safe retry',async()=>{
  const {api,messages,deliver}=makeGuest('DXT1',undefined,false,true,{modelBytes:1024**2+1});
  const stop=new AbortController();
  const read=(revision:string,signal?:AbortSignal)=>api.readBytes('model.glb',{progressive:true,revision,signal,readAhead:false});
  const first=assert.rejects(read('a',stop.signal),/aborted/);
  const second=assert.rejects(read('a',stop.signal),/aborted/);
  const other=assert.rejects(read('b'),/disposed/);
  await flush();
  stop.abort();
  const retry=assert.rejects(read('a'),/disposed/);
  await Promise.all([first,second]);
  await flush();
  assert.deepEqual(messages.map(m=>m.type),['STUDYVERSE_ASSET_RANGE_REQUEST','STUDYVERSE_ASSET_CANCEL','STUDYVERSE_ASSET_RANGE_REQUEST']);
  assert.equal(messages[0].requestId,messages[1].requestId);
  assert.equal(messages[2].expectedRevision,'b');
  deliver(0);
  await flush();
  assert.equal(api.getStats().streamedBytes,0);
  api.dispose();
  await Promise.all([other,retry]);
  assert.equal(messages[3].type,'STUDYVERSE_ASSET_CANCEL');
  assert.equal(messages[3].requestId,messages[2].requestId);
});

test('A DDS unloaded during native decoding retains source bytes until completion and isolates a fresh retry',async()=>{
  const {api,app,nativeDds}=makeGuest();
  app.assets.once('load:start',(asset:Asset)=>queueMicrotask(()=>asset.unload()));
  await assert.rejects(api.loadTexture(app,'tiles.dds'),/stopped/);
  const fresh=await api.loadTexture(app,'tiles.dds');
  assert.equal(nativeDds.length,2);
  assert.notEqual(nativeDds[0].getFileUrl(),nativeDds[1].getFileUrl());
  assert.equal(nativeDds[0].loaded,false);
  assert.equal((nativeDds[0].file as {contents:unknown}).contents,null);
  assert.equal(app.assets.list().length,1);
  assert.equal(app.assets.list()[0].resource,fresh.texture);
  fresh.dispose();
  api.dispose();
});

test('Concurrent DDS callers share the first header and buffer, and the last cancellation stops the broker',async()=>{
  const {api,app,messages,deliver,levelSizes}=makeGuest('DXT1',undefined,false,true);
  const cancel=new AbortController();
  const group=Array.from({length:3},()=>api.loadTexture(app,'tiles.dds',{signal:cancel.signal}));
  cancel.abort();
  await Promise.all(group.map(p=>assert.rejects(p,/aborted/)));
  assert.deepEqual(messages.map(m=>m.type),['STUDYVERSE_ASSET_REQUEST','STUDYVERSE_ASSET_CANCEL']);
  const single=new AbortController();
  const cancelled=api.loadTexture(app,'tiles.dds',{signal:single.signal});
  const waiting=Promise.all(Array.from({length:16},()=>api.loadTexture(app,'tiles.dds')));
  single.abort();
  await assert.rejects(cancelled,/aborted/);
  assert.equal(messages.length,3);
  const source=deliver(2);
  const items=await waiting;
  assert.equal(levelSizes(),4);
  assert.equal(new Set(items.map(item=>item.texture)).size,1);
  assert.equal(items[0].texture.options.levels[0].buffer,source);
  for (const handle of items) handle.dispose();
  assert.equal(app.assets.list().length,0);
  assert.equal(items[0].texture.destroyed,1);
  api.dispose();
});

test('A capped DDS reads the header and selected levels only, even after native unload',async()=>{
  const {api,app,messages,deliver}=makeGuest('DXT1',undefined,false,true,{edge:1024});
  const load=()=>api.loadTexture(app,'tiles.dds',{maxSize:128});
  const both=Promise.all([load(),load()]);
  assert.equal(messages.length,1);
  deliver(0);
  await flush();
  assert.deepEqual(messages.map(m=>[m.offset,m.length]),[[0,128],[688256,10936]]);
  const buffer=deliver(1);
  const [first,second]=await both;
  assert.equal(first.texture,second.texture);
  assert.equal(first.width,128);
  assert.equal(first.gpuBytes,10936);
  assert.equal(api.getStats().streamedBytes,11064);
  for (const mip of first.texture.options.levels) assert.equal(mip.buffer,buffer);
  app.assets.list()[0].unload();
  assert.equal(first.texture.destroyed,1);
  const retry=load();
  await flush();
  assert.equal(messages.length,3);
  assert.equal(messages[2].length,10936);
  deliver(2);
  const next=await retry;
  first.dispose();
  second.dispose();
  assert.equal(next.texture.destroyed,0);
  assert.equal(app.assets.list()[0].resource,next.texture);
  next.dispose();
  api.dispose();
});

test('Pinned and leased DDS reads only copy the selected mips, even on whole-file sources',async t=>{
  const copies=t.mock.method(Uint8Array,'from');
  for (const ranges of [false,true]) {
    const {api,app,messages,deliver}=makeGuest('DXT1',undefined,false,true,{edge:2048,ranges});
    assert.equal(api.loadDds,undefined);
    const path='tiles.dds';
    const lease=ranges ? api.acquireLease(path) : null;
    if (!lease) api.pin(path);
    const pending=api.readBytes(path);
    const original=deliver(0);
    await pending;
    copies.mock.resetCalls();
    for (let i=0;i<2;i++) {
      const handle=await api.loadTexture(app,path,{maxSize:128});
      const top=handle.texture.options.levels[0];
      assert.equal(top.buffer.byteLength,10936);
      assert.notEqual(top.buffer,original);
      assert.equal(top[0],0);
      top[0]=42;
      handle.dispose();
    }
    assert.equal(copies.mock.calls.some(({arguments:[v]})=>ArrayBuffer.isView(v) && v.buffer===original),false);
    assert.equal(messages.length,1);
    assert.equal(api.getStats().pinnedBytes,original.byteLength);
    if (lease) lease.release();else api.unpin(path);
    api.dispose();
  }
});

test('A whole-file broker loads multi-megabyte DDS and drops unselected levels on cold and warm layouts',async()=>{
  for (const fourCC of ['DXT1','DXT3']) {
    const {api,app,messages,deliver}=makeGuest(fourCC,undefined,false,true,{edge:2048,ranges:false});
    for (const [index,maxSize] of [128,2048,256].entries()) {
      const pending=api.loadTexture(app,'tiles.dds',{maxSize});
      await flush();
      assert.equal(messages[index].type,'STUDYVERSE_ASSET_REQUEST');
      const buffer=deliver(index);
      const handle=await pending;
      assert.equal(handle.width,maxSize);
      const levels=handle.texture.options.levels as Uint8Array[];
      assert.equal(levels[0].buffer.byteLength,maxSize===2048 ? buffer.byteLength : handle.gpuBytes);
      assert.ok(levels.every(level=>level.buffer===levels[0].buffer));
      handle.dispose();
    }
    assert.equal(messages.length,3);
    api.dispose();
  }
});

test('Raster and DDS decoders take matching prefetched bytes once, respecting leases and pins',async()=>{
  for (const protect of [false,true]) {
    const decode=async()=>({width:1,height:1,close(){}});
    const {api,app,messages,deliver}=makeGuest('DXT1',decode,false,true,{edge:2048});
    const dds='tiles.dds', png='tile.png';
    const lease=protect && api.acquireLease(dds);
    if (protect) api.pin(png);
    const prefetch=Promise.all([api.readBytes(dds),api.readBytes(png)]);
    const total=deliver(0).byteLength+deliver(1).byteLength;
    for (const bytes of await prefetch) bytes.fill(0);
    const image=await api.loadTexture(app,png);
    const small=await api.loadTexture(app,dds,{maxSize:128});
    assert.equal(small.texture.options.levels[0].buffer.byteLength,10936);
    assert.equal(messages.length,2);
    assert.equal(api.getStats().encodedCachedBytes,protect ? total : 0);
    if (protect) {
      assert.equal((await api.readBytes(dds))[0],0x44);
      assert.equal((await api.readBytes(png))[0],1);
      api.unpin(png);
      lease.release();
    }
    image.dispose();
    small.dispose();
    api.dispose();
  }
});

test('Concurrent DDS decode joins a matching full read and keeps different revisions isolated',async()=>{
  const {api,app,messages,deliver}=makeGuest('DXT1',undefined,false,true,{edge:1024});
  const raw=api.readBytes('tiles.dds',{revision:'a'});
  const small=api.loadTexture(app,'tiles.dds',{revision:'a',maxSize:128});
  const other=api.readBytes('tiles.dds',{revision:'b'});
  assert.equal(messages.length,2);
  deliver(0);
  deliver(1);
  (await raw).fill(0);
  await other;
  const result=await small;
  assert.equal(result.width,128);
  assert.equal(api.getStats().encodedCachedBytes,699192);
  result.dispose();
  api.dispose();
});

function meteredByteCache(encodedCacheBudgetBytes:number,methods?:string[]){
  const files=Array.from({length:512},(_,i)=>({path:'img'+i+'.png',mimeType:'image/png',byteLength:1024}));
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest:files,methods});
  let scans=0;
  class MeteredMap<K,V> extends Map<K,V>{
    override [Symbol.iterator](){scans++;return super[Symbol.iterator]();}
    override entries(){scans++;return super.entries();}
    override values(){scans++;return super.values();}
    override forEach(...args:Parameters<Map<K,V>['forEach']>){scans++;super.forEach(...args);}
  }
  const reads:string[]=[];
  const win={__STUDYVERSE_POLICY__:{encodedCacheBudgetBytes},
    addEventListener(){},removeEventListener(){},parent:{postMessage(req:{type:string,path:string}){
      if (req.type!=='STUDYVERSE_ASSET_REQUEST') return;
      reads.push(req.path);
      deliver({source:win.parent,data:{...req,type:'STUDYVERSE_ASSET_RESPONSE',buffer:new ArrayBuffer(1024),byteLength:1024}});
    }}};
  const {api,deliver}=new Function('window','Map',script+
    ';return {api:window.StudyVerseAssets,deliver:__onAssetBrokerMessage};')(win,MeteredMap);
  return {api,files,reads,script,scans:()=>scans};
}

test('Cache inserts, lease releases and statistics below the budget avoid full map scans',async()=>{
  const {api,files,scans}=meteredByteCache(1024*1024);
  const leases=files.map(({path})=>api.acquireLease(path));
  for (const {path} of files) await api.readBytes(path);
  assert.equal(api.getStats().pinnedBytes,512*1024);
  for (const lease of leases) lease.release();
  assert.equal(api.getStats().pinnedBytes,0);
  assert.equal(api.getStats().encodedCachedBytes,512*1024);
  assert.equal(scans(),0);
  api.dispose();
});

test('Range, batch and stream readers use matching verified bytes without exposing the cache',async()=>{
  const {api,deliver,messages}=makeGuest('DXT1',undefined,false,true);
  const path='model.glb', opts={revision:'a'};
  const pending=api.readBytes(path,opts);
  deliver(0);
  (await pending).fill(99);
  const first=await api.readRange(path,0,2,opts);
  assert.deepEqual([...first],[1,2]);
  first.fill(7);
  const [a,b]=await api.readRanges(path,[{offset:1,length:2},{offset:0,length:2}],opts);
  a.fill(8);
  assert.deepEqual([...b],[1,2]);
  for await (const part of api.streamBytes(path,{...opts,readAhead:true})) {
    assert.deepEqual([...part],[1,2,3,4]);
    part.fill(0);
  }
  assert.deepEqual([...await api.readBytes(path,opts)],[1,2,3,4]);
  assert.equal(messages.length,1);
  assert.equal(api.getStats().streamedBytes,0);
  await assert.rejects(api.readRange(path,2,3,opts),/out of bounds/);
  const stop=new AbortController();
  stop.abort();
  await assert.rejects(api.readRange(path,0,1,{...opts,signal:stop.signal}),/aborted/);
  const cold=api.readRange(path,0,2,{revision:'b'});
  assert.equal(messages[1].expectedRevision,'b');
  deliver(1);
  await cold;
  const forced=api.readRange(path,0,2,{revision:'b',cache:false});
  deliver(2);
  await forced;
  assert.equal(api.getStats().streamedBytes,4);
  api.dispose();
});

test('Resident batches copy each requested slice once, including overlapping and out-of-order ranges',async t=>{
  for (const external of [false,true]) {
    const {api,deliver,messages}=makeGuest('DXT1',undefined,false,external);
    const path='model.glb';
    const first=api.readBytes(path);
    if (external) deliver(0);
    (await first).fill(0);
    const slice=t.mock.method(Uint8Array.prototype,'slice');
    const [a,b]=await api.readRanges(path,[{offset:1,length:2},{offset:0,length:3}]);
    assert.equal(slice.mock.callCount(),2);
    slice.mock.restore();
    assert.deepEqual([...a],[2,3]);
    a.fill(0);
    assert.deepEqual([...b],[1,2,3]);
    assert.deepEqual([...await api.readBytes(path)],[1,2,3,4]);
    const cancel=new AbortController();
    const stopped=api.readRanges(path,[{offset:0,length:1}],{signal:cancel.signal});
    cancel.abort();
    await assert.rejects(stopped,/stopped/);
    await assert.rejects(api.readRanges(path,[{offset:1,length:4}]),/bounds/);
    assert.equal(messages.length,external?1:0);
    api.dispose();
  }
});

test('Inline model and stream readers omit redundant cache and scheduling state',async()=>{
  const manifest=[{path:'model.glb',mimeType:'model/gltf-binary',byteLength:4}];
  for (const method of ['loadModel','streamBytes']) {
    const source=buildGuestAssetRuntimeScript({manifest,tokenExpr:'"t"',methods:[method],inlineOnly:true});
    assert.doesNotMatch(source,/__rememberModelBytes|__cachedEncodedEntries|__idleBytes|__idleTurns|__onAssetVisibility/);
    if (method==='loadModel') assert.match(source,/__loadModelVariant/);
    else assert.doesNotMatch(source,/__trackPriority|__takeStreamCredit/);
  }
  const {api,app,requests,messages}=makeGuest();
  const pending=api.loadModel(app,'model.glb');
  await flush();
  requests[0].complete(null,{});
  const asset=await pending;
  assert.equal(await api.loadModel(app,'model.glb'),asset);
  asset.unload();
  assert.equal(api.getStats().encodedCachedBytes,0);
  assert.equal(messages.length,0);
  api.dispose();
});

test('Disjoint batch reads hand off the exact broker buffers in caller order',async()=>{
  const {api,deliver,messages}=makeGuest('DXT1',undefined,false,true,{modelBytes:4096});
  const pending=api.readRanges('model.glb',[{offset:2048,length:512},{offset:0,length:512}]);
  await flush();
  const low=deliver(0);await flush();
  const high=deliver(1);
  const [a,b]=await pending;
  assert.equal(a.buffer,high);
  assert.equal(b.buffer,low);
  assert.equal(messages.length,2);
  const merged=api.readRanges('model.glb',[{offset:0,length:3},{offset:1,length:3}]);
  await flush();deliver(2);
  const [c,d]=await merged;
  assert.notEqual(c.buffer,d.buffer);
  assert.equal(c.buffer.byteLength,3);
  assert.equal(d.buffer.byteLength,3);
  api.dispose();
});

test('Object URL callers share one buffer and keep cancellation and revisions independent',async t=>{
  const {api,deliver,messages}=makeGuest('DXT1',undefined,false,true);
  const path='model.glb';
  const copies=t.mock.method(Uint8Array,'from');
  const controls=Array.from({length:6},()=>new AbortController());
  const urls=controls.map(c=>api.getObjectUrl(path,{revision:'a',signal:c.signal}));
  controls[0].abort();
  await assert.rejects(urls.shift(),/aborted/);
  assert.equal(messages.length,1);
  const buffer=deliver(0);
  const results=await Promise.all(urls);
  const first=results[0];
  assert.equal(new Set(results).size,1);
  assert.ok(!copies.mock.calls.some(({arguments:[arg]})=>ArrayBuffer.isView(arg) && arg.buffer===buffer));
  const pending=api.getObjectUrl(path,{revision:'b'});
  deliver(1);
  const second=await pending;
  assert.notEqual(first,second);
  assert.equal(first,await api.getObjectUrl(path,{revision:'a'}));
  assert.equal(api.getStats().cachedUrlCount,2);
  assert.equal(api.getStats().cachedUrlBytes,8);
  api.release(path);
  assert.equal(api.getStats().cachedUrlCount,0);
  const cancel=new AbortController();
  const group=[0,1].map(()=>api.getObjectUrl(path,{signal:cancel.signal}));
  cancel.abort();
  await Promise.all(group.map(p=>assert.rejects(p,/aborted/)));
  assert.equal(messages[3].type,'STUDYVERSE_ASSET_CANCEL');
  assert.equal(messages[2].requestId,messages[3].requestId);
  const retry=api.getObjectUrl(path);
  deliver(4);
  assert.notEqual(await retry,first);
  api.dispose();
});

test('Cancelling the last cached URL request skips Blob creation and allows immediate retry',async t=>{
  const {api,deliver,messages}=makeGuest('DXT1',undefined,false,true);
  const path='model.glb';
  const bytes=api.readBytes(path);
  deliver(0);
  await bytes;
  const create=t.mock.method(URL,'createObjectURL');
  const cancel=new AbortController();
  const request=api.getObjectUrl(path,{signal:cancel.signal});
  cancel.abort();
  await assert.rejects(request,/aborted/);
  assert.equal(create.mock.callCount(),0);
  assert.equal(api.getStats().cachedUrlCount,0);
  assert.equal(api.getStats().encodedCachedBytes,4);
  const next=new AbortController();
  const cancelled=api.getObjectUrl(path,{signal:next.signal});
  next.abort();
  const retry=api.getObjectUrl(path);
  await assert.rejects(cancelled,/aborted/);
  assert.ok(await retry);
  assert.equal(create.mock.callCount(),1);
  assert.equal(messages.length,1);
  api.dispose();
});

test('Soft and pressure trims visit only eligible cache entries in recency order',async()=>{
  const {api,files,scans,reads,script}=meteredByteCache(256*1024);
  const read=(i:number)=>api.readBytes(files[i].path);
  for(let i=0;i<230;i++) await read(i);
  await read(0);
  api.pin(files[1].path);
  const lease=api.acquireLease(files[2].path);
  await read(230);
  assert.equal(api.getStats().cachedResourceCount,192);
  assert.equal(api.getStats().trimmedCacheBytes,39*1024);
  for(const i of [0,1,2,42,230]) await read(i);
  assert.equal(reads.length,231);
  await read(41);
  assert.equal(reads.length,232);
  api.setMemoryPressure(true);
  assert.equal(api.getStats().cachedResourceCount,128);
  lease.release();
  api.unpin(files[1].path);
  assert.equal(api.getStats().pinnedBytes,0);
  assert.equal(scans(),0);
  assert.doesNotMatch(script.slice(script.indexOf('function __trimCache'),script.indexOf('function __setMemoryPressure')),/\.sort\(/);
  api.dispose();
});

test('Full reads remain transient when leases already fill the cache',async t=>{
  for (const urls of [false,true]) {
    const methods=['readBytes','acquireLease','getStats',...(urls ? ['getObjectUrl','release'] : [])];
    const {api,files,reads,scans}=meteredByteCache(2048,methods);
    t.after(()=>api.dispose());
    const [a,b,c]=files.map(file=>file.path);
    const leases=[api.acquireLease(a),api.acquireLease(b)];
    const load=urls ? api.getObjectUrl : api.readBytes;
    const first=await load(a);
    await load(b);
    (await api.readBytes(c)).fill(7);
    assert.equal((await api.readBytes(c))[0],0);
    assert.equal(reads.length,4);
    assert.equal(api.getStats().encodedCachedBytes,2048);
    assert.equal(api.getStats().pinnedBytes,2048);
    assert.deepEqual(await load(a),first);
    if (!urls) {
      await api.readBytes(a,{revision:'new'});
      const before=reads.length;
      await api.readBytes(a,{revision:'new'});
      assert.equal(reads.length,before,'a held revision can replace itself');
    }
    leases[1].release();
    if (urls) {
      // A raw read must not revoke an idle URL to retain an optional copy.
      await api.readBytes(c);
      assert.equal(api.getStats().cachedUrlCount,2);
      api.release(b);
    }
    await api.readBytes(c);
    const before=reads.length;
    await api.readBytes(c);
    assert.equal(reads.length,before,'cache admission resumes when space is available');
    assert.equal(scans(),0);
  }
});

test('URL budget rejects oversized first reads before fetching or creating a Blob',async t=>{
  const create=t.mock.method(URL,'createObjectURL');
  const {api,files,reads}=meteredByteCache(1023);
  t.after(()=>api.dispose());
  await assert.rejects(api.getObjectUrl(files[0].path),/budget/);
  assert.deepEqual(reads,[]);
  const path='tile.png';
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"t"',inlineOnly:true,methods:['getObjectUrl'],
    manifest:[{path,mimeType:'image/png',byteLength:2}]});
  const inline=new Function('window',script+`
    __installInlineAssets([{path:'tile.png',mediaType:'image/png',dataBase64:'AQI='}]);
    return window.StudyVerseAssets;`)({__STUDYVERSE_POLICY__:{encodedCacheBudgetBytes:1}});
  t.after(()=>inline.dispose());
  const decode=t.mock.method(Uint8Array,'fromBase64');
  await assert.rejects(inline.getObjectUrl(path),/budget/);
  assert.equal(decode.mock.callCount(),0);
  assert.equal(create.mock.callCount(),0);
  assert.equal(inline.getStats().cachedUrlCount,0);
});

test('URL budget accounts for active leases and concurrent revisions before committing',async t=>{
  const {api,files,scans}=meteredByteCache(2*1024);
  t.after(()=>api.dispose());
  const create=t.mock.method(URL,'createObjectURL');
  const first=files[0].path,second=files[1].path;
  const anchor=await api.getObjectUrl(first);
  const lease=api.acquireLease(first);
  const results=await Promise.allSettled(['a','b'].map(revision=>api.getObjectUrl(second,{revision})));
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  assert.equal(create.mock.callCount(),2);
  assert.equal(await api.getObjectUrl(first),anchor);
  assert.equal(api.getStats().cachedUrlBytes,2*1024);
  assert.equal(api.getStats().pinnedBytes,1024);
  lease.release();
  assert.ok(await api.getObjectUrl(second,{revision:'b'}));
  await assert.rejects(api.getObjectUrl(second,{revision:'c'}),/budget/);
  assert.equal(api.getStats().cachedUrlBytes,2*1024);
  assert.equal(scans(),0);
});

test('URL budget reclaims private copies before existing URLs and keeps protected bytes',async t=>{
  // Two entries stay below the soft trim threshold. A third needs room.
  const {api,files}=meteredByteCache(2560);
  t.after(()=>api.dispose());
  const path=files[0].path,other=files[1].path;
  await api.readBytes(path);
  const anchor=await api.getObjectUrl(other);
  const lease=api.acquireLease(other);
  api.pin(path);
  assert.equal(api.getStats().pinnedBytes,2048);
  await assert.rejects(api.getObjectUrl(path),/budget/);
  assert.equal(await api.getObjectUrl(other),anchor);
  api.unpin(path);
  assert.ok(await api.getObjectUrl(path));
  assert.equal(api.getStats().encodedCachedBytes,2*1024);
  assert.equal(api.getStats().cachedUrlCount,2);
  lease.release();
});

test('Hard budget eviction respects URL hits and leases without scanning cache maps',async()=>{
  const {api,files,reads,scans}=meteredByteCache(3*1024);
  const url=(i:number)=>api.getObjectUrl(files[i].path);
  const first=await url(0);
  await url(1);
  await url(2);
  assert.equal(await url(0),first);
  const lease=api.acquireLease(files[1].path);
  await url(3);
  assert.equal(api.getStats().cachedUrlCount,3);
  assert.equal(await url(0),first);
  assert.equal(reads.length,4);
  await url(2);
  assert.equal(reads.length,5,'the evicted URL must be loaded again');
  lease.release();
  assert.equal(scans(),0);
  api.dispose();
});

test('An in-flight URL holds its bytes during pressure and releases the duplicate copy when ready',async()=>{
  const {api,deliver}=makeGuest('DXT1',undefined,false,true,{cacheBudget:10});
  for(const [index,path] of ['model.glb','tile.png','clip.wav'].entries()){
    const bytes=api.readBytes(path);
    deliver(index);
    await bytes;
  }
  const pending=api.getObjectUrl('model.glb');
  api.setMemoryPressure(true);
  assert.equal(api.getStats().encodedCachedBytes,5);
  const url=await pending;
  assert.equal(api.getStats().encodedCachedBytes,4);
  assert.equal(api.getStats().cachedUrlCount,1);
  assert.equal(await api.getObjectUrl('model.glb'),url);
  api.dispose();
});

test('Cache totals count both resident copies, protect each path once and follow eviction and disposal',async()=>{
  const {api,deliver}=makeGuest('DXT1',undefined,false,true,{cacheBudget:10});
  const path='model.glb';
  const totals=()=>{
    const s=api.getStats();
    return [s.encodedCachedBytes,s.cachedUrlBytes,s.pinnedBytes,s.cachedResourceCount];
  };
  const one=api.acquireLease(path),two=api.acquireLease(path);
  const read=api.readBytes(path);
  deliver(0);
  await read;
  assert.deepEqual(totals(),[4,0,4,1]);
  api.pin(path);
  api.pin(path);
  const url=await api.getObjectUrl(path);
  assert.equal(await api.getObjectUrl(path),url);
  assert.deepEqual(totals(),[8,4,4,2]);
  assert.equal(api.releaseLease(path),true);
  assert.equal(one.release(),false);
  api.setMemoryPressure(true);
  api.unpin(path);
  assert.equal(api.release(path),false);
  assert.deepEqual(totals(),[8,4,4,2]);
  two.release();
  assert.deepEqual(totals(),[4,4,0,1]);
  assert.equal(api.getStats().trimmedCacheBytes,4);
  api.pin(path);
  assert.deepEqual(totals(),[4,4,4,1]);
  api.unpin(path);
  api.release(path);
  assert.deepEqual(totals(),[0,0,0,0]);
  const next=api.getObjectUrl('clip.wav');
  deliver(1);
  await next;
  api.pin('clip.wav');
  assert.deepEqual(totals(),[1,1,1,1]);
  api.dispose();
  assert.deepEqual(totals(),[0,0,0,0]);
});

test('Hard eviction reclaims unprotected URLs without dropping pinned URLs',async()=>{
  const {api,deliver}=makeGuest('DXT1',undefined,false,true,{cacheBudget:6});
  const paths=['model.glb','clip.wav','tile.png'];
  for (const [index,path] of paths.entries()) {
    const url=api.getObjectUrl(path);
    deliver(index);
    await url;
    if (index===0) api.pin(path);
  }
  const stats=api.getStats();
  assert.deepEqual([stats.cachedUrlCount,stats.cachedUrlBytes,stats.encodedCachedBytes,stats.pinnedBytes],[2,6,6,4]);
  const retry=api.getObjectUrl('clip.wav');
  deliver(3);
  await retry;
  assert.equal(api.getStats().cachedUrlBytes,5);
  api.dispose();
});

test('Registry shares decoded assets, isolates cancellation and permits retry after errors', async () => {
  const {api, app, requests} = makeGuest();
  const abort = new AbortController();
  const first = api.loadModel(app,'model.glb',{signal:abort.signal});
  const second = api.loadModel(app,'model.glb');
  abort.abort();
  await assert.rejects(first,/aborted/);
  await flush();
  assert.equal(requests.length,1);
  assert.equal(requests[0].type,'container');
  requests[0].complete(null,{});
  const model = await second;
  assert.equal(model.file.contents,null);
  assert.equal(await api.loadModel(app,'model.glb'),model);
  assert.equal(requests.length,1);
  await assert.rejects(api.loadSound(app,'model.glb'),/audio/);
  const broken = api.loadSound(app,'clip.wav');
  await flush();
  requests[1].complete('bad bytes');
  await assert.rejects(broken,/loading stopped/);
  const retry = api.loadSound(app,'clip.wav');
  await flush();
  assert.equal(requests[2].type,'audio');
  requests[2].complete(null,{});
  assert.ok((await retry).loaded);
  assert.equal(app.assets.list().length,2);
  api.dispose();
});

test('App destruction and sandbox shutdown both cancel private DDS reads exactly once',async()=>{
  for(const shutdown of [false,true]){
    const {api,app,messages}=makeGuest('DXT1',undefined,false,true);
    const pending=api.loadTexture(app,'tiles.dds',{shared:false});
    await flush();
    assert.equal(messages.length,1);
    if (shutdown) api.dispose();
    app.fire('destroy');
    await assert.rejects(pending,/aborted|disposed|stopped/);
    api.dispose();
    assert.deepEqual(messages.map(m=>m.type),['STUDYVERSE_ASSET_REQUEST','STUDYVERSE_ASSET_CANCEL']);
  }
});

test('Application destruction rejects pending PlayCanvas assets and removes failed entries', async () => {
  const {api, app} = makeGuest();
  const pending = api.loadModel(app,'model.glb');
  await flush();
  app.fire('destroy');
  await assert.rejects(pending,/stopped/);
  assert.equal(app.assets.list().length,0);
  await assert.rejects(api.loadModel(app,'model.glb'),/active PlayCanvas/);
  api.dispose();
});

test('PlayCanvas DDS uses shared mip views, caps resolution and releases temporary textures', async () => {
  const {api, app} = makeGuest();
  let preview: {destroyed:number} | undefined;
  const full = await api.loadTexture(app,'tiles.dds',{onPreview: (p: {texture:{destroyed:number}}) => {preview=p.texture;}});
  assert.equal(preview?.destroyed,1);
  const levels = full.texture.options.levels as Uint8Array[];
  assert.deepEqual(levels.map(l=>l.byteLength),[32,8,8,8]);
  assert.equal(levels[0].buffer,levels[3].buffer);
  assert.equal(full.gpuBytes,56);
  const small = await api.loadTexture(app,'tiles.dds',{maxSize:4});
  assert.equal(small.width,4);
  assert.equal(small.gpuBytes,24);
  small.dispose();
  app.graphicsDevice.extCompressedTextureS3TC=false;
  await assert.rejects(api.loadTexture(app,'tiles.dds'),/fallback/);
  app.fire('destroy');
  api.dispose();
  assert.equal(full.texture.destroyed,1);
  assert.equal(small.texture.destroyed,1);
});

test('Single-level DDS isolates inline, whole-file and pinned sources and never produces a lower preview',async()=>{
  for (const source of ['inline','whole','pinned']) {
    const {api,app,messages,deliver,nativeDds}=makeGuest('DXT1',undefined,false,source!=='inline',{ranges:false});
    const path='tiles.dds';
    if (source==='pinned') {
      api.pin(path);
      const pending=api.readBytes(path);
      deliver(0);await pending;
    }
    let previews=0;
    const pending=api.loadTexture(app,path,{mipmaps:false,onPreview(){previews++;}});
    if (source==='whole') deliver(0);
    const first=await pending;
    assert.equal(previews,0);
    assert.equal(first.gpuBytes,32);
    assert.equal(first.texture.options.mipmaps,false);
    assert.equal(first.texture.options.numLevels,1);
    const level=first.texture.options.levels[0];
    assert.equal(level.buffer.byteLength,32);
    level.fill(1);
    const next=api.loadTexture(app,path,{mipmaps:false,shared:false});
    if (source==='whole') {await flush();deliver(1);}
    const privateTexture=await next;
    assert.deepEqual(privateTexture.texture.options.levels[0],new Uint8Array(32));
    assert.equal(nativeDds.length,0);
    assert.equal(messages.length,source==='inline'?0:source==='whole'?2:1);
    first.dispose();privateTexture.dispose();api.dispose();
  }
});

test('The native DDS handler opens complete DXT1 and DXT5 once per variant and DXT3 uses mip views', async () => {
  for (const fourCC of ['DXT1','DXT3','DXT5']) {
    const {api,app,nativeDds,parsers}=makeGuest(fourCC);
    const [a,b]=await Promise.all([api.loadTexture(app,'tiles.dds'),api.loadTexture(app,'tiles.dds')]);
    assert.equal(a.texture,b.texture);
    assert.equal(nativeDds.length,fourCC==='DXT3'?0:1);
    assert.equal(parsers.size,0);
    for (const asset of nativeDds) assert.equal((asset.file as {contents:unknown}).contents,null);
    assert.equal(a.gpuBytes,fourCC==='DXT1'?56:112);
    const privateCopy=await api.loadTexture(app,'tiles.dds',{shared:false});
    assert.notEqual(privateCopy.texture,a.texture);
    privateCopy.dispose();
    a.dispose();
    assert.equal(b.texture.destroyed,0);
    b.dispose();
    assert.equal(b.texture.destroyed,1);
    assert.equal(app.assets.list().length,0);
    api.dispose();
  }
});

test('Default revisions reuse one native texture and DDS layout across concurrent and warm loads',async()=>{
  for (const path of ['tile.png','tiles.dds']) {
    let decodes=0;
    const {api,app,levelSizes}=makeGuest('DXT1',async()=>{
      decodes++;
      return {width:2,height:2,close(){}};
    });
    const [first,empty,absent]=await Promise.all([api.loadTexture(app,path),
      api.loadTexture(app,path,Object.freeze({revision:''})),api.loadTexture(app,path,{revision:null})]);
    const sizes=levelSizes();
    const warm=await api.loadTexture(app,path,{revision:''});
    assert.equal(levelSizes(),sizes);
    assert.equal(decodes,path==='tile.png'?1:0);
    assert.equal(app.assets.list().length,1);
    for (const handle of [first,empty,absent]) {
      assert.equal(handle.texture,warm.texture);
      handle.dispose();
    }
    const separate=await api.loadTexture(app,path,{revision:'r2'});
    assert.notEqual(separate.texture,warm.texture);
    assert.equal(app.assets.list().length,2);
    warm.dispose();separate.dispose();
    assert.equal(app.assets.list().length,0);
    api.dispose();
  }
});

test('DDS caps resolve before sharing, and a rejected level cannot poison another request',async()=>{
  const {api,app}=makeGuest('DXT1',undefined,true);
  const stop=new AbortController();
  const tooSmall=api.loadTexture(app,'tiles.dds',{maxSize:4});
  const fit=api.loadTexture(app,'tiles.dds',{maxSize:8});
  const cancelled=api.loadTexture(app,'tiles.dds',{maxSize:12,signal:stop.signal});
  stop.abort();
  await Promise.all([assert.rejects(tooSmall,/No texture level/),assert.rejects(cancelled,/aborted/)]);
  const full=await fit;
  const same=await api.loadTexture(app,'tiles.dds',{original:true});
  const inferred=await api.loadTexture(app,'tiles.dds');
  assert.equal(full.texture,same.texture);
  assert.equal(full.texture,inferred.texture);
  await assert.rejects(api.loadTexture(app,'tiles.dds',{maxSize:4}),/No texture level/);
  assert.equal(app.assets.list().length,1);
  const changed=await api.loadTexture(app,'tiles.dds',{revision:'new'});
  assert.notEqual(changed.texture,full.texture);
  changed.dispose();
  full.dispose();same.dispose();
  assert.equal(inferred.texture.destroyed,0);
  inferred.dispose();
  assert.equal(full.texture.destroyed,1);
  assert.equal(app.assets.list().length,0);
  api.dispose();
});

test('DDS keeps distinct mip chains and private previews isolated on a warm registry',async()=>{
  const {api,app}=makeGuest();
  const full=await api.loadTexture(app,'tiles.dds');
  const small=await api.loadTexture(app,'tiles.dds',{maxSize:7});
  const alias=await api.loadTexture(app,'tiles.dds',{maxSize:4});
  let previews=0;
  const copy=await api.loadTexture(app,'tiles.dds',{onPreview(){previews++;}});
  assert.equal(previews,1);
  assert.notEqual(copy.texture,full.texture);
  assert.notEqual(small.texture,full.texture);
  assert.equal(small.texture,alias.texture);
  assert.equal(app.assets.list().length,3);
  for(const h of [copy,full,small,alias]) h.dispose();
  assert.equal(app.assets.list().length,0);
  api.dispose();
});

test('One asset destroy hook covers 512 LOD groups, textures and pending loads per app',async t=>{
  const {api,app,createApp,register,requests,parsers}=makeGuest();
  const second=createApp();
  const once=t.mock.method(second,'once');
  register(second);
  register(second);
  const levels=Array.from({length:512},()=>{
    const near=new MeshInstance(),far=new Entity();
    const lod=api.createLod([{distance:0,mesh:near},{distance:8,entity:far}],{app:second});
    lod.update(0);
    return {near,far,lod};
  });
  levels[0].lod.dispose();
  assert.equal(levels[0].near.visible,false);
  levels[0].near.visible=true;
  const texture=await api.loadTexture(second,'tiles.dds');
  const model=api.loadModel(second,'model.glb'),sound=api.loadSound(second,'clip.wav');
  const survivor=api.loadSound(app,'clip.wav');
  await flush();
  assert.equal(once.mock.calls.filter(c=>c.arguments[0]==='destroy').length,1);
  assert.equal(requests.length,3);
  second.fire('destroy');
  await Promise.all([assert.rejects(model,/stopped/),assert.rejects(sound,/stopped/)]);
  assert.equal(second.assets.list().length,0);
  assert.equal(levels[0].near.visible,true);
  assert.ok(levels.slice(1).every(({near,far})=>!near.visible && far.enabled));
  assert.equal(texture.texture.destroyed,1);
  assert.equal(parsers.size,0);
  requests[2].complete(null,{});
  assert.equal((await survivor).loaded,true);
  assert.equal(app.hasEvent('destroy'),true);
  api.dispose();
  assert.equal(app.hasEvent('destroy'),false);
  texture.dispose();
  assert.equal(texture.texture.destroyed,1);
});

test('Streamed LOD reuses the selected result across frames, cancellation, retry and replacement',async()=>{
  const {api}=makeGuest();
  const loaded:string[]=[],shown:string[]=[],unloaded:string[]=[];
  let fail=false;
  const group=api.createStreamedLod([{distance:0,path:'model.glb'},{distance:10,path:'tile.png'}],{
    async load(path:string){
      loaded.push(path);
      if (fail) throw Error('failed');
      return {path};
    },
    show(value:{path:string}){shown.push(value.path);},
    unload(value:{path:string}){unloaded.push(value.path);}
  });
  const first=group.update(1,'high');
  assert.equal(group.update(1,'high'),first);
  assert.equal((await first).path,'model.glb');
  for (let i=0;i<600;i++) assert.equal(group.update(1+i%8,'high'),first);
  const cancelled=group.update(20,'high');
  assert.equal(group.update(1,'high'),first);
  await cancelled;
  fail=true;
  await assert.rejects(group.update(20,'high'),/failed/);
  assert.equal(group.update(1,'high'),first);
  fail=false;
  const next=group.update(20,'high');
  assert.notEqual(first,next);
  assert.equal((await next).path,'tile.png');
  assert.equal(group.update(10,'high'),next);
  assert.deepEqual(loaded,['model.glb','tile.png','tile.png']);
  assert.deepEqual(shown,['model.glb','tile.png']);
  assert.deepEqual(unloaded,['model.glb']);
  group.dispose();
  group.dispose();
  assert.deepEqual(unloaded,shown);
  await assert.rejects(group.update(0),/Invalid LOD/);
});

test('Disposal inside show releases the previous and incoming LOD exactly once',async()=>{
  const {api}=makeGuest();
  const freed:string[]=[],shown:string[]=[];
  const group=api.createStreamedLod([{distance:0,path:'model.glb'},{distance:10,path:'tile.png'}],{
    load:(path:string)=>path,
    show(path:string){shown.push(path);if(path==='tile.png') group.dispose();},
    unload(path:string){freed.push(path);}
  });
  await group.update(0);
  await group.update(20);
  group.dispose();api.dispose();
  assert.deepEqual(shown,['model.glb','tile.png']);
  assert.deepEqual(freed,shown);
});

test('An outgoing LOD cleanup error does not poison the visible replacement',async()=>{
  const {api}=makeGuest();
  const group=api.createStreamedLod([{distance:0,path:'model.glb'},{distance:10,path:'tile.png'}],{
    load:(path:string)=>path,show(){},
    unload(path:string){if (path==='model.glb') throw Error('cleanup');}
  });
  await group.update(1);
  await assert.rejects(group.update(20),/cleanup/);
  const current=group.update(20);
  assert.equal(await current,'tile.png');
  assert.equal(group.update(20),current);
  group.dispose();
});

test('Resident PlayCanvas LOD switches in place, resists threshold jitter and restores visibility',()=>{
  const {api,app}=makeGuest();
  const near=new MeshInstance(), far=new Entity();
  const group=api.createLod([{distance:0,mesh:near},{distance:10,entity:far}],{app});
  assert.equal(group.update(0,'high'),near);
  assert.ok(near.visible && !far.enabled);
  assert.equal(group.update(10.4,'high'),near);
  assert.equal(group.update(11,'high'),far);
  assert.ok(!near.visible && far.enabled);
  assert.equal(group.update(9.8,'high'),far);
  assert.equal(group.update(9,'high'),near);
  assert.equal(group.update(8,'low'),far);
  group.update(0);
  app.fire('destroy');
  assert.ok(!near.visible && far.enabled);
  group.dispose();
});

// Mirror the engine's image request, global metadata and registry stages.
// The null-device tests exercise the real container and texture handlers.
async function embedded(app:ReturnType<typeof makeGuest>['app'], model:Asset, contents:ArrayBuffer, png=true) {
  const options=model.options as any;
  const image={bufferView:0,mimeType:png?'image/png':'image/jpeg',name:'surface'};
  const texture={source:0};
  const result=new Promise<Asset>((resolve,reject)=>{
    options.image.processAsync(image,(error:unknown,source:Asset)=>error ? reject(error) : resolve(source));
  });
  options.texture.processAsync(texture,[image],(_error:unknown,index:number)=>assert.equal(index,0));
  (model.file as {contents:ArrayBuffer}).contents=contents;
  let released=false;
  options.buffer.processAsync({},()=>{released=true;});
  options.global.preprocess({images:[image],textures:[texture],materials:[{emissiveTexture:{index:0}}],
    buffers:[{byteLength:contents.byteLength}],bufferViews:[{byteLength:contents.byteLength}]});
  const asset=await result;
  options.texture.postprocess(texture,asset);
  assert.ok(released);
  assert.equal(image.name,'surface');
  assert.match(asset.name,/^surface-\d+$/);
  assert.equal(app.assets.get(asset.id),asset);
  assert.equal((asset.file as {contents:unknown}).contents,null);
  return asset;
}
function pngHeader(width:number,height=width){
  const bytes=new ArrayBuffer(24);
  const header=new DataView(bytes);
  header.setUint32(16,width);
  header.setUint32(20,height);
  return bytes;
}

test('Embedded PNG and JPEG resize at decode, with a measured fallback for unknown dimensions',async()=>{
  for (const kind of ['png','jpeg','unknown','exif']) {
    const png=kind==='png';
    let closed=0, decodes=0;
    const {api,app,requests,parsers}=makeGuest('DXT1',async (_input,options)=>{
      decodes++;
      assert.equal(options?.colorSpaceConversion,'none');
      return {width:options?.resizeWidth ?? 2048,height:options?.resizeHeight ?? 1024,close(){closed++;}};
    });
    api.setTextureQuality('performance');
    const pending=api.loadModel(app,'model.glb');
    await flush();
    const model=app.assets.list()[0];
    const bytes=png ? pngHeader(2048,1024) : new ArrayBuffer(40);
    if (!png && kind!=='unknown') {
      const exif=kind==='exif'?[255,225,0,8,69,120,105,102,0,0]:[];
      new Uint8Array(bytes).set([255,216,...exif,255,224,0,4,1,2,255,194,0,11,8,4,0,8,0,1,1,17,0]);
    }
    const asset=await embedded(app,model,bytes,png);
    const native=asset.resource as any;
    assert.deepEqual([native.image.width,native.image.height],[1024,512]);
    assert.ok(native.options.srgb);
    assert.equal(decodes,png || kind==='jpeg'?1:2);
    requests[0].complete(null,{});
    await pending;
    assert.equal(parsers.size,0);
    assert.equal(api.getStats().optimizedTextures,1);
    asset.unload();
    assert.equal(closed,decodes);
    api.dispose();
    assert.equal(parsers.size,0);
  }
});

test('GLB texture caps share matching results, raw reads and rigid meshes but isolate different sizes',async()=>{
  for (const caps of [[64,512],[512,64]]) {
    const {api,app,deliver,requests,messages}=makeGuest('DXT1',async (_input,opts)=>({
      width:opts?.resizeWidth??512,height:opts?.resizeHeight??512,close(){}
    }),false,true);
    const load=(maxSize:number)=>api.loadModel(app,'model.glb',{maxSize});
    const promised=caps.map(load);
    deliver(0);
    class Render {
      meshes=[{vertexBuffer:{},id:77}];
      destroy(){this.meshes=[];}
    }
    for(let i=0;i<2;i++){
      await flush();
      const asset=app.assets.list().filter(a=>a.type==='container')[i];
      const options=asset.options as any;
      const texture=await embedded(app,asset,pngHeader(512));
      assert.equal((texture.resource as any).image.width,[512,64][i]);
      assert.equal(Boolean(options.skipMeshes),i===1);
      const gltf={meshes:[{primitives:[{}]}]};
      const data={gltf,materials:[],meshDefaultMaterials:{},meshVariants:{},renders:i?[]:[new Render()]};
      options.global.postprocess?.(gltf,data);
      requests[i].complete(null,{data,destroy(){data.renders[0].destroy();texture.unload();app.assets.remove(texture);}});
    }
    const [a,b]=await Promise.all(promised);
    assert.equal(messages.length,1);
    assert.notEqual(a,b);
    assert.equal(await load(4096),caps[0]===512?a:b);
    assert.equal(await load(64),caps[0]===64?a:b);
    const mesh=a.resource.data.renders[0].meshes[0];
    a.unload();
    assert.equal(b.resource.data.renders[0].meshes[0],mesh);
    b.unload();api.dispose();
  }
});

test('Container failure releases the embedded image and permits a fresh native load',async()=>{
  let closed=0;
  const {api,app,requests,parsers}=makeGuest('DXT1',async()=>({width:64,height:64,close(){closed++;}}));
  const pending=api.loadModel(app,'model.glb');
  await flush();
  assert.equal(parsers.size,0);
  const texture=await embedded(app,app.assets.list()[0],pngHeader(64));
  requests[0].complete('bad container');
  await assert.rejects(pending,/loading stopped/);
  assert.equal(closed,1);
  assert.equal(app.assets.list().length,0);
  assert.equal(texture.loaded,false);
  const retry=api.loadModel(app,'model.glb',{original:true});
  await flush();
  requests[1].complete(null,{});
  assert.ok((await retry).loaded);
  assert.equal(parsers.size,0);
  api.dispose();
  assert.equal(parsers.size,0);
});

test('Simultaneous GLBs and raster textures use independent resize limits without extra parsers',async()=>{
  const {api,app,requests,parsers}=makeGuest('DXT1',async (_input,options)=>({
    width:options?.resizeWidth ?? 2048,height:options?.resizeHeight ?? 1024,close(){},
  }));
  const sizes=[512,1024];
  const models=sizes.map((maxSize,i)=>api.loadModel(app,'model.glb',{revision:String(i),maxSize}));
  await flush();
  assert.equal(parsers.size,0);
  const images=app.assets.list().map(model=>embedded(app,model,pngHeader(2048,1024)));
  assert.equal(images.length,2);
  const tile=await api.loadTexture(app,'tile.png');
  assert.equal(parsers.size,0);
  for (const i of [1,0]) {
    const asset=await images[i];
    assert.equal((asset.resource as any).image.width,sizes[i]);
    requests[i].complete(null,{});
    await models[i];
    asset.unload();
  }
  tile.dispose();
  app.fire('destroy');
  assert.equal(parsers.size,0);
  api.dispose();
});

test('Four small texture reads overlap but only one bitmap decodes at a time',async()=>{
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  let started=0,active=0,peak=0;
  const {api,app,messages,deliver}=makeGuest('DXT1',async()=>{
    started++;
    peak=Math.max(peak,++active);
    await gate;
    active--;
    return {width:8,height:8,close(){}};
  },false,true);
  const loads=Array.from({length:6},(_,i)=>api.loadTexture(app,'tile.png',{revision:String(i)}));
  await flush();
  assert.equal(messages.length,4);
  for (let i=0;i<4;i++) deliver(i);
  await flush();
  assert.equal(started,1);
  assert.equal(messages.length,4,'encoded bytes stay reserved through decode');
  release();
  await flush();
  assert.equal(messages.length,6);
  deliver(4);deliver(5);
  for (const handle of await Promise.all(loads)) handle.dispose();
  assert.equal(peak,1);
  assert.equal(started,6);
  assert.equal(app.assets.list().length,0);
  api.dispose();
});

test('Foreground requests promote a queued texture and share its original work under pressure',async()=>{
  const {api,app,deliver,messages}=makeGuest('DXT1',async()=>({width:8,height:8,close(){}}),false,true);
  api.setMemoryPressure(true);
  const order:string[]=[];
  const load=(revision:string,priority='background')=>
    api.loadTexture(app,'tile.png',{revision,priority}).then((h:any)=>{order.push(revision);return h;});
  const pending=[load('gate'),load('optional'),load('current'),load('current','required'),load('later','required')];
  for (let i=0;i<4;i++) {
    await flush();
    assert.equal(messages.length,i+1);
    deliver(i);
  }
  const handles=await Promise.all(pending);
  assert.deepEqual(order,['gate','current','current','later','optional']);
  assert.equal(handles[2].texture,handles[3].texture);
  handles.forEach(h=>h.dispose());
  api.dispose();
});

test('Texture read limits honor memory, priority and cancellation without allocating oversized buffers',async()=>{
  const mib=1024*1024;
  for (const [workingSetBudgetBytes,tileBytes,pressure,background,limit] of [
    [64*mib,2,false,false,2],
    [256*mib,2,true,false,1],
    [256*mib,2,false,true,2],
    [96*mib,5*mib,false,false,2],
    [256*mib,20*mib,false,false,1],
  ] as const) {
    const {api,app,messages}=makeGuest('DXT1',async()=>{throw Error('Unexpected decode');},false,true,
      {workingSetBudgetBytes,tileBytes});
    api.setMemoryPressure(pressure);
    const stop=new AbortController();
    const loads=Promise.allSettled(Array.from({length:6},(_,i)=>api.loadTexture(app,'tile.png',{
      revision:String(i),signal:stop.signal,priority:background?'background':'required',
    })));
    await flush();
    assert.equal(messages.length,limit);
    stop.abort();
    assert.ok((await loads).every(x=>x.status==='rejected'));
    await flush();
    assert.equal(messages.filter(m=>m.type==='STUDYVERSE_ASSET_REQUEST').length,limit);
    assert.equal(messages.filter(m=>m.type==='STUDYVERSE_ASSET_CANCEL').length,limit);
    api.dispose();
  }
});

function startupAssets({mixed=false,workingSetBudgetBytes=0,byteLength=4096}={}) {
  const required=Array.from({length:9},(_,i)=>i+'.png');
  if (mixed) required[8]='mesh.glb';
  const script=buildGuestAssetRuntimeScript({
    tokenExpr:'"stage"',
    manifest:required.map(path=>({path,byteLength,
      mimeType:path.endsWith('.png')?'image/png':'model/gltf-binary'})),
  });
  const win={__STUDYVERSE_POLICY__:{workingSetBudgetBytes},addEventListener(){},removeEventListener(){}};
  return {required,api:new Function('window',script+'\nreturn window.StudyVerseAssets;')(win)};
}

test('Progressive startup admits four small images and keeps conservative mixed and large limits',async()=>{
  const mib=1024*1024;
  for (const [options,expected] of [
    [{},4],[{mixed:true},2],[{byteLength:5*mib},2],[{byteLength:16*mib},1],
    [{workingSetBudgetBytes:64*mib},1],
  ] as const) {
    const {api,required}=startupAssets(options);
    const seen=new Set<string>();
    let peak=0,active=0;
    const stage=await api.loadProgressive({required,async load(path:string,opts:{priority:string}){
      assert.equal(opts.priority,'required');
      seen.add(path);
      peak=Math.max(peak,++active);
      await flush();
      active--;
    }});
    assert.equal(peak,expected);
    assert.equal(seen.size,required.length);
    assert.equal((await stage.finished).loaded,required.length);
    api.dispose();
  }
});

test('Pressure drains extra startup slots and cancellation stops the entire required stage',async()=>{
  const {api,required}=startupAssets();
  const signals:AbortSignal[]=[];
  const stop=new AbortController();
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const pending=api.loadProgressive({required,signal:stop.signal,
    async load(_path:string,{signal}:{signal:AbortSignal}){
      signals.push(signal);
      if (signals.length<=4) return gate;
      return new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}));
    }});
  assert.equal(signals.length,4);
  api.setMemoryPressure(true);
  release();
  await flush();
  assert.equal(signals.length,5);
  stop.abort();
  await assert.rejects(pending,/stopped/);
  assert.ok(signals.every(s=>s.aborted));
  assert.equal(signals.length,5);
  api.dispose();
});

test('Inline assets share one catalogue and keep asynchronous byte reads and HTML URLs independent',async t=>{
  const {api,messages}=makeGuest();
  t.after(()=>api.dispose());
  assert.equal(api.getImageUrl,undefined);
  assert.equal(api.loadTextureBitmap,undefined);
  assert.equal(api.reportTextureSavings,undefined);
  assert.equal(api.getGlbBytes,undefined);
  assert.equal(api.list().length,4);
  assert.ok(api.has('tile.png'));
  assert.equal(api.getMediaType('tile.png'),'image/png');
  const bytes=await api.readBytes('model.glb');
  bytes.fill(0);
  assert.deepEqual([...await api.readBytes('model.glb')],[1,2,3,4]);
  const url=await api.getObjectUrl('tile.png');
  assert.equal(await api.getObjectUrl('tile.png'),url);
  api.release('tile.png');
  assert.notEqual(await api.getObjectUrl('tile.png'),url);
  assert.equal(messages.length,0);
});
