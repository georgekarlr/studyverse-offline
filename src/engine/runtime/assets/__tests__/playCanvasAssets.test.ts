import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Asset, AssetRegistry, EventHandler, PIXELFORMAT_DXT1, PIXELFORMAT_DXT3, PIXELFORMAT_DXT5, TextureUtils } from 'playcanvas';
import { buildGuestAssetRuntimeScript } from '../guestAssetRuntime';

class Entity {enabled=true;}
class MeshInstance {visible=false;}

function makeGuest(fourCC = 'DXT1') {
  const dds = Buffer.alloc(128 + (fourCC==='DXT1' ? 56 : 112));
  for (const [at, value] of [[0,0x20534444],[4,124],[12,8],[16,8],[28,4],[76,32],[80,4],[84,0x31545844]]) {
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
  const win = {addEventListener(){}, removeEventListener(){}, parent:{postMessage(){}}};
  const attach = new Function('window','files', script + `
    __installInlineLegacyAssets(files);
    return {api:window.StudyVerseAssets, register:__registerPlayCanvasApp};
  `)(win, files);

  const requests: Array<{type:string, complete:(error:string|null, resource?:object)=>void}> = [];
  const loader = {
    load(_url:string, type:string, complete:(error:string|null, resource?:object)=>void) {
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
  attach.register(app, {Entity,MeshInstance,Asset,Texture,TextureUtils,PIXELFORMAT_DXT1,PIXELFORMAT_DXT3,PIXELFORMAT_DXT5});
  return {api:attach.api, app, requests};
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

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
      return {open(path:string,bytes:ArrayBuffer,asset:Asset){
        opened++;
        assert.equal(path,'tiles.dds');
        assert.equal(asset.type,'texture');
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
