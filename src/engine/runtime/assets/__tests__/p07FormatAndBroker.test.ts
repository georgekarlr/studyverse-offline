import type { GameModuleRecord } from '../../../../types/study';
import { RunnableLaunch } from '../../runnableLaunch';
import { sessionGameEligibility } from '../../sessionEligibility';
import { createSessionSampleQueue } from '../../sessionAuthoring';
import { mountImportedSessionSandbox } from '../../sessionSandbox';
import { inspectBatchForUniversalAndModels } from '../candidatePreparation';
import {acceptsAssetBytes} from '../../universal/sandboxBootstrap';
import {createRuntimeDiagnosticsStore} from '../../graphicsDiagnostics';
import { test, type TestContext } from 'node:test';
import { AppBase, AppOptions, Asset, ContainerHandler, NullGraphicsDevice, RenderComponentSystem, TextureHandler, PIXELFORMAT_SRGBA8, PIXELFORMAT_RGBA8 } from 'playcanvas';
import assert from 'node:assert/strict';
import {
  getUniversalAssetCapabilities,
  getUniversalAssetFormatCapability,
  getUnsupportedFormatReason,
  sanitizeSvgMarkup,
  validateAssetReferenceGraph,
  validateUniversalAssetAsync,
  validateUniversalAssetBytes,
} from '../assetFormatRegistry';
import {
  ASSET_BROKER_PROTOCOL_VERSION,
  attachScopedAssetBroker,
  createMemoryAssetByteSource,
  type ScopedAssetBrokerHostBus,
  type ScopedAssetBrokerTargetWindow,
} from '../scopedAssetBroker';
import { prepareCandidateAssetBytes } from '../../assetPreflight';
import { SESSION_HOST_ASSET_PATH } from '../../sessionProtocol.js';
import { SESSION_ASSET_LIMITS } from '../../sessionAssetInspection.js';
import { prepareSessionAssetEntries } from '../../sessionAssetPreparation';
import { buildPreparedSessionRunnableApp } from '../../sessionRunnableBuilder';
import { assertSessionRunnableExport, parseSessionRunnableApp, verifyParsedSessionRunnableAssets } from '../../sessionRunnableImport';
import { decodeSessionGlbAsync } from '../../sessionGlbDecode.js';
import { loadGuestSdkInMockEnv, nativeAppTest } from '../../__tests__/playCanvasHarness';
import { buildGuestAssetRuntimeScript } from '../guestAssetRuntime';
import {
  prepareUniversalProjectAssets,
  prepareUniversalSessionDraft,
  readUniversalProjectAssetFiles,
} from '../universalSessionDraft';
import { createCandidateAssetByteSource, createRepositoryAssetByteSource, createUniversalDraftAssetByteSource } from '../../../../services/universalProjectAssetSource';
import { buildMultiFileSandboxSrcDoc } from '../../../multiFileBundler';
import { buildSessionSandboxDocument } from '../../sessionSandboxDocument';
import { buildAdventureSandboxDocument } from '../../adventureSandboxDocument';
import { buildIndependentSandboxDocument } from '../../independentSandboxDocument';
import {
  MemoryPersistenceBackend,
  OfflineSqliteDatabase,
} from '../../../../persistence/sqliteDatabase';
import { MemoryContentObjectBackend } from '../../../../persistence/projectContent/contentStore';
import {
  acquireLaunchAssetLease,
  clearCasLeaseRegistryForTests,
  collectOriginProtectedAssetDigests,
  releaseLaunchAssetLease,
} from '../../../../persistence/projectContent/casLeaseRegistry';
import { StudyRepository } from '../../../../persistence/repository';

function makeMinimalPng(width = 1, height = 1): Uint8Array {
  // Valid 1x1 RGBA PNG header + IHDR + minimal IDAT + IEND
  const buf = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, width & 0xff, 0x00, 0x00, 0x00, height & 0xff,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
    0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
    0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  return buf;
}

function makeFakeGlb(images:Uint8Array[]=[],sources=images.map((_,index)=>index),
  imageViews=images.map((_,i)=>i),colors=[0],implicit=false,
  filters:Array<number|undefined>=[9987,9728],extraViews=0): Uint8Array {
  const mapped=sources.length>0 && !implicit;
  let binLen=mapped?72:48;
  const views=images.map(image=>{
    const byteOffset=binLen;
    binLen+=Math.ceil(image.byteLength/4)*4;
    return {buffer:0,byteOffset,byteLength:image.byteLength};
  });
  const jsonText = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0:mapped?2:undefined }, indices: 1, material:mapped?0:undefined }] }],
    buffers: [{ byteLength: binLen }],
    ...(images.length ? {
      images:imageViews.map(i=>({bufferView:i+2,mimeType:'image/png',name:'surface'})),
      textures:sources.map((source,i)=>({source,sampler:i===2?1:0})),
      samplers:filters.map(minFilter=>({minFilter})),
      ...(sources.length ? {materials:colors.map(index=>({emissiveTexture:{index}}))} : {}),
    } : {}),
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 12, target: 34963 },
      ...views,
      ...(mapped?[{buffer:0,byteOffset:48,byteLength:24,target:34962}]:[]),
      ...Array.from({length:extraViews},()=>({buffer:0,byteOffset:0,byteLength:4})),
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 3, type: 'SCALAR' },
      ...(mapped?[{bufferView:2+images.length,componentType:5126,count:3,type:'VEC2'}]:[]),
    ],
  });
  const enc = new TextEncoder();
  const rawJson = enc.encode(jsonText);
  const padJsonLen = Math.ceil(rawJson.byteLength / 4) * 4;
  const total = 12 + 8 + padJsonLen + 8 + binLen;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, padJsonLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(rawJson, 20);
  for (let i = rawJson.byteLength; i < padJsonLen; i++) out[20 + i] = 0x20;
  const binHeader = 20 + padJsonLen;
  view.setUint32(binHeader, binLen, true);
  view.setUint32(binHeader + 4, 0x004e4942, true);
  // Triangle positions match the declared accessor bounds for preflight.
  view.setFloat32(binHeader + 8 + 12, 1, true);
  view.setFloat32(binHeader + 8 + 28, 1, true);
  // populate 3 triangle indices 0,1,2
  const idxBase = binHeader + 8 + 36;
  view.setUint16(idxBase, 0, true);
  view.setUint16(idxBase + 2, 1, true);
  view.setUint16(idxBase + 4, 2, true);
  images.forEach((image,i)=>out.set(image,binHeader+8+views[i].byteOffset));
  return out;
}

test('Session exports validate private bytes once and recheck imported asset contents',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('/* test host */var StudyVerseSessionStandalone={};'));
  const png=makeMinimalPng(), glb=makeFakeGlb([png]);
  const assets=await prepareCandidateAssetBytes([{path:'tile.png',bytes:png},{path:'mesh.glb',bytes:glb}],
    ['main.js'],SESSION_ASSET_LIMITS.assets);
  const sourceCode="export function renderSession(){return StudyVerseAssets.readBytes('mesh.glb');}";
  const parse=t.mock.method(JSON,'parse');
  const models=()=>parse.mock.calls.filter(call=>call.result?.asset?.version==='2.0').length;
  const encode=t.mock.method(Uint8Array.prototype,'toBase64');
  const decode=t.mock.method(Uint8Array,'fromBase64');
  const decoder=t.mock.fn(async()=>({width:1,height:1}));
  const build=buildPreparedSessionRunnableApp({framework:'vanilla',name:'Scene',supportedTypes:['multiple_choice'],
    files:[{path:'main.js',content:sourceCode}],sourceCode,entryFile:'main.js',assets,decoder});
  assets[1].bytes.fill(0);
  const html=await build;
  assert.equal(models(),1);
  assert.equal(encode.mock.callCount(),2);
  assert.equal(decode.mock.callCount(),0);
  assert.equal(decoder.mock.callCount(),2);
  const entries=parseSessionRunnableApp(html).assets!;
  assert.equal(entries[1].dataBase64,glb.toBase64());
  assert.equal(decode.mock.callCount(),2);
  await verifyParsedSessionRunnableAssets(entries,decoder);
  assert.equal(decode.mock.callCount(),4,'verify uses the bytes returned by the backup decoder');
  const changed=html.replace(entries[1].dataBase64,png.toBase64());
  assert.throws(()=>assertSessionRunnableExport(changed,entries),/changed/);
  assert.throws(()=>parseSessionRunnableApp(changed),/asset encoding/i);
  await assert.rejects(verifyParsedSessionRunnableAssets([{...entries[1],sha256:'0'.repeat(64)}],decoder),/integrity/);
});

test('A compiled Session launch decodes one document across both checks and fresh sandbox mounts', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('/* test host */var StudyVerseSessionStandalone={};'));
  const sourceCode = "export function renderSession(){return StudyVerseAssets.readBytes('mesh.glb');}";
  const assets = await prepareCandidateAssetBytes([{ path: 'mesh.glb', bytes: makeFakeGlb() }],
    ['main.js'], SESSION_ASSET_LIMITS.assets);
  const html = await buildPreparedSessionRunnableApp({
    framework: 'vanilla', name: 'Scene', supportedTypes: ['multiple_choice'], sourceCode,
    files: [{ path: 'main.js', content: sourceCode }], entryFile: 'main.js', assets,
  });
  const module: GameModuleRecord = {
    id: 'local-session', name: 'Scene', bundle_name: null, description: '', game_type: 'study_session',
    framework: 'vanilla', supported_types: ['multiple_choice'], installed: true, is_builtin: false,
    is_compiled_app: true, compiled_html: html, source_code: '', created_at: '', updated_at: '',
  };
  const queue = createSessionSampleQueue(module.supported_types);
  const launch = new RunnableLaunch();
  const options = { checkMode: 'after_answering', encounterMode: 'completion', launch } as const;
  const decode = t.mock.method(Uint8Array, 'fromBase64');
  const eligible = (record: GameModuleRecord) => sessionGameEligibility(record, queue, 'one_at_a_time', [], options).ok;
  assert.ok(eligible(module));
  assert.ok(eligible(structuredClone(module)));
  assert.equal(eligible({ ...module, name: 'Changed' }), false);
  assert.equal(eligible({ ...module, compiled_html: html + ' ' }), false);
  assert.equal(sessionGameEligibility(module, [], 'one_at_a_time', [], options).ok, false);
  const parsed = launch.read(html, parseSessionRunnableApp);
  assert.ok(Object.isFrozen(parsed) && Object.isFrozen(parsed.assets?.[0]));
  assert.throws(() => launch.read(html, () => null), /changed/);

  const globals = {
    window: { setTimeout: () => 1, clearTimeout() {}, addEventListener() {}, removeEventListener() {} },
    document: { createElement: () => ({
      style: {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {},
    }) },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const mount = () => mountImportedSessionSandbox({ append() {} } as HTMLElement, html, {
    session: { queue, supportedTypes: module.supported_types, moduleName: module.name,
      checkMode: options.checkMode, encounterMode: options.encounterMode },
  }, launch);
  const first = mount();
  await first.dispose();
  const second = mount();
  assert.notEqual(second.frame.srcdoc, first.frame.srcdoc, 'each mount receives a new token');
  await second.dispose();
  assert.equal(decode.mock.callCount(), 1);
  assert.ok(sessionGameEligibility(module, queue, 'one_at_a_time', [], { ...options, launch: new RunnableLaunch() }).ok);
  assert.equal(decode.mock.callCount(), 2, 'a new launch performs independent validation');
});

test('Draft and staged GLBs share complete validation, digest and layout without a discovery parse', async t => {
  const bytes = makeFakeGlb();
  // Vary unused BIN padding to isolate this model from other validation tests.
  bytes[bytes.length - 1] = 17;
  const path = 'models/staged.glb';
  const parse = t.mock.method(JSON, 'parse');
  const digest = t.mock.method(crypto.subtle, 'digest');
  const models = () => parse.mock.calls.filter(call => call.result?.asset?.version === '2.0').length;
  const draft = await prepareUniversalProjectAssets([{ path, bytes }], [], { strictSessionGlb: true });
  assert.equal(models(), 1);
  assert.equal(digest.mock.callCount(), 1);
  assert.equal(draft[0].descriptor.modelGpu?.geometryBytes, 78);
  const staged = await inspectBatchForUniversalAndModels({
    sourcePaths: [], existing: [], items: [{ path, file: new File([bytes as Uint8Array<ArrayBuffer>], 'model.glb') }],
  });
  assert.deepEqual(staged.nextDirectAssets[0].descriptor, draft[0].descriptor);
  assert.equal(models(), 1, 'matching verified bytes reuse the completed inspection');
  assert.equal(digest.mock.callCount(), 2, 'new input is independently authenticated');
  bytes[bytes.length - 1] = 19;
  await assert.rejects(prepareUniversalProjectAssets([{ path, bytes }], [], { existing: draft }), /digest/i);
  await assert.rejects(prepareUniversalProjectAssets([{ path, bytes: bytes.subarray(1) }], []), /container header/i);
});

test('Live Test transfers an owned aligned page directly and checks partial, cross-page and changed reads', async t => {
  const size = 1024 * 1024;
  const bytes = new Uint8Array(size + 16).subarray(5, size + 12);
  bytes.fill(42);
  const path = 'data.bin';
  const source = createUniversalDraftAssetByteSource(await prepareUniversalProjectAssets([{ path, bytes }], []));
  const read = source.readRange!;
  const set = t.mock.method(Uint8Array.prototype, 'set');
  const page = await read(path, 0, size);
  assert.equal(set.mock.calls.filter(call => call.arguments[0].length === size).length, 0);
  assert.notEqual(page.buffer, bytes.buffer);
  assert.equal(page.buffer.byteLength, size);
  structuredClone(page, { transfer: [page.buffer] });
  assert.equal(page.byteLength, 0);
  const tail = await read(path, size, 7);
  assert.equal(tail.buffer.byteLength, 7);
  tail.fill(1);
  assert.deepEqual(await read(path, size - 2, 5), new Uint8Array(5).fill(42));
  assert.deepEqual(await read(path, 3, 3), new Uint8Array(3).fill(42));
  bytes[1]++;
  await assert.rejects(read(path, 0, size), /changed during playback/);
  await assert.rejects(read(path, size - 1, 2), /changed during playback/);
});

test('Session budgets precede raster checks and staged images must match their dimensions',async t=>{
  const assets=await prepareCandidateAssetBytes(['a.png','b.png','c.glb'].map(path=>({
    path,bytes:path.endsWith('glb') ? makeFakeGlb([makeMinimalPng()]) : modelImage(1024),
  })),[],SESSION_ASSET_LIMITS.assets);
  const decoder=t.mock.fn(async()=>({width:2,height:2}));
  await assert.rejects(prepareSessionAssetEntries(assets,[],decoder),/pixel budget/);
  assert.equal(decoder.mock.callCount(),0);
  await assert.rejects(prepareSessionAssetEntries(assets.slice(2),[],decoder),/dimensions/);
  assert.equal(decoder.mock.callCount(),1);
});

test('Universal validation parses a GLB once and keeps structural, semantic and image checks',async t=>{
  const glb=makeFakeGlb([makeMinimalPng()]);
  const prior=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  const close=t.mock.fn();
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>({width:1,height:1,close})});
  t.after(()=>{
    if (prior) Object.defineProperty(globalThis,'createImageBitmap',prior);
    else Reflect.deleteProperty(globalThis,'createImageBitmap');
  });
  const parse=t.mock.method(JSON,'parse');
  for (const strictSessionGlb of [true,false]) {
    parse.mock.resetCalls();
    const info=await validateUniversalAssetAsync('mesh.glb',glb,{strictSessionGlb});
    assert.equal(parse.mock.callCount(),1);
    assert.deepEqual(info.referencedPaths,[]);
    assert.equal(info.modelGpu?.images.length,1);
    assert.equal(info.estimatedDecodedBytes,strictSessionGlb ? glb.length+4 : glb.length*2);
  }
  assert.equal(close.mock.callCount(),2);
  const broken=glb.slice();
  broken[0]=0;
  await assert.rejects(validateUniversalAssetAsync('mesh.glb',broken),/container header/);
  const view=new DataView(glb.buffer);
  view.setFloat32(28+view.getUint32(12,true),NaN,true);
  await assert.rejects(validateUniversalAssetAsync('mesh.glb',glb),/accessor value/);
  assert.equal(close.mock.callCount(),2);
});

test('Session exports keep all metadata and embed only the formats reachable by typed loaders',async t=>{
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    assert.equal(url,'/'+SESSION_HOST_ASSET_PATH);
    return new Response('/* test host */var StudyVerseSessionStandalone={};');
  });
  const assets=await prepareCandidateAssetBytes([{path:'tile.png',bytes:makeMinimalPng()},
    {path:'mesh.glb',bytes:makeFakeGlb()}],['main.js'],SESSION_ASSET_LIMITS.assets);
  const both=['tile.png','mesh.glb'];
  for (const [use,expected] of [
    ["StudyVerseAssets.loadModel(app,'mesh.glb')",['mesh.glb']],
    ...['pin','unpin','release','acquireLease','releaseLease'].map(method=>
      [`(StudyVerseAssets.${method}('mesh.glb'), StudyVerseAssets.loadModel(app,'mesh.glb'))`,['mesh.glb']] as const),
    ["StudyVerseAssets.loadTexture(app,'tile.png')",['tile.png']],
    ["StudyVerseAssets.loadSound(app,'clip.wav')",[]],
    ['window.StudyVerseAssets ? window.StudyVerseAssets.list() : []',[]],
    ["StudyVerseAssets.readRange('mesh.glb',0,12)",both],
    ['StudyVerseAssets[method]()',both],
  ] as const) {
    const sourceCode='export function renderSession(ctx){return StudyVerseAssets.list();} export function loadAsset(app,method){return '+use+';}';
    const html=await buildPreparedSessionRunnableApp({framework:'vanilla',name:'Scene',supportedTypes:['multiple_choice'],
      files:[{path:'main.js',content:sourceCode}],sourceCode,entryFile:'main.js',assets,decoder:async()=>({width:1,height:1})});
    const result=parseSessionRunnableApp(html);
    assert.deepEqual(result.assets?.map(entry=>entry.path) ?? [],expected,use);
    assert.equal(acceptsAssetBytes(result.guestDocument),!!expected.length,use);
    for (const path of both) assert.ok(result.guestDocument.includes(path));
  }
});

test('P07: multi-format asset validation covers signatures, sanitization, and graph references', () => {
  const enc = new TextEncoder();

  // PNG
  const png = validateUniversalAssetBytes('assets/tex.png', makeMinimalPng(2, 2));
  assert.equal(png.mimeType, 'image/png');
  assert.equal(png.width, 2);
  assert.equal(png.height, 2);

  // SVG sanitization removes active scripts & event handlers
  const rawDirtySvg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><circle cx="5" cy="5" r="4" onclick="evil()"/></a></svg>`;
  const sanitizedSvg = sanitizeSvgMarkup(rawDirtySvg);
  assert.equal(/<script|onload|onclick|javascript:/i.test(sanitizedSvg), false);
  const svgAsset = validateUniversalAssetBytes('assets/icon.svg', enc.encode(rawDirtySvg));
  assert.equal(svgAsset.mimeType, 'image/svg+xml');
  assert.equal(svgAsset.sanitized, true);
  assert.equal(/<script|onload|onclick|javascript:/i.test(new TextDecoder().decode(svgAsset.bytes)), false);

  // GLB
  const glb = validateUniversalAssetBytes('models/crate.glb', makeFakeGlb());
  assert.equal(glb.mimeType, 'model/gltf-binary');

  // glTF rejects remote / traversal URIs, allows valid local relative .bin
  assert.throws(
    () =>
      validateUniversalAssetBytes(
        'models/bad.gltf',
        enc.encode(
          JSON.stringify({
            asset: { version: '2.0' },
            buffers: [{ uri: 'https://evil.example/a.bin', byteLength: 12 }],
          })
        )
      ),
    /not allowed/i
  );

  const gltf = validateUniversalAssetBytes(
    'models/good.gltf',
    enc.encode(
      JSON.stringify({
        asset: { version: '2.0' },
        buffers: [{ uri: '../buffers/mesh.bin', byteLength: 16 }],
      })
    )
  );
  assert.deepEqual(gltf.referencedPaths, ['buffers/mesh.bin']);
  const binAsset = validateUniversalAssetBytes('buffers/mesh.bin', new Uint8Array(16));
  validateAssetReferenceGraph([gltf, binAsset]);
  assert.throws(() => validateAssetReferenceGraph([gltf]), /missing local resource/i);

  // Audio / Font / Shader / WASM / Texture headers
  const wav = new Uint8Array(44);
  wav.set(enc.encode('RIFF'));
  wav.set(enc.encode('WAVE'), 8);
  assert.equal(validateUniversalAssetBytes('sfx/hit.wav', wav).mimeType, 'audio/wav');

  const woff2 = new Uint8Array(48);
  woff2.set(enc.encode('wOF2'));
  assert.equal(validateUniversalAssetBytes('fonts/ui.woff2', woff2).mimeType, 'font/woff2');

  const ktx2 = new Uint8Array(120);
  ktx2.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const ktxView = new DataView(ktx2.buffer);
  ktxView.setUint32(20, 4, true);
  ktxView.setUint32(24, 4, true);
  ktxView.setUint32(36, 1, true); // faceCount
  ktxView.setUint32(40, 1, true); // levelCount
  ktxView.setBigUint64(80, 104n, true); // byteOffset
  ktxView.setBigUint64(88, 16n, true); // byteLength
  ktxView.setBigUint64(96, 64n, true); // uncompressedByteLength
  assert.equal(validateUniversalAssetBytes('tex/sky.ktx2', ktx2).mimeType, 'image/ktx2');

  const wasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  assert.equal(validateUniversalAssetBytes('bin/sim.wasm', wasm).mimeType, 'application/wasm');

  assert.equal(
    validateUniversalAssetBytes('shaders/vert.wgsl', enc.encode('@vertex fn main() {}')).mimeType,
    'text/wgsl'
  );

  // Unsupported format reports a clear reason
  assert.throws(
    () => validateUniversalAssetBytes('tex/light.exr', new Uint8Array([1, 2, 3, 4])),
    /OpenEXR/i
  );
});

test('P07: capability registry, Radiance HDR wide headers, and OBJ+MTL dependency graph', () => {
  const capabilities = getUniversalAssetCapabilities();
  assert.equal(capabilities.length >= 25, true);
  assert.equal(getUniversalAssetFormatCapability('assets/hero.png')?.browserVerified, true);
  assert.equal(getUniversalAssetFormatCapability('env/sky.hdr')?.browserVerified, true);
  assert.equal(getUniversalAssetFormatCapability('tex/compressed.ktx2')?.browserVerified, false);
  assert.equal(getUniversalAssetFormatCapability('tex/surface.dds')?.browserVerified, false);
  assert.equal(getUniversalAssetFormatCapability('tex/light.exr'), null);
  assert.match(getUnsupportedFormatReason('tex/light.exr') ?? '', /OpenEXR/i);
  assert.match(getUnsupportedFormatReason('mesh/hero.fbx') ?? '', /FBX/i);
  assert.match(getUnsupportedFormatReason('sfx/clip.m4a') ?? '', /M4A/i);
  assert.equal(getUnsupportedFormatReason('assets/ok.png'), null);

  // Radiance HDR > 512 bytes with +Y/+X orientation header
  const enc = new TextEncoder();
  const commentPad = '# ' + 'x'.repeat(620) + '\n';
  const hdrHeader = `#?RADIANCE\n${commentPad}FORMAT=32-bit_rle_rgbe\n\n+Y 32 +X 64\n\x00\x00\x00\x00`;
  const hdrAsset = validateUniversalAssetBytes('env/studio.hdr', enc.encode(hdrHeader));
  assert.equal(hdrAsset.mimeType, 'image/vnd.radiance');
  assert.equal(hdrAsset.width, 64);
  assert.equal(hdrAsset.height, 32);

  // OBJ -> MTL -> PNG graph
  const objAsset = validateUniversalAssetBytes(
    'models/crate/crate.obj',
    enc.encode('mtllib crate.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n')
  );
  assert.deepEqual(objAsset.referencedPaths, ['models/crate/crate.mtl']);
  const mtlAsset = validateUniversalAssetBytes(
    'models/crate/crate.mtl',
    enc.encode('newmtl wood\nmap_Kd ../textures/wood.png\n')
  );
  assert.deepEqual(mtlAsset.referencedPaths, ['models/textures/wood.png']);
  const texAsset = validateUniversalAssetBytes('models/textures/wood.png', makeMinimalPng(1, 1));
  validateAssetReferenceGraph([objAsset, mtlAsset, texAsset]);
  assert.throws(() => validateAssetReferenceGraph([objAsset, mtlAsset]), /missing local resource/i);
});

test('P07: guest StudyVerseAssets.resolvePath resolves relative paths and rejects traversal/external URIs', () => {
  const script = buildGuestAssetRuntimeScript({
    tokenExpr: '"tok-test"',
    manifest: [{ path: 'models/props/chest.gltf', mimeType: 'model/gltf+json', byteLength: 42 }],
  });
  const mockWin: Record<string, unknown> = {
    addEventListener: () => {},
    removeEventListener: () => {},
    parent: { postMessage: () => {} },
  };
  new Function('window', script)(mockWin);
  const api = mockWin.StudyVerseAssets as {
    resolvePath: (basePath: string, relativeUri: string) => string;
  };
  assert.equal(api.resolvePath('models/props/chest.gltf', './mesh.bin'), 'models/props/mesh.bin');
  assert.equal(api.resolvePath('models/props/chest.gltf', '../textures/albedo.png'), 'models/textures/albedo.png');
  assert.throws(() => api.resolvePath('models/props/chest.gltf', '../../../secret.bin'), /escapes/i);
  assert.throws(() => api.resolvePath('models/props/chest.gltf', '/root.bin'), /Root-relative/i);
  assert.throws(() => api.resolvePath('models/props/chest.gltf', 'https://evil.example/x.bin'), /External or scheme/i);
});

test('P07: prepareUniversalProjectAssets & createUniversalDraftAssetByteSource handle multi-file sets and SVG sanitization', async () => {
  const enc = new TextEncoder();
  const dirtySvg = enc.encode('<svg xmlns="http://www.w3.org/2000/svg" onload="evil()"><script>bad()</script><rect width="4" height="4"/></svg>');
  const prepared = await prepareUniversalProjectAssets(
    [
      { path: 'models/item.gltf', bytes: enc.encode(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: '../buf/data.bin', byteLength: 8 }] })) },
      { path: 'buf/data.bin', bytes: new Uint8Array(8) },
      { path: 'ui/badge.svg', bytes: dirtySvg },
    ],
    ['src/main.js']
  );
  assert.equal(prepared.length, 3);
  const svgEntry = prepared.find((a) => a.descriptor.path === 'ui/badge.svg');
  assert.equal(svgEntry?.descriptor.sanitized, true);

  await assert.rejects(
    () =>
      prepareUniversalProjectAssets(
        [{ path: 'src/main.js', bytes: new Uint8Array([1, 2, 3]) }],
        ['src/main.js']
      ),
    /conflicts with a source file/i
  );

  // Batch File-like ingestion via readUniversalProjectAssetFiles
  const fakeWaveFile = {
    size: 44,
    arrayBuffer: async () => {
      const wav = new Uint8Array(44);
      wav.set(enc.encode('RIFF'));
      wav.set(enc.encode('WAVE'), 8);
      return wav.buffer;
    },
  };
  const updated = await readUniversalProjectAssetFiles(
    ['src/main.js'],
    prepared,
    [{ path: 'sfx/win.wav', file: fakeWaveFile }]
  );
  assert.equal(updated.length, 4);

  const byteSource = createUniversalDraftAssetByteSource(updated);
  assert.equal(byteSource.list().length, 4);
  assert.equal(byteSource.getDescriptor('sfx/win.wav')?.mimeType, 'audio/wav');
  const readBack = await byteSource.readBytes('sfx/win.wav');
  assert.equal(readBack.byteLength, 44);
});

test('P07: scoped asset broker checks origin, window, token, cancellation, and disposal', async () => {
  const bytes = new Uint8Array([10, 20, 30, 40]);
  const source = createMemoryAssetByteSource([
    { path: 'audio/theme.ogg', mimeType: 'audio/ogg', byteLength: bytes.byteLength, bytes },
  ]);

  const listeners = new Set<(ev: MessageEvent) => void>();
  const bus: ScopedAssetBrokerHostBus = {
    addEventListener: (_t, fn) => listeners.add(fn),
    removeEventListener: (_t, fn) => listeners.delete(fn),
  };

  const sent: Array<{ message: Record<string, unknown>; transfer?: Transferable[] }> = [];
  const fakeFrameWindow: ScopedAssetBrokerTargetWindow = {
    postMessage(message, _origin, transfer) {
      sent.push({ message: message as Record<string, unknown>, transfer });
    },
  };

  const broker = attachScopedAssetBroker({
    getExpectedWindow: () => fakeFrameWindow,
    token: 'tok-abc',
    source,
    hostWindow: bus,
  });

  const dispatch = (data: unknown, origin = 'null', sourceWin: unknown = fakeFrameWindow) => {
    for (const l of [...listeners]) {
      l({ data, origin, source: sourceWin } as MessageEvent);
    }
  };

  // Wrong origin & wrong token ignored cleanly
  dispatch({
    version: ASSET_BROKER_PROTOCOL_VERSION,
    token: 'tok-abc',
    type: 'STUDYVERSE_ASSET_REQUEST',
    requestId: 'r0',
    path: 'audio/theme.ogg',
    mode: 'bytes',
  }, 'https://evil.example');
  dispatch({
    version: ASSET_BROKER_PROTOCOL_VERSION,
    token: 'wrong-tok',
    type: 'STUDYVERSE_ASSET_REQUEST',
    requestId: 'r1',
    path: 'audio/theme.ogg',
    mode: 'bytes',
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(sent.length, 0);

  // Valid request delivers transferable ArrayBuffer
  dispatch({
    version: ASSET_BROKER_PROTOCOL_VERSION,
    token: 'tok-abc',
    type: 'STUDYVERSE_ASSET_REQUEST',
    requestId: 'r2',
    path: 'audio/theme.ogg',
    mode: 'bytes',
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message.type, 'STUDYVERSE_ASSET_RESPONSE');
  assert.equal(sent[0].message.path, 'audio/theme.ogg');
  assert.equal(sent[0].transfer?.length, 1);

  broker.dispose();
  assert.equal(listeners.size, 0);
});

test('P07: all four sandboxes include metadata only for discovery and omit binary payloads', () => {
  const manifest = [
    {
      path: 'models/huge.glb',
      mimeType: 'model/gltf-binary',
      byteLength: 10_000_000,
    },
  ];
  for (const discover of [false,true]) {
    const commonFiles = [
      {
        path: 'src/main.js',
        content: `export function renderGame(ctx){ctx.submit({kind:'flashcard',reviewed:true});}
export function renderSession(ctx){void ctx;}
export function renderAdventure(ctx){void ctx;}
export function renderIndependent(ctx){void ctx;}
${discover ? "export function browse(){return StudyVerseAssets.listManifest();}" : ""}`,
      },
    ];

    const docs = [
      buildMultiFileSandboxSrcDoc({
        framework: 'vanilla',
        files: commonFiles,
        entryFile: 'src/main.js',
        sourceCode: '',
        publicItemPayload: { id: 'i1', item_type: 'flashcard', content: { front: 'F', back: 'B' } },
        token: 't1',
        assetManifest: manifest,
      }),
      buildSessionSandboxDocument(
        {
          framework: 'vanilla',
          files: commonFiles,
          entryFile: 'src/main.js',
          sourceCode: '',
          assetManifest: manifest,
        },
        't2'
      ),
      buildAdventureSandboxDocument(
        {
          framework: 'vanilla',
          files: commonFiles,
          entryFile: 'src/main.js',
          sourceCode: '',
          assetManifest: manifest,
        },
        't3'
      ),
      buildIndependentSandboxDocument(
        {
          framework: 'vanilla',
          files: commonFiles,
          entryFile: 'src/main.js',
          sourceCode: '',
          assetManifest: manifest,
        },
        't4'
      ),
    ];

    for (const doc of docs) {
      assert.equal(acceptsAssetBytes(doc),false);
      assert.doesNotMatch(doc,/__dispatchTx|__inlineAssetStore/);
      assert.equal(doc.includes("Object.defineProperty(window, 'StudyVerseAssets'"), discover);
      assert.equal(doc.includes('function __disposeUniversalAssets('),discover);
      assert.equal(doc.includes('models/huge.glb'), discover);
      assert.equal(doc.includes('10000000'), discover);
      assert.equal(doc.length < 250_000, true);
    }
  }
});

test('P07: repository roundtrips quota-backed Adventure & Independent assets, binds save launch tokens to universalRevision, and protects CAS launch leases', async () => {
  await clearCasLeaseRegistryForTests();
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const contentStore = new MemoryContentObjectBackend();
  const repo = new StudyRepository(sqlite, contentStore);
  const enc = new TextEncoder();

  // Save quota-backed Adventure project
  const advSaved = await repo.saveEditableProjectWithUniversalAssets(
    {
      name: 'Shader Quest',
      description: 'Adventure with shader asset',
      game_type: 'study_adventure',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      installed: false,
      source_code: 'export function mountAdventure(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountAdventure(){return{dispose(){}}}' }],
      state_version: 1,
    },
    {
      expected: null,
      inputs: [{ path: 'shaders/water.wgsl', bytes: enc.encode('@fragment fn main() {}') },
        {path:'surface.glb',bytes:makeFakeGlb()}],
    }
  );
  assert.equal(advSaved.universalAssets.length, 2);
  const expectedLayout={geometryBytes:78,uint8Indices:0,images:[]};
  const savedSource=createRepositoryAssetByteSource(repo,advSaved.module.id,advSaved.manifest!);
  assert.deepEqual(savedSource.getDescriptor('surface.glb')?.modelGpu,expectedLayout);
  assert.equal(advSaved.universalAssets[0]?.descriptor.path, 'shaders/water.wgsl');

  // Reopen via readSavedUniversalProjectAssets & install
  const reopened = await repo.readSavedUniversalProjectAssets(advSaved.module.id);
  assert.equal(reopened.assets.length, 2);
  assert.deepEqual(reopened.assets[1].descriptor.modelGpu,expectedLayout);
  assert.equal(new TextDecoder().decode(reopened.assets[0]!.bytes), '@fragment fn main() {}');
  assert.ok(reopened.token.universalRevision);

  // retainRunnable is rejected for quota-backed Adventure & Independent modules
  await assert.rejects(
    () => repo.retainAdventureRunnableAndDeleteSource(reopened.token),
    /quota-backed assets/i
  );

  await repo.setAdventureProjectInstalled(reopened.token, true);
  const launchToken1 = repo.getAdventureLaunchToken(advSaved.module.id);
  assert.ok(launchToken1);

  const writeOk = await repo.writeGameSave({
    scope: { moduleId: advSaved.module.id, integrationType: 'study_adventure' },
    expectedRevision: null,
    expectedLaunchToken: launchToken1,
    stateVersion: 1,
    state: { hp: 10 },
  });
  assert.equal(writeOk.ok, true);

  // Acquire & release CAS launch lease
  const leaseDigest = advSaved.manifest!.entries[0]!.digest;
  await acquireLaunchAssetLease('launch-adv-1', [leaseDigest]);
  const protectedBefore = await collectOriginProtectedAssetDigests();
  assert.equal(protectedBefore.digests.has(leaseDigest), true);
  await releaseLaunchAssetLease('launch-adv-1');

  // Updating universal asset invalidates old launchToken1
  const advUpdated = await repo.saveEditableProjectWithUniversalAssets(
    {
      id: advSaved.module.id,
      name: 'Shader Quest',
      description: 'Updated shader',
      game_type: 'study_adventure',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      installed: false,
      source_code: 'export function mountAdventure(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountAdventure(){return{dispose(){}}}' }],
      state_version: 1,
    },
    {
      expected: repo.getProjectAssetSaveToken(advSaved.module.id),
      inputs: [{ path: 'shaders/water.wgsl', bytes: enc.encode('@fragment fn main() { /* v2 */ }') }],
    }
  );
  const updatedToken = repo.getProjectAssetSaveToken(advUpdated.module.id)!;
  await repo.setAdventureProjectInstalled(updatedToken, true);

  const staleWrite = await repo.writeGameSave({
    scope: { moduleId: advSaved.module.id, integrationType: 'study_adventure' },
    expectedRevision: 1,
    expectedLaunchToken: launchToken1,
    stateVersion: 1,
    state: { hp: 5 },
  });
  assert.equal(staleWrite.ok, false);
  assert.equal(staleWrite.reason, 'stale_launch');

  const launchToken2 = repo.getAdventureLaunchToken(advUpdated.module.id)!;
  assert.notEqual(launchToken2, launchToken1);
  const resetOk = await repo.resetGameSave({
    scope: { moduleId: advSaved.module.id, integrationType: 'study_adventure' },
    expectedRevision: 1,
    expectedLaunchToken: launchToken2,
  });
  assert.equal(resetOk.ok, true);

  // Independent module retainRunnable rejection check
  const indSaved = await repo.saveEditableProjectWithUniversalAssets(
    {
      name: 'Indie Audio',
      description: 'Indie game with WAV',
      game_type: 'independent',
      framework: 'vanilla',
      supported_types: [],
      installed: false,
      source_code: 'export function mountIndependent(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountIndependent(){return{dispose(){}}}' }],
      state_version: 1,
    },
    {
      expected: null,
      inputs: [{ path: 'shaders/flat.glsl', bytes: enc.encode('void main() {}') }],
    }
  );
  const indToken = repo.getProjectAssetSaveToken(indSaved.module.id)!;
  await assert.rejects(
    () => repo.retainIndependentRunnableAndDeleteSource(indToken),
    /quota-backed assets/i
  );
  await clearCasLeaseRegistryForTests();
});


test('Only declared WebAssembly assets add project workers to the sandbox', async () => {
  for (const wasm of [false,true]) {
    const entry = wasm ? {path:'logic.wasm', mimeType:'application/wasm', byteLength:8}
      : {path:'art.ktx2', mimeType:'image/ktx2', byteLength:80};
    const source = buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[entry]});
    const api = new Function('window', source + '\nreturn window.StudyVerseAssets;')({
      addEventListener() {}, removeEventListener() {},
    });
    assert.equal(api.supportsTextureQuality, false);
    assert.equal(typeof api.createPhysicsPool, wasm ? 'function' : 'undefined');
    assert.equal(source.includes('WebAssembly.compile('), wasm);
    assert.equal(api.getStats().compiledWasmCount, 0);
    api.dispose();
  }
});

test('PlayCanvas raster textures keep a restorable source until disposal or app teardown', async () => {
  for (const ext of ['png','jpg','webp','avif','dds']) {
    assert.ok(getUniversalAssetFormatCapability('map.' + ext)?.runtimeAccess.includes('loadTexture'));
  }
  const {app,api,entry,counts}=textureGuest();
  const assets=app.assets;
  const stop=new AbortController();
  const cancelled=api.loadTexture(app,entry.path,{signal:stop.signal});
  const first=api.loadTexture(app,entry.path);
  const second=api.loadTexture(app,entry.path);
  stop.abort();
  await assert.rejects(cancelled,/aborted/);
  const [color,other]=await Promise.all([first,second]);
  assert.equal(assets.list().length,1);
  assert.equal(assets.list()[0].resource,color.texture);
  assert.equal(other.texture,color.texture);
  other.dispose();
  assert.equal(counts.destroyed,0);
  assert.equal(counts.loads,1);
  assert.equal(color.texture.format,PIXELFORMAT_SRGBA8);
  assert.equal(color.gpuBytes,4);
  assert.equal(counts.closed,0);
  color.dispose();
  color.dispose();
  assert.deepEqual([counts.destroyed,counts.closed],[1,1]);
  assert.equal(assets.list().length,0);
  const data=await api.loadTexture(app,entry.path,{srgb:false});
  assert.equal(data.texture.format,PIXELFORMAT_RGBA8);
  assert.equal(counts.loads,2);
  app.destroy();
  await assert.rejects(api.loadTexture(app,entry.path),/active PlayCanvas/);
  api.dispose();
  assert.deepEqual([counts.destroyed,counts.closed],[2,2]);
});

test('Native unload and registry removal let raster textures reload before old handles are released',async()=>{
  for (const remove of [false,true]) {
    const {app,api,entry,counts}=textureGuest(512,true);
    const old=await api.loadTexture(app,entry.path);
    const shared=await api.loadTexture(app,entry.path);
    const asset=app.assets.list()[0];
    if (remove) app.assets.remove(asset);
    else asset.unload();
    assert.equal(app.assets.list().length,0);
    assert.deepEqual([counts.destroyed,counts.closed],[1,1]);
    const next=await api.loadTexture(app,entry.path);
    assert.notEqual(next.texture,old.texture);
    old.dispose();
    shared.dispose();
    assert.equal(app.assets.list()[0].resource,next.texture);
    next.dispose();
    app.destroy();
    api.dispose();
    assert.deepEqual([counts.loads,counts.destroyed,counts.closed],[2,2,2]);
  }
});

function textureGuest(edge=1,known=false,bitmap=true){
  const entry={path:'map.png',mimeType:'image/png',byteLength:1,...(known ? {width:edge,height:edge} : {})};
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[entry]});
  const device=new NullGraphicsDevice();
  // Accept the test bitmap in a Node environment without a browser decoder.
  Object.assign(device,{_isImageBrowserInterface:()=>true});
  const app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,resourceHandlers:[TextureHandler],devtools:false}));
  const counts={loads:0,decodes:0,destroyed:0,closed:0};
  app.assets.on('load',(asset:Asset)=>{
    counts.loads++;
    const texture=asset.resource as {destroy():void};
    const destroy=texture.destroy.bind(texture);
    texture.destroy=()=>{counts.destroyed++;destroy();};
  });
  const api=new Function('window','createImageBitmap','app','pc', source + `
    __registerPlayCanvasApp(app,pc);
    __installInlineAssets([{path:'map.png',mediaType:'image/png',dataBase64:'AA=='}]);
    return window.StudyVerseAssets;
  `)({addEventListener(){},removeEventListener(){}},
    bitmap ? async (_image:unknown,opts?:ImageBitmapOptions)=>{
      counts.decodes++;
      return {width:opts?.resizeWidth ?? edge,height:opts?.resizeHeight ?? edge,close(){counts.closed++;}};
    } : undefined,app,{Asset});
  return {app,api,entry,counts};
}

test('Equivalent texture presets share one native load and one retained bitmap across concurrent callers',async()=>{
  for (const known of [true,false]) {
    const {app,api,entry,counts}=textureGuest(512,known);
    const handles=await Promise.all(['performance','balanced','high'].map(mode=>{
      api.setTextureQuality(mode);
      return api.loadTexture(app,entry.path);
    }));
    assert.equal(new Set(handles.map(h=>h.texture)).size,1);
    assert.deepEqual(counts,{loads:1,decodes:1,destroyed:0,closed:0});
    assert.equal(handles[0].gpuBytes,1398100);
    const url=app.assets.list()[0].getFileUrl();
    assert.ok(url);
    assert.equal(app.assets.getByUrl(url)?.resource,handles[0].texture);
    const variants=await Promise.all([{maxSize:128},{srgb:false},{mipmaps:false},{shared:false},{revision:'new'}]
      .map(opts=>api.loadTexture(app,entry.path,opts)));
    assert.equal(variants[0].texture.width,128);
    assert.equal(variants[2].texture.mipmaps,false);
    assert.equal(new Set([...handles,...variants].map(h=>h.texture)).size,6);
    assert.equal(counts.loads,6);
    for (const handle of [...handles,...variants]) handle.dispose();
    assert.equal(counts.destroyed,6);
    assert.equal(counts.closed,counts.decodes);
    assert.equal(app.assets.list().length,0);
    assert.ok(!app.loader.getFromCache(url,'texture'));
    app.destroy();api.dispose();
  }
});

test('Texture variants share one bitmap until the last release, including cancelled callers',async()=>{
  for (const known of [true,false]) {
    const {app,api,entry,counts}=textureGuest(512,known);
    const cancel=new AbortController();
    const first=api.loadTexture(app,entry.path,{signal:cancel.signal});
    const others=Promise.all([api.loadTexture(app,entry.path,{srgb:false}),api.loadTexture(app,entry.path,{mipmaps:false})]);
    cancel.abort();
    await assert.rejects(first,/aborted/);
    const [linear,flat]=await others;
    assert.equal(counts.decodes,1);
    const image=linear.texture.getSource();
    assert.ok(image);
    assert.equal(flat.texture.getSource(),image);
    assert.notEqual(linear.texture,flat.texture);
    assert.equal(linear.texture.srgb,false);
    assert.equal(flat.texture.mipmaps,false);
    linear.dispose();
    assert.equal(counts.closed,0);
    const next=await api.loadTexture(app,entry.path);
    assert.equal(next.texture.getSource(),image);
    const own=await api.loadTexture(app,entry.path,{shared:false});
    assert.notEqual(own.texture.getSource(),image);
    assert.equal(counts.decodes,2);
    flat.dispose();next.dispose();
    assert.equal(counts.closed,1);
    own.dispose();
    assert.equal(counts.closed,2);
    assert.equal(app.assets.list().length,0);
    app.destroy();api.dispose();
  }
});

test('Unknown texture dimensions resolve concurrent downscaling requests to distinct native resources',async()=>{
  const {app,api,entry,counts}=textureGuest(2048);
  const [small,full,copy]=await Promise.all([512,2048,4096].map(maxSize=>api.loadTexture(app,entry.path,{maxSize})));
  assert.equal(small.width,512);
  assert.equal(full.width,2048);
  assert.equal(copy.texture,full.texture);
  assert.equal(counts.loads,2);
  small.dispose();full.dispose();copy.dispose();
  assert.equal(counts.closed,counts.decodes);
  app.destroy();api.dispose();
});

test('Unknown image dimensions keep concurrent color and data maps at their requested sizes',async()=>{
  const {app,api,entry,counts}=textureGuest(2048);
  const [color,full,small,copy]=await Promise.all([
    api.loadTexture(app,entry.path,{maxSize:512}),
    api.loadTexture(app,entry.path,{maxSize:2048,srgb:false}),
    api.loadTexture(app,entry.path,{maxSize:512,srgb:false}),
    api.loadTexture(app,entry.path,{maxSize:4096,srgb:false}),
  ]);
  assert.deepEqual([color.width,full.width,small.width,copy.width],[512,2048,512,2048]);
  assert.equal(copy.texture,full.texture);
  assert.notEqual(small.texture,color.texture);
  assert.equal(counts.loads,3);
  for (const handle of [color,full,small,copy]) handle.dispose();
  assert.equal(counts.closed,counts.decodes);
  app.destroy();api.dispose();
});

test('Native GLB loads skip textureless models and enforce per-size variants on image-only devices',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'Image');
  let decodes=0, resizes=0;
  class LocalImage {
    width=1024; height=512;
    onload!:()=>void;
    set src(url:string){
      assert.match(url,/^blob:/);
      decodes++;
      queueMicrotask(()=>this.onload());
    }
  }
  Object.defineProperty(globalThis,'Image',{configurable:true,value:LocalImage});
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'Image',original);
    else Reflect.deleteProperty(globalThis,'Image');
  });
  const device=new NullGraphicsDevice();
  Object.assign(device,{_isImageBrowserInterface:()=>true,supportsImageBitmap:false,maxTextureSize:2048});
  const app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,resourceHandlers:[TextureHandler,ContainerHandler],devtools:false}));
  const handler=app.loader.getHandler('texture') as TextureHandler;
  const image=makeMinimalPng();
  const header=new DataView(image.buffer);
  header.setUint32(16,1024);
  header.setUint32(20,512);
  const files=[makeFakeGlb(),makeFakeGlb([image])].map((data,index)=>({
    path:index?'mesh.glb':'empty.glb',mediaType:'model/gltf-binary',byteLength:data.byteLength,
    dataBase64:Buffer.from(data).toString('base64')
  }));
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:files.map(f=>({
    path:f.path,byteLength:f.byteLength,mimeType:f.mediaType
  }))});
  const doc={createElement(tag:string){
    assert.equal(tag,'canvas');
    return {getContext:()=>({drawImage(src:unknown,x:number,y:number,w:number,h:number){
      assert.ok(src instanceof LocalImage);
      assert.deepEqual([x,y,w,h],[0,0,256,128]);
      resizes++;
    }})};
  }};
  const api=new Function('app','pc','window','document','files','createImageBitmap',source+`
    __registerPlayCanvasApp(app,pc);
    __installInlineAssets(files);
    return window.StudyVerseAssets;
  `)(app,{Asset},{addEventListener(){},removeEventListener(){}},doc,files,undefined);
  t.after(()=>{app.destroy();api.dispose();});
  const before=handler.parsers;
  const plain=await api.loadModel(app,'empty.glb');
  assert.equal(await api.loadModel(app,'empty.glb',{maxSize:64}),plain);
  assert.deepEqual(handler.parsers,before);
  assert.equal(api.supportsTextureQuality,true);
  const load=(maxSize:number)=>api.loadModel(app,'mesh.glb',{maxSize});
  const [small,full]=await Promise.all([load(256),load(1024)]);
  assert.notEqual(small,full);
  assert.equal(await load(2048),full);
  assert.equal(await load(256),small);
  for (const [model,width] of [[small,256],[full,1024]] as const){
    const texture=model.resource.textures[0];
    assert.deepEqual([texture.resource.width,texture.resource.height],[width,width/2]);
    assert.equal(texture.file.contents,null);
  }
  assert.deepEqual([decodes,resizes],[1,1]);
  for(const asset of [plain,small,full]){asset.unload();app.assets.remove(asset);}
  assert.equal(app.assets.list().length,0);
});

test('Native GLBs skip unused images and share matching textures across caps until the last container unloads',async t=>{
  const device=new NullGraphicsDevice();
  Object.assign(device,{_isImageBrowserInterface:()=>true,supportsImageBitmap:true,maxTextureSize:2048});
  const app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,resourceHandlers:[TextureHandler,ContainerHandler],devtools:false}));
  const handler=app.loader.getHandler('texture') as TextureHandler;
  const initial=handler.parsers;
  const png=(edge:number)=>{
    const image=makeMinimalPng();
    for(const i of [16,20]) new DataView(image.buffer).setUint32(i,edge);
    return image;
  };
  const data=[
    makeFakeGlb([png(1024),png(256)],[1]),
    makeFakeGlb([png(1024)],[]),
    makeFakeGlb([png(256),png(1024)],[0,1,0]),
  ];
  const files=data.map((bytes,i)=>({path:i+'.glb',mediaType:'model/gltf-binary',byteLength:bytes.byteLength,
    dataBase64:Buffer.from(bytes).toString('base64')}));
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:files.map(f=>({
    path:f.path,byteLength:f.byteLength,mimeType:f.mediaType
  }))});
  const decodes:number[]=[],closed:number[]=[];
  let fail=false;
  const decode=async (blob:Blob,opts:ImageBitmapOptions)=>{
    const edge=new DataView(await blob.arrayBuffer()).getUint32(16);
    decodes.push(edge);
    if (fail && edge===1024) throw Error('bad image');
    return {width:opts.resizeWidth??edge,height:opts.resizeHeight??edge,close(){closed.push(edge);}};
  };
  const old=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:decode});
  t.after(()=>{
    if (old) Object.defineProperty(globalThis,'createImageBitmap',old);
    else Reflect.deleteProperty(globalThis,'createImageBitmap');
  });
  const api=new Function('app','pc','window','files',script+`
    __registerPlayCanvasApp(app,pc);
    __installInlineAssets(files);
    return window.StudyVerseAssets;
  `)(app,{Asset},{addEventListener(){},removeEventListener(){}},files);
  t.after(()=>{app.destroy();api.dispose();});
  const load=(index:number,maxSize:number,revision='a')=>api.loadModel(app,files[index].path,{maxSize,revision});
  function unload(model:Asset){model.unload();app.assets.remove(model);}
  for(let i=0;i<3;i++){
    const model=await load(0,1024);
    assert.equal(await load(0,256),model,'unused image cannot increase the effective cap');
    assert.equal(model.resource.textures[0].resource.width,256);
    assert.equal(model.resource.data.gltf.images[1].name,'surface');
    unload(model);
    unload(await load(1,1024));
    assert.equal(app.assets.list().length,0);
  }
  assert.deepEqual(decodes,[256,256,256]);
  assert.deepEqual(closed,decodes);
  assert.deepEqual(handler.parsers,initial,'no additional texture checks for subsequent project assets');
  assert.deepEqual(await api.readBytes(files[0].path),data[0]);
  for(const sizes of [[1024,256],[256,1024]]){
    decodes.length=closed.length=0;
    const [one,two]=await Promise.all(sizes.map(size=>load(2,size)));
    const a=one.resource.textures,b=two.resource.textures;
    assert.deepEqual(decodes,[256,1024,1024]);
    assert.deepEqual([a[1].resource.width,b[1].resource.width],sizes);
    assert.notEqual(a[0],b[0]);
    assert.equal(a[0].resource,b[0].resource);
    assert.notEqual(a[2],b[2]);
    assert.equal(a[2].resource,b[2].resource);
    assert.notEqual(a[0].resource,a[2].resource);
    assert.notEqual(a[0].resource.minFilter,a[2].resource.minFilter);
    assert.equal(a[0].resource.format,PIXELFORMAT_SRGBA8);
    assert.equal(b[0].resource.format,PIXELFORMAT_SRGBA8);
    assert.equal(b[1].resource.format,PIXELFORMAT_RGBA8);
    const shared=a[0].resource.getSource();
    assert.equal(shared,b[0].resource.getSource());
    assert.equal(shared,b[2].resource.getSource());
    const other=await load(2,1024,'b');
    assert.notEqual(shared,other.resource.textures[0].resource.getSource());
    unload(other);
    closed.length=0;
    unload(one);
    assert.deepEqual(closed,[1024]);
    assert.equal(b[0].resource.device,device);
    assert.equal(b[2].resource.device,device);
    assert.equal(b[0].resource.getSource(),shared);
    b[0].unload();
    assert.deepEqual(closed,[1024],'second sampler still owns the pixels');
    unload(two);
    assert.deepEqual(closed.sort(),[1024,1024,256]);
    assert.equal(app.assets.list().length,0);
  }
  const full=await load(2,1024);
  const original=full.resource.textures[0].resource;
  const edit=await api.loadModel(app,files[2].path,{maxSize:1024,revision:'a',shared:false});
  assert.notEqual(edit,full);
  assert.notEqual(edit.resource.textures[0].resource.getSource(),original.getSource());
  unload(edit);
  original.flipY=!original.flipY;
  const changed=await load(2,256);
  assert.notEqual(changed.resource.textures[0].resource,original);
  assert.notEqual(changed.resource.textures[0].resource.flipY,original.flipY);
  unload(changed);
  unload(full);
  decodes.length=closed.length=0;
  const low=await load(2,128);
  const [middle,high]=await Promise.all([load(2,256),load(2,1024)]);
  assert.equal(decodes.length,5,'concurrent upgrades decode the unchanged image once');
  const source=middle.resource.textures[0].resource.getSource();
  assert.notEqual(low.resource.textures[0].resource.getSource(),source);
  assert.equal(high.resource.textures[0].resource.getSource(),source);
  unload(low);
  unload(high);
  const remaining=app.assets.list().length;
  closed.length=0;
  fail=true;
  await assert.rejects(load(2,1024),/loading stopped/);
  assert.equal(app.assets.list().length,remaining);
  assert.equal(closed.length,0,'failed upgrade must not release the active source');
  fail=false;
  const retry=await load(2,1024);
  assert.equal(retry.resource.textures[0].resource.getSource(),source);
  unload(middle);
  unload(retry);
  assert.equal(closed.filter(edge=>edge===256).length,1);
  assert.equal(app.assets.list().length,0);
});

// Use the real PlayCanvas parser and registry. Supply only the browser decoder
// and the host transport so failures can be reproduced at a precise boundary.
function modelGuest(t:TestContext,bytes:Uint8Array,cacheBudget=1<<20,extraPaths:string[]=[]){
  const device=new NullGraphicsDevice();
  Object.assign(device,{_isImageBrowserInterface:()=>true,supportsImageBitmap:true,maxTextureSize:2048});
  const app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,componentSystems:[RenderComponentSystem],resourceHandlers:[TextureHandler,ContainerHandler],devtools:false}));
  const counts={reads:0,decodes:0,resizes:0,closed:0};
  const control={before:async(_index:number)=>{}};
  const old=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async(_blob:Blob,opts:ImageBitmapOptions)=>{
    if (!(_blob instanceof Blob)) counts.resizes++;
    await control.before(++counts.decodes);
    return {width:opts.resizeWidth??512,height:opts.resizeHeight??512,close(){counts.closed++;}};
  }});
  const path='surface.glb';
  const manifest=[path,...extraPaths].map(p=>validateUniversalAssetBytes(p,bytes,{strictSessionGlb:true}));
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest});
  const win={__STUDYVERSE_POLICY__:{encodedCacheBudgetBytes:cacheBudget},addEventListener(){},removeEventListener(){},
    parent:{postMessage(message:{type:string}){
      if (message.type!=='STUDYVERSE_ASSET_REQUEST') return;
      counts.reads++;
      const buffer=bytes.slice().buffer;
      queueMicrotask(()=>deliver({source:win.parent,data:{...message,type:'STUDYVERSE_ASSET_RESPONSE',
        byteLength:bytes.length,buffer}}));
    }}
  };
  const {api,deliver}=new Function('app','pc','window',script+`
    __registerPlayCanvasApp(app,pc);
    return {api:window.StudyVerseAssets,deliver:__onAssetBrokerMessage};
  `)(app,{Asset},win);
  t.after(()=>{
    if (old) Object.defineProperty(globalThis,'createImageBitmap',old);
    else Reflect.deleteProperty(globalThis,'createImageBitmap');
    app.destroy();api.dispose();
  });
  const load=(maxSize=512,opts={})=>api.loadModel(app,path,{maxSize,...opts});
  const unload=(model:Asset)=>{model.unload();app.assets.remove(model);};
  // The null backend never initializes GPU memory. PlayCanvas removes
  // destroyed buffers from its registry but leaves their byte totals unchanged.
  const buffers=()=>[device.buffers.size,device.textures.size];
  return {app,api,counts,control,buffers,load,unload,path};
}
function modelImage(edge=512){
  const png=makeMinimalPng();
  for (const at of [16,20]) new DataView(png.buffer).setUint32(at,edge);
  return png;
}

test('Concurrent GLB caps decode the original once in either order and return the requested sizes',async t=>{
  const {app,counts,load,unload}=modelGuest(t,makeFakeGlb([modelImage()]));
  for (const caps of [[128,256,512],[512,256,128]]) {
    const before={...counts};
    const models=await Promise.all(caps.map(size=>load(size)));
    assert.deepEqual(models.map(m=>m.resource.textures[0].resource.width),caps);
    assert.equal(counts.reads-before.reads,1);
    assert.equal(counts.decodes-before.decodes,3);
    assert.equal(counts.resizes-before.resizes,2);
    models.forEach(unload);
    assert.equal(counts.closed,counts.decodes);
    assert.equal(app.assets.list().length,0);
  }
});

test('Concurrent GLB upgrades from a live lower quality share a full decode and recover if it fails',async t=>{
  const {app,load,unload,control,counts}=modelGuest(t,makeFakeGlb([modelImage()]));
  const low=await load(128);
  const [medium,full]=await Promise.all([load(256),load(512)]);
  assert.equal(counts.reads,1);
  assert.equal(counts.resizes,1);
  assert.equal(counts.decodes,3);
  assert.deepEqual([low,medium,full].map(m=>m.resource.textures[0].resource.width),[128,256,512]);
  unload(medium);
  unload(full);
  control.before=async n=>{if(n===4) throw Error('full decode failed');};
  const next=load(256);
  await assert.rejects(load(512),/loading stopped/);
  const smaller=await next;
  assert.equal(smaller.resource.textures[0].resource.width,256);
  unload(smaller);
  unload(low);
  assert.equal(app.assets.list().length,0);
  assert.equal(counts.closed,counts.decodes-1);
});

test('Background and cancelled original GLB requests cannot enlarge a required decode',async t=>{
  const {counts,load,unload}=modelGuest(t,makeFakeGlb([modelImage()]));
  const [background,needed]=await Promise.all([load(512,{priority:'background'}),load(128)]);
  assert.equal(counts.resizes,0);
  assert.equal(needed.resource.textures[0].resource.width,128);
  unload(background);
  unload(needed);
  const controller=new AbortController();
  const large=load(512,{signal:controller.signal}),small=load(128);
  controller.abort();
  await assert.rejects(large,/aborted/);
  const only=await small;
  assert.equal(only.resource.textures[0].resource.width,128);
  assert.equal(counts.decodes,3);
  unload(only);
  assert.equal(counts.closed,3);
});

test('Cancelling the selected GLB size mid-decode leaves only the requested smaller model',async t=>{
  const {app,load,unload,counts,buffers,control}=modelGuest(t,makeFakeGlb([modelImage()]));
  const baseline=buffers();
  const stop=new AbortController();
  control.before=async n=>{if(n===1) stop.abort();};
  const small=load(128);
  await assert.rejects(load(512,{signal:stop.signal}),/aborted/);
  const live=await small;
  assert.equal(live.resource.textures[0].resource.width,128);
  assert.equal(counts.reads,1);
  unload(live);
  assert.equal(app.assets.list().length,0);
  assert.equal(counts.closed,counts.decodes);
  assert.deepEqual(buffers(),baseline);
});

test('A failed first or later image leaves no native geometry, even after a successful retry',async t=>{
  const {app,api,load,unload,control,buffers,counts}=modelGuest(t,makeFakeGlb([modelImage(),modelImage()]));
  const baseline=buffers();
  const bytes=()=>[app.stats.vramVertexBufferBytes,app.stats.vramIndexBufferBytes];
  const initial=bytes();
  for (const failAt of [1,2,1]){
    const start=counts.decodes;
    control.before=async n=>{if(n===start+failAt) throw Error('decoder stopped');};
    await assert.rejects(load(),/loading stopped/);
    assert.deepEqual(bytes(),initial);
    assert.deepEqual(buffers(),baseline);
    assert.equal(app.assets.list().length,0);
    assert.equal(api.getStats().encodedCachedBytes,0);
  }
  control.before=async()=>{};
  const model=await load();
  assert.ok(bytes()[0]>initial[0] && bytes()[1]>initial[1]);
  assert.equal(buffers()[0],baseline[0]+2);
  unload(model);
  assert.deepEqual(buffers(),baseline);
  assert.equal(counts.closed,3);
});

test('Cancelling a model drops queued images only for the last caller and isolates an immediate retry',async t=>{
  // Keep eight distinct decoder jobs even with byte-identical image sharing.
  const data=makeFakeGlb(Array.from({length:8},(_,i)=>{
    const image=modelImage();
    image[43]+=i;
    return image;
  }),[0,1,1,2,3,4,5,6,7]);
  const {app,load,unload,control,counts,buffers}=modelGuest(t,data);
  const baseline=buffers();
  for (const mode of ['cancel','share','retry']){
    let resume!:()=>void,notify!:()=>void;
    const gate=new Promise<void>(resolve=>{resume=resolve;});
    const started=new Promise<void>(resolve=>{notify=resolve;});
    const start=counts.decodes;
    control.before=async n=>{if(n===start+1){notify();await gate;}};
    const cancel=new AbortController();
    const first=load(512,{signal:cancel.signal,priority:'background'});
    const other=mode==='share'?load():null;
    await started;
    const removed=new Promise<void>(resolve=>app.assets.list().find(a=>a.type==='container')!.once('remove',()=>resolve()));
    cancel.abort();
    await assert.rejects(first,/aborted/);
    const retry=mode==='retry'?load():null;
    resume();
    if (other || retry) {
      const asset=await (other || retry);
      assert.equal(asset.resource.textures.length,9);
      assert.notEqual(asset.resource.textures[1].resource,asset.resource.textures[2].resource);
      unload(asset);
    }
    await removed;
    assert.equal(counts.decodes-start,mode==='cancel'?1:mode==='share'?8:9);
    assert.equal(counts.closed,counts.decodes);
    assert.equal(app.assets.list().length,0);
    assert.deepEqual(buffers(),baseline);
  }
});

test('Same-span GLB image aliases share native textures only with compatible color space and sampler',async t=>{
  const data=makeFakeGlb([modelImage()],[0,1,1,2],[0,0,0],[0,1,2]);
  const {app,api,load,unload,counts,path}=modelGuest(t,data);
  const model=await load();
  const [a,b,c,d]=model.resource.textures;
  assert.equal(counts.decodes,2);
  assert.equal(a,b);
  assert.notEqual(a.resource,c.resource);
  assert.equal(a.resource.getSource(),c.resource.getSource());
  assert.notEqual(a.resource.minFilter,c.resource.minFilter);
  assert.equal(a.resource.format,PIXELFORMAT_SRGBA8);
  assert.equal(d.resource.format,PIXELFORMAT_RGBA8);
  assert.deepEqual(model.resource.data.gltf.textures.map((v:{source:number})=>v.source),[0,1,1,2]);
  assert.deepEqual(await api.readBytes(path),data);
  unload(model);
  assert.equal(counts.closed,2);
  assert.equal(app.assets.list().length,0);
});

test('Equal bytes at distinct GLB offsets share textures without merging different payloads or sampling roles',async t=>{
  const images=Array.from({length:6},modelImage);
  images[4][43]++;
  images[5][images[5].length-1]++;
  const data=makeFakeGlb(images,undefined,undefined,[0,1,2,4,5]);
  const {app,load,unload,counts}=modelGuest(t,data);
  const model=await load();
  const [first,copy,sampler,linear,changed,tail]=model.resource.textures;
  assert.equal(counts.decodes,4);
  assert.equal(first,copy);
  assert.notEqual(sampler,first);
  assert.equal(sampler.resource.getSource(),first.resource.getSource());
  assert.equal(linear.resource.format,PIXELFORMAT_RGBA8);
  assert.notEqual(linear.resource.getSource(),first.resource.getSource());
  assert.notEqual(changed,first);
  assert.notEqual(tail,first);
  assert.deepEqual(model.resource.data.gltf.images.map((i:{bufferView:number})=>i.bufferView),[2,3,4,5,6,7]);
  unload(model);
  assert.equal(counts.closed,4);
  assert.equal(app.assets.list().length,0);
});

test('Native model accounting deduplicates mesh buffers and texture aliases across variants, pins and unloads',async t=>{
  const data=makeFakeGlb([modelImage(),modelImage()],[0,1,1],undefined,[0,1,2]);
  const {load,unload}=modelGuest(t,data);
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  t.after(runCleanups);
  const tracker=sdk.createResourceTracker();
  const low=await load(128), high=await load(512);
  const mesh=low.resource.data.renders[0].meshes[0];
  const geometry=mesh.vertexBuffer.numBytes+mesh.indexBuffer[0].numBytes;
  assert.equal(geometry,102); // Three UV pairs add 24 bytes to the triangle.
  assert.equal(high.resource.data.renders[0].meshes[0],mesh);
  const lowBytes=low.resource.textures[0].resource.gpuSize*2;
  const highBytes=high.resource.textures[0].resource.gpuSize*2;
  const stats=(total:number,pinned:number)=>{
    const s=tracker.getStats();
    assert.deepEqual([tracker.trackedBytes,s.gpuEstimatedBytes,s.categoryBytes.gpu,s.pinnedBytes],
      [total,total,total,pinned]);
  };
  const gpu={category:'gpu'};
  tracker.retain('low',low,gpu);
  tracker.retain('alias',low,gpu);
  stats(geometry+lowBytes,geometry+lowBytes);
  tracker.retain('high',high,gpu);
  const total=geometry+lowBytes+highBytes;
  stats(total,total);
  tracker.pin('low');
  tracker.release('low');tracker.release('alias');tracker.release('high');
  stats(total,geometry+lowBytes);
  unload(low);
  stats(geometry+highBytes,0);
  assert.equal(tracker.get('alias'),null);
  assert.ok(mesh.vertexBuffer);
  tracker.pin('high');
  stats(geometry+highBytes,geometry+highBytes);
  tracker.disposeAll();
  stats(0,0);
});

test('Implicit flat material survives the donor unloading while its quality replacement decodes',async t=>{
  const data=makeFakeGlb([modelImage()],undefined,undefined,undefined,true);
  const {app,load,unload,control,buffers}=modelGuest(t,data);
  const initial=buffers();
  const low=await load(128);
  const mesh=low.resource.data.renders[0].meshes[0];
  const material=low.resource.data.materials[low.resource.data.meshDefaultMaterials[mesh.id]];
  assert.equal(material.flatShading,true);
  control.before=async()=>unload(low);
  const high=await load(512);
  const replacement=high.resource.data.renders[0].meshes[0];
  const flat=high.resource.data.materials[high.resource.data.meshDefaultMaterials[replacement.id]];
  assert.equal(replacement,mesh);
  assert.ok(replacement.vertexBuffer);
  assert.notEqual(flat,material);
  assert.equal(flat.flatShading,true);
  const entity=high.resource.instantiateRenderEntity();
  assert.equal(entity.findComponent('render').meshInstances[0].material,flat);
  entity.destroy();
  unload(high);
  assert.deepEqual(buffers(),initial);
  assert.equal(app.assets.list().length,0);
});

test('Validated GLB layout survives draft delivery and counts mip sources by effective sampler and color space',async()=>{
  const plain=makeFakeGlb();
  const drafts=await prepareUniversalProjectAssets([{path:'simple.glb',bytes:plain}],[]);
  const entry=createUniversalDraftAssetByteSource(drafts).getDescriptor('simple.glb');
  assert.deepEqual(entry?.modelGpu,{geometryBytes:78,uint8Indices:0,images:[]});
  const session=await prepareUniversalSessionDraft([{path:'simple.glb',bytes:plain}],[]);
  assert.deepEqual(createCandidateAssetByteSource(session).list()[0].modelGpu,entry?.modelGpu);
  const images=Array.from({length:4},()=>makeMinimalPng());
  const data=makeFakeGlb(images,undefined,undefined,[0,1,2],true);
  const {modelGpu}=validateUniversalAssetBytes('model.glb',data,{strictSessionGlb:true});
  assert.deepEqual(modelGpu,{geometryBytes:78,uint8Indices:0,
    images:[0,0,0,3].map((source,i)=>({source,srgb:i<3,width:1,height:1,
      samplers:[2,0,0,1][i],mipmaps:i===0 || i===3}))});
  let checks=0;
  const summary=await decodeSessionGlbAsync(data,{profile:'universal',decodeImage:async()=>{
    checks++;
    return {width:1,height:1};
  }});
  assert.equal(checks,2,'identical color sources share validation, linear data stays separate');
  assert.equal(summary.decodedImageBytes,16,'all four original images still count against safety limits');
  const source=createMemoryAssetByteSource([{path:'model.glb',mimeType:'model/gltf-binary',bytes:data,byteLength:data.length,modelGpu}]);
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:source.list()});
  const api=new Function('window',script+';return window.StudyVerseAssets;')({addEventListener(){},removeEventListener(){}});
  const meta=api.getMetadata('model.glb');
  assert.deepEqual(meta.modelGpu,modelGpu);
  assert.doesNotMatch(script,/__glbImageSources|__jpegDimensions|__measureImages/);
  assert.ok(Object.isFrozen(meta.modelGpu.images));
  assert.ok(meta.modelGpu.images.every(Object.isFrozen));
  assert.ok(!("textureSizes" in meta.modelGpu));
  assert.ok(Object.isFrozen(meta.modelGpu));
  api.dispose();
});

test('Sequential GLB quality changes honor the encoded cache, revision, release and pressure',async t=>{
  const data=makeFakeGlb([modelImage()]);
  const {api,load,unload,counts,path}=modelGuest(t,data);
  const low=await load(64);
  assert.equal(api.getStats().encodedCachedBytes,data.length);
  (await api.readBytes(path)).fill(0);
  const high=await load(512);
  assert.equal(counts.reads,1);
  assert.equal(low.resource.data.renders[0].meshes[0],high.resource.data.renders[0].meshes[0]);
  const changed=await load(512,{revision:'other'});
  assert.equal(counts.reads,2);
  assert.notEqual(changed.resource.data.renders[0].meshes[0],high.resource.data.renders[0].meshes[0]);
  unload(changed);
  assert.ok(api.release(path));
  api.setMemoryPressure(true);
  const middle=await load(256);
  assert.equal(counts.reads,3);
  assert.equal(api.getStats().encodedCachedBytes,0);
  api.setMemoryPressure(false);
  const next=await load(128);
  assert.equal(counts.reads,4);
  assert.equal(api.getStats().encodedCachedBytes,data.length);
  for(const model of [low,high,middle,next]) unload(model);
  assert.equal(api.getStats().encodedCachedBytes,0);
});

test('A GLB above the per-entry cache budget remains transient across quality changes',async t=>{
  const data=makeFakeGlb([modelImage()]);
  const {api,load,unload,counts}=modelGuest(t,data,data.length);
  const low=await load(128),high=await load(512);
  assert.equal(counts.reads,2);
  assert.equal(api.getStats().encodedCachedBytes,0);
  unload(low);unload(high);
});

test('Partial readers use the broker without retaining a full-file cache',async()=>{
  const path='chunk.bin',manifest=[{path,mimeType:'application/octet-stream',byteLength:8}];
  for (const method of ['readRange','readRanges','streamBytes']) {
    const code=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest,methods:[method]});
    const requests:any[]=[];
    const host={parent:{postMessage(message:unknown){requests.push(message);}},addEventListener(){},removeEventListener(){}};
    const {api,receive}=new Function('window',code+';return {api:window.StudyVerseAssets,receive:__onAssetBrokerMessage};')(host);
    const range={offset:2,length:3};
    const read=()=>method==='readRange' ? api.readRange(path,2,3) : method==='readRanges'
      ? api.readRanges(path,[range]).then(([slice]:Uint8Array[])=>slice)
      : api.streamBytes(path,range).next().then(({value}:IteratorResult<Uint8Array>)=>value);
    for (let i=0;i<2;i++) {
      const pending=read();
      const message=requests.shift();
      assert.equal(message.type,'STUDYVERSE_ASSET_RANGE_REQUEST');
      assert.deepEqual([message.offset,message.length],[2,3]);
      receive({source:host.parent,data:{...message,type:'STUDYVERSE_ASSET_RANGE_RESPONSE',byteLength:3,totalByteLength:8,
        revision:'v1',buffer:Uint8Array.of(4,5,6).buffer}});
      assert.deepEqual(await pending,Uint8Array.of(4,5,6));
    }
    assert.equal(api.getStats().rangeReads,2);
    assert.equal(api.getStats().encodedCachedBytes,0);
    assert.equal(api.getStats().pendingRequests,0);
    api.dispose();
  }
});

test('Basic readers omit URL and lease stores and preserve transport and cache guarantees',async()=>{
  const manifest=[{path:'data.json',mimeType:'application/json',byteLength:2}];
  for(const methods of [['readJson'],['readText'],['readBytes'],['readBytes','acquireLease'],['getObjectUrl']]){
    const script=buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods,manifest});
    if(!methods.includes('getObjectUrl')) assert.doesNotMatch(script,/__cachedAssetUrls|__pendingUrlPromises|__joinEngineLoad|__cacheUrl/);
    if(!methods.includes('acquireLease')) assert.doesNotMatch(script,/__leasesByToken|__pinnedPaths/);
    if(methods[0]==='readText'||methods[0]==='readJson') assert.doesNotMatch(script,/__cachedEncodedEntries|__idleBytes|__requestRangeFromHost/);
    const sent:any[]=[];
    const w={parent:{postMessage(m:unknown){sent.push(m);}},addEventListener(){},removeEventListener(){}};
    const {api,receive}=new Function('window',script+';return {api:window.StudyVerseAssets,receive:__onAssetBrokerMessage};')(w);
    const path=manifest[0].path;
    const lease=api.acquireLease?.(path);
    const read=()=>api[methods[0]](path);
    const first=read(),second=read();
    assert.equal(sent.length,1);
    receive({source:w.parent,data:{...sent[0],type:'STUDYVERSE_ASSET_RESPONSE',byteLength:2,text:'{}',buffer:Uint8Array.of(123,125).buffer}});
    const [a,b]=await Promise.all([first,second]);
    assert.deepEqual(a,b);
    if(methods[0]==='readBytes'){
      assert.notEqual(a,b);
      a.fill(0);
      assert.deepEqual(await read(),Uint8Array.of(123,125));
      assert.equal(sent.length,1);
      if(lease){
        assert.equal(api.getStats().pinnedBytes,2);
        assert.equal(api.release(path),false);
        assert.equal(lease.release(),true);
      }
      assert.equal(api.release(path),true);
    }else if(methods[0]==='getObjectUrl') {
      assert.match(a,/^blob:/);assert.equal(api.getStats().cachedUrlCount,1);
      assert.equal(api.release(path),true);
    }else assert.deepEqual(a,methods[0]==='readJson'?{}:'{}');
    api.dispose();
    assert.equal(sent.length,1,'release and disposal need no messages after a completed read');
    assert.equal(api.getStats().cachedResourceCount,0);
    assert.equal(api.getStats().pendingRequests,0);
  }
});

test('A stale streamed LOD cannot unload a live shared PlayCanvas container',async t=>{
  const {app,api,unload,path,counts}=modelGuest(t,makeFakeGlb(),undefined,['far.glb']);
  const unloaded:Asset[]=[];
  let resume!:()=>void,staged!:()=>void,first=true;
  const gate=new Promise<void>(resolve=>{resume=resolve;});
  const loaded=new Promise<void>(resolve=>{staged=resolve;});
  const group=api.createStreamedLod([{distance:0,path},{distance:10,path:'far.glb'}],{
    async load(file:string,signal:AbortSignal){
      const model=await api.loadModel(app,file,{signal});
      if (file==='far.glb' && first) {first=false;staged();await gate;}
      return model;
    },
    show(){},
    unload(value:Asset){unloaded.push(value);unload(value);}
  });
  const near=await group.update(0);
  const stale=group.update(24);
  await Promise.race([stale,loaded]);
  assert.equal(await group.update(0),near);
  const active=await group.update(24);
  resume();await stale;
  assert.equal(counts.reads,2);
  assert.deepEqual(unloaded,[near]);
  assert.equal(active.loaded,true);
  assert.equal(app.assets.get(active.id),active);
  assert.equal(await group.update(24),active);
  group.dispose();
  assert.deepEqual(unloaded,[near,active]);
  assert.equal(app.assets.list().length,0);
});

test('An abort handler can dispose a streamed LOD before its replacement starts',async()=>{
  const manifest=['near','mid','far'].map(path=>({path,mimeType:'application/octet-stream',byteLength:1}));
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:['createStreamedLod'],manifest});
  const api=new Function('window',source+';return window.StudyVerseAssets;')({});
  const calls:string[]=[];
  const lod=api.createStreamedLod(manifest.map(({path},i)=>({path,distance:10*i})),{
    async load(path:string,signal:AbortSignal){
      calls.push(path);
      if (path==='mid') await new Promise<void>(resolve=>{
        signal.addEventListener('abort',()=>{lod.dispose();resolve();},{once:true});
      });
      return path;
    },
    show(){},unload(path:string){calls.push('drop '+path);}
  });
  await lod.update(0,'high');
  const mid=lod.update(15,'high');
  await Promise.resolve();
  await Promise.all([mid,lod.update(25,'high')]);
  assert.deepEqual(calls,['near','mid','drop near','drop mid']);
  api.dispose();
});

test('Streamed LOD without an SDK import follows the device tier and memory pressure',async()=>{
  const manifest=['near','far'].map(path=>({path,mimeType:'application/octet-stream',byteLength:1}));
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"t"',methods:['createStreamedLod'],manifest});
  assert.doesNotMatch(script,/__textureLimit|__loadContexts|__cachedEncodedEntries/);
  const host={parent:{postMessage(){}},addEventListener(){},removeEventListener(){}};
  const api=new Function('window','navigator',script+';return window.StudyVerseAssets;')(
    host,{deviceMemory:8,hardwareConcurrency:8});
  const lod=api.createStreamedLod([{path:'near',distance:0},{path:'far',distance:10}],
    {load:(path:string)=>path,show(){},unload(){}});
  assert.equal(await lod.update(8),'near');
  api.setMemoryPressure(true);
  assert.equal(await lod.update(8),'far');
  api.setMemoryPressure(false);
  assert.equal(await lod.update(8),'near');
  api.dispose();
});

test('Metadata and procedural LOD skip inline delivery, while dynamic readers keep it',()=>{
  const file={path:'image.png',mimeType:'image/png',byteLength:128*1024} as const;
  const dataBase64=Buffer.alloc(file.byteLength,5).toString('base64');
  for (const [call,metadata,needed] of [
    ['StudyVerseAssets.getStats()',false,false],['StudyVerseAssets.createLod(levels,{app})',false,false],
    ['typeof window.StudyVerseAssets !== "undefined" && StudyVerseAssets.getStats()',false,false],
    ['StudyVerseAssets.createStreamedLod(levels,callbacks)',true,false],
    ['StudyVerseAssets.loadProgressive({required:paths,load:p=>p})',true,false],
    ['StudyVerseAssets.getTextureLimit()',false,false],['StudyVerseAssets.setTextureQuality("high")',false,false],
    ['StudyVerseAssets.listManifest()',true,false],['StudyVerseAssets.release(path)',false,false],
    ['StudyVerseAssets.resolvePath(base,path)',false,false],['StudyVerseAssets.pin(path)',false,false],
    ['StudyVerseAssets.loadProgressive({required:paths,load:p=>StudyVerseAssets.readBytes(p)})',true,true],
    ['StudyVerseAssets.createStreamedLod(levels,{load:p=>StudyVerseAssets.loadTexture(app,p)})',true,true],
    ['StudyVerseAssets.readBytes(path)',true,true],['StudyVerseAssets[method]()',true,true],
  ] as const) {
    const html=buildMultiFileSandboxSrcDoc({framework:'vanilla',entryFile:'main.js',token:'test',publicItemPayload:{},
      sourceCode:'export function renderGame(ctx){return '+call+';}',assetManifest:[file],
      inlineAssets:[{path:file.path,mediaType:file.mimeType,byteLength:file.byteLength,sha256:'0'.repeat(64),dataBase64}]});
    assert.equal(acceptsAssetBytes(html),needed);
    assert.equal(html.includes(dataBase64),needed,call);
    assert.equal(html.includes(file.path),metadata,call);
  }
});

test('Inline delivery delays decoding until a consumer reads that asset and keeps one private copy',async t=>{
  const manifest=['one','two','unused'].map(path=>({path,mimeType:'text/plain',byteLength:4}));
  const methods=['readBytes','readRange','readArrayBuffer','readText','getObjectUrl','getMetadata'];
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest,methods});
  const {install,api}=new Function('window',script+';return {install:__installInlineAssets,api:window.StudyVerseAssets};')({
    addEventListener(){},removeEventListener(){}
  });
  t.after(()=>api.dispose());
  const decoded=t.mock.method(Uint8Array,'fromBase64');
  install(manifest.map(({path,mimeType})=>({path,mediaType:mimeType,dataBase64:'dGVzdA=='})));
  assert.equal(api.getStats().inlineCount,3);
  assert.equal(api.getMetadata('one').byteLength,4);
  await assert.rejects(api.readRange('one',2,4),/bounds/);
  await assert.rejects(api.readBytes('unused',{signal:AbortSignal.abort()}),/aborted/);
  assert.equal(decoded.mock.callCount(),0);
  const range=await api.readRange('one',1,2);
  assert.equal(new TextDecoder().decode(range),'es');
  range.fill(0);
  const bytes=await api.readBytes('one');
  assert.equal(new TextDecoder().decode(bytes),'test');
  bytes.fill(0);
  const buffer=await api.readArrayBuffer('one');
  structuredClone(buffer,{transfer:[buffer]});
  assert.equal(await api.readText('one'),'test');
  assert.equal(decoded.mock.callCount(),1);
  const url=await api.getObjectUrl('two');
  assert.match(url,/^blob:/);
  assert.equal(await api.readText('two'),'test');
  assert.equal(decoded.mock.callCount(),2);
  api.dispose();
  assert.equal(api.getStats().inlineCount,0);
  await assert.rejects(api.readBytes('unused'),/disposed/);
  assert.equal(decoded.mock.callCount(),2);
});

test('Guests decode inline assets with native strict Base64 and omit model hooks without GLBs',async()=>{
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest:[
    {path:'map.png',mimeType:'image/png',byteLength:1}
  ]});
  assert.doesNotMatch(script,/function __loadModelVariant|__limitModelImages|__jpegDimensions|\batob\(/);
  const {install,api}=new Function('window',script+';return {install:__installInlineAssets,api:window.StudyVerseAssets};')({
    addEventListener(){},removeEventListener(){}
  });
  const image={path:'map.png',mediaType:'image/png',dataBase64:'/w=='};
  install([image]);
  assert.deepEqual(await api.readBytes(image.path),Uint8Array.of(255));
  install([{...image,dataBase64:'/x=='}]);
  await assert.rejects(api.readBytes(image.path),SyntaxError,'reject nonzero padding bits on first read');
  await assert.rejects(api.readRange(image.path,0,1),SyntaxError);
  await assert.rejects(api.readText(image.path),SyntaxError);
  api.dispose();
});

test('Native image elements work without bitmap creation and still enforce texture limits',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'Image');
  let images=0;
  class LocalImage {
    width=512;
    height=512;
    onload!:()=>void;
    set src(url:string) {
      assert.match(url,/^blob:/);
      images++;
      queueMicrotask(()=>this.onload());
    }
  }
  Object.defineProperty(globalThis,'Image',{configurable:true,value:LocalImage});
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'Image',original);
    else Reflect.deleteProperty(globalThis,'Image');
  });
  for (const [known,bitmap] of [[true,false],[false,false],[true,true]]) {
    const {app,api,entry,counts}=textureGuest(512,known,bitmap);
    t.after(()=>{app.destroy();api.dispose();});
    const handler=app.loader.getHandler('texture') as TextureHandler;
    const initial=handler.parsers.length, before=images;
    const full=await api.loadTexture(app,entry.path);
    assert.ok(full.texture.getSource() instanceof LocalImage);
    assert.equal(images,before+1);
    assert.equal(counts.decodes,0);
    if (known) assert.equal(handler.parsers.length,initial);
    const linear=await api.loadTexture(app,entry.path,{srgb:false});
    if (known) assert.equal(handler.parsers.length,initial);
    assert.equal(linear.texture.getSource(),full.texture.getSource());
    assert.equal((app.assets.list()[0].file as {contents:unknown}).contents,null);
    if (!bitmap) {
      await assert.rejects(api.loadTexture(app,entry.path,{maxSize:128}),/texture limit/);
      assert.equal(app.assets.list().length,2);
    }
    full.dispose();linear.dispose();
    assert.equal(app.assets.list().length,0);
  }
});

test('The native PlayCanvas image parser reads local pixels with straight alpha and releases encoded bytes',async()=>{
  const {app,api,entry,counts}=textureGuest(512,true);
  Object.assign(app.graphicsDevice,{supportsImageBitmap:true});
  const old=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  let native=0;
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async (blob:Blob,opts:ImageBitmapOptions)=>{
    native++;
    assert.equal(blob.size,1);
    assert.equal(opts.premultiplyAlpha,'none');
    assert.equal(opts.colorSpaceConversion,'none');
    return {width:512,height:512,close(){counts.closed++;}};
  }});
  try {
    const handler=app.loader.getHandler('texture') as TextureHandler;
    const initial=handler.parsers.length;
    const full=await api.loadTexture(app,entry.path,{srgb:false});
    assert.equal(handler.parsers.length,initial);
    assert.equal(full.texture.format,PIXELFORMAT_RGBA8);
    const url=app.assets.list()[0].getFileUrl()!;
    assert.equal(app.loader.getFromCache(url,'texture'),full.texture);
    assert.equal((app.assets.list()[0].file as {contents:unknown}).contents,null);
    assert.equal(native,1);
    assert.equal(counts.decodes,0);
    const variant=await api.loadTexture(app,entry.path,{srgb:true,mipmaps:false});
    assert.equal(handler.parsers.length,initial,'a shared bitmap needs no extra parser');
    assert.equal(variant.texture.format,PIXELFORMAT_SRGBA8);
    assert.equal(variant.texture.mipmaps,false);
    assert.equal(variant.texture.getSource(),full.texture.getSource());
    assert.equal(counts.loads,2);
    variant.dispose();
    assert.equal(counts.closed,0);
    const small=await api.loadTexture(app,entry.path,{maxSize:128});
    assert.equal(small.width,128);
    assert.equal(handler.parsers.length,initial);
    assert.equal(native,1);
    full.dispose();small.dispose();
    assert.equal(counts.closed,2);
  } finally {
    if (old) Object.defineProperty(globalThis,'createImageBitmap',old);
    else Reflect.deleteProperty(globalThis,'createImageBitmap');
    app.destroy();api.dispose();
  }
});

test('Removing a native raster during decode closes the late bitmap and leaves a fresh retry usable',async t=>{
  const {app,api,entry,counts}=textureGuest(64,true);
  Object.assign(app.graphicsDevice,{supportsImageBitmap:true});
  const prior=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  t.after(()=>{
    if (prior) Object.defineProperty(globalThis,'createImageBitmap',prior);
    else Reflect.deleteProperty(globalThis,'createImageBitmap');
    app.destroy();api.dispose();
  });
  let ready!:()=>void;
  const started=new Promise<void>(resolve=>{ready=resolve;});
  let resume!:()=>void;
  const gate=new Promise<void>(resolve=>{resume=resolve;});
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>{
    ready();await gate;
    return {width:64,height:64,close(){counts.closed++;}};
  }});
  const pending=api.loadTexture(app,entry.path);
  await started;
  const retired=app.assets.list()[0];
  retired.unload();
  await assert.rejects(pending,/stopped/);
  const retry=api.loadTexture(app,entry.path);
  resume();
  const fresh=await retry;
  assert.equal(counts.closed,1);
  assert.equal(retired.loaded,false);
  assert.equal(app.assets.list().length,1);
  assert.equal(app.assets.list()[0].resource,fresh.texture);
  fresh.dispose();
  assert.equal(counts.closed,2);
});

// Exercise the native PlayCanvas container, mesh and texture handlers with
// deterministic broker deliveries. Only the browser image decoder is stubbed.
function streamedModel(t:TestContext,budgetMiB:number,images=[modelImage(2048)]){
  const path='world.glb';
  const bytes=makeFakeGlb(images);
  const manifest=[validateUniversalAssetBytes(path,bytes,{strictSessionGlb:true})];
  const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest});
  const env=nativeAppTest(source+`
    window.deliver=__onAssetBrokerMessage;
    const createImageBitmap=async (image,options)=>{
      const source=image.parts?.[0];
      const width=image.width ?? new DataView(source.buffer,source.byteOffset).getUint32(16);
      return {width:options.resizeWidth??width,height:options.resizeHeight??width,close(){}};
    };
  `);
  Object.assign(env.device,{maxTextureSize:4096,_isImageBrowserInterface:()=>true,supportsImageBitmap:false});
  const {sdk,mockWindow}=env;
  const counts={reads:0,beforeReply:()=>{},deliver:(send:()=>void)=>queueMicrotask(send)};
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:budgetMiB*1024**2};
  const deliver=mockWindow.deliver as (event:unknown)=>void;
  mockWindow.parent={postMessage(message:{type:string}){
    if (message.type!=='STUDYVERSE_ASSET_REQUEST') return;
    counts.reads++;
    counts.beforeReply();
    counts.deliver(()=>deliver({source:mockWindow.parent,data:{...message,type:'STUDYVERSE_ASSET_RESPONSE',
      byteLength:bytes.byteLength,buffer:bytes.slice().buffer}}));
  }};
  const app=env.create();
  const api=mockWindow.StudyVerseAssets as {
    release(path:string):boolean;
    setTextureQuality(mode:string):void;
    loadModel(app:AppBase,path:string,opts:object):Promise<Asset>;
    dispose():void;
  };
  api.setTextureQuality('original');
  t.after(()=>{app.destroy();api.dispose();env.runCleanups();});
  const zones=[{id:'model',requiredAssets:[path]},{id:'empty'},{id:'near',neighbors:['model']}];
  function world(options={}){
    return sdk.createWorldStreamer({app,manageGpuAssets:true,zones,
      loadAsset(key:string,signal:AbortSignal,priority:string,revision:string){
        return api.loadModel(app,key,{signal,priority,revision});
      },...options});
  }
  const uploads:number[]=[];
  app.assets.on('load',(asset:Asset)=>{
    if (asset.type==='texture') uploads.push((asset.resource as {width:number}).width);
  });
  return {api,sdk,world,path,counts,uploads,app};
}

test('Two worlds share native model residency without bypassing revision, estimate or ownership checks',async t=>{
  const {world,path,counts}=streamedModel(t,48);
  const first=world();
  await first.transitionTo('model');
  const asset=first.getResource(path);
  assert.ok(first.getZoneState().gpuBytes>20*1024**2);
  for (const options of [{revision:'new'},{gpuBytes:()=>24*1024**2}]){
    const other=world(options);
    await other.transitionTo('near');
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.equal(other.getResource(path),null);
    other.dispose();
  }
  const second=world();
  await second.transitionTo('near');
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(second.getResource(path),asset);
  assert.equal(counts.reads,1);
  first.dispose();
  assert.equal(asset.loaded,true);
  await second.transitionTo('model');
  assert.equal(second.getResource(path),asset);
  second.dispose();
  assert.equal(asset.loaded,false);
});

for (const mode of ['exact','short','modified','custom']) test(
  'World reserves only reusable native GLB parts with '+mode+' budget or sampler state',async t=>{
    const {app,api,sdk,world,path,counts}=streamedModel(t,96,[modelImage(2048),modelImage(1024)]);
    const tracker=sdk.createResourceTracker();
    const w=world(mode==='custom'?{gpuBytes:()=>12*1024**2}:{});
    await w.transitionTo('model');
    const old=w.getResource(path);
    const mesh=old.resource.data.renders[0].meshes[0];
    const [large,unchanged]=old.resource.textures.map((a:Asset)=>a.resource);
    const original=w.getZoneState().gpuBytes;
    assert.equal(original,large.gpuSize+unchanged.gpuSize+102);
    await w.transitionTo('empty');
    await new Promise(resolve=>setTimeout(resolve,40));
    if(mode==='modified') unchanged.flipY=!unchanged.flipY;
    // One new 1024 map fits exactly. Neither a second map nor the mesh fits.
    tracker.retain('other',{}, {bytes:72*1024**2-original-unchanged.gpuSize+(mode==='short'?1:0)});
    api.setTextureQuality('performance');
    await w.transitionTo('model');
    const next=w.getResource(path);
    assert.equal(counts.reads,mode==='exact'?1:2);
    assert.equal(next.resource.data.renders[0].meshes[0]===mesh,mode==='exact');
    assert.equal(next.resource.textures[1].resource===unchanged,mode==='exact');
    assert.equal(old.loaded,false);
    assert.equal(w.getZoneState().gpuBytes,next.resource.textures[1].resource.gpuSize*2+102);
    w.dispose();tracker.disposeAll();
    assert.equal(app.assets.list().length,0);
  });

for (const cancel of [false,true]) test(
  'Borrowed GLB parts survive the original world until the neighbor '+(cancel?'cancels':'loads'),async t=>{
    const {app,api,sdk,world,path,counts}=streamedModel(t,96,[modelImage(2048),modelImage(1024)]);
    const first=world(),next=world(),tracker=sdk.createResourceTracker();
    await first.transitionTo('model');
    const donor=first.getResource(path),map=donor.resource.textures[1].resource;
    tracker.retain('other',{}, {bytes:37*1024**2});
    api.setTextureQuality('performance');
    assert.equal(api.release(path),true);
    let reply:(()=>void)|undefined;
    counts.deliver=send=>{reply=send;};
    await next.transitionTo('near');
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.ok(reply,'incremental allocation fits the prefetch budget');
    first.dispose();
    assert.equal(donor.loaded,true);
    if (cancel) {
      next.dispose();
      reply();
      await new Promise(resolve=>setTimeout(resolve,0));
      assert.equal(donor.loaded,false);
      assert.equal(app.assets.list().length,0);
      tracker.disposeAll();
      return;
    }
    reply();
    await next.transitionTo('model');
    const model=next.getResource(path);
    assert.equal(model.resource.textures[1].resource,map);
    assert.equal(model.resource.textures[0].resource.width,1024);
    assert.equal(donor.loaded,false);
    next.dispose();tracker.disposeAll();
    assert.equal(app.assets.list().length,0);
  });

test('A managed quality switch borrows native meshes only when the incremental allocation fits',async t=>{
  const {api,sdk,world,path,counts}=streamedModel(t,96);
  for (const tight of [false,true]){
    const tracker=sdk.createResourceTracker();
    const w=world();
    api.setTextureQuality('original');
    await w.transitionTo('model');
    const old=w.getResource(path),mesh=old.resource.renders[0].resource.meshes[0];
    assert.equal(old.resource.textures[0].resource.width,2048);
    await w.transitionTo('empty');
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.equal(w.getResource(path),null);
    if (tight) tracker.retain('other',{}, {bytes:50*1024**2});
    const before=counts.reads;
    api.setTextureQuality('performance');
    await w.transitionTo('model');
    const next=w.getResource(path);
    assert.equal(next.resource.textures[0].resource.width,1024);
    assert.equal(next.resource.renders[0].resource.meshes[0]===mesh,!tight);
    assert.equal(counts.reads-before,tight?1:0);
    assert.equal(old.loaded,false);
    assert.ok(w.getZoneState().gpuBytes<6*1024**2);
    w.dispose();tracker.disposeAll();
    assert.equal(next.loaded,false);
  }
});

test('A quality drop during the first managed GLB transfer selects the smaller upload before parsing',async t=>{
  const {api,world,path,counts}=streamedModel(t,96);
  const w=world();
  counts.beforeReply=()=>api.setTextureQuality('performance');
  await w.transitionTo('model');
  const model=w.getResource(path);
  assert.equal(counts.reads,1);
  assert.equal(model.resource.textures[0].resource.width,1024);
  assert.equal(model.file.url,'studyverse-local/'+path);
  assert.ok(w.getZoneState().gpuBytes<6*1024**2);
  w.dispose();
  assert.equal(model.loaded,false);
});

for (const prior of [512,1024]) test('A later GLB transfer reselects before parsing with a live '+prior+'px model',async t=>{
  const {api,app,path,counts,uploads,world}=streamedModel(t,96);
  const old=await api.loadModel(app,path,{maxSize:prior});
  assert.equal(api.release(path),true);
  const a=world(),b=world();
  counts.beforeReply=()=>api.setTextureQuality('performance');
  await Promise.all([a.transitionTo('model'),b.transitionTo('model')]);
  const next=a.getResource(path);
  assert.equal(next,b.getResource(path));
  assert.equal(next===old,prior===1024);
  assert.equal(next.resource.textures[0].resource.width,1024);
  assert.deepEqual(uploads,prior===1024?[1024]:[512,1024]);
  assert.equal(counts.reads,2);
  a.dispose();b.dispose();
  if (old.loaded) {old.unload();app.assets.remove(old);}
  assert.equal(app.assets.list().length,0);
});

for (const cancel of [false,true]) test('A later GLB respects live fixed callers and reuses the transfer, cancel '+cancel,async t=>{
  const {api,app,path,counts,uploads}=streamedModel(t,96);
  const old=await api.loadModel(app,path,{maxSize:512});
  api.release(path);
  const controller=new AbortController();
  let reply!:()=>void;
  counts.deliver=send=>{reply=send;};
  const automatic=api.loadModel(app,path,{});
  const fixed=api.loadModel(app,path,{original:true,signal:controller.signal});
  if (cancel) {
    const rejected=assert.rejects(fixed,/aborted/);
    controller.abort();await rejected;
  }
  api.setTextureQuality('performance');
  reply();
  const next=await automatic;
  assert.deepEqual(uploads,cancel?[512,1024]:[512,2048,1024]);
  assert.equal(counts.reads,2);
  api.setTextureQuality('original');
  assert.equal(await api.loadModel(app,path,{maxSize:1024}),next);
  for (const asset of cancel?[old,next]:[old,next,await fixed]) {
    asset.unload();app.assets.remove(asset);
  }
  assert.equal(app.assets.list().length,0);
});

test('A pending native GLB has a single world reservation until its last caller settles',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const tick=async()=>{t.mock.timers.tick(20);await new Promise<void>(resolve=>setImmediate(resolve));};
  const {world,path,counts}=streamedModel(t,48);
  const first=world(),second=world(),different=world({revision:'other'});
  let reply!:()=>void;
  counts.deliver=send=>{reply=send;};
  await first.transitionTo('near');await tick();
  await second.transitionTo('near');await tick();
  assert.deepEqual(second.getZoneState().loadingZones,['model']);
  first.dispose();await tick();
  await different.transitionTo('near');await tick();
  assert.deepEqual(different.getZoneState().loadingZones,[]);
  assert.equal(counts.reads,1);
  // PlayCanvas schedules its own container parse after broker delivery.
  t.mock.timers.reset();
  reply();
  await second.transitionTo('model');
  const asset=second.getResource(path);
  assert.equal(asset.loaded,true);
  assert.equal(counts.reads,1);
  second.dispose();different.dispose();
  assert.equal(asset.loaded,false);
});

test('Private native containers retire their unique registry entries on unload',async t=>{
  for (const images of [[],[modelImage()]]) {
    const {app,api,path,load,unload,buffers}=modelGuest(t,makeFakeGlb(images));
    const shared=await load();
    const initial=app.assets.list().length, gpu=buffers();
    for (let i=0;i<16;i++) {
      const options={maxSize:512,shared:false};
      const pending=api.loadModel(app,path,options);
      options.shared=true; // Reusing caller options must not change ownership mid-load.
      const asset=await pending;
      assert.equal(app.assets.get(asset.id),asset);
      asset.unload();
      assert.equal(app.assets.get(asset.id),undefined);
      assert.equal(app.assets.list().length,initial);
      assert.deepEqual(buffers(),gpu);
    }
    assert.equal(await load(),shared);
    unload(shared);
    assert.equal(app.assets.list().length,0);
  }
});

test('A geometry-only GLB uses the native container without any image or buffer view hooks',async t=>{
  const bytes=makeFakeGlb();
  const manifest=[validateUniversalAssetBytes('mesh.glb',bytes,{strictSessionGlb:true})];
  const script=buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest});
  assert.doesNotMatch(script,/function __loadModelVariant|__limitModelImages|__measureImages/);
  const {app,load,unload,counts,api}=modelGuest(t,bytes);
  const hooks:string[]=[];
  app.assets.on('load:start',(asset:Asset)=>{
    if (asset.type==='container') hooks.push(...Object.keys(asset.options??{}));
  });
  const [first,second]=await Promise.all([load(128),load(512)]);
  assert.equal(first,second);
  assert.deepEqual(hooks,[]);
  assert.equal(counts.reads,1);
  assert.equal(counts.decodes,0);
  assert.equal(api.supportsTextureQuality,false);
  assert.ok(first.resource.data.renders[0].meshes[0].vertexBuffer);
  unload(first);
  assert.equal(app.assets.list().length,0);
});

for (const mode of ['shared','fixed cancels first','fixed joins then cancels','fixed stays']) test(
  'An automatic GLB quality drop respects only live fixed loads when '+mode,async t=>{
    const {api,world,path,counts,uploads,app,sdk}=streamedModel(t,96);
    const a=world(),b=world(),cancel=new AbortController();
    let reply!:()=>void;
    counts.deliver=send=>{reply=send;};
    const fixed=()=>api.loadModel(app,path,{original:true,signal:cancel.signal});
    let extra=mode==='fixed cancels first'?fixed():null;
    const first=a.transitionTo('model'),second=b.transitionTo('model');
    await new Promise<void>(resolve=>setImmediate(resolve));
    if (!extra && mode!=='shared') extra=fixed();
    if (extra && mode!=='fixed stays') {
      const rejected=assert.rejects(extra,/aborted/);
      cancel.abort();
      await rejected;
    }
    api.setTextureQuality('performance');
    reply();
    const tracker=sdk.createResourceTracker();
    if (mode==='fixed stays') tracker.retain('original',await extra,{category:'gpu'});
    await Promise.all([first,second]);
    assert.equal(a.getResource(path),b.getResource(path));
    assert.equal(a.getResource(path).resource.textures[0].resource.width,1024);
    assert.equal(counts.reads,1);
    assert.deepEqual(uploads,mode==='fixed stays'?[2048,1024]:[1024]);
    a.dispose();b.dispose();
    if (mode==='fixed stays') assert.ok((await extra)?.loaded);
    tracker.disposeAll();
    assert.equal(app.assets.list().length,0);
  });

test('A smaller GLB reuses original pixels through unload and never cascades reductions',async t=>{
  const {app,counts,load,unload,control}=modelGuest(t,makeFakeGlb([modelImage()]));
  const full=await load();
  const original=full.resource.textures[0].resource;
  let finish!:()=>void,started!:()=>void;
  const resizing=new Promise<void>(resolve=>{started=resolve;});
  control.before=async()=>{
    started();
    await new Promise<void>(resolve=>{finish=resolve;});
  };
  const lower=load(256);
  await resizing;
  assert.equal(counts.resizes,1);
  assert.equal(original.getSource().width,512);
  unload(full);
  assert.equal(counts.closed,0);
  control.before=async()=>{};
  finish();
  const medium=await lower;
  assert.equal(medium.resource.textures[0].resource.width,256);
  assert.equal(counts.closed,1);
  const small=await load(128);
  assert.equal(counts.resizes,1);
  assert.equal(counts.decodes,3);
  assert.equal(counts.reads,1);
  unload(medium);unload(small);
  assert.equal(counts.closed,3);
  assert.equal(app.assets.list().length,0);
});

test('A refused native GLB resize can fall back without releasing the original',async t=>{
  const {load,unload,counts,control}=modelGuest(t,makeFakeGlb([modelImage()]));
  const original=await load();
  control.before=async n=>{if (n===2) throw Error('Unsupported image source');};
  const small=await load(256);
  assert.equal(counts.resizes,1);
  assert.equal(counts.decodes,3);
  assert.equal(counts.reads,1);
  assert.equal(counts.closed,0);
  assert.equal(small.resource.textures[0].resource.width,256);
  assert.equal(original.resource.textures[0].resource.width,512);
  unload(small);unload(original);
  assert.equal(counts.closed,2);
});

test('Cancelled small GLB request leaves no superseded variant for automatic callers',async t=>{
  const {api,app,path,counts,uploads,world}=streamedModel(t,96);
  const controller=new AbortController();
  let reply!:()=>void;
  counts.deliver=send=>{reply=send;};
  const cancelled=assert.rejects(api.loadModel(app,path,{maxSize:512,signal:controller.signal}),/aborted/);
  const w=world(),next=w.transitionTo('model');
  await new Promise<void>(resolve=>setImmediate(resolve));
  controller.abort();await cancelled;
  api.setTextureQuality('performance');
  reply();await next;
  assert.equal(w.getResource(path).resource.textures[0].resource.width,1024);
  assert.deepEqual(uploads,[1024]);
  w.dispose();
  assert.equal(app.assets.list().length,0);
});

for (const filter of [9728,9729,9984,9985,9986,9987,undefined]) test(
  'GLB filter '+filter+' allocates only the required PlayCanvas mip levels',async t=>{
    const bytes=makeFakeGlb([modelImage()],[0],[0],[0],false,[filter]);
    const {api,path,load,unload,app}=modelGuest(t,bytes);
    const mipmaps=filter!==9728 && filter!==9729;
    assert.equal(api.getMetadata(path).modelGpu.images[0].mipmaps,mipmaps);
    const full=await load(),small=await load(256);
    for (const model of [full,small]) {
      const texture=model.resource.textures[0].resource;
      assert.equal(texture.mipmaps,mipmaps);
      assert.equal(texture.numLevels,mipmaps ? 1+Math.log2(texture.width) : 1);
      if (!mipmaps) assert.equal(texture.gpuSize,4*texture.width**2);
      unload(model);
    }
    assert.equal(app.assets.list().length,0);
  });

test('A shared GLB source retains mips when a later alias needs them',async t=>{
  const bytes=makeFakeGlb([modelImage()],[0,0,1],[0,0],[0,1,2],false,[9729,9987]);
  const {api,path,load,unload,counts}=modelGuest(t,bytes);
  const images=api.getMetadata(path).modelGpu.images;
  assert.deepEqual(images.map((i:{samplers:number})=>i.samplers),[2,0]);
  assert.equal(images[0].mipmaps,true);
  const model=await load();
  const [a,b,c]=model.resource.textures;
  assert.equal(counts.decodes,1);
  assert.equal(a,b);
  assert.notEqual(a.resource,c.resource);
  assert.notEqual(a.resource.minFilter,c.resource.minFilter);
  assert.equal(c.resource.numLevels,10);
  unload(model);
  assert.equal(counts.closed,1);
});

test('One native buffer hook gates a textured GLB with 512 views',async t=>{
  const bytes=makeFakeGlb([modelImage()],undefined,undefined,undefined,false,undefined,508);
  const {app,load,unload,buffers,control}=modelGuest(t,bytes);
  let buffersSeen=0,views=0;
  app.assets.on('load:start',(asset:Asset)=>{
    if(asset.type!=='container') return;
    const options=asset.options as any;
    if (options.bufferView) views++;
    const callback=options.buffer.processAsync;
    options.buffer.processAsync=(...args:unknown[])=>{buffersSeen++;return callback(...args);};
  });
  const baseline=buffers();
  control.before=async()=>{assert.deepEqual(buffers(),baseline);};
  const model=await load();
  assert.equal(model.resource.data.gltf.bufferViews.length,512);
  assert.equal(buffersSeen,1);
  assert.equal(views,0);
  assert.equal(model.resource.renders[0].resource.meshes[0].vertexBuffer.numBytes,96);
  unload(model);
  assert.deepEqual(buffers(),baseline);
});


test('Asset transfer diagnostics pull on demand and stop after the last visible viewer',async t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const store=createRuntimeDiagnosticsStore();
  const bytes=new Uint8Array(1024),path='test.bin';
  const source=createMemoryAssetByteSource([{path,mimeType:'application/octet-stream',byteLength:bytes.length,bytes}]);
  let readCount=0, delivered=0, updates=0;
  let dispatch!:(event:MessageEvent)=>void;
  const target={postMessage(message:unknown){
    assert.equal((message as {type:string}).type,'STUDYVERSE_ASSET_RESPONSE');
    delivered++;
  }};
  const broker=attachScopedAssetBroker({
    source, token:'load', getExpectedWindow:()=>target, maxConcurrentRequests:4,
    hostWindow:{addEventListener:(_,fn)=>{dispatch=fn;},removeEventListener(){}},
    bindAssetStats:read=>store.bindAssetStats(()=>{readCount++;return read();})
  });
  t.after(()=>broker.dispose());
  const send=(id:number)=>dispatch({source:target,origin:'null',data:{
    type:'STUDYVERSE_ASSET_REQUEST',token:'load',version:ASSET_BROKER_PROTOCOL_VERSION,
    mode:'bytes',requestId:'r'+id,path
  }} as unknown as MessageEvent);
  const offStatus=store.subscribe(()=>updates++);
  for(let i=0;i<128;i+=4){
    for(let j=0;j<4;j++)send(i+j);
    await new Promise<void>(resolve=>setImmediate(resolve));
  }
  t.mock.timers.tick(3000);
  assert.equal(delivered,128);
  assert.equal(readCount,0);
  assert.equal(updates,1);
  for(let i=128;i<133;i++)send(i);
  const snapshot=store.getSnapshot();
  assert.deepEqual([snapshot.activeRequests,snapshot.queuedRequests,snapshot.transferReservedBytes],[4,1,4096]);
  assert.equal(readCount,1);
  const active:number[]=[];
  const a=store.subscribe(s=>active.push(s.activeRequests),{transfers:true});
  const b=store.subscribe(()=>{},{transfers:true});
  assert.equal(readCount,3);
  await new Promise<void>(resolve=>setImmediate(resolve));
  t.mock.timers.tick(1000);
  assert.equal(readCount,4);
  assert.deepEqual(active,[4,0]);
  a();a();t.mock.timers.tick(1000);
  assert.equal(readCount,5);
  b();t.mock.timers.tick(2000);
  assert.equal(readCount,5);
  const off=store.subscribe(()=>{},{transfers:true});
  store.reset(2);
  t.mock.timers.tick(3000);
  assert.equal(readCount,6);
  const detach=store.bindAssetStats(()=>({activeCount:2,queuedCount:1,inFlightBytes:50,supportsRanges:true}));
  broker.dispose();
  assert.equal(store.getSnapshot().activeRequests,2);
  detach();
  assert.equal(store.getSnapshot().activeRequests,0);
  off();offStatus();
});
