import { sha256 } from '@noble/hashes/sha256';
import { isQuotaExceededError, normalizeStorageError, QUOTA_AWARE_MAX_FILE_BYTES } from './quotaManager';

export const CONTENT_DIGEST_PREFIX = 'sha256:';
export const DEFAULT_CHUNK_BYTES = 256 * 1024;
const OPFS_ROOT_DIR = 'studyverse-cas-v1';
const OPFS_OBJECTS_DIR = 'objects';
const IDB_CONTENT_DB_NAME = 'studyverse_content_chunks_v1';
const IDB_MANIFESTS_STORE = 'manifests';
const IDB_CHUNKS_STORE = 'chunks';

export interface PutContentResult {
  readonly digest: string;
  readonly byteLength: number;
  readonly deduplicated: boolean;
}

export const MAX_VERIFIED_RANGE_BYTES = 4 * 1024 * 1024;

export interface ContentObjectBackend {
  readonly backendKind: 'opfs' | 'indexeddb' | 'memory';
  has(digest: string): Promise<boolean>;
  stat(digest: string): Promise<{ byteLength: number } | null>;
  putBytes(bytes: Uint8Array, expectedDigest?: string): Promise<PutContentResult>;
  putStream(
    stream: ReadableStream<Uint8Array>,
    expectedDigest?: string,
    maxBytes?: number
  ): Promise<PutContentResult>;
  getBytes(digest: string): Promise<Uint8Array | null>;
  /** Verify the requested bytes in the same read. Reject unverifiable ranges. */
  getByteRange?(digest: string, offset: number, length: number): Promise<Uint8Array | null>;
  getStream(digest: string): Promise<ReadableStream<Uint8Array> | null>;
  delete(digest: string): Promise<boolean>;
  listDigests(): Promise<string[]>;
  purgeStaleTempFiles?(maxAgeMs?: number): Promise<number>;
}

function normalizeVerifiedRangeRequest(offset: number, length: number): { offset: number; length: number } {
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new Error('Asset byte range offset must be a non-negative integer.');
  }
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_VERIFIED_RANGE_BYTES) {
    throw new Error(`Asset byte range length must be between 1 and ${MAX_VERIFIED_RANGE_BYTES} bytes.`);
  }
  return { offset, length };
}

function assertRangeWithinLength(totalByteLength: number, offset: number, length: number): void {
  if (offset > totalByteLength - length) {
    throw new Error('Requested asset byte range exceeds stored object bounds.');
  }
}

function computeChunkSha256Hex(bytes: Uint8Array): string {
  const hashBytes = sha256(bytes);
  return Array.from(hashBytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function assertValidContentDigest(digest: string): string {
  if (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(digest)) {
    throw new Error(`Invalid content-addressed digest "${String(digest)}".`);
  }
  return digest;
}

export async function computeContentDigest(bytes: Uint8Array): Promise<string> {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error('Binary content must be a Uint8Array.');
  }
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const cleanSource: BufferSource =
      bytes.buffer instanceof ArrayBuffer
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : Uint8Array.from(bytes);
    const hash = await subtle.digest('SHA-256', cleanSource);
    const hex = Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${CONTENT_DIGEST_PREFIX}${hex}`;
  }
  const digestBytes = sha256(bytes);
  const hex = Array.from(digestBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${CONTENT_DIGEST_PREFIX}${hex}`;
}

// Same SHA-256 format as existing Web Crypto digests, but bounded incremental I/O.
async function digestContentStream(stream:ReadableStream<Uint8Array>,maxBytes:number):Promise<{digest:string;byteLength:number}> {
  const limit=checkedStreamLimit(maxBytes),reader=stream.getReader(),hash=sha256.create();
  let byteLength=0;
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(!(value instanceof Uint8Array))throw Error('Invalid binary stream chunk.');
      byteLength+=value.byteLength;
      if(byteLength>limit)throw Error('Streamed asset exceeds the single-file safety bound.');
      hash.update(value);
    }
    return {digest:CONTENT_DIGEST_PREFIX+Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join(''),byteLength};
  } catch(error){await reader.cancel(error).catch(()=>{});throw error;}
  finally{reader.releaseLock();}
}

function checkedStreamLimit(maxBytes: number): number {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new Error('Invalid binary stream budget.');
  return Math.min(maxBytes, QUOTA_AWARE_MAX_FILE_BYTES);
}

async function readStreamBounded(
  stream: ReadableStream<Uint8Array>,
  maxBytes = QUOTA_AWARE_MAX_FILE_BYTES
): Promise<Uint8Array> {
  maxBytes = checkedStreamLimit(maxBytes);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new Error('Invalid binary stream chunk.');
      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error(`Streamed asset exceeds the single-file safety bound (${maxBytes} bytes).`);
      }
      chunks.push(Uint8Array.from(value));
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function bytesToStream(bytes: Uint8Array, chunkSize = DEFAULT_CHUNK_BYTES): ReadableStream<Uint8Array> {
  const snapshot = Uint8Array.from(bytes);
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= snapshot.byteLength) {
        controller.close();
        return;
      }
      const nextEnd = Math.min(snapshot.byteLength, offset + chunkSize);
      controller.enqueue(snapshot.subarray(offset, nextEnd));
      offset = nextEnd;
    },
  });
}

/* -------------------------------------------------------------------------- */
/* IN-MEMORY CONTENT BACKEND (TESTS / NON-BROWSER FALLBACK)                   */
/* -------------------------------------------------------------------------- */

export class MemoryContentObjectBackend implements ContentObjectBackend {
  readonly backendKind = 'memory' as const;
  private readonly store = new Map<string, Uint8Array>();

  async has(digest: string): Promise<boolean> {
    assertValidContentDigest(digest);
    return this.store.has(digest);
  }

  async stat(digest: string): Promise<{ byteLength: number } | null> {
    assertValidContentDigest(digest);
    const bytes = this.store.get(digest);
    return bytes ? { byteLength: bytes.byteLength } : null;
  }

  async putBytes(bytes: Uint8Array, expectedDigest?: string): Promise<PutContentResult> {
    if (bytes.byteLength > QUOTA_AWARE_MAX_FILE_BYTES) {
      throw new Error(`Asset exceeds maximum single-file bound (${QUOTA_AWARE_MAX_FILE_BYTES} bytes).`);
    }
    const digest = await computeContentDigest(bytes);
    if (expectedDigest !== undefined && assertValidContentDigest(expectedDigest) !== digest) {
      throw new Error(`Content integrity mismatch: expected ${expectedDigest}, got ${digest}.`);
    }
    const existing = this.store.get(digest);
    if (existing) {
      return { digest, byteLength: existing.byteLength, deduplicated: true };
    }
    this.store.set(digest, Uint8Array.from(bytes));
    return { digest, byteLength: bytes.byteLength, deduplicated: false };
  }

  async putStream(
    stream: ReadableStream<Uint8Array>,
    expectedDigest?: string,
    maxBytes = QUOTA_AWARE_MAX_FILE_BYTES
  ): Promise<PutContentResult> {
    const bytes = await readStreamBounded(stream, maxBytes);
    return this.putBytes(bytes, expectedDigest);
  }

  async getBytes(digest: string): Promise<Uint8Array | null> {
    assertValidContentDigest(digest);
    const bytes = this.store.get(digest);
    if (!bytes) return null;
    const actual = await computeContentDigest(bytes);
    if (actual !== digest) {
      throw new Error(`Stored asset ${digest} failed integrity verification (${actual}).`);
    }
    return Uint8Array.from(bytes);
  }

  async getByteRange(digest: string, offset: number, length: number): Promise<Uint8Array | null> {
    assertValidContentDigest(digest);
    const normalized = normalizeVerifiedRangeRequest(offset, length);
    // Private immutable content: verify directly, return only the requested copy.
    const bytes = this.store.get(digest);
    if (!bytes) return null;
    if (CONTENT_DIGEST_PREFIX + computeChunkSha256Hex(bytes) !== digest) throw new Error('Stored asset failed integrity verification.');
    assertRangeWithinLength(bytes.byteLength, normalized.offset, normalized.length);
    return bytes.slice(normalized.offset, normalized.offset + normalized.length);
  }

  async getStream(digest: string): Promise<ReadableStream<Uint8Array> | null> {
    const bytes = await this.getBytes(digest);
    return bytes ? bytesToStream(bytes) : null;
  }

  async delete(digest: string): Promise<boolean> {
    assertValidContentDigest(digest);
    return this.store.delete(digest);
  }

  async listDigests(): Promise<string[]> {
    return Array.from(this.store.keys()).sort();
  }
}

/* -------------------------------------------------------------------------- */
/* CHUNKED INDEXEDDB CONTENT BACKEND (BROWSER FALLBACK WITHOUT OPFS)          */
/* -------------------------------------------------------------------------- */

interface ChunkManifestRecord {
  readonly digest: string;
  readonly byteLength: number;
  readonly chunkCount: number;
  readonly chunkSize: number;
  // Immutable per-write namespace; old records use the digest as the prefix.
  readonly chunkPrefix?: string;
  readonly chunkHashes?: readonly string[];
}

interface StageMetadataRecord {
  readonly prefix: string;
  readonly createdAt: number;
}

export class IndexedDbChunkContentBackend implements ContentObjectBackend {
  readonly backendKind = 'indexeddb' as const;
  private static readonly activeInFlightPrefixes = new Set<string>();

  constructor(private readonly databaseName = IDB_CONTENT_DB_NAME) {}

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      const req = indexedDB.open(this.databaseName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_MANIFESTS_STORE)) {
          db.createObjectStore(IDB_MANIFESTS_STORE);
        }
        if (!db.objectStoreNames.contains(IDB_CHUNKS_STORE)) {
          db.createObjectStore(IDB_CHUNKS_STORE);
        }
      };
      req.onerror = () => reject(normalizeStorageError(req.error, 'opening local asset chunk database'));
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async has(digest: string): Promise<boolean> {
    return (await this.stat(digest)) !== null;
  }

  async stat(digest: string): Promise<{ byteLength: number } | null> {
    assertValidContentDigest(digest);
    const db = await this.open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_MANIFESTS_STORE, 'readonly');
        const req = tx.objectStore(IDB_MANIFESTS_STORE).get(digest);
        tx.oncomplete = () => {
          const rec = req.result as ChunkManifestRecord | undefined;
          resolve(rec ? { byteLength: rec.byteLength } : null);
        };
        tx.onabort = () => reject(normalizeStorageError(tx.error ?? req.error, 'reading asset metadata'));
      });
    } finally {
      db.close();
    }
  }

  private async readManifest(db:IDBDatabase,digest:string):Promise<ChunkManifestRecord|null>{
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_MANIFESTS_STORE,'readonly');
      const req=tx.objectStore(IDB_MANIFESTS_STORE).get(digest);
      tx.onabort=()=>reject(normalizeStorageError(tx.error??req.error,'reading chunk manifest'));
      tx.oncomplete=()=>{
        const rec=req.result as ChunkManifestRecord|undefined;
        if(!rec){resolve(null);return;}
        if (
          rec.digest !== digest ||
          !Number.isSafeInteger(rec.byteLength) ||
          rec.byteLength < 0 ||
          rec.byteLength > QUOTA_AWARE_MAX_FILE_BYTES ||
          rec.chunkSize !== DEFAULT_CHUNK_BYTES ||
          rec.chunkCount !== Math.max(1, Math.ceil(rec.byteLength / DEFAULT_CHUNK_BYTES)) ||
          (rec.chunkPrefix !== undefined && !/^stage:[0-9a-f-]{36}$/.test(rec.chunkPrefix)) ||
          (rec.chunkHashes !== undefined &&
            (!Array.isArray(rec.chunkHashes) ||
              rec.chunkHashes.length !== rec.chunkCount ||
              !rec.chunkHashes.every((h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h))))
        ) {
          reject(Error('Invalid stored chunk manifest.'));
          return;
        }
        resolve(rec);
      };
    });
  }

  private async readChunk(db:IDBDatabase,rec:ChunkManifestRecord,index:number):Promise<Uint8Array>{
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_CHUNKS_STORE,'readonly');
      const req=tx.objectStore(IDB_CHUNKS_STORE).get((rec.chunkPrefix??rec.digest)+':'+index);
      tx.onabort=()=>reject(normalizeStorageError(tx.error??req.error,'reading asset chunk'));
      tx.oncomplete=()=>{
        const bytes=req.result;
        const expected=Math.min(rec.chunkSize,rec.byteLength-index*rec.chunkSize);
        if(!(bytes instanceof Uint8Array)||bytes.byteLength!==expected){reject(Error('Stored asset chunk is missing or corrupt.'));return;}
        resolve(bytes);
      };
    });
  }

  private async verifyChunks(db:IDBDatabase,rec:ChunkManifestRecord):Promise<void>{
    const hash=sha256.create();
    for(let i=0;i<rec.chunkCount;i++){
      const chunk=await this.readChunk(db,rec,i);
      if(rec.chunkHashes && computeChunkSha256Hex(chunk)!==rec.chunkHashes[i]){
        throw Error('Chunked asset chunk hash failed integrity verification.');
      }
      hash.update(chunk);
    }
    const actual=CONTENT_DIGEST_PREFIX+Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('');
    if(actual!==rec.digest)throw Error('Chunked asset failed integrity verification.');
  }

  async putBytes(bytes:Uint8Array,expectedDigest?:string):Promise<PutContentResult>{
    if(!(bytes instanceof Uint8Array)||bytes.byteLength>QUOTA_AWARE_MAX_FILE_BYTES)throw Error('Asset exceeds the single-file safety bound.');
    return this.putStream(bytesToStream(bytes),expectedDigest);
  }

  async putStream(stream:ReadableStream<Uint8Array>,expectedDigest?:string,maxBytes=QUOTA_AWARE_MAX_FILE_BYTES):Promise<PutContentResult>{
    const limit=checkedStreamLimit(maxBytes);
    if(expectedDigest!==undefined)assertValidContentDigest(expectedDigest);
    const db=await this.open();
    const prefix = 'stage:' + crypto.randomUUID(),
      stageMetaKey = 'stage_meta:' + prefix.slice('stage:'.length),
      hash = sha256.create();
    IndexedDbChunkContentBackend.activeInFlightPrefixes.add(prefix);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let count = 0,
      total = 0,
      filled = 0,
      published = false;
    let pending = new Uint8Array(DEFAULT_CHUNK_BYTES);
    const chunkHashes: string[] = [];
    const write = async (bytes: Uint8Array) => {
      chunkHashes.push(computeChunkSha256Hex(bytes));
      const key = prefix + ':' + count;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_CHUNKS_STORE, 'readwrite');
        tx.objectStore(IDB_CHUNKS_STORE).put(bytes, key);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(normalizeStorageError(tx.error, 'staging asset chunk'));
      });
      count++;
    };
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_CHUNKS_STORE, 'readwrite');
        const stageMeta: StageMetadataRecord = { prefix, createdAt: Date.now() };
        tx.objectStore(IDB_CHUNKS_STORE).put(stageMeta, stageMetaKey);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(normalizeStorageError(tx.error, 'recording staging metadata'));
      });
      reader = stream.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array)) throw Error('Invalid binary stream chunk.');
        total += value.byteLength;
        if (total > limit) throw Error('Streamed asset exceeds the single-file safety bound.');
        // Copy before asynchronous writes; hash exactly the bytes persisted.
        for (let offset = 0; offset < value.byteLength; ) {
          const n = Math.min(pending.byteLength - filled, value.byteLength - offset);
          pending.set(value.subarray(offset, offset + n), filled);
          filled += n;
          offset += n;
          if (filled === pending.byteLength) {
            hash.update(pending);
            await write(pending);
            pending = new Uint8Array(DEFAULT_CHUNK_BYTES);
            filled = 0;
          }
        }
      }
      if (filled || !count) {
        const tail = pending.slice(0, filled);
        hash.update(tail);
        await write(tail);
      }
      const digest =
        CONTENT_DIGEST_PREFIX +
        Array.from(hash.digest(), (b) => b.toString(16).padStart(2, '0')).join('');
      if (expectedDigest && expectedDigest !== digest) {
        throw Error('Streamed asset integrity mismatch.');
      }
      const manifest: ChunkManifestRecord = {
        digest,
        byteLength: total,
        chunkCount: count,
        chunkSize: DEFAULT_CHUNK_BYTES,
        chunkPrefix: prefix,
        chunkHashes,
      };
      await this.verifyChunks(db, manifest);
      const existing = await this.readManifest(db, digest);
      if (existing) {
        await this.verifyChunks(db, existing);
        return { digest, byteLength: total, deduplicated: true };
      }
      // Atomically publish only if another writer has not published the same digest.
      const inserted = await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([IDB_MANIFESTS_STORE, IDB_CHUNKS_STORE], 'readwrite');
        const store = tx.objectStore(IDB_MANIFESTS_STORE);
        const chunkStore = tx.objectStore(IDB_CHUNKS_STORE);
        const req = store.get(digest);
        let inserted = false;
        req.onsuccess = () => {
          if (!req.result) {
            store.put(manifest, digest);
            chunkStore.delete(stageMetaKey);
            inserted = true;
          }
        };
        tx.oncomplete = () => resolve(inserted);
        tx.onabort = () => reject(normalizeStorageError(tx.error, 'publishing asset chunk manifest'));
      });
      published = inserted;
      if (!inserted) {
        const winner = await this.readManifest(db, digest);
        if (!winner) throw Error('Concurrent asset publication unavailable.');
        await this.verifyChunks(db, winner);
      }
      return { digest, byteLength: total, deduplicated: !inserted };
    } catch (error) {
      await reader?.cancel(error).catch(() => {});
      throw normalizeStorageError(error, 'streaming asset into IndexedDB');
    } finally {
      reader?.releaseLock();
      IndexedDbChunkContentBackend.activeInFlightPrefixes.delete(prefix);
      if (!published) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_CHUNKS_STORE, 'readwrite'),
            store = tx.objectStore(IDB_CHUNKS_STORE);
          store.delete(stageMetaKey);
          for (let i = 0; i < count; i++) store.delete(prefix + ':' + i);
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        }).catch(() => {});
      }
      db.close();
    }
  }

  async getBytes(digest:string):Promise<Uint8Array|null>{
    assertValidContentDigest(digest);
    const db=await this.open();
    try{
      const rec=await this.readManifest(db,digest);if(!rec)return null;
      const result=new Uint8Array(rec.byteLength),hash=sha256.create();
      for(let i=0;i<rec.chunkCount;i++){const chunk=await this.readChunk(db,rec,i);hash.update(chunk);result.set(chunk,i*rec.chunkSize);}
      const actual=CONTENT_DIGEST_PREFIX+Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('');
      if(actual!==digest)throw Error('Chunked asset failed integrity verification.');
      return result;
    }finally{db.close();}
  }

  async getByteRange(digest: string, offset: number, length: number): Promise<Uint8Array | null> {
    assertValidContentDigest(digest);
    const normalized = normalizeVerifiedRangeRequest(offset, length);
    const db = await this.open();
    try {
      const rec = await this.readManifest(db, digest);
      if (!rec) return null;
      assertRangeWithinLength(rec.byteLength, normalized.offset, normalized.length);
      if (!rec.chunkHashes) {
        // Older records lack independently verifiable chunk metadata. Full-file
        // delivery remains supported, without pretending it is a bounded range.
        throw new Error('Verified asset range unsupported; use full asset delivery.');
      }
      const startChunk = Math.floor(normalized.offset / rec.chunkSize);
      const endChunk = Math.floor((normalized.offset + normalized.length - 1) / rec.chunkSize);
      const out = new Uint8Array(normalized.length);
      let written = 0;
      for (let i = startChunk; i <= endChunk; i++) {
        const chunk = await this.readChunk(db, rec, i);
        if (computeChunkSha256Hex(chunk) !== rec.chunkHashes[i]) {
          throw new Error('Chunked asset failed integrity verification.');
        }
        const chunkStartOffset = i * rec.chunkSize;
        const sliceStart = i === startChunk ? normalized.offset - chunkStartOffset : 0;
        const sliceEnd = i === endChunk
          ? Math.min(chunk.byteLength, normalized.offset + normalized.length - chunkStartOffset)
          : chunk.byteLength;
        const part = chunk.subarray(sliceStart, sliceEnd);
        out.set(part, written);
        written += part.byteLength;
      }
      if (written !== normalized.length) throw new Error('Stored asset range failed integrity verification.');
      return out;
    } finally {
      db.close();
    }
  }

  async getStream(digest:string):Promise<ReadableStream<Uint8Array>|null>{
    assertValidContentDigest(digest);
    const db=await this.open();
    let rec:ChunkManifestRecord|null;
    try{rec=await this.readManifest(db,digest);if(!rec)return null;await this.verifyChunks(db,rec);}
    finally{db.close();}
    const manifest=rec;let index=0,cancelled=false;
    return new ReadableStream<Uint8Array>({
      pull:async controller=>{
        if(cancelled)return;
        if(index===manifest.chunkCount){controller.close();return;}
        const connection=await this.open();
        try{const chunk=await this.readChunk(connection,manifest,index++);if(!cancelled)controller.enqueue(chunk);}
        catch(error){if(!cancelled)controller.error(error);}
        finally{connection.close();}
      },
      cancel:()=>{cancelled=true;},
    });
  }

  async delete(digest: string): Promise<boolean> {
    assertValidContentDigest(digest);
    const db = await this.open();
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([IDB_MANIFESTS_STORE, IDB_CHUNKS_STORE], 'readwrite');
        const mStore = tx.objectStore(IDB_MANIFESTS_STORE);
        const cStore = tx.objectStore(IDB_CHUNKS_STORE);
        const req = mStore.get(digest);
        let existed = false;
        req.onsuccess = () => {
          const rec = req.result as ChunkManifestRecord | undefined;
          if (!rec) return;
          existed = true;
          for (let idx = 0; idx < rec.chunkCount; idx++) {
            cStore.delete((rec.chunkPrefix??digest)+':'+idx);
          }
          mStore.delete(digest);
        };
        tx.oncomplete = () => resolve(existed);
        tx.onabort = () => reject(normalizeStorageError(tx.error, 'deleting chunked asset'));
      });
    } finally {
      db.close();
    }
  }

  async listDigests(): Promise<string[]> {
    const db = await this.open();
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(IDB_MANIFESTS_STORE, 'readonly');
        const req = tx.objectStore(IDB_MANIFESTS_STORE).getAllKeys();
        tx.oncomplete = () =>
          resolve((req.result as unknown[]).map((k) => String(k)).filter((k) => /^sha256:[0-9a-f]{64}$/.test(k)).sort());
        tx.onabort = () => reject(normalizeStorageError(tx.error, 'listing stored asset digests'));
      });
    } finally {
      db.close();
    }
  }

  async purgeStaleTempFiles(maxAgeMs = 15 * 60 * 1000): Promise<number> {
    const db = await this.open();
    const cutoff = Date.now() - Math.max(0, maxAgeMs);
    try {
      return await new Promise<number>((resolve, reject) => {
        const tx = db.transaction([IDB_MANIFESTS_STORE, IDB_CHUNKS_STORE], 'readwrite');
        const mStore = tx.objectStore(IDB_MANIFESTS_STORE);
        const cStore = tx.objectStore(IDB_CHUNKS_STORE);
        const manifestsReq = mStore.getAll();
        const chunkKeysReq = cStore.getAllKeys();
        const chunkValsReq = cStore.getAll();
        let removedGroups = 0;
        let failure: unknown;

        const finishCheck = () => {
          if (manifestsReq.readyState !== 'done' || chunkKeysReq.readyState !== 'done' || chunkValsReq.readyState !== 'done') {
            return;
          }
          try {
            const publishedPrefixes = new Set<string>();
            for (const item of (manifestsReq.result as ChunkManifestRecord[] | undefined) ?? []) {
              if (item?.chunkPrefix) publishedPrefixes.add(item.chunkPrefix);
            }
            const keys = (chunkKeysReq.result as unknown[] | undefined) ?? [];
            const vals = (chunkValsReq.result as unknown[] | undefined) ?? [];
            const metaCreatedAt = new Map<string, number>();
            const chunkKeysByPrefix = new Map<string, string[]>();

            for (let i = 0; i < keys.length; i++) {
              const key = String(keys[i]);
              if (key.startsWith('stage_meta:')) {
                const uuid = key.slice('stage_meta:'.length);
                const prefix = `stage:${uuid}`;
                const meta = vals[i] as Partial<StageMetadataRecord> | undefined;
                metaCreatedAt.set(prefix, typeof meta?.createdAt === 'number' ? meta.createdAt : 0);
              } else if (key.startsWith('stage:')) {
                const lastColon = key.lastIndexOf(':');
                if (lastColon > 'stage:'.length) {
                  const prefix = key.slice(0, lastColon);
                  const list = chunkKeysByPrefix.get(prefix) ?? [];
                  list.push(key);
                  chunkKeysByPrefix.set(prefix, list);
                }
              }
            }

            const allCandidatePrefixes = new Set<string>([
              ...metaCreatedAt.keys(),
              ...chunkKeysByPrefix.keys(),
            ]);
            for (const prefix of allCandidatePrefixes) {
              if (publishedPrefixes.has(prefix) || IndexedDbChunkContentBackend.activeInFlightPrefixes.has(prefix)) {
                continue;
              }
              const createdAt = metaCreatedAt.get(prefix) ?? 0;
              if (maxAgeMs === 0 || createdAt <= cutoff) {
                const uuid = prefix.slice('stage:'.length);
                cStore.delete(`stage_meta:${uuid}`);
                for (const cKey of chunkKeysByPrefix.get(prefix) ?? []) {
                  cStore.delete(cKey);
                }
                removedGroups++;
              }
            }
          } catch (err) {
            failure = err;
            tx.abort();
          }
        };

        manifestsReq.onsuccess = finishCheck;
        chunkKeysReq.onsuccess = finishCheck;
        chunkValsReq.onsuccess = finishCheck;
        tx.oncomplete = () => resolve(removedGroups);
        tx.onabort = () => reject(failure ?? normalizeStorageError(tx.error, 'purging stale staging chunks'));
      });
    } finally {
      db.close();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* OPFS CONTENT-ADDRESSED BACKEND                                             */
/* -------------------------------------------------------------------------- */

function opfsHexFromDigest(digest: string): string {
  assertValidContentDigest(digest);
  return digest.slice(CONTENT_DIGEST_PREFIX.length);
}

// Packed SHA-256 values plus an allowance per digest for the key and map entry.
// Small models share this budget without evicting one another after eight files.
const RANGE_INDEX_BUDGET = 1024 * 1024;
const RANGE_ENTRY_OVERHEAD = 512;
interface RangeIndex {
  byteLength: number;
  cost: number;
  hashes: Promise<Uint8Array>;
}

export class OpfsContentObjectBackend implements ContentObjectBackend {
  readonly backendKind = 'opfs' as const;
  private readonly rangeTables = new Map<string, RangeIndex>();
  private rangeIndexBytes = 0;

  private forgetRangeIndex(digest: string, index = this.rangeTables.get(digest)): void {
    if (index && this.rangeTables.get(digest) === index) {
      this.rangeTables.delete(digest);
      this.rangeIndexBytes -= index.cost;
    }
  }

  // Copy the first request during the compulsory whole-file verification.
  // Only authenticated chunk fingerprints survive after the promise resolves.
  private async indexFile(digest: string, file: File, offset: number, result: Uint8Array): Promise<Uint8Array> {
    const full = sha256.create();
    const hashes = new Uint8Array(Math.ceil(file.size / DEFAULT_CHUNK_BYTES) * sha256.outputLen);
    for (let start = 0; start < file.size; start += DEFAULT_CHUNK_BYTES) {
      const stop = Math.min(file.size, start + DEFAULT_CHUNK_BYTES);
      const chunk = new Uint8Array(await file.slice(start, stop).arrayBuffer());
      if (chunk.byteLength !== stop - start) throw new Error('Stored asset failed integrity verification.');
      full.update(chunk);
      hashes.set(sha256(chunk), start / DEFAULT_CHUNK_BYTES * sha256.outputLen);
      const from = Math.max(start, offset), to = Math.min(stop, offset + result.length);
      if (from < to) result.set(chunk.subarray(from - start, to - start), from - offset);
    }
    const actual = CONTENT_DIGEST_PREFIX + Array.from(full.digest(), b => b.toString(16).padStart(2, '0')).join('');
    if (actual !== digest) throw new Error('Stored asset failed integrity verification.');
    return hashes;
  }

  constructor(
    private readonly getRootDirectory: () => Promise<FileSystemDirectoryHandle> = async () => {
      if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
        throw new Error('Origin Private File System is unavailable.');
      }
      return navigator.storage.getDirectory();
    }
  ) {}

  private async getObjectsDir(): Promise<FileSystemDirectoryHandle> {
    const root = await this.getRootDirectory();
    const casDir = await root.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
    return casDir.getDirectoryHandle(OPFS_OBJECTS_DIR, { create: true });
  }

  private async getBucketDir(hex: string, create: boolean): Promise<FileSystemDirectoryHandle> {
    const objectsDir = await this.getObjectsDir();
    return objectsDir.getDirectoryHandle(hex.slice(0, 2), { create });
  }

  async has(digest: string): Promise<boolean> {
    return (await this.stat(digest)) !== null;
  }

  async stat(digest: string): Promise<{ byteLength: number } | null> {
    const hex = opfsHexFromDigest(digest);
    try {
      const bucket = await this.getBucketDir(hex, false);
      const handle = await bucket.getFileHandle(hex, { create: false });
      const file = await handle.getFile();
      return { byteLength: file.size };
    } catch {
      return null;
    }
  }

  async putBytes(bytes: Uint8Array, expectedDigest?: string): Promise<PutContentResult> {
    if (bytes.byteLength > QUOTA_AWARE_MAX_FILE_BYTES) {
      throw new Error(`Asset exceeds maximum single-file bound (${QUOTA_AWARE_MAX_FILE_BYTES} bytes).`);
    }
    const digest = await computeContentDigest(bytes);
    if (expectedDigest !== undefined && assertValidContentDigest(expectedDigest) !== digest) {
      throw new Error(`Content integrity mismatch: expected ${expectedDigest}, got ${digest}.`);
    }
    const existing = await this.stat(digest);
    if (existing) {
      return { digest, byteLength: existing.byteLength, deduplicated: true };
    }

    const hex = opfsHexFromDigest(digest);
    const bucket = await this.getBucketDir(hex, true);
    const tmpName = `.tmp.${hex}.${crypto.randomUUID()}`;
    const tmpHandle = await bucket.getFileHandle(tmpName, { create: true });
    let moved = false;
    try {
      const writeView: BufferSource =
        bytes.buffer instanceof ArrayBuffer
          ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : Uint8Array.from(bytes);
      const writable = await tmpHandle.createWritable();
      try {
        await writable.write(writeView);
        await writable.close();
      } catch (err) {
        try {
          await writable.abort();
        } catch {
          // ignore abort failure
        }
        throw err;
      }

      const handleWithMove = tmpHandle as FileSystemFileHandle & {
        move?: (dir: FileSystemDirectoryHandle, name: string) => Promise<void>;
      };
      if (typeof handleWithMove.move === 'function') {
        await handleWithMove.move(bucket, hex);
        moved = true;
      } else {
        const finalHandle = await bucket.getFileHandle(hex, { create: true });
        const finalWritable = await finalHandle.createWritable();
        try {
          await finalWritable.write(writeView);
          await finalWritable.close();
        } catch (err) {
          try {
            await finalWritable.abort();
          } catch {
            // ignore abort failure
          }
          throw err;
        }
      }
      return { digest, byteLength: bytes.byteLength, deduplicated: false };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        throw normalizeStorageError(err, 'writing asset to OPFS');
      }
      throw normalizeStorageError(err, 'staging OPFS object');
    } finally {
      if (!moved) {
        try {
          await bucket.removeEntry(tmpName);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  async putStream(
    stream: ReadableStream<Uint8Array>,
    expectedDigest?: string,
    maxBytes = QUOTA_AWARE_MAX_FILE_BYTES
  ): Promise<PutContentResult> {
    const limit = checkedStreamLimit(maxBytes);
    if (expectedDigest !== undefined) assertValidContentDigest(expectedDigest);
    const objects = await this.getObjectsDir();
    const name = '.stream.' + crypto.randomUUID();
    const handle = await objects.getFileHandle(name, { create: true });
    const reader = stream.getReader();
    let length = 0;
    try {
      const writable = await handle.createWritable();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!(value instanceof Uint8Array)) throw new Error('Invalid binary stream chunk.');
          length += value.byteLength;
          if (length > limit) throw new Error('Streamed asset exceeds the single-file safety bound.');
          const chunkView: BufferSource =
            value.buffer instanceof ArrayBuffer
              ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
              : Uint8Array.from(value);
          await writable.write(chunkView);
        }
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
      const file = await handle.getFile();
      if (file.size !== length) throw new Error('Staged asset size mismatch.');
      const {digest,byteLength}=await digestContentStream(file.stream(),limit);
      if(byteLength!==length)throw Error('Staged asset size changed during verification.');
      if (expectedDigest && digest !== expectedDigest) throw new Error('Streamed asset integrity mismatch.');
      const existing = await this.stat(digest);
      if(existing&&existing.byteLength===length){
        const verified=await this.getStream(digest);
        if(verified){await verified.cancel();return {digest,byteLength:length,deduplicated:true};}
      }
      const hex = opfsHexFromDigest(digest);
      const bucket = await this.getBucketDir(hex, true);
      const finalHandle = await bucket.getFileHandle(hex, { create: true });
      const output = await finalHandle.createWritable();
      try {
        await file.stream().pipeTo(output);
      } catch (error) {
        await output.abort().catch(() => {});
        throw error;
      }
      const verified=await this.getStream(digest);
      if(!verified)throw Error('Stored streamed asset is missing.');
      await verified.cancel();
      return { digest, byteLength: length, deduplicated: false };
    } catch (error) {
      await reader.cancel(error).catch(() => {});
      throw normalizeStorageError(error, 'streaming asset to OPFS');
    } finally {
      reader.releaseLock();
      await objects.removeEntry(name).catch(() => {});
    }
  }

  private async getFile(digest: string): Promise<File | null> {
    const hex = opfsHexFromDigest(digest);
    let file: File;
    try {
      const bucket = await this.getBucketDir(hex, false);
      const handle = await bucket.getFileHandle(hex, { create: false });
      file = await handle.getFile();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null;
      throw error;
    }
    if (file.size > QUOTA_AWARE_MAX_FILE_BYTES) throw new Error('Stored asset exceeds the single-file safety bound.');
    return file;
  }

  async getBytes(digest: string): Promise<Uint8Array | null> {
    const file = await this.getFile(digest);
    if (!file) return null;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if (await computeContentDigest(bytes)!==digest) throw new Error('Stored asset failed integrity verification.');
    return bytes;
  }

  async getByteRange(digest: string, offset: number, length: number): Promise<Uint8Array | null> {
    const normalized = normalizeVerifiedRangeRequest(offset, length);
    const file = await this.getFile(digest);
    if (!file) return null;
    assertRangeWithinLength(file.size, normalized.offset, normalized.length);
    const out = new Uint8Array(normalized.length);
    const index = this.rangeTables.get(digest);
    if (!index) {
      const cost = RANGE_ENTRY_OVERHEAD + Math.ceil(file.size / DEFAULT_CHUNK_BYTES) * sha256.outputLen;
      const pending = { byteLength: file.size, cost, hashes: this.indexFile(digest, file, offset, out) };
      this.rangeTables.set(digest, pending);
      this.rangeIndexBytes += cost;
      while (this.rangeIndexBytes > RANGE_INDEX_BUDGET) {
        const oldest = this.rangeTables.keys().next().value;
        if (oldest === undefined) break;
        this.forgetRangeIndex(oldest);
      }
      try {
        await pending.hashes;
        return out;
      } catch (error) {
        this.forgetRangeIndex(digest, pending);
        throw error;
      }
    }

    this.rangeTables.delete(digest);
    this.rangeTables.set(digest, index);
    if (file.size !== index.byteLength) throw new Error('Stored asset failed integrity verification.');
    const hashes = await index.hashes;
    const end = normalized.offset + normalized.length;
    let written = 0;
    for (let i = Math.floor(normalized.offset / DEFAULT_CHUNK_BYTES); i <= Math.floor((end - 1) / DEFAULT_CHUNK_BYTES); i++) {
      const start = i * DEFAULT_CHUNK_BYTES, stop = Math.min(file.size, start + DEFAULT_CHUNK_BYTES);
      const chunk = new Uint8Array(await file.slice(start, stop).arrayBuffer());
      if (chunk.byteLength !== stop - start || sha256(chunk).some((b, j) => b !== hashes[i * sha256.outputLen + j])) {
        this.forgetRangeIndex(digest, index);
        throw new Error('Stored asset failed integrity verification.');
      }
      const part = chunk.subarray(Math.max(0, normalized.offset - start), Math.min(chunk.byteLength, end - start));
      out.set(part, written); written += part.byteLength;
    }
    if (written !== normalized.length) throw new Error('Stored asset range failed integrity verification.');
    return out;
  }

  async getStream(digest: string): Promise<ReadableStream<Uint8Array> | null> {
    const file = await this.getFile(digest);
    if (!file) return null;
    const verified=await digestContentStream(file.stream(),QUOTA_AWARE_MAX_FILE_BYTES);
    if(verified.digest!==digest||verified.byteLength!==file.size)throw Error('Stored asset failed integrity verification.');
    return file.stream();
  }

  async delete(digest: string): Promise<boolean> {
    const hex = opfsHexFromDigest(digest);
    this.forgetRangeIndex(digest);
    try {
      const bucket = await this.getBucketDir(hex, false);
      await bucket.removeEntry(hex);
      return true;
    } catch {
      return false;
    }
  }

  async listDigests(): Promise<string[]> {
    const digests: string[] = [];
    try {
      const objectsDir = await this.getObjectsDir();
      const dirIter = (objectsDir as unknown as {
        entries?: () => AsyncIterable<[string, FileSystemHandle]>;
      }).entries?.();
      if (!dirIter) return [];
      for await (const [prefix, handle] of dirIter) {
        if (handle.kind !== 'directory' || !/^[0-9a-f]{2}$/.test(prefix)) continue;
        const subIter = (handle as unknown as {
          entries?: () => AsyncIterable<[string, FileSystemHandle]>;
        }).entries?.();
        if (!subIter) continue;
        for await (const [name, child] of subIter) {
          if (child.kind === 'file' && /^[0-9a-f]{64}$/.test(name)) {
            digests.push(`${CONTENT_DIGEST_PREFIX}${name}`);
          }
        }
      }
    } catch {
      return [];
    }
    return digests.sort();
  }

  async purgeStaleTempFiles(maxAgeMs = 15 * 60 * 1000): Promise<number> {
    let removed = 0;
    const cutoff = Date.now() - Math.max(0, maxAgeMs);
    try {
      const objectsDir = await this.getObjectsDir();
      const dirIter = (objectsDir as unknown as {
        entries?: () => AsyncIterable<[string, FileSystemHandle]>;
      }).entries?.();
      if (!dirIter) return 0;
      for await (const [topName, handle] of dirIter) {
        if (handle.kind === 'file' && topName.startsWith('.stream.')) {
          try {
            const file = await (handle as FileSystemFileHandle).getFile();
            if (file.lastModified <= cutoff || maxAgeMs === 0) {
              await objectsDir.removeEntry(topName);
              removed++;
            }
          } catch {
            // ignore unremovable stream temp entry
          }
          continue;
        }
        if (handle.kind !== 'directory') continue;
        const subIter = (handle as unknown as {
          entries?: () => AsyncIterable<[string, FileSystemHandle]>;
        }).entries?.();
        if (!subIter) continue;
        for await (const [name, child] of subIter) {
          if (child.kind === 'file' && name.startsWith('.tmp.')) {
            try {
              const file = await (child as FileSystemFileHandle).getFile();
              if (file.lastModified <= cutoff || maxAgeMs === 0) {
                await (handle as FileSystemDirectoryHandle).removeEntry(name);
                removed++;
              }
            } catch {
              // ignore unremovable temp entry
            }
          }
        }
      }
    } catch {
      return removed;
    }
    return removed;
  }
}

// Only these readers verify the complete digest and return a fresh, exclusively
// owned buffer. A replacement reader or custom backend must be checked at delivery.
const verifiedReaders = new Set<ContentObjectBackend['getBytes']>([
  MemoryContentObjectBackend.prototype.getBytes,
  IndexedDbChunkContentBackend.prototype.getBytes,
  OpfsContentObjectBackend.prototype.getBytes,
]);

export function verifiesOwnedBytes(read: ContentObjectBackend['getBytes']): boolean {
  return verifiedReaders.has(read);
}

/* -------------------------------------------------------------------------- */
/* AUTO-NEGOTIATED CONTENT STORE WITH OPFS -> IDB -> MEMORY FALLBACK          */
/* -------------------------------------------------------------------------- */

export async function createDefaultContentObjectBackend(): Promise<ContentObjectBackend> {
  if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
    try {
      const dir = await navigator.storage.getDirectory();
      if (dir) {
        const probeDir = await dir.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
        if (probeDir) {
          return new OpfsContentObjectBackend(async () => navigator.storage.getDirectory());
        }
      }
    } catch {
      // OPFS restricted or unsupported in this context; fall through to IndexedDB.
    }
  }
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbChunkContentBackend();
  }
  return new MemoryContentObjectBackend();
}
