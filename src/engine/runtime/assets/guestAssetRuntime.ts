import { ktxLayout } from './ktxLayout';
import { assetLayout, isDdsAsset, isGlbAsset, isKtx2Asset, isRasterAsset, isSoundAsset, RASTER_TYPES, type AssetFormat } from './assetLayout';
import { cacheRuntime, urlApi, protectionRuntime, protectionApi, RELEASE_URLS } from './assetCacheRuntime';
import { APP_ASSET_REGISTRY, NATIVE_SOURCE, ASSET_PRIORITY, SHARED_REQUESTS, PLAYCANVAS_ASSET_RUNTIME } from './playCanvasAssetRuntime';
import { projectWasmRuntime } from './physicsWorkerRuntime';
import { buildModelRuntime } from './modelRuntime';
import { IMAGE_RUNTIME, KTX_RUNTIME, RASTER_RUNTIME, TEXTURE_LIMITS, TEXTURE_POLICY, TEXTURE_REGISTRY, TEXTURE_RUNTIME, TEXTURE_SIZING } from './textureRuntime';
import { ASSET_HINTS, ASSET_JOBS, ASSET_LANES, assetTurns, BITMAP_BUDGET, BITMAP_LANES, PROGRESSIVE_ASSET_RUNTIME } from './progressiveAssetRuntime';
import { COLLECT_STREAM, ddsRuntime, DISPOSE_JOBS, READ_LARGE_ASSET, READ_RANGES, streamAssetSource, STREAM_CREDIT } from './largeGameRuntime';
import { LOD_SELECTION, RESIDENT_LOD, STREAMED_LOD } from './lodRuntime';
import type { ResolvedModuleGraph } from '../universal/moduleGraphResolver';
import type { AssetDescriptorEntry } from './scopedAssetBroker';
import { safeJsonForInlineScript } from '../universal/sandboxBootstrap';

function isWasmAsset(entry:AssetFormat) {
  return (entry.mimeType || entry.mediaType)==='application/wasm' && /\.wasm$/i.test(entry.path);
}
export function hasWasmAsset(entries?:readonly Pick<AssetDescriptorEntry,'path'|'mimeType'>[]):boolean {
  return entries?.some(isWasmAsset) ?? false;
}

const ownershipMethods=['pin','unpin','acquireLease','releaseLease'];
const metadataMethods=['list','listManifest','has','getMetadata','getMediaType'];
const nonReadingMethods=new Set([
  ...metadataMethods,...ownershipMethods,'release','resolvePath','getStats','dispose',
  'supportsTextureQuality','getTextureLimit','setTextureQuality','setMemoryPressure',
  'createLod','createStreamedLod','loadProgressive',
]);

const wasmMethods=new Set(['createPhysicsWorker','createPhysicsPool','runWasm','compileWasm','instantiateWasm']);

// Typed consumers have a provable byte subset. Dynamic references and raw
// readers can use any file.
function byteSelector(methods:readonly string[]|undefined,basis:boolean,typedOnly=false) {
  let model=false,sound=false,texture=false,wasm=false;
  if (!methods) return ()=>true;
  for (const method of methods) {
    if (method==='loadModel') model=true;
    else if (method==='loadSound') sound=true;
    else if (method==='loadTexture') texture=true;
    else if (wasmMethods.has(method)) wasm=true;
    else if (!typedOnly && !nonReadingMethods.has(method)) return ()=>true;
  }
  return (entry:AssetFormat)=>
    (model && isGlbAsset(entry)) || (basis && isKtx2Asset(entry)) || (wasm && isWasmAsset(entry)) ||
    (sound && isSoundAsset(entry)) || (texture && (isDdsAsset(entry) || isRasterAsset(entry)));
}

export function needsAssetBytes({manifest,methods,basis}:Omit<GuestAssetRuntimeOptions,'tokenExpr'>) {
  return !!manifest?.some(byteSelector(methods,!!basis));
}

export function selectInlineAssets<T extends AssetFormat>(entries:readonly T[]|undefined,
  graph:{assetMethods?:readonly string[];requiredBundleIds:readonly string[]}) {
  const selected=entries?.filter(byteSelector(graph.assetMethods,graph.requiredBundleIds.includes('basis')));
  return selected?.length ? selected : undefined;
}

// A standalone document holds only the immutable inline sources across runs.
// Keep this factory outside the mount closure so it cannot retain a game.
export const INLINE_SOURCE=String.raw`
  // Keep just one representation of each inline asset. Replacing the getter
  // drops its encoded string, including for DDS and object URL consumers.
  function __inlineSource(encoded) {
    return {get bytes(){
      const bytes=Uint8Array.fromBase64(encoded,{lastChunkHandling:'strict'});
      Object.defineProperty(this,'bytes',{value:bytes});
      return bytes;
    }};
  }
`;

// Only omit the broker when every readable path is delivered inline.
// Session previews can mix embedded assets with a host-backed library.
export function buildProjectAssetRuntime(graph:ResolvedModuleGraph,tokenExpr:string,
  manifest?:readonly AssetDescriptorEntry[],inline?:readonly {path:string}[] | 'standalone') {
  if (!graph.usesAssetApi) return '';
  const methods=graph.assetMethods, basis=graph.requiredBundleIds.includes('basis');
  const replay=inline==='standalone';
  let inlineOnly=replay;
  if (!replay && inline?.length && manifest?.length) {
    const paths=new Set(inline.map(entry=>entry.path));
    const reads=byteSelector(methods,basis);
    inlineOnly=manifest.every(entry=>paths.has(entry.path) || !reads(entry));
  }
  return buildGuestAssetRuntimeScript({tokenExpr,manifest,methods,basis,inlineOnly,replay});
}

export interface GuestAssetRuntimeOptions {
  readonly inlineOnly?:boolean;
  /** The Standard export owns the immutable sources and swaps the API on replay. */
  readonly replay?:boolean;
  /** JavaScript variable expression holding the sandbox token inside the guest script. */
  readonly tokenExpr: string;
  readonly basis?: boolean;
  readonly methods?: readonly string[];
  /** Lightweight metadata manifest only (never contains full binary blobs). */
  readonly manifest?: readonly AssetDescriptorEntry[];
}

// Select guest data independently of the host manifest and the byte broker.
// Opaque access and world streaming request complete descriptors.
function buildAssetIndex(options:GuestAssetRuntimeOptions, uses:(name:string)=>boolean) {
  const {manifest=[],methods}=options;
  const readable=byteSelector(methods,!!options.basis);
  const transport=manifest.some(readable);
  const full=uses('getMetadata') || uses('listManifest');
  const media=uses('getMediaType');
  const progressive=uses('loadProgressive');
  const membership=uses('has') || uses('acquireLease') || uses('createStreamedLod');
  const paths=uses('list') || membership;
  const metadataNeeded=transport || progressive || full || media;
  const basis=!!options.basis && manifest.some(isKtx2Asset);
  const binarySource=byteSelector(methods,basis,true);
  // Preserve declaration order for discovery. Mixed games use a single map
  // with bare keys for files only visible to list, has, leases or LOD.
  const loadModels=uses('loadModel');
  const entries:(AssetDescriptorEntry | {path:string;mediaType:string} | string)[]=[];
  const models:AssetDescriptorEntry[]=[];
  if (metadataNeeded) for (const asset of manifest) {
    const {path}=asset;
    if (!full && !progressive && !readable(asset)) {
      if (media) entries.push({path,mediaType:asset.mediaType || asset.mimeType});
      else if (paths) entries.push(path);
      continue;
    }
    const entry={
      path,mimeType:asset.mimeType,byteLength:asset.byteLength,
      ...(full && asset.digest ? {digest:asset.digest} : {}),
      ...(asset.mediaType ? {mediaType:asset.mediaType} : {}),
      ...(full || binarySource(asset) ? assetLayout(asset) : {}),
    };
    entries.push(entry);
    if (loadModels && isGlbAsset(entry)) models.push(entry);
  }
  const dds = uses('loadTexture') && manifest.some(isDdsAsset);
  const names=!metadataNeeded && paths ? safeJsonForInlineScript(manifest.map(entry=>entry.path)) : '';
  const metadata=metadataNeeded ? String.raw`
  const __assetManifest = new Map();
  for (const __entry of ${safeJsonForInlineScript(entries)}) {
    ${paths && !full && !media && !progressive ? "if (typeof __entry==='string') {__assetManifest.set(__entry,null);continue;}" : ''}
    ${full || models.length ? `if (__entry.modelGpu) {
      for (const image of __entry.modelGpu.images) Object.freeze(image);
      Object.freeze(__entry.modelGpu.images);
      Object.freeze(__entry.modelGpu);
    }` : ''}
    ${full || dds ? 'if (__entry.dds) Object.freeze(__entry.dds);' : ''}
    ${full || basis ? 'if (__entry.ktx2) Object.freeze(__entry.ktx2);' : ''}
    __assetManifest.set(__entry.path, __entry);
  }
` : membership ? `const __assetManifest=new Set(${names});` : '';
  // A list-only consumer can construct its result on demand, without an index.
  const discovery=!metadataNeeded && !paths
    ? 'list:()=>[],listManifest:()=>[],has:()=>false,getMetadata:()=>null,'
    : String.raw`
    ${full || uses('list') ? `list: () => ${membership || metadataNeeded ? 'Array.from(__assetManifest.keys())' : names},` : ''}
    ${full || uses('has') ? `has: path => {
      try {
        const clean = __normAssetPath(path);
        return __assetManifest.has(clean);
      } catch { return false; }
    },` : ''}
    ${full ? `
    listManifest: () => Array.from(__assetManifest.values(),m => Object.assign({}, m)),
    getMetadata: path => {
      const clean = __normAssetPath(path);
      const m = __assetManifest.get(clean);
      return m ? Object.assign({}, m) : null;
    },` : ''}
    ${full || media ? `
    getMediaType: path => {
      const clean = __normAssetPath(path);
      const m = __assetManifest.get(clean);
      if (m) return m.mediaType || m.mimeType;
      throw Error('Unknown local asset.');
    },` : ''}
`;
  return {transport,binarySource,models,basis,dds,metadata,discovery,needsPath:metadataNeeded || membership};
}

/**
 * Generates sandboxed guest script providing `window.StudyVerseAssets` across all
 * four game categories without embedding large binary blobs into `srcdoc`.
 */
export function buildGuestAssetRuntimeScript(options: GuestAssetRuntimeOptions): string {
  // Opaque references still have policy controls without an asset broker.
  const methods=options.methods ?? (options.manifest?.length ? undefined : ['createLod','getTextureLimit','setTextureQuality','setMemoryPressure']);
  const uses=(method:string)=>!methods || methods.includes(method);
  const manifest=options.manifest ?? [];
  const count=manifest.length;
  const {transport,binarySource,models,basis,dds,metadata,discovery,needsPath}=buildAssetIndex(options,uses);
  const broker=transport && !options.inlineOnly;
  const lod=uses('createLod');
  const withPhysics=uses('createPhysicsWorker') || uses('createPhysicsPool');
  const withWasm=(withPhysics || uses('runWasm') || uses('compileWasm') ||
    uses('instantiateWasm')) && hasWasmAsset(manifest);
  const streamedLod=uses('createStreamedLod'), progressive=uses('loadProgressive');
  const jobs=streamedLod || progressive;
  const protectedPaths=ownershipMethods.some(uses);
  const variantModels = models.some(entry => entry.modelGpu?.images.length !== 0);
  const raster = uses('loadTexture') && manifest.some(isRasterAsset);
  const textures = dds || raster || basis;
  const bitmaps=raster || variantModels;
  const native=models.length>0 || (uses('loadSound') && manifest.some(isSoundAsset));
  const registry=native || textures || lod;
  const urls=uses('getObjectUrl');
  const raw=urls || uses('readBytes') || uses('readArrayBuffer');
  const binary=native || textures || raw || withWasm;
  // Text and partial readers never assemble a complete binary source.
  const large=broker && binary && manifest.some(entry=>entry.byteLength>1024*1024 && (raw || binarySource(entry)));
  const stream=transport && (dds || large || uses('streamBytes'));
  const paced=stream || (transport && uses('readRanges'));
  const ranges=paced || uses('readRange');
  // Only public whole-file readers and GLB image variants retain encoded
  // copies. Object URLs and path ownership each have a separate lifetime.
  const byteCache=broker && (variantModels || uses('readBytes') || uses('readArrayBuffer'));
  const cache=byteCache || (transport && urls);
  const turns=(broker && stream) || progressive;
  const watchVisibility=byteCache || progressive;
  const shared=native || textures || urls;
  const priority=shared || (broker && stream);
  const policy=textures || variantModels;
  const limits=policy || uses('setTextureQuality') || uses('getTextureLimit');
  // The compiler includes getMetadata for world streaming, even when
  // all downloads are handled by a custom loader.
  const sizing=policy || (limits && uses('getMetadata'));
  const controls=transport || jobs || limits || uses('setMemoryPressure');
  const lanes=large || bitmaps || basis;
  const work=jobs || policy || paced || (withWasm && withPhysics);
  const normalize=String.raw`
  function __normAssetPath(p) {
    if (typeof p !== 'string') throw Error('Asset path must be a string.');
    const path=p.normalize('NFC');
    if(!path||path.length>240||/[\\:%?#\u0000-\u001f\u007f]/u.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'||part!==part.trim()))throw Error('Invalid asset path.');
    return path;
  }
`;
  const resolvePath=String.raw`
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
`;
  // Share scheduling, policy and lifecycle with the small, broker-free
  // runtime. A callback can use any of these without reading a single byte.
  const common=String.raw`
  ${metadata}
  ${needsPath || protectedPaths || uses('release') || uses('resolvePath') ? normalize : ''}
  ${protectedPaths ? protectionRuntime(cache) : ''}
  let __assetDisposed=false;
  ${registry ? APP_ASSET_REGISTRY : ''}
  ${lod || streamedLod ? LOD_SELECTION : ''}
  ${lod ? RESIDENT_LOD : ''}
  ${controls ? String.raw`
  const __policy = typeof window.__STUDYVERSE_POLICY__==='object' ? window.__STUDYVERSE_POLICY__ : null;
  let __underPressure=false;
  ${work || limits ? ASSET_HINTS : ''}
  ${work ? ASSET_JOBS : ''}
  ${transport || progressive ? 'const __maxConcurrentGuestRequests=4, __chunkBytes=1024*1024;' : ''}
  ${lanes || progressive ? BITMAP_BUDGET : ''}
  ${turns ? assetTurns(progressive) : ''}
  ${sizing ? TEXTURE_SIZING : ''}
  ${sizing || progressive ? `const __rasterTypes=new Set(${JSON.stringify(RASTER_TYPES)});` : ''}
  ${progressive ? PROGRESSIVE_ASSET_RUNTIME : ''}
  ${streamedLod ? STREAMED_LOD+'__refreshStreamedTier();' : ''}
  ${limits ? TEXTURE_LIMITS : ''}
  ${work ? DISPOSE_JOBS : ''}
  function __setMemoryPressure(active) {
    if (__assetDisposed) return;
    __underPressure=active===true;
    ${streamedLod ? '__refreshStreamedTier();' : ''}
    if (__underPressure) {
      ${cache ? '__evictUnprotectedEncodedCache();' : ''}
      ${progressive ? '__syncAssetTurns();' : ''}
    }
  }
  ${watchVisibility ? String.raw`
  function __onAssetVisibility() {
    if (__assetDisposed) return;
    ${progressive ? '__syncAssetTurns();' : ''}
    ${byteCache ? `if (document.hidden) {
      const before=__cacheBytes;
      __trimCache(0,null,true);
      if (__cacheBytes<before) __emitAssetDiagnostic('unknown_error','decode','info');
    }` : ''}
  }
  if (typeof document!=='undefined' && document.addEventListener)
    document.addEventListener('visibilitychange',__onAssetVisibility);
  ` : ''}
  ` : ''}
`;
  const callbacks=`
    ${count && uses('loadModel') ? `loadModel: ${native ?
      "(app,path,opts)=>__loadEngineAsset(app,path,'container',opts)" : "async ()=>{throw Error('Choose a local GLB model.');}"},` : ''}
    ${count && uses('loadSound') ? `loadSound: ${native ?
      "(app,path,opts)=>__loadEngineAsset(app,path,'audio',opts)" : "async ()=>{throw Error('Choose a local audio clip.');}"},` : ''}
    ${count && uses('loadTexture') ? `loadTexture: ${textures ?
      '__loadTexture' : "async ()=>{throw Error('Choose a declared texture.');}"},` : ''}
    ${uses('resolvePath') ? resolvePath : ''}
    ${protectedPaths ? protectionApi(cache,uses('acquireLease')) : ''}
    ${progressive ? 'loadProgressive: __loadProgressive,' : ''}
    ${lod ? 'createLod: __createLod,' : ''}
    ${streamedLod ? 'createStreamedLod: __createStreamedLod,' : ''}
    ${limits ? 'setTextureQuality: __setTextureQuality, getTextureLimit: () => __textureLimit(),' : ''}
    ${controls ? 'setMemoryPressure: __setMemoryPressure,' : ''}
  `;
  const cleanup=`
    ${registry ? CLOSE_APPS : ''}
    ${protectedPaths ? '__disposeProtection();' : ''}
    ${watchVisibility ? `if (typeof document!=='undefined') document.removeEventListener?.('visibilitychange',__onAssetVisibility);` : ''}
    ${work ? '__stopLargeGameWork();' : ''}
  `;
  const publish=options.replay ? '__currentAssets=__studyVerseAssetsApi;' : `
  if (!Object.hasOwn(window,'StudyVerseAssets'))
    Object.defineProperty(window, 'StudyVerseAssets', {value:__studyVerseAssetsApi});`;
  if (!transport) return String.raw`
  ${common.trim()}
  function __installInlineAssets(items){
    ${count ? '' : "if (items?.length) throw Error('No game assets were declared.');"}
  }
  function __disposeUniversalAssets(){
    if (__assetDisposed) return;
    __assetDisposed=true;
    ${cleanup.trim()}
  }
  const __studyVerseAssetsApi=Object.freeze({
      ${discovery}
      ${callbacks.trim()}
      ${uses('release') || protectedPaths ? `release:path=>{
        const clean=__normAssetPath(path);
        return ${protectedPaths ? '!__isPathProtected(clean)' : 'true'};
      },` : ''}
      supportsTextureQuality:false,
      getStats:()=>({${limits ? 'textureLimit:__textureLimit(),' : ''}manifestCount:${count},inlineCount:0,cachedResourceCount:0,
        encodedCachedBytes:0,cachedUrlCount:0,cachedUrlBytes:0,trimmedCacheBytes:0,streamedBytes:0,rangeReads:0,
        compiledWasmCount:0,pinnedBytes:0,leasedCount:${protectedPaths ? '__leasesByToken.size' : '0'},pendingRequests:0,queuedRequests:0,disposed:__assetDisposed}),
      dispose:__disposeUniversalAssets
  });
  ${publish}
`;

  return String.raw`
  ${common}
  ${priority ? ASSET_PRIORITY : ''}
  ${lanes ? ASSET_LANES : ''}
  ${broker && paced ? STREAM_CREDIT : ''}
  ${stream ? streamAssetSource(broker) : ''}
  ${uses('readRanges') ? READ_RANGES : ''}
  ${dds || large ? COLLECT_STREAM : ''}
  ${large ? 'const __queueLargeRead=__assetLane();' + READ_LARGE_ASSET : ''}
  ${bitmaps ? BITMAP_LANES : ''}
  ${policy ? TEXTURE_POLICY + TEXTURE_REGISTRY : ''}
  ${bitmaps ? IMAGE_RUNTIME : ''}
  ${raster ? RASTER_RUNTIME : ''}
  ${basis ? `const __queueBasis=__assetLane(32), __ktxLayout=${ktxLayout.toString()};`+KTX_RUNTIME : ''}
  ${textures ? TEXTURE_RUNTIME : ''}
  ${dds ? ddsRuntime(byteCache,broker) : ''}
  ${variantModels ? buildModelRuntime(models.some(entry => !entry.modelGpu),byteCache) : ''}
  ${withWasm ? projectWasmRuntime(uses('runWasm'),withPhysics,uses('createPhysicsPool')) : ''}
  ${shared ? SHARED_REQUESTS : ''}
  ${native || textures ? NATIVE_SOURCE : ''}
  ${native ? PLAYCANVAS_ASSET_RUNTIME : ''}
  ${cache || withWasm ? `const __maxEncodedCacheBytes = __policy && typeof __policy.encodedCacheBudgetBytes === 'number' && __policy.encodedCacheBudgetBytes > 0
    ? __policy.encodedCacheBudgetBytes
    : 48 * 1024 * 1024;` : ''}
  const __v2RangeSupported = ${broker ? "__policy?.v2RangeSupported !== false" : "true"};
  const __inlineAssetStore = ${options.replay ? '__embeddedSources' : 'new Map()'};
  let __cacheBytes=0, __urlBytes=0, __urlCount=0, __pinnedBytes=0;
  ${cache ? cacheRuntime(byteCache,urls,protectedPaths) : ''}
  ${broker ? `const __maxQueuedGuestRequests = 32;
  const __pendingAssetRequests = new Map();
  const __queuedAssetRequests = [];
  const __inflightByKey = new Map();
  let __knownHostRevision = null;
  let __assetReqSeq = 1;` : ''}
  let __trimmedCacheBytes = 0;
  let __streamedBytes=0, __rangeReads=0;
  function __computeAssetMetricSnapshot() {
    return {
      encodedCachedBytes: __cacheBytes,
      trimmedCacheBytes: __trimmedCacheBytes,
      streamedBytes: __streamedBytes, rangeReads: __rangeReads,
      pinnedBytes: __pinnedBytes,
      cachedResourceCount: ${byteCache ? '__cachedEncodedEntries.size + __urlCount' : '__urlCount'},
      ${policy ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes,' : ''}
      activeRequests: ${broker ? '__pendingAssetRequests.size' : 0},
      queuedRequests: ${broker ? '__queuedAssetRequests.length' : 0},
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
  ${broker ? String.raw`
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
    ${byteCache ? `const cache=bytes && tx.kind!=='range' && value.byteLength<=__maxEncodedCacheBytes/2 &&
      pendingCallers.some(c=>c.cache) && (__isPathProtected(tx.path) || !pendingCallers.some(c=>c.consume))${urls || protectedPaths ? ' && __canCacheBytes(tx.path,value.byteLength)' : ''};
    if (cache) {
      __changeCache(__cachedEncodedEntries,tx.path,{bytes:value,byteLength:value.byteLength,
        path:tx.path,revision:tx.revision});
      __evictUnprotectedEncodedCache(tx.path);
    }` : 'const cache=false;'}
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
      const caller = { resolve, reject, abortCleanup: null, consume${byteCache ? ', cache:opts?.cache!==false' : ''} };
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
      const background=${priority ? '__isBackground(opts)' : "opts?.priority==='background'"};
      if (!tx.callers.length || !background) tx.background=background;
      ${priority ? `const work=background && __loadContexts.get(signal);
      if (work) work.tx=tx;` : ''}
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

  ` : ''}
  // The broker and PlayCanvas registry must agree on the default revision.
  function __assetRevision(opts) {
    return typeof opts?.revision==='string' ? opts.revision : '';
  }
  ${binary || uses('readText') || uses('readJson') ? String.raw`
  ${broker ? `function __fullReadKey(path,mode,revision) {
    return 'full:' + mode + ':' + revision.length + ':' + revision + path;
  }` : ''}
  function __requestFromHost(rawPath, mode, opts, consume=false, stop) {
    if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
    const path = __normAssetPath(rawPath);
    const signal = opts && opts.signal;
    if (signal && signal.aborted) return Promise.reject(Error('Asset request aborted.'));
    if (mode === 'bytes' && __inlineAssetStore.has(path)) {
      try {return Promise.resolve(Uint8Array.from(__inlineAssetStore.get(path).bytes));}
      catch (error) {return Promise.reject(error);}
    }
    ${broker ? String.raw`
    const revision=__assetRevision(opts);
  ${byteCache ? String.raw`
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
  ` : ''}
    if (!__assetManifest.has(path)) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    const coalesceKey=__fullReadKey(path,mode,revision);
    const pending=__inflightByKey.get(coalesceKey);
    if (pending) return __attachCallerToTx(pending,opts,consume,stop);
    ${large ? `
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
    ` : "return Promise.reject(Error('Unknown project asset: ' + path));"}
  }

  ` : ''}
  ${native || textures || uses('readArrayBuffer') ? String.raw`
  async function __readAssetBuffer(path,opts,consume=false) {
    const bytes=await __requestFromHost(path,'bytes',opts,consume);
    return bytes.byteOffset===0 && bytes.byteLength===bytes.buffer.byteLength
      ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  }

  ` : ''}
  ${ranges ? String.raw`
  function __localRangeSource(path,opts) {
    const inline=__inlineAssetStore.get(path);
    ${byteCache ? `if (!inline && opts?.cache!==false) {
      const cached=__cachedEncodedEntries.get(path);
      if (cached && cached.revision===__assetRevision(opts)) return cached;
    }` : ''}
    return inline;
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
    const source=__localRangeSource(path,opts);
    if (source) {
      // Only requested ranges need a private copy. A local hit consumes
      // neither broker bandwidth nor speculative read-ahead credit.
      if (pace==='ahead') return null;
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
    ${broker ? String.raw`
    const revision=__assetRevision(opts);
    if (!__v2RangeSupported) {
      return Promise.reject(Error('Verified byte ranges are unavailable for this asset source.'));
    }
    ${paced ? `if (pace && !__takeStreamCredit(length)) {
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
    ` : "return Promise.reject(Error('Missing inline asset.'));"}
  }

  ` : ''}
  ${options.replay ? '' : INLINE_SOURCE}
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

  function __disposeUniversalAssets() {
    if (__assetDisposed) return;
    __assetDisposed = true;
    ${cleanup}
    ${broker ? String.raw`
    for (const tx of __inflightByKey.values()) {
      if (!tx.controller) continue;
      tx.controller.abort();
      __settleTxFailure(tx,Error('Asset runtime disposed.'));
    }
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
    ` : ''}
    ${cache ? '__disposeCache();' : ''}
    ${withWasm ? '__stopProjectWasm();' : ''}
    ${options.replay ? '' : '__inlineAssetStore.clear();'}
  }

  const __studyVerseAssetsApi = Object.freeze({
    ${discovery}
    ${uses('streamBytes') ? 'streamBytes: (path,opts)=>__streamAsset(path,opts),' : ''}
    ${uses('readRanges') ? 'readRanges: __readRanges,' : ''}
    ${callbacks}
    supportsTextureQuality: ${textures || variantModels},
    ${withWasm && uses('runWasm') ? 'runWasm: __runWasm,' : ''}
    ${withWasm && uses('createPhysicsWorker') ? 'createPhysicsWorker: __createPhysicsWorker,' : ''}
    ${withWasm && uses('createPhysicsPool') ? 'createPhysicsPool: __createPhysicsPool,' : ''}
    ${withWasm && uses('compileWasm') ? 'compileWasm: __compileProjectWasm,' : ''}
    ${withWasm && uses('instantiateWasm') ? `
    instantiateWasm: async (path, imports = {}) => {
      const module = await __compileProjectWasm(path);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      const instance = await WebAssembly.instantiate(module, imports);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      return {module, instance};
    },
    ` : ''}
    ${uses('readBytes') ? `readBytes: (path, opts) => __requestFromHost(path, 'bytes', opts),` : ''}
    ${uses('readArrayBuffer') ? `readArrayBuffer: (path,opts) => __readAssetBuffer(path,opts),` : ''}
    ${uses('readRange') ? `readRange: (path, offset, length, opts) => __requestRangeFromHost(path, offset, length, opts),` : ''}
  ${uses('readText') || uses('readJson') ? String.raw`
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
  ` : ''}
    ${urls ? urlApi(byteCache) : ''}
    release: path => {
      const clean = __normAssetPath(path);
      ${protectedPaths ? 'if (__isPathProtected(clean)) return false;' : ''}
      ${urls ? RELEASE_URLS : ''}
      ${withWasm ? '__wasmCompiling.delete(clean); __wasmModules.delete(clean);' : ''}
      ${byteCache ? '__changeCache(__cachedEncodedEntries,clean);' : ''}
      return true;
    },
    getStats: () => {
      return {
        manifestCount: ${count},
        ${policy ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes,' : ''}
        ${limits ? 'textureLimit:__textureLimit(),' : ''}
        streamedBytes:__streamedBytes,rangeReads:__rangeReads,
        ${withWasm && withPhysics ? 'physicsWorkers:__physicsWorkers,physicsBatches:__physicsBatches,' : ''}
        compiledWasmCount: ${withWasm ? '__wasmModules.size' : '0'},
        inlineCount: __inlineAssetStore.size,
        cachedUrlCount: __urlCount,
        cachedUrlBytes: __urlBytes,
        encodedCachedBytes: __cacheBytes,
        trimmedCacheBytes: __trimmedCacheBytes,
        cachedResourceCount: ${byteCache ? '__cachedEncodedEntries.size + __urlCount' : '__urlCount'},
        pinnedBytes: __pinnedBytes,
        leasedCount: ${protectedPaths ? '__leasesByToken.size' : '0'},
        ${basis ? 'activeTranscodes:__queueBasis.active(),queuedTranscodes:__queueBasis.queued(),' : ''}
        pendingRequests: ${broker ? '__pendingAssetRequests.size' : 0},
        queuedRequests: ${broker ? '__queuedAssetRequests.length' : 0},
        v2RangeSupported: __v2RangeSupported,
        disposed: __assetDisposed,
      };
    },
    dispose: __disposeUniversalAssets
  });
  ${publish}
`;
}

const CLOSE_APPS='for (const state of __playCanvasApps.values()) state.close();';
