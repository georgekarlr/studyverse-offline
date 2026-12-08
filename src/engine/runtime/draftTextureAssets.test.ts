import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraftTextureSelection,DRAFT_TEXTURE_LIMITS,readDraftTexture } from './draftTextureAssets';
import type { PreparedCandidateAsset } from './assetPreflight';
import { createP05TextureFixture } from '../../../tests/browser/p05TextureFixture';
const saved=(path:string,size:number):PreparedCandidateAsset=>({descriptor:{path,mediaType:'image/png',byteLength:size,sha256:'a'.repeat(64)},bytes:new Uint8Array()});
test('draft texture selection uses explicit paths and validates before reading',()=>{
  const assets=[saved('assets/texture.png',64)];
  assert.equal(validateDraftTextureSelection('assets/texture.png',128,assets,[]),'assets/texture.png');
  for(const path of ['../texture.png','assets/Texture.png','assets/texture.jpg','assets/texture.png?x'])assert.throws(()=>validateDraftTextureSelection(path,128,assets,[]));
  assert.throws(()=>validateDraftTextureSelection('assets/texture.png',128,[],['assets/TEXTURE.png']),/conflicts/i);
});
test('temporary texture count and byte caps allow replacement, not excess assets',()=>{
  const {maxFileBytes}=DRAFT_TEXTURE_LIMITS.assets;
  const existing=[saved('a.png',maxFileBytes),saved('b.png',maxFileBytes)];
  assert.equal(validateDraftTextureSelection('a.png',maxFileBytes,existing,[]),'a.png');
  assert.throws(()=>validateDraftTextureSelection('c.png',1,existing,[]),/total/i);
  assert.throws(()=>validateDraftTextureSelection('a.png',maxFileBytes+1,[],[]),/256 KiB/i);
  assert.throws(()=>validateDraftTextureSelection('e.png',1,['a','b','c','d'].map(x=>saved(x+'.png',1)),[]),/four/i);
});
test('oversized files are rejected before allocating a read buffer',async()=>{
  let reads=0;
  await assert.rejects(()=>readDraftTexture(createP05TextureFixture(),[],'a.png',{size:DRAFT_TEXTURE_LIMITS.assets.maxFileBytes+1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}}),/256 KiB/i);
  assert.equal(reads,0);
});

import { validateSessionAssetSelection, readDraftCategoryAsset } from './draftTextureAssets';
import { SESSION_ASSET_LIMITS } from './sessionAssetInspection.js';
import { createSessionStarter } from './sessionAuthoring';

function validTriangleGlbDraft(): Uint8Array {
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  const bin = new Uint8Array(36);
  new Float32Array(bin.buffer).set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const j = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(28 + j + 36);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, j, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + j);
  out.set(json, 20);
  view.setUint32(20 + j, 36, true);
  view.setUint32(24 + j, 0x004e4942, true);
  out.set(bin, 28 + j);
  return out;
}

const VALID_PNG_1X1_DRAFT = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

test('Session asset selection allows PNG and GLB up to 1 MiB each / 1.5 MiB total and rejects conflicts or oversized files', async () => {
  const { maxFileBytes } = SESSION_ASSET_LIMITS.assets;
  const existing = [saved('assets/tile.png', maxFileBytes)];
  assert.equal(validateSessionAssetSelection('assets/hero.glb', 512 * 1024, existing, []), 'assets/hero.glb');
  assert.throws(() => validateSessionAssetSelection('assets/hero.glb', 512 * 1024 + 1, existing, []), /1\.5 MiB/i);
  assert.throws(() => validateSessionAssetSelection('assets/huge.glb', maxFileBytes + 1, [], []), /1 MiB/i);
  assert.throws(() => validateSessionAssetSelection('assets/photo.jpg', 100, [], []), /\.png or \.glb/i);
  assert.throws(() => validateSessionAssetSelection('src/main.js', 100, [], ['src/main.js']), /\.png or \.glb/i);

  const starter = createSessionStarter(['flashcard'], 'vanilla');
  const sessionMod = {
    id: 'ses_draft',
    name: 'Draft',
    bundle_name: null,
    description: '',
    game_type: 'study_session' as const,
    framework: 'vanilla' as const,
    supported_types: ['flashcard' as const],
    installed: false,
    is_builtin: false,
    source_code: starter.files[0].content,
    files: starter.files,
    entry_file: starter.entryFile,
    created_at: '',
    updated_at: '',
  };
  let reads = 0;
  await assert.rejects(
    () => readDraftCategoryAsset(sessionMod, [], 'assets/big.glb', { size: maxFileBytes + 1, arrayBuffer: async () => { reads++; return new ArrayBuffer(0); } }),
    /1 MiB/i
  );
  assert.equal(reads, 0);

  const glbBytes = validTriangleGlbDraft();
  const afterPng = await readDraftCategoryAsset(
    sessionMod,
    [],
    'assets/tile.png',
    { size: VALID_PNG_1X1_DRAFT.byteLength, arrayBuffer: async () => Uint8Array.from(VALID_PNG_1X1_DRAFT).buffer },
    async () => ({ width: 1, height: 1 })
  );
  const afterGlb = await readDraftCategoryAsset(
    sessionMod,
    afterPng,
    'assets/hero.glb',
    { size: glbBytes.byteLength, arrayBuffer: async () => Uint8Array.from(glbBytes).buffer },
    async () => ({ width: 1, height: 1 })
  );
  assert.deepEqual(afterGlb.map((a) => a.descriptor.path), ['assets/tile.png', 'assets/hero.glb']);

  await assert.rejects(
    () => readDraftCategoryAsset({ ...sessionMod, framework: 'react' }, [], 'assets/hero.glb', { size: glbBytes.byteLength, arrayBuffer: async () => Uint8Array.from(glbBytes).buffer }),
    /Vanilla Session/i
  );
});

