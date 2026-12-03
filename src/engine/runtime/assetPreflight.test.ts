import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { preflightCandidateAssets, validateAssetPath } from './assetPreflight';

const budget = { maxFiles: 2, maxFileBytes: 64, maxTotalBytes: 80 };
// Synthetic header fixture, not a complete decodable image.
const png = () => {
  const bytes = new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  return bytes;
};

test('candidate asset preflight records canonical path, actual byte length and digest', async () => {
  const bytes = png();
  const result = await preflightCandidateAssets([{ path: 'assets/texture.png', bytes }], ['src/main.js'], budget);
  assert.deepEqual(result, [{
    path: 'assets/texture.png', mediaType: 'image/png', byteLength: 33,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }]);
  assert.ok(Object.isFrozen(result));
});

test('asset paths reject traversal, absolute URLs, ambiguous encodings and empty segments', () => {
  for (const value of ['../a.png','/a.png','a/../b.png','a//b.png','a/./b.png','https://x/a.png','C:\\a.png','a/%2e%2e/b.png','a.png?x',' a.png','a/']) {
    assert.throws(() => validateAssetPath(value), /invalid/i);
  }
  assert.equal(validateAssetPath('assets/cafe\u0301.png'), 'assets/café.png');
});

test('candidate asset preflight rejects path collisions and disguised formats', async () => {
  await assert.rejects(() => preflightCandidateAssets([{path:'assets/A.png',bytes:png()}], ['assets/a.png'], budget), /conflicting/i);
  await assert.rejects(() => preflightCandidateAssets([{path:'a.png',bytes:png()},{path:'A.png',bytes:png()}], [], budget), /conflicting/i);
  await assert.rejects(() => preflightCandidateAssets([{path:'a.png',bytes:new TextEncoder().encode('<html>')}], [], budget), /header/i);
  await assert.rejects(() => preflightCandidateAssets([{path:'a.svg',bytes:png()}], [], budget), /unsupported/i);
});

test('asset budgets enforce counts, individual and aggregate byte limits', async () => {
  const inputs = [{path:'a.png',bytes:png()},{path:'b.png',bytes:png()}];
  await assert.rejects(() => preflightCandidateAssets(inputs, [], {...budget,maxFiles:1}), /too many/i);
  await assert.rejects(() => preflightCandidateAssets(inputs, [], {...budget,maxFileBytes:32}), /budget exceeded/i);
  await assert.rejects(() => preflightCandidateAssets(inputs, [], {...budget,maxTotalBytes:64}), /budget exceeded/i);
  await assert.rejects(() => preflightCandidateAssets([], [], {...budget,maxFiles:0}), /invalid asset budget/i);
});

test('candidate GLB header rejects inconsistent lengths and unsupported version', async () => {
  const bytes = new Uint8Array(24);
  bytes.set([103,108,84,70]);
  const view = new DataView(bytes.buffer);
  view.setUint32(4,2,true); view.setUint32(8,24,true);
  view.setUint32(12,4,true); view.setUint32(16,0x4e4f534a,true);
  bytes.set([123,125,32,32],20);
  const result = await preflightCandidateAssets([{path:'model.glb',bytes}], [], budget);
  assert.equal(result[0].mediaType, 'model/gltf-binary');
  view.setUint32(8,25,true);
  await assert.rejects(() => preflightCandidateAssets([{path:'model.glb',bytes}], [], budget), /header/i);
  view.setUint32(8,24,true); view.setUint32(4,1,true);
  await assert.rejects(() => preflightCandidateAssets([{path:'model.glb',bytes}], [], budget), /header/i);
});

test('digests use a byte snapshot rather than later mutated caller data', async () => {
  const bytes = png();
  const expected = createHash('sha256').update(bytes).digest('hex');
  const pending = preflightCandidateAssets([{path:'a.png',bytes:png()},{path:'b.png',bytes}], [], budget);
  bytes[32] = 255;
  const result = await pending;
  assert.equal(result[1].sha256, expected);
});
