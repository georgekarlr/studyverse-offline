import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import {
  MemoryAssetRevisionBackend,
  ScopedAssetRevisionStore,
  IndexedDbAssetRevisionBackend,
  type AssetProjectScope,
  type AssetRevision,
} from './assetRevisionStore';

const budget = { maxFiles: 3, maxFileBytes: 64, maxTotalBytes: 128 };
function texture(value = 0) {
  const bytes = new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  bytes[32] = value;
  return [{ path: 'assets/texture.png', bytes }];
}

test('asset revisions roundtrip exact candidate bytes and isolate owners and projects', async () => {
  const backend = new MemoryAssetRevisionBackend();
  const a = new ScopedAssetRevisionStore('owner-a', backend);
  const b = new ScopedAssetRevisionStore('owner-b', backend);
  const inputs = texture(7);
  const saved = await a.replace('module-1', null, inputs, [], budget);
  const reopened = new ScopedAssetRevisionStore('owner-a', backend);
  assert.deepEqual(await reopened.read('module-1'), saved);
  assert.equal(await b.read('module-1'), null);
  assert.equal(await a.read('module-2'), null);
  await b.replace('module-1', null, texture(8), [], budget);
  assert.deepEqual(await a.read('module-1'), saved);
  assert.equal(saved.assets[0].descriptor.sha256, createHash('sha256').update(inputs[0].bytes).digest('hex'));
});

test('asset revisions snapshot inputs and return independent copies', async () => {
  const backend = new MemoryAssetRevisionBackend();
  const store = new ScopedAssetRevisionStore('owner', backend);
  const inputs = texture(1);
  const pending = store.replace('module', null, inputs, [], budget);
  inputs[0].bytes[32] = 9;
  const saved = await pending;
  assert.equal(saved.assets[0].bytes[32], 1);
  saved.assets[0].bytes[32] = 8;
  const read = await store.read('module');
  assert.equal(read?.assets[0].bytes[32], 1);
  read!.assets[0].bytes[32] = 6;
  assert.equal((await store.read('module'))?.assets[0].bytes[32], 1);
});

test('concurrent replacements with same expected revision allow only one commit', async () => {
  const store = new ScopedAssetRevisionStore('owner', new MemoryAssetRevisionBackend());
  const saved = await store.replace('module', null, texture(), [], budget);
  const results = await Promise.allSettled([
    store.replace('module', saved.revision, texture(1), [], budget),
    store.replace('module', saved.revision, texture(2), [], budget),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
  const winner = results.find((r): r is PromiseFulfilledResult<AssetRevision> => r.status === 'fulfilled')!;
  assert.deepEqual(await store.read('module'), winner.value);
  await assert.rejects(() => store.remove('module', saved.revision), /revision changed/i);
  await store.remove('module', winner.value.revision);
  assert.equal(await store.read('module'), null);
});

test('invalid input and simulated durable write failure preserve previous revision', async () => {
  class FailingBackend extends MemoryAssetRevisionBackend {
    fail = false;
    override async compareAndSwap(scope: AssetProjectScope, expected: string | null, next: AssetRevision | null) {
      if (this.fail) throw new Error('Simulated quota failure');
      return super.compareAndSwap(scope, expected, next);
    }
  }
  const backend = new FailingBackend();
  const store = new ScopedAssetRevisionStore('owner', backend);
  const saved = await store.replace('module', null, texture(), [], budget);
  await assert.rejects(() => store.replace('module', saved.revision, texture(), [], { ...budget, maxFileBytes: 16 }), /budget exceeded/i);
  backend.fail = true;
  await assert.rejects(() => store.replace('module', saved.revision, texture(4), [], budget), /quota failure/i);
  await assert.rejects(() => store.remove('module', saved.revision), /quota failure/i);
  assert.deepEqual(await new ScopedAssetRevisionStore('owner', backend).read('module'), saved);
});

test('experiment store rejects invalid scope and live database names without opening IndexedDB', async () => {
  assert.throws(() => new ScopedAssetRevisionStore('', new MemoryAssetRevisionBackend()), /invalid/i);
  assert.throws(() => new IndexedDbAssetRevisionBackend('studyverse_offline_sqlite'), /experiment database/i);
  const store = new ScopedAssetRevisionStore('owner', new MemoryAssetRevisionBackend());
  await assert.rejects(() => store.read(''), /invalid/i);
});
