import { ktxLayout } from './ktxLayout';
import { assetLayout, isGlbAsset } from './assetLayout';
import { IDLE_LIST_SOURCE } from '../universal/idleListSource';
import { APP_ASSET_REGISTRY, NATIVE_SOURCE, SHARED_REQUESTS, PLAYCANVAS_ASSET_RUNTIME } from './playCanvasAssetRuntime';
import { PROJECT_WASM_RUNTIME } from './physicsWorkerRuntime';
import { buildModelRuntime } from './modelRuntime';
import { IMAGE_RUNTIME, KTX_RUNTIME, RASTER_RUNTIME, RASTER_TYPES, TEXTURE_POLICY, TEXTURE_REGISTRY, TEXTURE_RUNTIME } from './textureRuntime';
import { ASSET_HINTS, ASSET_LANES, ASSET_TURNS, BITMAP_LANES, PROGRESSIVE_ASSET_RUNTIME } from './progressiveAssetRuntime';
import { DDS_RUNTIME, LARGE_GAME_RUNTIME, DISPOSE_JOBS } from './largeGameRuntime';
import { LOD_SELECTION, RESIDENT_LOD, STREAMED_LOD } from './lodRuntime';
import type { AssetDescriptorEntry } from './scopedAssetBroker';
import { safeJsonForInlineScript } from '../universal/sandboxBootstrap';

export function hasWasmAsset(entries?:readonly Pick<AssetDescriptorEntry,'path'|'mimeType'>[]):boolean {
  return entries?.some(entry=>entry.mimeType==='application/wasm' && /\.wasm$/i.test(entry.path)) ?? false;
}

const wasmMethods=new Set(['compileWasm','instantiateWasm','runWasm','createPhysicsWorker','createPhysicsPool']);
const discoveryMethods=new Set(['list','listManifest','resolvePath','has','getMetadata','getMediaType','getStats','supportsTextureQuality','createLod','dispose']);

export interface GuestAssetRuntimeOptions {
  /** JavaScript variable expression holding the sandbox token inside the guest script. */
  readonly tokenExpr: string;
  readonly basis?: boolean;
  readonly methods?: readonly string[];
  /** Lightweight metadata manifest only (never contains full binary blobs). */
  readonly manifest?: readonly AssetDescriptorEntry[];
}

/**
 * Generates sandboxed guest script providing `window.StudyVerseAssets` across all
 * four game categories without embedding large binary blobs into `srcdoc`.
 */
export function buildGuestAssetRuntimeScript(options: GuestAssetRuntimeOptions): string {
  const uses=(method:string)=>!options.methods || options.methods.includes(method);
  const lod=uses('createLod');
  if (!options.manifest?.length) return discoveryRuntime(lod);
  const withWasm = hasWasmAsset(options.manifest) && (!options.methods ||
    options.methods.some(method=>wasmMethods.has(method)));
  const entries = (options.manifest ?? []).map((entry) => ({
    path: entry.path,
    mimeType: entry.mimeType,
    byteLength: entry.byteLength,
    ...(entry.digest ? { digest: entry.digest } : {}),
    ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
    ...assetLayout(entry),
  }));
  const models = entries.filter(isGlbAsset);
  const variantModels = uses('loadModel') && models.some(entry => entry.modelGpu?.images.length !== 0);
  const dds = uses('loadTexture') && entries.some(entry => /\.dds$/i.test(entry.path));
  const raster = uses('loadTexture') && entries.some(entry => RASTER_TYPES.some(type => type === (entry.mimeType || entry.mediaType)));
  const basis = options.basis===true && entries.some(e=>/\.ktx2$/i.test(e.path));
  const textures = dds || raster || basis;
  const stream=dds || uses('readRanges') || uses('streamBytes') || entries.some(e=>e.byteLength>1024*1024);
  const streamedLod=uses('createStreamedLod'), progressive=uses('loadProgressive');
  const bitmaps=raster || variantModels;
  const native=uses('loadModel') || uses('loadSound');
  const registry=native || textures || lod;
  const turns=stream || progressive;
  const policy=textures || variantModels || streamedLod || progressive || uses('setTextureQuality') || uses('getTextureLimit');
  const manifestJson = safeJsonForInlineScript(entries);
  const metadata=String.raw`
  const __assetManifest = new Map();
  for (const __entry of ${manifestJson}) {
    if (!__entry || typeof __entry.path!=='string') continue;
    ${models.length ? `if (__entry.modelGpu) {
      for (const image of __entry.modelGpu.images) Object.freeze(image);
      Object.freeze(__entry.modelGpu.images);
      Object.freeze(__entry.modelGpu);
    }` : ''}
    if (__entry.dds) Object.freeze(__entry.dds);
    if (__entry.ktx2) Object.freeze(__entry.ktx2);
    __assetManifest.set(__entry.path, __entry);
  }
  function __normAssetPath(p) {
    if (typeof p !== 'string') throw Error('Asset path must be a string.');
    const path=p.normalize('NFC');
    if(!path||path.length>240||/[\\:%?#\u0000-\u001f\u007f]/u.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'||part!==part.trim()))throw Error('Invalid asset path.');
    return path;
  }
`;
  const discovery=String.raw`
    list: () => Array.from(__assetManifest.keys()),
    listManifest: () => Array.from(__assetManifest.values()).map(m => Object.assign({}, m)),
    resolvePath: (basePath, relativeUri) => {
      const base = __normAssetPath(basePath);
      if (typeof relativeUri !== 'string') throw Error('Relative asset reference must be a string.');
      const trimmed = relativeUri.trim();
      if (!trimmed) throw Error('Asset contains an empty referenced URI.');
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
        throw Error('External or scheme URI is not allowed inside local assets.');
      }
      if (trimmed.startsWith('/')) {
        throw Error('Root-relative asset reference is not allowed; use a relative path.');
      }
      const parts = base.split('/');
      parts.pop();
      for (const part of trimmed.replace(/\\/g, '/').split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') {
          if (parts.length === 0) throw Error('Asset reference escapes the project root.');
          parts.pop();
          continue;
        }
        parts.push(part);
      }
      return __normAssetPath(parts.join('/'));
    },
    has: path => {
      try {
        const clean = __normAssetPath(path);
        return __assetManifest.has(clean);
      } catch { return false; }
    },
    getMetadata: path => {
      const clean = __normAssetPath(path);
      const m = __assetManifest.get(clean);
      return m ? Object.assign({}, m) : null;
    },
    getMediaType: path => {
      const clean = __normAssetPath(path);
      const m = __assetManifest.get(clean);
      if (m) return m.mediaType || m.mimeType;
      throw Error('Unknown local asset.');
    },
`;
  if (!basis && !withWasm && options.methods?.every(method=>discoveryMethods.has(method))) {
    return discoveryRuntime(lod,metadata,discovery);
  }

  return String.raw`
  const __maxConcurrentGuestRequests = 4;
  const __chunkBytes=1024*1024;
  ${ASSET_HINTS}
  ${stream || bitmaps || progressive || basis ? ASSET_LANES : ''}
  ${turns ? ASSET_TURNS : ''}
  ${stream ? 'const __queueLargeRead=__assetLane();' + LARGE_GAME_RUNTIME : ''}
  ${bitmaps ? BITMAP_LANES : ''}
  ${progressive ? PROGRESSIVE_ASSET_RUNTIME : ''}
  ${lod || streamedLod ? LOD_SELECTION : ''}
  ${lod ? RESIDENT_LOD : ''}
  ${streamedLod ? STREAMED_LOD : ''}
  ${policy ? TEXTURE_POLICY : ''}
  ${DISPOSE_JOBS}
  ${textures || variantModels ? TEXTURE_REGISTRY : ''}
  ${raster || variantModels ? IMAGE_RUNTIME : ''}
  ${raster ? RASTER_RUNTIME : ''}
  ${basis ? `const __queueBasis=__assetLane(32), __ktxLayout=${ktxLayout.toString()};`+KTX_RUNTIME : ''}
  ${textures ? TEXTURE_RUNTIME : ''}
  ${dds ? DDS_RUNTIME : ''}
  ${variantModels ? buildModelRuntime(models.some(entry => !entry.modelGpu)) : ''}
  ${withWasm ? PROJECT_WASM_RUNTIME : ''}
  ${SHARED_REQUESTS}
  ${registry ? APP_ASSET_REGISTRY : ''}
  ${native || textures ? NATIVE_SOURCE : ''}
  ${native ? PLAYCANVAS_ASSET_RUNTIME : ''}
  ${metadata}
  const __policy = typeof window !== 'undefined' && window.__STUDYVERSE_POLICY__ && typeof window.__STUDYVERSE_POLICY__ === 'object'
    ? window.__STUDYVERSE_POLICY__
    : null;
  const __maxEncodedCacheBytes = __policy && typeof __policy.encodedCacheBudgetBytes === 'number' && __policy.encodedCacheBudgetBytes > 0
    ? __policy.encodedCacheBudgetBytes
    : 48 * 1024 * 1024;
  const __v2RangeSupported = __policy && typeof __policy.v2RangeSupported === 'boolean'
    ? __policy.v2RangeSupported
    : true;
  const __maxQueuedGuestRequests = 32;
  const __inlineAssetStore = new Map();
  ${IDLE_LIST_SOURCE}
  const __idleBytes=idleList(), __idleUrls=idleList();
  const __cachedAssetUrls = new Map();
  let __cacheBytes=0, __urlBytes=0, __urlCount=0, __pinnedBytes=0;
  const __cachedEncodedEntries = new Map();
  const __pinnedPaths = new Set();
  const __leasesByToken = new Map();
  const __leasesByPath = new Map();
  const __pendingAssetRequests = new Map();
  const __queuedAssetRequests = [];
  const __inflightByKey = new Map();
  const __pendingUrlPromises = new Map();
  let __knownHostRevision = null;
  let __assetDisposed = false;
  let __underPressure = false, __trimmedCacheBytes = 0;
  let __streamedBytes=0, __rangeReads=0;
  let __assetReqSeq = 1;
  let __leaseSeq = 1;
  function __isPathProtected(path) {
    return __pinnedPaths.has(path) || __leasesByPath.has(path);
  }
  // Account for both resident copies, but count a protected path only once.
  function __pathBytes(path) {
    const bytes=__cachedEncodedEntries.get(path), urls=__cachedAssetUrls.get(path);
    return (urls?.byteLength ?? 0)+(bytes && !__urlFor(urls,bytes.revision) ? bytes.byteLength : 0);
  }
  // Only idle entries participate in eviction. URL construction temporarily
  // holds both copies outside the queues, independently of pins and leases.
  function __holdCache(path) {
    const bytes=__cachedEncodedEntries.get(path),url=__cachedAssetUrls.get(path);
    bytes?.queue?.remove(bytes);
    url?.queue?.remove(url);
  }
  function __resumeCache(path) {
    if (__pendingUrlPromises.has(path) || __isPathProtected(path)) return;
    const bytes=__cachedEncodedEntries.get(path),url=__cachedAssetUrls.get(path);
    if (bytes) __idleBytes.touch(bytes);
    if (url) __idleUrls.touch(url);
  }
  function __changeCache(store,path,entry) {
    const old=store.get(path);
    if (!entry && !old) return;
    const protectedPath=__isPathProtected(path);
    const before=protectedPath ? __pathBytes(path) : 0;
    const delta=(entry?.byteLength ?? 0)-(old?.byteLength ?? 0);
    old?.queue?.remove(old);
    if (entry) {
      store.set(path,entry);
      if (!protectedPath && !__pendingUrlPromises.has(path))
        (store===__cachedAssetUrls ? __idleUrls : __idleBytes).touch(entry);
    } else store.delete(path);
    __cacheBytes+=delta;
    if (store===__cachedAssetUrls) {
      __urlBytes+=delta;
      if (old && !entry) __releaseUrls(old);
    }
    if (protectedPath) __pinnedBytes+=__pathBytes(path)-before;
  }
  function __protectPath(path) {
    if (__isPathProtected(path)) return;
    __pinnedBytes+=__pathBytes(path);
    __holdCache(path);
  }
  function __unprotectPath(path) {
    if (!__isPathProtected(path)) {
      __pinnedBytes-=__pathBytes(path);
      __resumeCache(path);
      __evictUnprotectedEncodedCache();
    }
  }
  function __urlFor(entry,revision) {
    return entry && (entry.revision===revision ? entry.url : entry.other?.get(revision));
  }
  function __releaseUrls(entry) {
    __revokeBlobUrl(entry.url);
    if (entry.other) for (const url of entry.other.values()) __revokeBlobUrl(url);
    __urlCount-=1+(entry.other?.size ?? 0);
  }
  function __cacheUrl(path,url,size,revision='') {
    const current=__cachedAssetUrls.get(path);
    const byteLength=(current?.byteLength ?? 0)+size;
    // Normally a launch sees a single revision. Keep older URLs usable
    // until release without allocating a second index for that common case.
    let other;
    if (current) {
      if (byteLength>__maxEncodedCacheBytes) {
        __revokeBlobUrl(url);
        throw Error('Release unused asset URLs before loading another revision.');
      }
      other=current.other ?? new Map();
      other.set(current.revision,current.url);
    }
    __changeCache(__cachedAssetUrls,path,{path,url,revision,other,byteLength});
    __urlCount++;
    // A pending URL is budgeted once its last creator releases the bytes.
    if (!__pendingUrlPromises.has(path)) __evictUnprotectedEncodedCache(null,path);
    return url;
  }
  function __computeAssetMetricSnapshot() {
    return {
      encodedCachedBytes: __cacheBytes,
      trimmedCacheBytes: __trimmedCacheBytes,
      streamedBytes: __streamedBytes, rangeReads: __rangeReads,
      pinnedBytes: __pinnedBytes,
      cachedResourceCount: __cachedEncodedEntries.size + __urlCount,
      ${policy ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes,' : ''}
      activeRequests: __pendingAssetRequests.size,
      queuedRequests: __queuedAssetRequests.length,
      v2RangeSupported: __v2RangeSupported,
    };
  }
  // The SDK and asset transport share a sandbox. Standalone asset users
  // and Live Test keep diagnostics until the player supplies a preference.
  let __assetReports = true, __lastAssetSummary = -Infinity;
  function __setAssetReports(enabled) {
    __assetReports = enabled;
    ${policy ? 'if (!enabled) __cancelTextureReport();' : ''}
  }
  function __emitAssetDiagnostic(code, stage, severity, safeNote) {
    if (typeof window === 'undefined' || typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__ !== 'function') return;
    if (severity === 'info') {
      if (!__assetReports) return;
      const now = Date.now();
      if (now - __lastAssetSummary < 1000) return;
      __lastAssetSummary = now;
    }
    try {
      window.__STUDYVERSE_REPORT_DIAGNOSTIC__({
        code,
        stage,
        severity,
        ...(safeNote ? { safeNote } : {}),
        metrics: __computeAssetMetricSnapshot(),
      });
    } catch {}
  }
  function __revokeBlobUrl(url) {
    if (typeof url === 'string' && url.startsWith('blob:') && typeof URL === 'function' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(url); } catch {}
    }
  }
  // Reclaim only private byte copies under soft pressure. Object URLs
  // may still be in use by image/audio consumers outside the broker.
  function __trimCache(goal,keepPath,soft) {
    // The soft pass exhausts eligible private copies before the hard
    // budget can require a URL revocation. Skip only the just-added key.
    const queue=soft ? __idleBytes : __idleUrls;
    const store=soft ? __cachedEncodedEntries : __cachedAssetUrls;
    while (__cacheBytes>goal) {
      let entry=queue.first;
      if (entry && entry.path===keepPath) entry=entry.next;
      if (!entry) break;
      __changeCache(store,entry.path);
      if (soft) __trimmedCacheBytes+=entry.byteLength;
    }
  }
  function __setMemoryPressure(active) {
    if (__assetDisposed) return;
    __underPressure=active===true;
    if (__underPressure) {
      __evictUnprotectedEncodedCache();
      ${turns ? '__syncAssetTurns();' : ''}
    }
  }
  function __onAssetVisibility() {
    if (__assetDisposed) return;
    ${turns ? '__syncAssetTurns();' : ''}
    if (document.hidden) {
      const before=__cacheBytes;
      __trimCache(0,null,true);
      if (__cacheBytes<before) __emitAssetDiagnostic('unknown_error','decode','info');
    }
  }
  if (typeof document!=='undefined' && document.addEventListener)
    document.addEventListener('visibilitychange',__onAssetVisibility);
  function __evictUnprotectedEncodedCache(keepPath,keepUrl=keepPath) {
    if (__underPressure || __cacheBytes>=__maxEncodedCacheBytes*0.9)
      __trimCache(__maxEncodedCacheBytes*(__underPressure ? 0.5 : 0.75),keepPath,true);
    if (__cacheBytes>__maxEncodedCacheBytes) __trimCache(__maxEncodedCacheBytes,keepUrl,false);
  }
  function __classifyBrokerErrorCode(brokerCode) {
    if (brokerCode === 'integrity_failed' || brokerCode === 'revision_mismatch') return 'asset_integrity';
    if (brokerCode === 'not_found') return 'asset_missing';
    if (brokerCode === 'too_large' || brokerCode === 'backpressure') return 'asset_too_large';
    if (brokerCode === 'range_unsupported') return 'capability_unsupported';
    return 'unknown_error';
  }
  // One listener for the entire burst, including queued replacements. Inline
  // and cached reads never need a message handler.
  let __brokerListening=false;
  function __stopBrokerListener() {
    if (!__brokerListening) return;
    window.removeEventListener('message',__onAssetBrokerMessage);
    __brokerListening=false;
  }
  function __pumpGuestAssetQueue() {
    if (__assetDisposed) return;
    while (__pendingAssetRequests.size < __maxConcurrentGuestRequests && __queuedAssetRequests.length > 0) {
      const first = __queuedAssetRequests.findIndex(job=>!job.background);
      const [tx] = __queuedAssetRequests.splice(Math.max(0,first),1);
      if (!tx || tx.settled || tx.callers.length === 0) continue;
      __dispatchTx(tx);
    }
    if (!__pendingAssetRequests.size) __stopBrokerListener();
  }
  function __settleTxFailure(tx, err, brokerCode) {
    if (tx.settled) return;
    tx.settled = true;
    __pendingAssetRequests.delete(tx.requestId);
    const qIdx = __queuedAssetRequests.indexOf(tx);
    if (qIdx >= 0) __queuedAssetRequests.splice(qIdx, 1);
    if (tx.coalesceKey && __inflightByKey.get(tx.coalesceKey) === tx) {
      __inflightByKey.delete(tx.coalesceKey);
    }
    if (tx.timer) clearTimeout(tx.timer);
    const pendingCallers = tx.callers.splice(0, tx.callers.length);
    for (const c of pendingCallers) {
      if (c.abortCleanup) c.abortCleanup();
      c.reject(err);
    }
    if (brokerCode) {
      __emitAssetDiagnostic(__classifyBrokerErrorCode(brokerCode), tx.kind === 'range' ? 'stream' : 'decode', 'error');
    }
    __pumpGuestAssetQueue();
  }
  function __settleTxSuccess(tx, value) {
    if (tx.settled) return;
    tx.settled = true;
    __pendingAssetRequests.delete(tx.requestId);
    if (tx.coalesceKey && __inflightByKey.get(tx.coalesceKey) === tx) {
      __inflightByKey.delete(tx.coalesceKey);
    }
    if (tx.timer) clearTimeout(tx.timer);
    const pendingCallers = tx.callers.splice(0, tx.callers.length);
    // Full reads follow the same cache policy whether delivered in one
    // response or assembled from ranges. A live decoder takes ownership
    // unless a pin or lease requires retaining the original bytes.
    const bytes=value instanceof Uint8Array;
    const cache=bytes && tx.kind!=='range' && value.byteLength<=__maxEncodedCacheBytes/2 &&
      pendingCallers.some(c=>c.cache) && (__isPathProtected(tx.path) || !pendingCallers.some(c=>c.consume));
    if (cache) {
      __changeCache(__cachedEncodedEntries,tx.path,{bytes:value,byteLength:value.byteLength,
        path:tx.path,revision:tx.revision});
      __evictUnprotectedEncodedCache(tx.path);
    }
    // A decoder can extract its levels synchronously, before a public reader
    // can mutate or transfer the full buffer. Only one full consumer owns it.
    let available=!cache;
    for (const c of pendingCallers) {
      if (c.abortCleanup) c.abortCleanup();
      if (bytes && pendingCallers.length>1 && typeof c.consume==='function') {
        try {
          const selected=c.consume(value);
          if (selected) {c.resolve(selected);continue;}
        } catch (error) {c.reject(error);continue;}
      }
      c.resolve(bytes && !available ? Uint8Array.from(value) : value);
      available=false;
    }
    __emitAssetDiagnostic('unknown_error', tx.kind === 'range' ? 'stream' : 'decode', 'info');
    __pumpGuestAssetQueue();
  }
  function __dispatchTx(tx) {
    if (__assetDisposed || tx.settled || tx.callers.length === 0) return;
    if (!__brokerListening) {
      window.addEventListener('message',__onAssetBrokerMessage);
      __brokerListening=true;
    }
    __pendingAssetRequests.set(tx.requestId, tx);
    tx.dispatched = true;
    tx.timer = setTimeout(() => {
      try {
        window.parent.postMessage({ version: tx.protocolVersion, token: ${options.tokenExpr}, type: 'STUDYVERSE_ASSET_CANCEL', requestId: tx.requestId }, '*');
      } catch {}
      __settleTxFailure(tx, Error('Asset request timed out. Retry loading the local asset.'), 'timeout');
    }, 30000);
    try {
      if (tx.kind === 'range') {
        window.parent.postMessage({
          version: 2,
          token: ${options.tokenExpr},
          type: 'STUDYVERSE_ASSET_RANGE_REQUEST',
          requestId: tx.requestId,
          path: tx.path,
          offset: tx.offset,
          length: tx.length,
          ...(tx.expectedRevision ? { expectedRevision: tx.expectedRevision } : {}),
        }, '*');
      } else {
        window.parent.postMessage({
          version: 1,
          token: ${options.tokenExpr},
          type: 'STUDYVERSE_ASSET_REQUEST',
          requestId: tx.requestId,
          path: tx.path,
          mode: tx.mode,
        }, '*');
      }
    } catch {
      __settleTxFailure(tx, Error('Unable to request local asset.'));
    }
  }
  function __onAssetBrokerMessage(event) {
    if (__assetDisposed || event.source !== window.parent) return;
    const d = event.data;
    if (!d || typeof d !== 'object' || (d.version !== 1 && d.version !== 2) || d.token !== ${options.tokenExpr}) return;
    if (d.type !== 'STUDYVERSE_ASSET_RESPONSE' && d.type !== 'STUDYVERSE_ASSET_RANGE_RESPONSE' && d.type !== 'STUDYVERSE_ASSET_ERROR') return;
    const tx = __pendingAssetRequests.get(d.requestId);
    if (!tx || d.version !== tx.protocolVersion) return;
    if (d.type === 'STUDYVERSE_ASSET_ERROR') {
      __settleTxFailure(tx, Error(typeof d.error === 'string' ? d.error : 'Host failed to read asset.'), typeof d.code === 'string' ? d.code : 'unknown');
      return;
    }
    if (d.type === 'STUDYVERSE_ASSET_RANGE_RESPONSE') {
      if (d.version !== 2 || tx.kind !== 'range' || d.path !== tx.path || d.offset !== tx.offset || d.length !== tx.length) {
        __settleTxFailure(tx, Error('Asset range response does not match the request.'), 'read_failed');
        return;
      }
      const meta = __assetManifest.get(tx.path);
      if (meta && d.totalByteLength !== meta.byteLength) {
        __settleTxFailure(tx, Error('Asset range response size mismatches manifest.'), 'revision_mismatch');
        return;
      }
      if (tx.expectedRevision && d.revision !== tx.expectedRevision) {
        __settleTxFailure(tx, Error('Project revision changed while streaming asset ranges.'), 'revision_mismatch');
        return;
      }
      if (typeof d.revision === 'string' && d.revision) {
        if (__knownHostRevision && __knownHostRevision !== d.revision) {
          __settleTxFailure(tx, Error('Project revision changed while streaming asset ranges.'), 'revision_mismatch');
          return;
        }
        __knownHostRevision = d.revision;
      }
      if (d.buffer instanceof ArrayBuffer && d.buffer.byteLength === d.length) {
        __streamedBytes+=d.length;__rangeReads++;
        __settleTxSuccess(tx, new Uint8Array(d.buffer));
      } else {
        __settleTxFailure(tx, Error('Invalid asset range transfer payload from host.'), 'read_failed');
      }
      return;
    }
    if (d.version !== 1 || tx.kind !== 'full' || d.path !== tx.path || d.mode !== tx.mode || d.byteLength !== __assetManifest.get(tx.path)?.byteLength) {
      __settleTxFailure(tx, Error('Asset response does not match the request manifest.'), 'read_failed');
      return;
    }
    if (d.mode === 'text' && typeof d.text === 'string') {
      __settleTxSuccess(tx, d.text);
    } else if (d.mode === 'bytes' && d.buffer instanceof ArrayBuffer && d.buffer.byteLength === d.byteLength) {
      __settleTxSuccess(tx,new Uint8Array(d.buffer));
    } else {
      __settleTxFailure(tx, Error('Invalid asset transfer payload from host.'), 'read_failed');
    }
  }

  function __attachCallerToTx(tx, opts, consume=false, stop) {
    const signal = opts && opts.signal;
    if (signal && signal.aborted) {
      return Promise.reject(Error('Asset request aborted.'));
    }
    return new Promise((resolve, reject) => {
      const caller = { resolve, reject, abortCleanup: null, consume, cache:opts?.cache!==false };
      function cancel(error) {
        const idx = tx.callers.indexOf(caller);
        if (idx < 0) return;
        tx.callers.splice(idx, 1);
        tx.progress?.delete(caller.progress);
        if (caller.abortCleanup) caller.abortCleanup();
        reject(error);
        if (tx.callers.length === 0 && !tx.settled) {
          tx.settled = true;
          if (tx.coalesceKey && __inflightByKey.get(tx.coalesceKey) === tx) {
            __inflightByKey.delete(tx.coalesceKey);
          }
          if (tx.controller) {tx.controller.abort();return;}
          if (tx.timer) clearTimeout(tx.timer);
          if (tx.dispatched) {
            __pendingAssetRequests.delete(tx.requestId);
            try {
              window.parent.postMessage({ version: tx.protocolVersion, token: ${options.tokenExpr}, type: 'STUDYVERSE_ASSET_CANCEL', requestId: tx.requestId }, '*');
            } catch {}
            __pumpGuestAssetQueue();
          } else {
            const qIdx = __queuedAssetRequests.indexOf(tx);
            if (qIdx >= 0) __queuedAssetRequests.splice(qIdx, 1);
          }
        }
      }
      if (signal && typeof signal.addEventListener === 'function') {
        const onAbort=()=>cancel(Error('Asset request aborted.'));
        signal.addEventListener('abort', onAbort, { once: true });
        caller.abortCleanup = () => signal.removeEventListener('abort', onAbort);
      }
      // A foreground reader promotes an already queued prefetch.
      const background=__isBackground(opts);
      if (!tx.callers.length || !background) tx.background=background;
      const work=background && __loadContexts.get(signal);
      if (work) work.tx=tx;
      tx.callers.push(caller);
      if (signal?.aborted) return cancel(Error('Asset request aborted.'));
      if (tx.controller) {
        if (stop) caller.stop=stop;
        if (typeof opts?.onProgress==='function') {
          caller.progress=(offset,size)=>{
            try {opts.onProgress(offset,size);} catch (error) {cancel(error);}
          };
          (tx.progress ??= new Set()).add(caller.progress);
        }
        return;
      }
      if (!tx.dispatched && !tx.enqueued) {
        if (__pendingAssetRequests.size < __maxConcurrentGuestRequests) {
          __dispatchTx(tx);
        } else {
          if (!tx.background && __queuedAssetRequests.length>=__maxQueuedGuestRequests) {
            // Never interrupt a transfer or evict a promoted, shared read.
            for (let i=__queuedAssetRequests.length-1;i>=0;i--) {
              const queued=__queuedAssetRequests[i];
              if (!queued.background) continue;
              __settleTxFailure(queued,Error('Background load displaced by a required asset.'));
              break;
            }
          }
          if (__queuedAssetRequests.length>=__maxQueuedGuestRequests)
            return __settleTxFailure(tx, Error('Too many queued asset requests. Load assets in smaller batches.'), 'backpressure');
          tx.enqueued = true;
          __queuedAssetRequests.push(tx);
        }
      }
    });
  }

  // The broker and PlayCanvas registry must agree on the default revision.
  function __assetRevision(opts) {
    return typeof opts?.revision==='string' ? opts.revision : '';
  }
  function __fullReadKey(path,mode,revision) {
    return 'full:' + mode + ':' + revision.length + ':' + revision + path;
  }
  function __requestFromHost(rawPath, mode, opts, consume=false, stop) {
    if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
    const path = __normAssetPath(rawPath);
    const signal = opts && opts.signal;
    if (signal && signal.aborted) return Promise.reject(Error('Asset request aborted.'));
    if (mode === 'bytes' && __inlineAssetStore.has(path)) {
      try {return Promise.resolve(Uint8Array.from(__inlineAssetStore.get(path).bytes));}
      catch (error) {return Promise.reject(error);}
    }
    const revision=__assetRevision(opts);
    const hit=mode==='bytes' && (consume || opts?.cache!==false) && __cachedEncodedEntries.get(path);
    if (hit && hit.revision===revision) {
      // Public byte reads always return isolated arrays. Only an internal
      // decoder may take the cache's own buffer, which audio can detach.
      if (consume && !__isPathProtected(path)) {
        __changeCache(__cachedEncodedEntries,path);
        return Promise.resolve(hit.bytes);
      }
      hit.queue?.touch(hit);
      return Promise.resolve(Uint8Array.from(hit.bytes));
    }
    if (!__assetManifest.has(path)) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    const coalesceKey=__fullReadKey(path,mode,revision);
    const pending=__inflightByKey.get(coalesceKey);
    if (pending) return __attachCallerToTx(pending,opts,consume,stop);
    ${stream ? `
    const size = __assetManifest.get(path)?.byteLength;
    // Older stores may have full-object verification only. Keep the existing
    // full-read path below the broker ceiling unless streaming was requested.
    if (mode === 'bytes' && (size > 64 * __chunkBytes ||
        (opts?.progressive === true && __v2RangeSupported && size > __chunkBytes))) {
      return __readLargeAsset(path,size,revision,coalesceKey,opts,consume,stop);
    }
    ` : ''}
    const tx = {
      kind: 'full',
      revision,
      protocolVersion: 1,
      requestId: 'ar_' + (__assetReqSeq++),
      path,
      mode,
      coalesceKey,
      callers: [],
      dispatched: false,
      enqueued: false,
      settled: false,
      timer: null,
    };
    __inflightByKey.set(coalesceKey,tx);
    return __attachCallerToTx(tx, opts, consume);
  }

  async function __readAssetBuffer(path,opts,consume=false) {
    const bytes=await __requestFromHost(path,'bytes',opts,consume);
    return bytes.byteOffset===0 && bytes.byteLength===bytes.buffer.byteLength
      ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  }

  function __requestRangeFromHost(rawPath, offset, length, opts, pace) {
    if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
    const path = __normAssetPath(rawPath);
    const signal = opts && opts.signal;
    if (signal && signal.aborted) return Promise.reject(Error('Asset request aborted.'));
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length <= 0 || length > 1024 * 1024) {
      return Promise.reject(Error('Invalid asset byte range request.'));
    }
    const meta = __assetManifest.get(path);
    if (meta && offset > meta.byteLength - length) {
      return Promise.reject(Error('Asset byte range is out of bounds.'));
    }
    const inline=__inlineAssetStore.get(path);
    const revision=__assetRevision(opts);
    const cached=!inline && opts?.cache!==false && __cachedEncodedEntries.get(path);
    if (inline || (cached && cached.revision===revision)) {
      // Only requested ranges need a private copy. A local hit consumes
      // neither broker bandwidth nor speculative read-ahead credit.
      if (pace==='ahead') return null;
      const source=inline || cached;
      try {
        const bytes=source.bytes;
        if (offset>bytes.byteLength-length) throw Error('Asset byte range is out of bounds.');
        source.queue?.touch(source);
        return Promise.resolve(bytes.slice(offset,offset+length));
      } catch (error) {return Promise.reject(error);}
    }
    if (!meta) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    if (!__v2RangeSupported) {
      return Promise.reject(Error('Verified byte ranges are unavailable for this asset source.'));
    }
    ${stream ? `if (pace && !__takeStreamCredit(length)) {
      if (pace==='ahead') return null;
      return __paceStream(length,signal).then(()=>__requestRangeFromHost(path,offset,length,opts));
    }` : ''}
    const expectedRevision = revision || __knownHostRevision || undefined;
    const coalesceKey = 'range:' + path + ':' + offset + ':' + length + ':' + (expectedRevision || '');
    let tx = __inflightByKey.get(coalesceKey);
    if (!tx) {
      tx = {
        kind: 'range',
        protocolVersion: 2,
        requestId: 'arr_' + (__assetReqSeq++),
        path,
        offset,
        length,
        expectedRevision,
        coalesceKey,
        callers: [],
        dispatched: false,
        enqueued: false,
        settled: false,
        timer: null,
      };
      __inflightByKey.set(coalesceKey, tx);
    }
    return __attachCallerToTx(tx, opts);
  }

  // Keep just one representation of each inline asset. Replacing the getter
  // drops its encoded string, including for DDS and object URL consumers.
  function __inlineSource(encoded) {
    return {get bytes(){
      const bytes=Uint8Array.fromBase64(encoded,{lastChunkHandling:'strict'});
      Object.defineProperty(this,'bytes',{value:bytes});
      return bytes;
    }};
  }
  function __installInlineAssets(rawAssets) {
    if (__assetDisposed || !Array.isArray(rawAssets)) return;
    for (const item of rawAssets) {
      if (!item || typeof item.path !== 'string' || typeof item.mediaType !== 'string' || typeof item.dataBase64 !== 'string') {
        throw Error('Invalid inline asset delivery.');
      }
      const path = __normAssetPath(item.path);
      const encoded=item.dataBase64;
      if (encoded.length%4) throw SyntaxError('Invalid inline Base64 length.');
      __inlineAssetStore.set(path,__inlineSource(encoded));
      if (!__assetManifest.has(path)) {
        const byteLength=encoded.length/4*3-(encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
        __assetManifest.set(path,{path,mimeType:item.mediaType,mediaType:item.mediaType,byteLength});
      }
    }
  }

  function __releaseLeaseInternal(leaseOrPath) {
    if (!leaseOrPath) return false;
    if (typeof leaseOrPath === 'object' && typeof leaseOrPath.token === 'string') {
      return __releaseLeaseInternal(leaseOrPath.token);
    }
    const tokenOrPath = String(leaseOrPath);
    if (__leasesByToken.has(tokenOrPath)) {
      const path = __leasesByToken.get(tokenOrPath);
      __leasesByToken.delete(tokenOrPath);
      const set = __leasesByPath.get(path);
      if (set) {
        set.delete(tokenOrPath);
        if (set.size === 0) __leasesByPath.delete(path);
      }
      __unprotectPath(path);
      return true;
    }
    // A released token must never fall through to a different path lease.
    if (/^lease_[0-9]+$/.test(tokenOrPath)) return false;
    try {
      const clean = __normAssetPath(tokenOrPath);
      const set = __leasesByPath.get(clean);
      if (!set || set.size === 0) return false;
      return __releaseLeaseInternal(set.values().next().value);
    } catch {
      return false;
    }
  }

  function __disposeUniversalAssets() {
    if (__assetDisposed) return;
    __assetDisposed = true;
    ${registry ? CLOSE_APPS : ''}
    if (typeof document!=='undefined' && document.removeEventListener)
      document.removeEventListener('visibilitychange',__onAssetVisibility);
    for (const tx of __inflightByKey.values()) {
      if (!tx.controller) continue;
      tx.controller.abort();
      __settleTxFailure(tx,Error('Asset runtime disposed.'));
    }
    __stopLargeGameWork();
    __stopBrokerListener();
    for (const [requestId, tx] of __pendingAssetRequests) {
      try{window.parent.postMessage({version:tx.protocolVersion,token:${options.tokenExpr},type:'STUDYVERSE_ASSET_CANCEL',requestId},'*');}catch{}
      if (tx.timer) clearTimeout(tx.timer);
      for (const c of tx.callers) {
        if (c.abortCleanup) c.abortCleanup();
        c.reject(Error('Asset runtime disposed.'));
      }
    }
    for (const tx of __queuedAssetRequests) {
      for (const c of tx.callers) {
        if (c.abortCleanup) c.abortCleanup();
        c.reject(Error('Asset runtime disposed.'));
      }
    }
    __pendingAssetRequests.clear();
    __queuedAssetRequests.length = 0;
    __inflightByKey.clear();
    __pendingUrlPromises.clear();
    for (const entry of __cachedAssetUrls.values()) __releaseUrls(entry);
    __cachedAssetUrls.clear();
    __cacheBytes=__urlBytes=__urlCount=__pinnedBytes=0;
    __cachedEncodedEntries.clear();
    __idleBytes.clear();
    __idleUrls.clear();
    ${withWasm ? '__stopProjectWasm();' : ''}
    __pinnedPaths.clear();
    __leasesByToken.clear();
    __leasesByPath.clear();
    __inlineAssetStore.clear();
  }

  const __studyVerseAssetsApi = Object.freeze({
    ${discovery}
    ${uses('loadModel') ? `loadModel: (app, path, opts) => __loadEngineAsset(app, path, 'container', opts),` : ''}
    ${uses('loadSound') ? `loadSound: (app, path, opts) => __loadEngineAsset(app, path, 'audio', opts),` : ''}
    ${stream ? 'streamBytes: (path,opts)=>__streamAsset(path,opts), readRanges: __readRanges,' : ''}
    ${progressive ? 'loadProgressive: __loadProgressive,' : ''}
    ${lod ? 'createLod: __createLod,' : ''}
    ${streamedLod ? 'createStreamedLod: __createStreamedLod,' : ''}
    ${uses('loadTexture') ? `loadTexture: ${textures ? '__loadTexture' : "async () => { throw Error('Choose a declared texture.'); }"},` : ''}
    ${policy ? 'setTextureQuality: __setTextureQuality, getTextureLimit: () => __textureLimit(),' : ''}
    supportsTextureQuality: ${textures || variantModels},
    ${withWasm ? `
    runWasm: __runWasm,
    createPhysicsWorker: __createPhysicsWorker,
    createPhysicsPool: __createPhysicsPool,
    compileWasm: __compileProjectWasm,
    instantiateWasm: async (path, imports = {}) => {
      const module = await __compileProjectWasm(path);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      const instance = await WebAssembly.instantiate(module, imports);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      return {module, instance};
    },
    ` : ''}
    readBytes: (path, opts) => __requestFromHost(path, 'bytes', opts),
    readArrayBuffer: (path,opts) => __readAssetBuffer(path,opts),
    readRange: (path, offset, length, opts) => __requestRangeFromHost(path, offset, length, opts),
    readText: (path, opts) => {
      if (__assetDisposed || opts?.signal?.aborted) return Promise.reject(Error('Asset request aborted.'));
      const clean = __normAssetPath(path);
      if (__inlineAssetStore.has(clean)) {
        try {return Promise.resolve(new TextDecoder('utf-8').decode(__inlineAssetStore.get(clean).bytes));}
        catch (error) {return Promise.reject(error);}
      }
      return __requestFromHost(clean, 'text', opts);
    },
    readJson: async (path, opts) => JSON.parse(await __studyVerseAssetsApi.readText(path, opts)),
    getObjectUrl: async (path, opts) => {
      const clean=__normAssetPath(path), revision=__assetRevision(opts);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      if (opts?.signal?.aborted) throw Error('Asset request aborted.');
      const hit=__cachedAssetUrls.get(clean);
      const ready=__urlFor(hit,revision);
      if (ready) {hit.queue?.touch(hit);return ready;}
      // Join before asking for bytes. One producer builds the immutable Blob,
      // while callers can independently cancel their wait for its URL.
      let jobs=__pendingUrlPromises.get(clean);
      if (!jobs) {
        jobs=new Map();
        __pendingUrlPromises.set(clean,jobs);
        __holdCache(clean);
      }
      try {
        return await __joinEngineLoad(jobs,revision,opts,async controller=>{
          const cached=__cachedEncodedEntries.get(clean);
          const local=__inlineAssetStore.get(clean) || (cached?.revision===revision && cached);
          const bytes=local ? await local.bytes : await __requestFromHost(clean,'bytes',{
            ...opts,signal:controller.signal,cache:false
          });
          if (__assetDisposed || controller.signal.aborted || __pendingUrlPromises.get(clean)!==jobs)
            throw Error('Asset URL request released.');
          const existing=__urlFor(__cachedAssetUrls.get(clean),revision);
          if (existing) return existing;
          const meta=__assetManifest.get(clean);
          const type=meta?.mimeType || meta?.mediaType || 'application/octet-stream';
          const url=URL.createObjectURL(new Blob([bytes],{type}));
          return __cacheUrl(clean,url,bytes.byteLength,revision);
        });
      } finally {
        if (!jobs.size && __pendingUrlPromises.get(clean)===jobs) {
          __pendingUrlPromises.delete(clean);
          __resumeCache(clean);
          __evictUnprotectedEncodedCache(null,clean);
        }
      }
    },
    acquireLease: path => {
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      const clean = __normAssetPath(path);
      if (!__assetManifest.has(clean)) {
        throw Error('Unknown project asset: ' + clean);
      }
      const token = 'lease_' + (__leaseSeq++);
      __protectPath(clean);
      __leasesByToken.set(token, clean);
      let set = __leasesByPath.get(clean);
      if (!set) {
        set = new Set();
        __leasesByPath.set(clean, set);
      }
      set.add(token);
      return Object.freeze({
        token,
        path: clean,
        release: () => __releaseLeaseInternal(token),
      });
    },
    releaseLease: __releaseLeaseInternal,
    pin: path => {
      const clean = __normAssetPath(path);
      __protectPath(clean);
      __pinnedPaths.add(clean);
      return clean;
    },
    unpin: path => {
      const clean = __normAssetPath(path);
      const removed = __pinnedPaths.delete(clean);
      if (removed) __unprotectPath(clean);
      return removed;
    },
    release: path => {
      const clean = __normAssetPath(path);
      if (__isPathProtected(clean)) {
        return false;
      }
      const jobs=__pendingUrlPromises.get(clean);
      if (jobs) {
        __pendingUrlPromises.delete(clean);
        for (const job of jobs.values()) job.controller.abort();
      }
      ${withWasm ? '__wasmCompiling.delete(clean); __wasmModules.delete(clean);' : ''}
      __changeCache(__cachedEncodedEntries,clean);
      __changeCache(__cachedAssetUrls,clean);
      window.parent.postMessage({ version: 1, token: ${options.tokenExpr}, type: 'STUDYVERSE_ASSET_RELEASE', path: clean }, '*');
      return true;
    },
    setMemoryPressure: __setMemoryPressure,
    getStats: () => {
      return {
        manifestCount: __assetManifest.size,
        ${policy ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes, textureLimit:__textureLimit(),' : ''}
        streamedBytes:__streamedBytes,rangeReads:__rangeReads,
        ${withWasm ? 'physicsWorkers:__physicsWorkers,physicsBatches:__physicsBatches,compiledWasmCount:__wasmModules.size,' : 'compiledWasmCount:0,'}
        inlineCount: __inlineAssetStore.size,
        cachedUrlCount: __urlCount,
        cachedUrlBytes: __urlBytes,
        encodedCachedBytes: __cacheBytes,
        trimmedCacheBytes: __trimmedCacheBytes,
        cachedResourceCount: __cachedEncodedEntries.size + __urlCount,
        pinnedBytes: __pinnedBytes,
        leasedCount: __leasesByToken.size,
        ${basis ? 'activeTranscodes:__queueBasis.active(),queuedTranscodes:__queueBasis.queued(),' : ''}
        pendingRequests: __pendingAssetRequests.size,
        queuedRequests: __queuedAssetRequests.length,
        v2RangeSupported: __v2RangeSupported,
        disposed: __assetDisposed,
      };
    },
    dispose: __disposeUniversalAssets
  });
  if (!Object.prototype.hasOwnProperty.call(window, 'StudyVerseAssets')) {
    Object.defineProperty(window, 'StudyVerseAssets', { configurable: false, writable: false, value: __studyVerseAssetsApi });
  }
`;
}

const CLOSE_APPS='for (const state of __playCanvasApps.values()) state.close();';

// Empty, metadata-only and resident-only projects need no byte broker,
// transfer queues, format decoders or inline asset storage.
function discoveryRuntime(lod:boolean,metadata='',discovery='') {
  return String.raw`
  ${metadata}
  let __assetDisposed=false;
  ${lod ? APP_ASSET_REGISTRY+LOD_SELECTION+RESIDENT_LOD : ''}
  function __installInlineAssets(items){
    ${metadata ? '' : "if (items?.length) throw Error('No game assets were declared.');"}
  }
  function __disposeUniversalAssets(){
    __assetDisposed=true;
    ${lod ? CLOSE_APPS : ''}
  }
  if (!Object.hasOwn(window,'StudyVerseAssets')) {
    Object.defineProperty(window, 'StudyVerseAssets',{value:Object.freeze({
      ${discovery || 'list:()=>[],listManifest:()=>[],has:()=>false,getMetadata:()=>null,'}
      ${lod ? 'createLod: __createLod,' : ''}
      supportsTextureQuality:false,
      getStats:()=>({manifestCount:${metadata ? '__assetManifest.size' : '0'},inlineCount:0,cachedResourceCount:0,
        encodedCachedBytes:0,cachedUrlCount:0,cachedUrlBytes:0,trimmedCacheBytes:0,streamedBytes:0,rangeReads:0,
        compiledWasmCount:0,pinnedBytes:0,leasedCount:0,pendingRequests:0,queuedRequests:0,disposed:__assetDisposed}),
      dispose:__disposeUniversalAssets
    })});
  }
`;
}
