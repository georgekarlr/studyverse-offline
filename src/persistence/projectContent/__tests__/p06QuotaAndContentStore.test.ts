import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertQuotaForStagedBytes,
  estimateStorageQuota,
  FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES,
  isQuotaExceededError,
  normalizeStorageError,
} from '../quotaManager';
import {
  computeContentDigest,
  DEFAULT_CHUNK_BYTES,
  IndexedDbChunkContentBackend,
  MemoryContentObjectBackend,
  OpfsContentObjectBackend,
} from '../contentStore';
import {
  acquireLaunchAssetLease,
  clearCasLeaseRegistryForTests,
  recordWorkspaceAssetDigests,
  releaseLaunchAssetLease,
} from '../casLeaseRegistry';
import {
  collectReferencedAssetDigests,
  commitUniversalAssetManifest,
  DEFAULT_MIGRATION_GRACE_MS,
  getStorageQuotaReport,
  migrateLegacyVanillaRevisions,
  readUniversalAssetManifest,
  recoverIncompleteAssetMigrations,
  runSafeAssetGarbageCollection,
} from '../migrationJournal';
import {
  LocalLibraryConflictError,
  MemoryPersistenceBackend,
  OfflineSqliteDatabase,
} from '../../sqliteDatabase';
import { StudyRepository } from '../../repository';
import { createRepositoryAssetByteSource } from '../../../services/universalProjectAssetSource';
import {
  ASSET_BROKER_PROTOCOL_VERSION, attachScopedAssetBroker, type AssetByteSource,
} from '../../../engine/runtime/assets/scopedAssetBroker';

const MINIMAL_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

function createMockOpfsRoot() {
  interface MockFileEntry {
    kind: 'file';
    name: string;
    bytes: Uint8Array;
    lastModified: number;
  }
  interface MockDirEntry {
    kind: 'directory';
    name: string;
    children: Map<string, MockFileEntry | MockDirEntry>;
  }

  const rootData: MockDirEntry = { kind: 'directory', name: '', children: new Map() };

  const reads = { opens: 0, bytes: 0 };
  function makeFileHandle(entry: MockFileEntry): FileSystemFileHandle {
    return {
      kind: 'file',
      name: entry.name,
      isSameEntry: async () => false,
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getFile: async () => {
        reads.opens++;
        const snapshot = Uint8Array.from(entry.bytes);
        return {
          size: snapshot.byteLength,
          lastModified: entry.lastModified,
          arrayBuffer: async () => snapshot.buffer,
          slice(start: number, end: number) {
            reads.bytes += end - start;
            return new Blob([snapshot.subarray(start, end)]);
          },
          stream: () =>
            new ReadableStream<Uint8Array>({
              start(ctrl) {
                if (snapshot.byteLength) ctrl.enqueue(snapshot);
                ctrl.close();
              },
            }),
        } as unknown as File;
      },
      createWritable: async () => {
        const chunks: Uint8Array[] = [];
        const ws = new WritableStream<Uint8Array>({
          write(data) {
            chunks.push(Uint8Array.from(data));
          },
          close() {
            const total = chunks.reduce((n, c) => n + c.byteLength, 0);
            const joined = new Uint8Array(total);
            let off = 0;
            for (const c of chunks) {
              joined.set(c, off);
              off += c.byteLength;
            }
            entry.bytes = joined;
            entry.lastModified = Date.now();
          },
        });
        const compat = Object.assign(ws, {
          write: async (data: FileSystemWriteChunkType) => {
            const writer = ws.getWriter();
            try {
              await writer.write(
                data instanceof Uint8Array ? data : new Uint8Array()
              );
            } finally {
              writer.releaseLock();
            }
          },
        });
        return compat as unknown as FileSystemWritableFileStream;
      },
    } as unknown as FileSystemFileHandle;
  }

  function makeDirHandle(dir: MockDirEntry): FileSystemDirectoryHandle {
    const handle: unknown = {
      kind: 'directory',
      name: dir.name,
      async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
        const existing = dir.children.get(name);
        if (existing) {
          if (existing.kind !== 'directory') throw new DOMException('Not a dir', 'TypeMismatchError');
          return makeDirHandle(existing);
        }
        if (!opts?.create) throw new DOMException('Missing', 'NotFoundError');
        const created: MockDirEntry = { kind: 'directory', name, children: new Map() };
        dir.children.set(name, created);
        return makeDirHandle(created);
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        const existing = dir.children.get(name);
        if (existing) {
          if (existing.kind !== 'file') throw new DOMException('Not a file', 'TypeMismatchError');
          return makeFileHandle(existing);
        }
        if (!opts?.create) throw new DOMException('Missing', 'NotFoundError');
        const created: MockFileEntry = {
          kind: 'file',
          name,
          bytes: new Uint8Array(),
          lastModified: Date.now(),
        };
        dir.children.set(name, created);
        return makeFileHandle(created);
      },
      async removeEntry(name: string) {
        if (!dir.children.has(name)) throw new DOMException('Missing', 'NotFoundError');
        dir.children.delete(name);
      },
      async *entries(): AsyncIterable<[string, FileSystemHandle]> {
        for (const [k, v] of dir.children.entries()) {
          yield [k, v.kind === 'directory' ? makeDirHandle(v) : makeFileHandle(v)];
        }
      },
    };
    return handle as FileSystemDirectoryHandle;
  }

  return { rootData, rootHandle: makeDirHandle(rootData), reads };
}

function createMockIndexedDbFactory() {
  const stores = new Map<string, Map<string, Map<string, unknown>>>();

  function getDbStores(name: string): Map<string, Map<string, unknown>> {
    let map = stores.get(name);
    if (!map) {
      map = new Map();
      stores.set(name, map);
    }
    return map;
  }

  const factory: IDBFactory = {
    open(name: string) {
      const dbStores = getDbStores(name);
      const req: Record<string, unknown> = {
        result: null,
        error: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };
      const fakeDb = {
        objectStoreNames: {
          contains: (s: string) => dbStores.has(s),
        },
        createObjectStore: (s: string) => {
          if (!dbStores.has(s)) dbStores.set(s, new Map());
          return {} as IDBObjectStore;
        },
        onversionchange: null as null | (() => void),
        close: () => {},
        transaction(storeNames: string | string[]) {
          const names = Array.isArray(storeNames) ? storeNames : [storeNames];
          const tx: Record<string, unknown> = {
            error: null,
            oncomplete: null,
            onabort: null,
            abort() {
              queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
            },
            objectStore(storeName: string) {
              if (!names.includes(storeName)) throw new Error(`Store ${storeName} not in tx`);
              const data = dbStores.get(storeName) ?? new Map<string, unknown>();
              dbStores.set(storeName, data);
              const makeReq = <T,>(run: () => T) => {
                const r: Record<string, unknown> = {
                  readyState: 'pending',
                  result: undefined,
                  onsuccess: null,
                };
                pendingOps.push(() => {
                  r.result = run();
                  r.readyState = 'done';
                  (r.onsuccess as (() => void) | null)?.();
                });
                return r as unknown as IDBRequest<T>;
              };
              return {
                get: (k: IDBValidKey) => makeReq(() => data.get(String(k))),
                put: (v: unknown, k: IDBValidKey) => makeReq(() => {
                  data.set(String(k), v);
                  return k;
                }),
                delete: (k: IDBValidKey) => makeReq(() => {
                  data.delete(String(k));
                  return undefined;
                }),
                clear: () => makeReq(() => {
                  data.clear();
                  return undefined;
                }),
                getAllKeys: () => makeReq(() => Array.from(data.keys())),
                getAll: () => makeReq(() => Array.from(data.values())),
              } as unknown as IDBObjectStore;
            },
          };
          const pendingOps: Array<() => void> = [];
          queueMicrotask(() => {
            try {
              for (const op of pendingOps) op();
              (tx.oncomplete as (() => void) | null)?.();
            } catch (err) {
              tx.error = err;
              (tx.onabort as (() => void) | null)?.();
            }
          });
          return tx as unknown as IDBTransaction;
        },
      };
      queueMicrotask(() => {
        req.result = fakeDb;
        (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req as unknown as IDBOpenDBRequest;
    },
    cmp: () => 0,
    databases: async () => [],
    deleteDatabase: () => ({} as IDBOpenDBRequest),
  };
  return { factory, stores };
}

test('P06: quota manager uses conservative fallback when storage API is absent and enforces headroom', async () => {
  const fallback = await estimateStorageQuota({
    estimateFn: undefined,
    persistedFn: undefined,
  });
  assert.equal(fallback.source, 'conservative_fallback');
  assert.equal(fallback.effectiveAvailableBytes, null);
  assert.equal(fallback.maxRecommendedImportBytes, FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES);

  await assert.rejects(
    () =>
      assertQuotaForStagedBytes(FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES + 1, {
        existingSnapshot: fallback,
      }),
    /bounded to/i
  );

  const estimated = await estimateStorageQuota({
    reservationBytes: 1024,
    estimateFn: async () => ({ quota: 10_000, usage: 4_000 }),
    persistedFn: async () => true,
  });
  assert.equal(estimated.source, 'browser_estimate');
  assert.equal(estimated.persisted, true);
  assert.equal(estimated.effectiveAvailableBytes, 4_976);

  await assert.rejects(
    () => assertQuotaForStagedBytes(5_000, { existingSnapshot: estimated }),
    /Insufficient browser storage quota/i
  );

  assert.equal(isQuotaExceededError({ name: 'QuotaExceededError' }), true);
  const normalized = normalizeStorageError({ name: 'QuotaExceededError' }, 'staging assets');
  assert.match(normalized.message, /quota was exceeded while staging assets/i);
});

test('P06: content-addressed store deduplicates, streams, rejects hash mismatches, and falls back to noble sha256', async () => {
  const store = new MemoryContentObjectBackend();
  const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const expectedDigest = await computeContentDigest(payload);

  // Verify synchronous fallback when SubtleCrypto is absent
  const origCrypto = globalThis.crypto;
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: { randomUUID: () => origCrypto.randomUUID() },
  });
  try {
    const fallbackDigest = await computeContentDigest(payload);
    assert.equal(fallbackDigest, expectedDigest);
  } finally {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: origCrypto });
  }

  const first = await store.putBytes(payload);
  assert.equal(first.digest, expectedDigest);
  assert.equal(first.deduplicated, false);

  const second = await store.putBytes(payload);
  assert.equal(second.digest, expectedDigest);
  assert.equal(second.deduplicated, true);

  await assert.rejects(
    () => store.putBytes(payload, 'sha256:' + 'f'.repeat(64)),
    /Content integrity mismatch/i
  );

  const roundTrip = await store.getBytes(expectedDigest);
  assert.deepEqual(roundTrip, payload);

  const streamPayload = new Uint8Array([9, 8, 7, 6]);
  const streamPut = await store.putStream(
    new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(streamPayload.subarray(0, 2));
        ctrl.enqueue(streamPayload.subarray(2));
        ctrl.close();
      },
    })
  );
  const outStream = await store.getStream(streamPut.digest);
  assert.ok(outStream);
  const reader = outStream.getReader();
  const collected: number[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    collected.push(...value);
  }
  assert.deepEqual(Uint8Array.from(collected), streamPayload);
});

test('OPFS range verification serves the first request during indexing and keeps small tables under budget', async () => {
  const { rootHandle, reads } = createMockOpfsRoot();
  const store = new OpfsContentObjectBackend(async () => rootHandle);
  const chunk = DEFAULT_CHUNK_BYTES;
  const bytes = new Uint8Array(chunk * 2 + 7);
  bytes.set([1, 2, 3, 4], chunk - 2);
  const { digest } = await store.putBytes(bytes);
  reads.bytes = 0;
  const [first, concurrent] = await Promise.all([
    store.getByteRange(digest, chunk - 2, 4),
    store.getByteRange(digest, 0, 1),
  ]);
  assert.deepEqual(first, new Uint8Array([1, 2, 3, 4]));
  assert.deepEqual(concurrent, new Uint8Array([0]));
  assert.equal(reads.bytes, bytes.length + chunk, 'only one whole-file verification');
  for (let i = 1; i <= 8; i++) {
    const other = await store.putBytes(new Uint8Array([i]));
    await store.getByteRange(other.digest, 0, 1);
  }
  reads.bytes = 0;
  assert.deepEqual(await store.getByteRange(digest, chunk * 2, 7), new Uint8Array(7));
  assert.equal(reads.bytes, 7, 'the first table is still available after eight other assets');
  const hex = digest.slice(7);
  const root = await rootHandle.getDirectoryHandle('studyverse-cas-v1');
  const objects = await root.getDirectoryHandle('objects');
  const bucket = await objects.getDirectoryHandle(hex.slice(0, 2));
  const handle = await bucket.getFileHandle(hex);
  const writer = await handle.createWritable();
  bytes[0]++;
  await writer.write(bytes);
  await writer.close();
  await assert.rejects(store.getByteRange(digest, 0, 1), /integrity/);
  await assert.rejects(store.getByteRange(digest, chunk, 1), /integrity/, 'bad index was discarded');
});

test('Project asset reads open once and recheck the exact saved manifest across asynchronous I/O', async t => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const { rootHandle, reads } = createMockOpfsRoot();
  const store = new OpfsContentObjectBackend(async () => rootHandle);
  const repo = new StudyRepository(sqlite, store);
  const source = 'export function mountAdventure(){return{dispose(){}}}';
  const path = 'mesh.bin';
  const saved = await repo.saveEditableProjectWithUniversalAssets({
    name: 'Range test', description: '', game_type: 'study_adventure', framework: 'vanilla',
    supported_types: ['flashcard'], installed: false, source_code: source,
    entry_file: 'main.js', files: [{ path: 'main.js', content: source }], state_version: 1,
  }, { expected: null, inputs: [{ path, bytes: new Uint8Array([1, 2, 3, 4]) }] });
  const id = saved.module.id;
  const manifest = saved.manifest!;
  const expected = { revision: manifest.revision, digest: manifest.entries[0].digest };
  const read = () => repo.readUniversalProjectAssetRange(id, path, { offset: 1, length: 2 }, expected);
  const parse = t.mock.method(JSON, 'parse');
  reads.opens = 0;
  assert.deepEqual(await read(), new Uint8Array([2, 3]));
  assert.deepEqual(await read(), new Uint8Array([2, 3]));
  assert.equal(reads.opens, 2);
  assert.deepEqual(await repo.readUniversalProjectAssetBytes(id, path, expected), new Uint8Array([1, 2, 3, 4]));
  assert.equal(parse.mock.calls.filter(call => call.result?.moduleId === id && call.result?.entries).length, 1);
  await assert.rejects(repo.readUniversalProjectAssetRange(id, path, { offset: 3, length: 2 }), /bounds/);
  await assert.rejects(repo.readUniversalProjectAssetBytes(id, path, { ...expected, revision: 'old' }), LocalLibraryConflictError);

  const original = store.getByteRange.bind(store);
  t.mock.method(store, 'getByteRange', async (digest: string, offset: number, length: number) => {
    const data = await original(digest, offset, length);
    const changed = { ...manifest, entries: [{ ...manifest.entries[0], digest: 'sha256:' + '0'.repeat(64) }] };
    sqlite.raw.run('UPDATE project_asset_manifests SET manifest_json = ? WHERE module_id = ?', [JSON.stringify(changed), id]);
    return data;
  });
  await assert.rejects(read(), LocalLibraryConflictError, 'same revision with a changed digest must fail after I/O');
  await assert.rejects(read(), LocalLibraryConflictError, 'the next read must reject the stale digest before I/O');
});

// Exercise actual ArrayBuffer detachment rather than inspecting a mock transfer list.
async function requestBytes(source: AssetByteSource, path: string) {
  let dispatch!: (event: MessageEvent) => void;
  type Response = { code?: string; buffer?: ArrayBuffer };
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>(done => { resolve = done; });
  const target = {
    postMessage(message: unknown, _origin: string, transfer?: Transferable[]) {
      resolve(structuredClone(message, { transfer }) as Response);
    },
  };
  const broker = attachScopedAssetBroker({
    source, token: 'launch', getExpectedWindow: () => target,
    hostWindow: { addEventListener: (_, listener) => { dispatch = listener; }, removeEventListener() {} },
  });
  try {
    dispatch({ source: target, origin: 'null', data: {
      type: 'STUDYVERSE_ASSET_REQUEST', version: ASSET_BROKER_PROTOCOL_VERSION,
      token: 'launch', mode: 'bytes', requestId: 'asset', path,
    } } as unknown as MessageEvent);
    return await promise;
  } finally {
    broker.dispose();
  }
}

test('Repository delivery shares one verified read, transfers the owner and isolates other readers', async t => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  t.after(() => sqlite.close());
  const { rootHandle, reads } = createMockOpfsRoot();
  const store = new OpfsContentObjectBackend(async () => rootHandle);
  const repo = new StudyRepository(sqlite, store);
  const code = 'export function mountAdventure(){return{dispose(){}}}';
  const path = 'mesh.bin';
  const data = new Uint8Array([1, 2, 3, 4]);
  const saved = await repo.saveEditableProjectWithUniversalAssets({
    name: 'Delivery', description: '', game_type: 'study_adventure', framework: 'vanilla',
    supported_types: ['flashcard'], installed: false, source_code: code, state_version: 1,
    entry_file: 'main.js', files: [{ path: 'main.js', content: code }],
  }, { expected: null, inputs: [{ path, bytes: data }] });
  const source = createRepositoryAssetByteSource(repo, saved.module.id, saved.manifest!);
  const digest = t.mock.method(crypto.subtle, 'digest');
  const full = t.mock.method(repo, 'readUniversalProjectAssetBytes');
  reads.opens = 0;
  const [first, other] = await Promise.all([requestBytes(source, path), requestBytes(source, path)]);
  assert.equal(reads.opens, 1);
  assert.equal(digest.mock.calls.length, 1);
  assert.equal((await full.mock.calls[0].result)?.byteLength, 0, 'one transfer took the storage buffer');
  assert.ok(first.buffer && other.buffer);
  assert.deepEqual(new Uint8Array(first.buffer), data);
  assert.deepEqual(new Uint8Array(other.buffer), data);
  const single = await source.readBytes(path);
  assert.equal(single, await full.mock.calls[1].result, 'no single-reader copy');
  const range = t.mock.method(repo, 'readUniversalProjectAssetRange');
  const [one, two] = await Promise.all([source.readRange!(path, 1, 2), source.readRange!(path, 1, 2)]);
  assert.equal(range.mock.calls.length, 1);
  assert.equal(one, await range.mock.calls[0].result);
  one[0] = 0;
  assert.deepEqual(two, new Uint8Array([2, 3]));

  const controller = new AbortController();
  const cancelled = source.readBytes(path, controller.signal);
  const survivor = source.readBytes(path);
  controller.abort();
  await assert.rejects(cancelled, /aborted/);
  assert.deepEqual(await survivor, data);

  // A different source cannot replay a verified buffer after changing it.
  single[0]++;
  const wrapped = { ...source, readBytes: async () => single };
  assert.equal((await requestBytes(wrapped, path)).code, 'integrity_failed');
  // A custom reader returning the right size has no storage verification.
  t.mock.method(store, 'getBytes', async () => new Uint8Array(data.length));
  assert.equal((await requestBytes(source, path)).code, 'integrity_failed');
});

test('P06: OPFS and IndexedDB backends support streaming, chunked storage, and stale temp-file purge', async () => {
  const { rootHandle } = createMockOpfsRoot();
  const opfs = new OpfsContentObjectBackend(async () => rootHandle);
  const payload = new Uint8Array([10, 20, 30, 40, 50]);
  const streamRes = await opfs.putStream(
    new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(payload);
        ctrl.close();
      },
    })
  );
  assert.equal(streamRes.byteLength, payload.byteLength);
  assert.deepEqual(await opfs.getBytes(streamRes.digest), payload);

  // Plant both top-level .stream.* and bucket .tmp.* leftovers
  const casRoot = await rootHandle.getDirectoryHandle('studyverse-cas-v1', { create: true });
  const objectsDir = await casRoot.getDirectoryHandle('objects', { create: true });
  const staleStream = await objectsDir.getFileHandle('.stream.crashed-write', { create: true });
  const w1 = await staleStream.createWritable();
  await w1.write(new Uint8Array([1, 2]));
  await w1.close();
  const bucketDir = await objectsDir.getDirectoryHandle('ab', { create: true });
  const staleTmp = await bucketDir.getFileHandle('.tmp.crashed', { create: true });
  const w2 = await staleTmp.createWritable();
  await w2.write(new Uint8Array([3, 4]));
  await w2.close();

  const opfsPurged = await opfs.purgeStaleTempFiles(0);
  assert.equal(opfsPurged, 2);
  assert.deepEqual(await opfs.getBytes(streamRes.digest), payload);

  // IndexedDB fallback chunked store + stale staging purge
  const origIdb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  const mockIdb = createMockIndexedDbFactory();
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: mockIdb.factory,
  });
  try {
    const idbBackend = new IndexedDbChunkContentBackend('test_idb_cas');
    const stored = await idbBackend.putBytes(payload);
    assert.deepEqual(await idbBackend.getBytes(stored.digest), payload);

    // Simulate a crashed staging write left in chunks store
    const chunksStore = mockIdb.stores.get('test_idb_cas')?.get('chunks');
    assert.ok(chunksStore);
    chunksStore.set('stage_meta:11111111-1111-1111-1111-111111111111', {
      prefix: 'stage:11111111-1111-1111-1111-111111111111',
      createdAt: 1,
    });
    chunksStore.set('stage:11111111-1111-1111-1111-111111111111:0', new Uint8Array([9, 9]));

    const purgedIdb = await idbBackend.purgeStaleTempFiles(1000);
    assert.equal(purgedIdb, 1);
    assert.equal(chunksStore.has('stage:11111111-1111-1111-1111-111111111111:0'), false);
    assert.deepEqual(await idbBackend.getBytes(stored.digest), payload);
  } finally {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: origIdb });
  }
});

test('P06: migration 015 manifests, lease-aware GC across workspaces and launches, crash recovery, and legacy cutover', async () => {
  await clearCasLeaseRegistryForTests();
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const contentStore = new MemoryContentObjectBackend();
  const repo = new StudyRepository(sqlite, contentStore);

  await sqlite.runInTransaction((db) => {
    db.run(
      `INSERT INTO game_modules
        (id, name, bundle_name, description, game_type, framework, supported_types_json, source_code, entry_file, files_json, installed, is_builtin, created_at, updated_at)
       VALUES (?, ?, ?, '', 'standard_study', ?, '["flashcard"]', 'export function renderGame(){}', 'src/main.js', '[]', 0, 0, ?, ?)`,
      ['mod_vanilla', 'Vanilla Game', 'VanillaGame', 'vanilla', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z']
    );
    db.run(
      `INSERT INTO game_modules
        (id, name, bundle_name, description, game_type, framework, supported_types_json, source_code, entry_file, files_json, installed, is_builtin, created_at, updated_at)
       VALUES (?, ?, ?, '', 'standard_study', ?, '["flashcard"]', 'export function renderGame(){}', 'src/main.js', '[]', 0, 0, ?, ?)`,
      ['mod_other', 'Non-Vanilla', 'OtherGame', 'react', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z']
    );
  });

  const testBudget = { maxFiles: 10, maxFileBytes: 1024 * 1024, maxTotalBytes: 2 * 1024 * 1024 };
  const legacyVanillaRev = await sqlite.replaceProjectAssets(
    'mod_vanilla',
    null,
    [{ path: 'assets/tex.png', bytes: MINIMAL_PNG }],
    testBudget
  );
  await sqlite.replaceProjectAssets(
    'mod_other',
    null,
    [{ path: 'assets/bad.png', bytes: MINIMAL_PNG }],
    testBudget
  );
  assert.ok(legacyVanillaRev);

  const legacyDigest = await computeContentDigest(MINIMAL_PNG);
  const now = Date.now();
  const migResult = await migrateLegacyVanillaRevisions({
    sqlite,
    contentStore,
    nowMs: now,
    gracePeriodMs: 60_000,
    readLegacyRevision: async () => ({
      revision: legacyVanillaRev.revision,
      assets: [
        {
          descriptor: {
            path: 'assets/tex.png',
            mediaType: 'image/png',
            byteLength: MINIMAL_PNG.byteLength,
            sha256: legacyDigest.slice('sha256:'.length),
          },
          bytes: MINIMAL_PNG,
        },
      ],
    }),
  });
  assert.deepEqual(migResult.migrated, ['mod_vanilla']);
  assert.deepEqual(migResult.skippedNonVanilla, ['mod_other']);

  const legacyRows = sqlite.raw.exec("SELECT COUNT(*) FROM game_asset_refs WHERE module_id = 'mod_vanilla'");
  assert.equal(legacyRows[0]?.values[0]?.[0], 1);

  const manifest = readUniversalAssetManifest(sqlite.raw, 'mod_vanilla');
  assert.ok(manifest);
  assert.equal(manifest.revision, legacyVanillaRev.revision);

  await assert.rejects(
    () =>
      commitUniversalAssetManifest({
        sqlite,
        contentStore,
        moduleId: 'mod_vanilla',
        expectedRevision: 'stale_rev',
        assets: [{ path: 'assets/tex.png', mimeType: 'image/png', bytes: MINIMAL_PNG }],
      }),
    LocalLibraryConflictError
  );

  // Protect another workspace's blob AND an active launch's blob while reclaiming orphan
  const orphan = await contentStore.putBytes(new Uint8Array([42, 43, 44]));
  const stagedOnly = await contentStore.putBytes(new Uint8Array([77, 78, 79]));
  const otherWorkspaceBlob = await contentStore.putBytes(new Uint8Array([81, 82, 83]));
  const activeLaunchBlob = await contentStore.putBytes(new Uint8Array([91, 92, 93]));
  await recordWorkspaceAssetDigests('account:other-user', [otherWorkspaceBlob.digest]);
  await acquireLaunchAssetLease('launch:active-1', [activeLaunchBlob.digest], 60_000);

  await sqlite.runInTransaction((db) => {
    db.run(
      `INSERT INTO asset_migration_journal (id, module_id, source_revision, target_revision, state, staged_digests_json, grace_until, error_text, created_at, updated_at)
       VALUES ('amj_pending', 'mod_vanilla', ?, 'rev_next', 'staging', ?, ?, NULL, ?, ?)`,
      [
        legacyVanillaRev.revision,
        JSON.stringify([stagedOnly.digest]),
        new Date(now + 60_000).toISOString(),
        new Date(now).toISOString(),
        new Date(now).toISOString(),
      ]
    );
  });

  const referenced = collectReferencedAssetDigests(sqlite.raw, now);
  assert.equal(referenced.has(legacyDigest), true);
  assert.equal(referenced.has(stagedOnly.digest), true);
  assert.equal(referenced.has(orphan.digest), false);

  const gc1 = await runSafeAssetGarbageCollection({ sqlite, contentStore, nowMs: now });
  assert.equal(gc1.deletedObjects, 1);
  assert.equal(gc1.preservedObjects, 4);
  assert.equal(await contentStore.has(orphan.digest), false);
  assert.equal(await contentStore.has(otherWorkspaceBlob.digest), true);
  assert.equal(await contentStore.has(activeLaunchBlob.digest), true);

  // Release launch lease and verify activeLaunchBlob is now reclaimed cleanly while workspace blob stays protected
  await releaseLaunchAssetLease('launch:active-1');
  const afterGraceMs = now + DEFAULT_MIGRATION_GRACE_MS + 60_000;
  const rec = await recoverIncompleteAssetMigrations({
    sqlite,
    contentStore,
    nowMs: afterGraceMs,
  });
  assert.equal(rec.rolledBackCount, 1);
  assert.equal(rec.finalizedCount, 1);

  const gc2 = await runSafeAssetGarbageCollection({ sqlite, contentStore, nowMs: afterGraceMs });
  assert.equal(gc2.deletedObjects, 2); // stagedOnly + activeLaunchBlob
  assert.equal(await contentStore.has(stagedOnly.digest), false);
  assert.equal(await contentStore.has(activeLaunchBlob.digest), false);
  assert.equal(await contentStore.has(otherWorkspaceBlob.digest), true);
  assert.equal(await contentStore.has(legacyDigest), true);

  // Coordinated legacy -> universal cutover on mod_vanilla removes game_asset_refs atomically after verifying new assets
  const newBytes = new Uint8Array([0x89, ...MINIMAL_PNG.slice(1)]);
  const cutoverManifest = await repo.saveUniversalProjectAssets('mod_vanilla', legacyVanillaRev.revision, [
    { path: 'assets/cutover.png', mimeType: 'image/png', bytes: newBytes },
  ]);
  assert.equal(cutoverManifest.entries[0]?.path, 'assets/cutover.png');
  const legacyAfter = sqlite.raw.exec("SELECT COUNT(*) FROM game_asset_refs WHERE module_id = 'mod_vanilla'");
  assert.equal(legacyAfter[0]?.values[0]?.[0], 0);

  // Quota-backed universal assets work across all editable categories (standard, adventure, independent, session)
  const adv = await repo.saveEditableProjectWithUniversalAssets(
    {
      name: 'Universal Adventure',
      description: 'Adventure with universal shader asset',
      game_type: 'study_adventure',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      installed: false,
      source_code: 'export default {}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountAdventure(){return{dispose(){}}}' }],
    },
    {
      expected: null,
      inputs: [{ path: 'shaders/fx.glsl', bytes: new TextEncoder().encode('void main() {}') }],
    }
  );
  assert.equal(adv.module.game_type, 'study_adventure');
  assert.equal(adv.manifest?.entries[0]?.path, 'shaders/fx.glsl');

  const advToken = repo.getProjectAssetSaveToken(adv.module.id);
  assert.ok(advToken?.universalRevision);
  await repo.deleteAdventureProject(advToken);
  assert.equal(readUniversalAssetManifest(sqlite.raw, adv.module.id), null);

  const report = await getStorageQuotaReport(sqlite.raw, contentStore);
  assert.equal(report.manifestCount, 1);
  assert.equal(report.pendingMigrations, 0);
  await clearCasLeaseRegistryForTests();
});
