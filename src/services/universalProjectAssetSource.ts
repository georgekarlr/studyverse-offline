import { assetLayout } from '../engine/runtime/assets/assetLayout';
import { copyOwnedRead, recordVerifiedRead } from '../engine/runtime/assets/verifiedAssetRead';
import { sha256 } from '@noble/hashes/sha256';
import type { StudyRepository } from '../persistence/repository';
import type { UniversalAssetManifest } from '../persistence/projectContent/migrationJournal';
import type { PreparedCandidateAsset } from '../engine/runtime/assetPreflight';
import type { UniversalDraftAsset } from '../engine/runtime/assets/universalSessionDraft';
import {
  canonicalizeAssetPath,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
  validateAssetReferenceGraph,
  validateUniversalAssetAsync,
  type ValidatedUniversalAsset,
} from '../engine/runtime/assets/assetFormatRegistry';
import type {
  AssetByteSource,
  AssetDescriptorEntry,
} from '../engine/runtime/assets/scopedAssetBroker';

export function createRepositoryAssetByteSource(
  repo: StudyRepository,
  moduleId: string,
  manifest: UniversalAssetManifest
): AssetByteSource {
  const descriptors = Object.freeze(
    manifest.entries.map((entry) =>
      Object.freeze({
        path: entry.path,
        mimeType: entry.mimeType,
        byteLength: entry.byteLength,
        digest: entry.digest,
        ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
        ...assetLayout(entry),
      })
    )
  );
  const byPath = new Map(descriptors.map((d) => [d.path, d]));
  const revision = manifest.revision;
  // The first reader receives the owned buffer. Copy for every other waiter
  // before exposing it to a consumer that can transfer or change it.
  const pending = new Map<string, Promise<Uint8Array | null>>();
  function readShared(key: string, length: number, load: () => Promise<Uint8Array | null>) {
    if (length > 256 * 1024) return load();
    const existing = pending.get(key);
    if (existing) return existing.then(bytes => bytes && copyOwnedRead(bytes));
    if (pending.size >= 8) return load();
    const task = load();
    pending.set(key, task);
    const release = () => { pending.delete(key); };
    // All callbacks already queued on task run before the owner can transfer
    // its result. Later requests start a new read, even if the first failed.
    return task.then(bytes => { release(); return bytes; }, error => { release(); throw error; });
  }

  const source = Object.freeze<AssetByteSource>({
    revision,
    supportsRanges: manifest.entries.length > 0,
    list: () => descriptors,
    getDescriptor: (path: string) => {
      if (typeof path !== 'string') return null;
      return byPath.get(path.trim().replace(/^\/+/, '')) ?? null;
    },
    async readBytes(path: string, signal?: AbortSignal) {
      if (signal?.aborted) {
        throw new Error('Asset read aborted.');
      }
      const cleanPath = path.trim().replace(/^\/+/, '');
      const desc = byPath.get(cleanPath);
      if (!desc) {
        throw new Error(`Asset "${cleanPath}" not found in project manifest.`);
      }
      if (!desc.digest) throw new Error('Missing asset digest in project manifest.');
      const bytes = await readShared('full:' + desc.path, desc.byteLength, () =>
        repo.readUniversalProjectAssetBytes(moduleId, desc.path, { revision, digest: desc.digest },
          owned => recordVerifiedRead(source, desc, owned))
      );
      if (signal?.aborted) {
        throw new Error('Asset read aborted.');
      }
      if (!bytes) {
        throw new Error(`Stored binary bytes for "${desc.path}" could not be found locally.`);
      }
      return bytes;
    },
    async readRange(path: string, offset: number, length: number, signal?: AbortSignal) {
      if (signal?.aborted) {
        throw new Error('Asset range read aborted.');
      }
      const cleanPath = path.trim().replace(/^\/+/, '');
      const desc = byPath.get(cleanPath);
      if (!desc) {
        throw new Error(`Asset "${cleanPath}" not found in project manifest.`);
      }
      if (!desc.digest) throw new Error('Missing asset digest in project manifest.');
      const bytes = await readShared(JSON.stringify(['range',desc.path,offset,length]),length,()=>repo.readUniversalProjectAssetRange(
        moduleId,
        desc.path,
        { offset, length },
        { revision, digest: desc.digest }
      ));
      if (signal?.aborted) {
        throw new Error('Asset range read aborted.');
      }
      if (!bytes) {
        throw new Error(`Stored binary bytes for "${desc.path}" could not be found locally.`);
      }
      return bytes;
    },
  });
  return source;
}

export function createCandidateAssetByteSource(
  assets: readonly PreparedCandidateAsset[]
): AssetByteSource {
  const byPath = new Map<string, { descriptor: AssetDescriptorEntry; bytes: Uint8Array }>();
  const descriptors: AssetDescriptorEntry[] = [];
  for (const asset of assets) {
    const desc: AssetDescriptorEntry = Object.freeze({
      path: asset.descriptor.path,
      mimeType: asset.descriptor.mediaType,
      mediaType: asset.descriptor.mediaType,
      byteLength: asset.descriptor.byteLength,
      digest: 'sha256:'+asset.descriptor.sha256,
      ...assetLayout(asset),
    });
    descriptors.push(desc);
    byPath.set(desc.path, { descriptor: desc, bytes: asset.bytes });
  }
  const frozen = Object.freeze(descriptors);
  return Object.freeze<AssetByteSource>({
    list: () => frozen,
    getDescriptor: (path: string) => {
      if (typeof path !== 'string') return null;
      return byPath.get(path.trim().replace(/^\/+/, ''))?.descriptor ?? null;
    },
    async readBytes(path: string, signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Asset read aborted.');
      const clean = path.trim().replace(/^\/+/, '');
      const hit = byPath.get(clean);
      if (!hit) throw new Error(`Asset "${clean}" not found.`);
      return Uint8Array.from(hit.bytes);
    },
  });
}

// Authenticate the draft once, then retain only page fingerprints. Draft
// typed arrays are mutable, so each outgoing page must still match its snapshot.
function draftRangeReader(byPath: ReadonlyMap<string,{descriptor:AssetDescriptorEntry;bytes:Uint8Array}>) {
  const pageSize=1024*1024;
  const pages=new Map<string,Promise<Uint8Array[]>>();
  async function index(bytes:Uint8Array,digest:string) {
    const whole=sha256.create(), hashes:Uint8Array[]=[];
    for(let i=0;i<bytes.length;i+=pageSize){
      if(i && i%(4*pageSize)===0) await new Promise<void>(resolve=>setTimeout(resolve,0));
      // Both updates run synchronously. Snapshot shared memory before hashing.
      const view = bytes.subarray(i, i + pageSize);
      const page = bytes.buffer instanceof ArrayBuffer ? view : new Uint8Array(view);
      whole.update(page);
      hashes.push(sha256(page));
    }
    const hex=Array.from(whole.digest(),b=>b.toString(16).padStart(2,'0')).join('');
    if('sha256:'+hex!==digest) throw Error('Draft changed. Save the game and reopen Live Test.');
    return hashes;
  }
  return async (path:string,offset:number,length:number,signal?:AbortSignal) => {
    const entry=byPath.get(path);
    if(!entry?.descriptor.digest || entry.bytes.length!==entry.descriptor.byteLength ||
       !Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||
       length<1||length>pageSize||offset>entry.bytes.length-length) throw Error('Invalid draft range.');
    if(signal?.aborted)throw Error('Draft read aborted.');
    let task=pages.get(path);
    if(!task){
      task=index(entry.bytes,entry.descriptor.digest);
      pages.set(path,task);
      task.catch(()=>pages.delete(path));
    }
    const hashes=await task;
    if(signal?.aborted)throw Error('Draft read aborted.');
    const bytes = entry.bytes;
    if (bytes.length !== entry.descriptor.byteLength) throw Error('Draft changed during playback.');
    function verifiedPage(start: number) {
      // Always own the buffer, even when the source is a subview or Buffer.
      const page = new Uint8Array(bytes.subarray(start, start + pageSize));
      const expected = hashes[start / pageSize];
      if (sha256(page).some((b, i) => b !== expected[i])) throw Error('Draft changed during playback.');
      return page;
    }
    if (offset % pageSize === 0 && length === Math.min(pageSize, bytes.length - offset)) {
      return verifiedPage(offset);
    }
    const result = new Uint8Array(length);
    for (let at = offset; at < offset + length;) {
      const start = at - at % pageSize;
      const page = verifiedPage(start);
      const count = Math.min(offset + length - at, page.length - (at - start));
      result.set(page.subarray(at - start, at - start + count), at - offset);
      at += count;
    }
    return result;
  };
}

export function createUniversalDraftAssetByteSource(
  assets: readonly UniversalDraftAsset[]
): AssetByteSource {
  const byPath = new Map<string, { descriptor: AssetDescriptorEntry; bytes: Uint8Array }>();
  const descriptors: AssetDescriptorEntry[] = [];
  for (const asset of assets) {
    const desc: AssetDescriptorEntry = Object.freeze({
      path: asset.descriptor.path,
      mimeType: asset.descriptor.mimeType,
      mediaType: asset.descriptor.mimeType,
      byteLength: asset.descriptor.byteLength,
      digest: 'sha256:' + asset.descriptor.sha256,
      ...assetLayout(asset.descriptor),
    });
    descriptors.push(desc);
    byPath.set(desc.path, { descriptor: desc, bytes: asset.bytes });
  }
  const frozen = Object.freeze(descriptors);
  return Object.freeze<AssetByteSource>({
    supportsRanges: true,
    revision: crypto.randomUUID(),
    readRange: draftRangeReader(byPath),
    list: () => frozen,
    getDescriptor: (path: string) => {
      if (typeof path !== 'string') return null;
      return byPath.get(path.trim().replace(/^\/+/, ''))?.descriptor ?? null;
    },
    async readBytes(path: string, signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Asset read aborted.');
      const clean = path.trim().replace(/^\/+/, '');
      const hit = byPath.get(clean);
      if (!hit) throw new Error(`Asset "${clean}" not found.`);
      return Uint8Array.from(hit.bytes);
    },
  });
}

export function createValidatedAssetByteSource(
  assets: readonly ValidatedUniversalAsset[]
): AssetByteSource {
  const byPath = new Map<string, { descriptor: AssetDescriptorEntry; bytes: Uint8Array }>();
  const descriptors: AssetDescriptorEntry[] = [];
  for (const asset of assets) {
    const desc: AssetDescriptorEntry = Object.freeze({
      path: asset.path,
      mimeType: asset.mimeType,
      mediaType: asset.mimeType,
      byteLength: asset.byteLength,
      ...assetLayout(asset),
    });
    descriptors.push(desc);
    byPath.set(desc.path, { descriptor: desc, bytes: asset.bytes });
  }
  const frozen = Object.freeze(descriptors);
  return Object.freeze<AssetByteSource>({
    list: () => frozen,
    getDescriptor: (path: string) => {
      if (typeof path !== 'string') return null;
      return byPath.get(path.trim().replace(/^\/+/, ''))?.descriptor ?? null;
    },
    async readBytes(path: string, signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Asset read aborted.');
      const clean = path.trim().replace(/^\/+/, '');
      const hit = byPath.get(clean);
      if (!hit) throw new Error(`Asset "${clean}" not found.`);
      return Uint8Array.from(hit.bytes);
    },
  });
}

export async function readAndValidateUniversalAssetFile(
  rawPath: string,
  file: Pick<File, 'size' | 'arrayBuffer'>,
  existing: readonly ValidatedUniversalAsset[] = [],
  sourcePaths: readonly string[] = [],
  options: { strictSessionGlb?: boolean; maxFileBytes?: number } = {}
): Promise<ValidatedUniversalAsset[]> {
  const path = canonicalizeAssetPath(rawPath);
  const lower = path.toLowerCase();
  if (sourcePaths.some((p) => canonicalizeAssetPath(p).toLowerCase() === lower)) {
    throw new Error(`Asset path "${path}" conflicts with an existing source file.`);
  }
  if (existing.some((item) => item.path.toLowerCase() === lower && item.path !== path)) {
    throw new Error(`Use the exact existing casing "${existing.find((i) => i.path.toLowerCase() === lower)?.path}" to replace this asset.`);
  }
  const limit = Math.min(options.maxFileBytes ?? UNIVERSAL_ASSET_MAX_FILE_BYTES, UNIVERSAL_ASSET_MAX_FILE_BYTES);
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > limit) throw new Error(`Asset exceeds the single-file safety budget (${limit} bytes).`);
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  if (rawBytes.byteLength !== file.size) {
    throw new Error(`Asset "${path}" changed on disk while reading.`);
  }
  const validated = await validateUniversalAssetAsync(path, rawBytes, options);
  const next = [...existing.filter((item) => item.path !== path), validated];
  validateAssetReferenceGraph(next);
  return next;
}
