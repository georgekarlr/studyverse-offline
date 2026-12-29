import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Asset, AssetRegistry, EventHandler, PIXELFORMAT_DXT1, PIXELFORMAT_DXT3, PIXELFORMAT_DXT5, TextureUtils } from 'playcanvas';
import { buildGuestAssetRuntimeScript } from '../guestAssetRuntime';

class Entity {enabled=true;}
class MeshInstance {visible=false;}

function makeGuest(fourCC = 'DXT1', decode?: (input:unknown,options?:ImageBitmapOptions)=>Promise<unknown>, singleLevel=false, broker=false) {
  const dds = Buffer.alloc(128 + (singleLevel ? 32 : 56) * (fourCC==='DXT1' ? 1 : 2));
  for (const [at, value] of [[0,0x20534444],[4,124],[12,8],[16,8],[28,singleLevel ? 1 : 4],[76,32],[80,4],[84,0x31545844]]) {
    dds.writeUInt32LE(value, at);
  }
  dds.write(fourCC,84);
  const files = [
    {path:'model.glb', mediaType:'model/gltf-binary', dataBase64:'AQIDBA=='},
    {path:'clip.wav', mediaType:'audio/wav', dataBase64:'AA=='},
    {path:'tiles.dds', mediaType:'image/vnd-ms.dds', dataBase64:dds.toString('base64')},
  ];
  const script = buildGuestAssetRuntimeScript({
    tokenExpr: '"token"',
    manifest: files.map(f => ({path:f.path, mimeType:f.mediaType, byteLength:Buffer.byteLength(f.dataBase64,'base64')})),
  });
  assert.doesNotMatch(script, /decodeGlbModel|compressedTexImage2D|gl\.bindTexture/);
  const messages:Array<{type:string,path:string,requestId:string}>=[];
  const win = {addEventListener(){}, removeEventListener(){}, parent:{postMessage(message:typeof messages[number]){
    if (message.type==='STUDYVERSE_ASSET_REQUEST'||message.type==='STUDYVERSE_ASSET_CANCEL') messages.push(message);
  }}};
  const attach = new Function('window','files','createImageBitmap', script + `
    __installInlineLegacyAssets(files);
    return {api:window.StudyVerseAssets, register:__registerPlayCanvasApp, deliver:__onAssetBrokerMessage};
  `)(win, broker ? [] : files, decode);
  function deliver(index:number) {
    const request=messages[index];
    const file=files.find(item=>item.path===request.path)!;
    const buffer=Uint8Array.from(Buffer.from(file.dataBase64,'base64')).buffer;
    attach.deliver({source:win.parent,data:{...request,type:'STUDYVERSE_ASSET_RESPONSE',buffer,byteLength:buffer.byteLength}});
    return buffer;
  }

  const requests: Array<{type:string, complete:(error:string|null, resource?:object)=>void}> = [];
  const parsers = new Set<any>();
  const textures = {
    addParser(p:unknown){parsers.add(p);},
    removeParser(p:unknown){parsers.delete(p);},
    imgParser:{open:(_url:string,image:unknown,_device:unknown,options:unknown)=>({image,options})},
  };
  const loader = {
    getHandler(type:string) {return type==='texture' ? textures : undefined;},
    load(url:string, type:string, complete:(error:string|null, resource?:object)=>void,asset:Asset) {
      if (type==='texture') {
        const parser=[...parsers].find(p=>p.canParse({asset}));
        parser.load(url,(error:string|null,data:unknown)=>complete(error,error ? undefined : parser.open(url,data)),asset);
        return;
      }
      requests.push({type,complete});
    },
    patch() {}, clearCache() {},
  };
  const app = Object.assign(new EventHandler(), {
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
  attach.register(app, {Entity,MeshInstance,Asset,Texture,TextureUtils:utils,PIXELFORMAT_DXT1,PIXELFORMAT_DXT3,PIXELFORMAT_DXT5});
  return {api:attach.api, app, requests,parsers,deliver,messages,levelSizes:()=>levelSizes};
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

test('Concurrent DDS callers share the first header and buffer, and the last cancellation stops the broker',async()=>{
  const {api,app,messages,deliver,levelSizes}=makeGuest('DXT1',undefined,false,true);
  const cancel=new AbortController();
  const group=Array.from({length:3},()=>api.loadDds(app,'tiles.dds',{signal:cancel.signal}));
  cancel.abort();
  await Promise.all(group.map(p=>assert.rejects(p,/aborted/)));
  assert.deepEqual(messages.map(m=>m.type),['STUDYVERSE_ASSET_REQUEST','STUDYVERSE_ASSET_CANCEL']);
  const single=new AbortController();
  const cancelled=api.loadTexture(app,'tiles.dds',{signal:single.signal});
  const waiting=Promise.all(Array.from({length:16},()=>api.loadDds(app,'tiles.dds')));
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
  const full = await api.loadDds(app,'tiles.dds',{onPreview: (p: {texture:{destroyed:number}}) => {preview=p.texture;}});
  assert.equal(preview?.destroyed,1);
  const levels = full.texture.options.levels as Uint8Array[];
  assert.deepEqual(levels.map(l=>l.byteLength),[32,8,8,8]);
  assert.equal(levels[0].buffer,levels[3].buffer);
  assert.equal(full.gpuBytes,56);
  const small = await api.loadDds(app,'tiles.dds',{maxSize:4});
  assert.equal(small.width,4);
  assert.equal(small.gpuBytes,24);
  small.dispose();
  app.graphicsDevice.extCompressedTextureS3TC=false;
  await assert.rejects(api.loadDds(app,'tiles.dds'),/fallback/);
  app.fire('destroy');
  api.dispose();
  assert.equal(full.texture.destroyed,1);
  assert.equal(small.texture.destroyed,1);
});

test('The native DDS handler opens complete DXT1 and DXT5 once per variant and DXT3 uses mip views', async () => {
  for (const fourCC of ['DXT1','DXT3','DXT5']) {
    const {api,app}=makeGuest(fourCC);
    let opened=0;
    Object.assign(app,{loader:{getHandler(type:string){
      assert.equal(type,'texture');
      return {open(path:string,bytes:ArrayBuffer){
        opened++;
        assert.equal(path,'tiles.dds');
        assert.equal(Buffer.from(bytes).toString('ascii',84,88),fourCC);
        return {width:8,height:8,format:fourCC==='DXT1'?PIXELFORMAT_DXT1:PIXELFORMAT_DXT5,
          destroyed:0,destroy(){this.destroyed++;}};
      }};
    }}});
    const [a,b]=await Promise.all([api.loadTexture(app,'tiles.dds'),api.loadDds(app,'tiles.dds')]);
    assert.equal(a.texture,b.texture);
    assert.equal(opened,fourCC==='DXT3'?0:1);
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

test('DDS caps resolve before sharing, and a rejected level cannot poison another request',async()=>{
  const {api,app}=makeGuest('DXT1',undefined,true);
  const stop=new AbortController();
  const tooSmall=api.loadDds(app,'tiles.dds',{maxSize:4});
  const fit=api.loadTexture(app,'tiles.dds',{maxSize:8});
  const cancelled=api.loadDds(app,'tiles.dds',{maxSize:12,signal:stop.signal});
  stop.abort();
  await Promise.all([assert.rejects(tooSmall,/No texture level/),assert.rejects(cancelled,/aborted/)]);
  const full=await fit;
  const same=await api.loadDds(app,'tiles.dds',{original:true});
  const inferred=await api.loadDds(app,'tiles.dds');
  assert.equal(full.texture,same.texture);
  assert.equal(full.texture,inferred.texture);
  await assert.rejects(api.loadDds(app,'tiles.dds',{maxSize:4}),/No texture level/);
  assert.equal(app.assets.list().length,1);
  const changed=await api.loadDds(app,'tiles.dds',{revision:'new'});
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
  const full=await api.loadDds(app,'tiles.dds');
  const small=await api.loadDds(app,'tiles.dds',{maxSize:7});
  const alias=await api.loadTexture(app,'tiles.dds',{maxSize:4});
  let previews=0;
  const copy=await api.loadDds(app,'tiles.dds',{onPreview(){previews++;}});
  assert.equal(previews,1);
  assert.notEqual(copy.texture,full.texture);
  assert.notEqual(small.texture,full.texture);
  assert.equal(small.texture,alias.texture);
  assert.equal(app.assets.list().length,3);
  for(const h of [copy,full,small,alias]) h.dispose();
  assert.equal(app.assets.list().length,0);
  api.dispose();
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
  assert.equal(group.update(6,'low'),far);
  group.update(0);
  app.fire('destroy');
  assert.ok(!near.visible && far.enabled);
  group.dispose();
});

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
    const hooks=(model.options as any).image;
    const input={bufferView:0,mimeType:png?'image/png':'image/jpeg',name:'surface'};
    hooks.preprocess(input);
    const [parser]=parsers;
    const ext=png?'png':'jpg';
    const bytes=new ArrayBuffer(40);
    if (png) {
      new DataView(bytes).setUint32(16,2048);
      new DataView(bytes).setUint32(20,1024);
    } else if (kind!=='unknown') {
      const exif=kind==='exif'?[255,225,0,8,69,120,105,102,0,0]:[];
      new Uint8Array(bytes).set([255,216,...exif,255,224,0,4,1,2,255,194,0,11,8,4,0,8,0,1,1,17,0]);
    }
    const asset=new Asset(input.name+'-1','texture',{url:'embedded',filename:'embedded.'+ext,contents:bytes});
    assert.ok(parser.canParse({asset,ext}));
    assert.ok(!parser.canParse({asset:{name:'unrelated',file:asset.file},ext}));
    const data=await new Promise((resolve,reject)=>parser.load('',(error:unknown,value:unknown)=>error?reject(error):resolve(value),asset));
    const native=parser.open('',data,app.graphicsDevice,{srgb:true});
    assert.deepEqual([native.image.width,native.image.height],[1024,512]);
    assert.ok(native.options.srgb);
    assert.equal((asset.file as {contents:unknown}).contents,null);
    assert.equal(decodes,png || kind==='jpeg'?1:2);
    hooks.postprocess(input,asset);
    assert.equal(input.name,'surface');
    assert.equal(asset.name,'surface-1');
    requests[0].complete(null,{});
    await pending;
    assert.equal(parsers.size,0);
    assert.equal(api.getStats().optimizedTextures,1);
    asset.loaded=true;
    asset.unload();
    assert.equal(closed,decodes);
    api.dispose();
  }
});

test('Container failure releases the temporary image parser, allowing an uncapped retry',async()=>{
  const {api,requests,parsers}=makeGuest('DXT1',async()=>({}));
  const env=makeGuest('DXT1',async()=>({}));
  const pending=env.api.loadModel(env.app,'model.glb');
  await flush();
  assert.equal(env.parsers.size,1);
  assert.equal(parsers.size,0);
  assert.equal(requests.length,0);
  env.requests[0].complete('bad container');
  await assert.rejects(pending,/loading stopped/);
  assert.equal(env.parsers.size,0);
  const retry=env.api.loadModel(env.app,'model.glb',{original:true});
  await flush();
  env.requests[1].complete(null,{});
  assert.ok((await retry).loaded);
  assert.equal(env.parsers.size,0);
  env.api.dispose();
  api.dispose();
});
