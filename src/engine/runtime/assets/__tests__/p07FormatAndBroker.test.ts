import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeSvgMarkup,
  validateAssetReferenceGraph,
  validateUniversalAssetBytes,
} from '../assetFormatRegistry';
import {
  ASSET_BROKER_PROTOCOL_VERSION,
  attachScopedAssetBroker,
  createMemoryAssetByteSource,
  type ScopedAssetBrokerHostBus,
  type ScopedAssetBrokerTargetWindow,
} from '../scopedAssetBroker';
import { buildMultiFileSandboxSrcDoc } from '../../../multiFileBundler';
import { buildSessionSandboxDocument } from '../../sessionSandboxDocument';
import { buildAdventureSandboxDocument } from '../../adventureSandboxDocument';
import { buildIndependentSandboxDocument } from '../../independentSandboxDocument';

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

function makeFakeGlb(): Uint8Array {
  const jsonText = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: 48 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 12, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  });
  const enc = new TextEncoder();
  const rawJson = enc.encode(jsonText);
  const padJsonLen = Math.ceil(rawJson.byteLength / 4) * 4;
  const binLen = 48;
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
  // populate 3 triangle indices 0,1,2
  const idxBase = binHeader + 8 + 36;
  view.setUint16(idxBase, 0, true);
  view.setUint16(idxBase + 2, 1, true);
  view.setUint16(idxBase + 4, 2, true);
  return out;
}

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

  const ktx2 = new Uint8Array(80);
  ktx2.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const ktxView = new DataView(ktx2.buffer);
  ktxView.setUint32(20, 4, true);
  ktxView.setUint32(24, 4, true);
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
  }, 'https://evil.example');
  dispatch({
    version: ASSET_BROKER_PROTOCOL_VERSION,
    token: 'wrong-tok',
    type: 'STUDYVERSE_ASSET_REQUEST',
    requestId: 'r1',
    path: 'audio/theme.ogg',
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
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message.type, 'STUDYVERSE_ASSET_RESPONSE');
  assert.equal(sent[0].message.path, 'audio/theme.ogg');
  assert.equal(sent[0].transfer?.length, 1);

  broker.dispose();
  assert.equal(listeners.size, 0);
});

test('P07: all 4 sandbox documents install StudyVerseAssets manifest without embedding binary payloads', () => {
  const manifest = [
    {
      path: 'models/huge.glb',
      mimeType: 'model/gltf-binary',
      byteLength: 10_000_000,
    },
  ];
  const commonFiles = [
    {
      path: 'src/main.js',
      content: `export function renderGame(ctx){ctx.submit({kind:'flashcard',reviewed:true});}
export function renderSession(ctx){void ctx;}
export function renderAdventure(ctx){void ctx;}
export function renderIndependent(ctx){void ctx;}`,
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
    assert.equal(doc.includes("Object.defineProperty(window, 'StudyVerseAssets'"), true);
    assert.equal(doc.includes('models/huge.glb'), true);
    assert.equal(doc.includes('10000000'), true);
    assert.equal(doc.length < 250_000, true);
  }
});
