import assert from 'node:assert/strict';
import test from 'node:test';
import initSqlJs from 'sql.js';
import { AtomicAssetWorkspaceExperiment, MemoryAtomicWorkspaceBackend, IndexedDbAtomicWorkspaceBackend, type WorkspaceSnapshot, type WorkspaceRead } from './atomicAssetWorkspace';
import type { AssetRevision } from './assetRevisionStore';
import { decodeAssetBackupEntries, encodeAssetBackupEntries } from '../engine/runtime/assetBackupEntries';

const sql = await initSqlJs({useOldExtensionFunctions: false, locateFile: (file) => 'node_modules/sql.js/dist/' + file});
const budget = {maxFiles:2,maxFileBytes:64,maxTotalBytes:128};
function texture(value=0) {
  const bytes = new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  bytes[32]=value;
  return [{path:'texture.png',bytes}];
}

test('atomic experiment persists real SQL.js references and matching bytes, isolated by owner', async () => {
  const backend = new MemoryAtomicWorkspaceBackend();
  const store = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const saved = await store.replace('project', null, texture(5), [], budget);
  assert.ok(saved.snapshot && saved.assets);
  const reopened = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  assert.deepEqual(await reopened.read('project'), saved);
  const db = new sql.Database(saved.snapshot.sqliteBytes);
  try { assert.equal(db.exec('SELECT revision FROM p05_asset_refs WHERE module_id = ?', ['project'])[0].values[0][0], saved.assets.revision); }
  finally { db.close(); }
  const other = new AtomicAssetWorkspaceExperiment('b', sql, backend);
  assert.deepEqual(await other.read('project'), {snapshot:null,assets:null});
});

test('account snapshot CAS serializes competing changes to different projects', async () => {
  const backend = new MemoryAtomicWorkspaceBackend();
  const a = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const b = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const first = await a.replace('one', null, texture(1), [], budget);
  const expected = first.snapshot!.revision;
  const racers = await Promise.allSettled([
    a.replace('two', expected, texture(2), [], budget),
    b.replace('three', expected, texture(3), [], budget),
  ]);
  assert.equal(racers.filter(r=>r.status==='fulfilled').length, 1);
  assert.equal(racers.filter(r=>r.status==='rejected').length, 1);
  assert.deepEqual((await a.read('one')).assets, first.assets);
  const present = await Promise.all([a.read('two'),a.read('three')]);
  assert.equal(present.filter(x=>x.assets!==null).length, 1);
  assert.equal(present[0].snapshot?.revision, present[1].snapshot?.revision);
});

test('asset removal commits reference and bytes together without deleting another project', async () => {
  const backend = new MemoryAtomicWorkspaceBackend();
  const store = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const first = await store.replace('one', null, texture(1), [], budget);
  const second = await store.replace('two', first.snapshot!.revision, texture(2), [], budget);
  await assert.rejects(() => store.remove('one', first.snapshot!.revision), /revision changed/i);
  const removed = await store.remove('one', second.snapshot!.revision);
  assert.equal(removed.assets, null);
  assert.equal((await store.read('one')).assets, null);
  assert.deepEqual((await store.read('two')).assets, second.assets);
});

test('failed durable CAS keeps the previous metadata and binary revision', async () => {
  class FailingBackend extends MemoryAtomicWorkspaceBackend {
    fail=false;
    override async compareAndSwap(owner:string,moduleId:string,expected:string|null,next:WorkspaceSnapshot,assets:AssetRevision|null) {
      if(this.fail) throw new Error('Simulated durable write failure');
      return super.compareAndSwap(owner,moduleId,expected,next,assets);
    }
  }
  const backend = new FailingBackend();
  const store = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const saved = await store.replace('one', null, texture(1), [], budget);
  backend.fail=true;
  await assert.rejects(() => store.replace('one', saved.snapshot!.revision, texture(9), [], budget), /durable write failure/i);
  await assert.rejects(() => store.remove('one', saved.snapshot!.revision), /durable write failure/i);
  assert.deepEqual(await new AtomicAssetWorkspaceExperiment('a', sql, backend).read('one'), saved);
});

test('broken reference fails closed instead of reading mismatched bytes', async () => {
  class BadReadBackend extends MemoryAtomicWorkspaceBackend {
    broken=false;
    override async read(owner:string,moduleId:string): Promise<WorkspaceRead> {
      const state=await super.read(owner,moduleId);
      return this.broken ? {...state,assets:null} : state;
    }
  }
  const backend=new BadReadBackend();
  const store=new AtomicAssetWorkspaceExperiment('a',sql,backend);
  await store.replace('one',null,texture(),[],budget);
  backend.broken=true;
  await assert.rejects(()=>store.read('one'),/revision mismatch/i);
  assert.throws(()=>new IndexedDbAtomicWorkspaceBackend('studyverse_offline_sqlite'),/dedicated/i);
});

test('validated asset backup restores to a new experiment revision; damaged backup preserves saved project', async () => {
  const backend = new MemoryAtomicWorkspaceBackend();
  const store = new AtomicAssetWorkspaceExperiment('a', sql, backend);
  const saved = await store.replace('one', null, texture(3), [], budget);
  const entries = await encodeAssetBackupEntries(saved.assets!.assets, [], budget);
  const raw: unknown = JSON.parse(JSON.stringify(entries));
  // Validate all asset bytes before invoking the existing atomic save boundary.
  const valid = await decodeAssetBackupEntries(raw, [], budget);
  const restored = await store.replace('one', saved.snapshot!.revision,
    valid.map(({descriptor,bytes})=>({path:descriptor.path,bytes})), [], budget);
  assert.notEqual(restored.snapshot?.revision, saved.snapshot?.revision);
  assert.deepEqual(restored.assets?.assets, saved.assets?.assets);
  const broken = [{...entries[0], sha256:'0'.repeat(64)}];
  await assert.rejects(async () => {
    const decoded = await decodeAssetBackupEntries(broken, [], budget);
    await store.replace('one',restored.snapshot!.revision,decoded.map(({descriptor,bytes})=>({path:descriptor.path,bytes})),[],budget);
  }, /integrity mismatch/i);
  assert.deepEqual(await store.read('one'), restored);
});
