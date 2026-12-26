import { PHYSICS_WORKER_RUNTIME } from './physicsWorkerRuntime';
import { TEXTURE_RUNTIME } from './textureRuntime';
import { PROGRESSIVE_ASSET_RUNTIME } from './progressiveAssetRuntime';
import { LARGE_GAME_RUNTIME } from './largeGameRuntime';
import type { AssetDescriptorEntry } from './scopedAssetBroker';
import { safeJsonForInlineScript } from '../universal/sandboxBootstrap';

export function hasWasmAsset(entries?:readonly Pick<AssetDescriptorEntry,'path'|'mimeType'>[]):boolean {
  return entries?.some(entry=>entry.mimeType==='application/wasm' && /\.wasm$/i.test(entry.path)) ?? false;
}

export interface GuestAssetRuntimeOptions {
  /** JavaScript variable expression holding the sandbox token inside the guest script. */
  readonly tokenExpr: string;
  /** Lightweight metadata manifest only (never contains full binary blobs). */
  readonly manifest?: readonly AssetDescriptorEntry[];
  /** Include legacy inline GLB sync decoder helper (used for small Session GLB compat). */
  readonly includeLegacyGlbDecoder?: boolean;
}

const LEGACY_GLB_DECODER_SNIPPET = String.raw`
function readGlbScalar(view,at,type){
  switch(type){
    case 5120:return view.getInt8(at);
    case 5121:return view.getUint8(at);
    case 5122:return view.getInt16(at,true);
    case 5123:return view.getUint16(at,true);
    case 5125:return view.getUint32(at,true);
    case 5126:return view.getFloat32(at,true);
    default:throw Error('Unsupported GLB accessor component.');
  }
}
function normalizeGlbScalar(x,type){
  return type===5120?Math.max(-1,x/127):type===5121?x/255:type===5122?Math.max(-1,x/32767):type===5123?x/65535:x;
}
function decodeGlbModel(raw){
  if(!(raw instanceof Uint8Array)||raw.byteLength<28)throw Error('Invalid GLB model.');
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==raw.byteLength)throw Error('Invalid GLB header.');
  const jsonLen=view.getUint32(12,true),binHeader=20+jsonLen;
  if(view.getUint32(16,true)!==0x4e4f534a||binHeader+8>raw.byteLength||view.getUint32(binHeader+4,true)!==0x004e4942)throw Error('Invalid GLB chunks.');
  const binStart=binHeader+8,doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(20,20+jsonLen)));
  const sz={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},wd={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
  const accessors=doc.accessors||[],views=doc.bufferViews||[];
  const readFloat=index=>{
    const a=accessors[index],bv=views[a.bufferView],w=wd[a.type],s=sz[a.componentType],stride=bv.byteStride||w*s,start=binStart+(bv.byteOffset||0)+(a.byteOffset||0);
    const out=new Float32Array(a.count*w);
    for(let i=0;i<a.count;i++)for(let j=0;j<w;j++){
      const v=readGlbScalar(view,start+i*stride+j*s,a.componentType);
      out[i*w+j]=a.normalized?normalizeGlbScalar(v,a.componentType):v;
    }
    return out;
  };
  const readJoints=index=>{
    const a=accessors[index],bv=views[a.bufferView],w=wd[a.type],s=sz[a.componentType],stride=bv.byteStride||w*s,start=binStart+(bv.byteOffset||0)+(a.byteOffset||0);
    const out=new Uint16Array(a.count*w);
    for(let i=0;i<a.count;i++)for(let j=0;j<w;j++)out[i*w+j]=readGlbScalar(view,start+i*stride+j*s,a.componentType);
    return out;
  };
  const readIndices=index=>{
    const a=accessors[index],bv=views[a.bufferView],s=sz[a.componentType],stride=bv.byteStride||s,start=binStart+(bv.byteOffset||0)+(a.byteOffset||0);
    const out=new Uint32Array(a.count);
    for(let i=0;i<a.count;i++)out[i]=readGlbScalar(view,start+i*stride,a.componentType);
    return out;
  };
  return {
    scene:Number.isInteger(doc.scene)?doc.scene:null,
    scenes:(doc.scenes||[]).map(sc=>({nodes:[...(sc.nodes||[])]})),
    nodes:(doc.nodes||[]).map(n=>({
      name:typeof n.name==='string'?n.name:null,
      mesh:Number.isInteger(n.mesh)?n.mesh:null,
      skin:Number.isInteger(n.skin)?n.skin:null,
      children:[...(n.children||[])],
      matrix:Array.isArray(n.matrix)?[...n.matrix]:null,
      translation:Array.isArray(n.translation)?[...n.translation]:[0,0,0],
      rotation:Array.isArray(n.rotation)?[...n.rotation]:[0,0,0,1],
      scale:Array.isArray(n.scale)?[...n.scale]:[1,1,1],
    })),
    meshes:(doc.meshes||[]).map(m=>({
      name:typeof m.name==='string'?m.name:null,
      primitives:(m.primitives||[]).map(p=>{
        const attrs={};
        for(const [k,i] of Object.entries(p.attributes||{}))attrs[k]=k==='JOINTS_0'?readJoints(i):readFloat(i);
        return {attributes:attrs,indices:p.indices===undefined?null:readIndices(p.indices),material:Number.isInteger(p.material)?p.material:null};
      }),
    })),
    materials:(doc.materials||[]).map(m=>{
      const p=m.pbrMetallicRoughness||{};
      return {
        name:typeof m.name==='string'?m.name:null,
        doubleSided:Boolean(m.doubleSided),
        alphaMode:m.alphaMode||'OPAQUE',
        alphaCutoff:typeof m.alphaCutoff==='number'?m.alphaCutoff:0.5,
        baseColorFactor:Array.isArray(p.baseColorFactor)?[...p.baseColorFactor]:[1,1,1,1],
        metallicFactor:typeof p.metallicFactor==='number'?p.metallicFactor:1,
        roughnessFactor:typeof p.roughnessFactor==='number'?p.roughnessFactor:1,
        emissiveFactor:Array.isArray(m.emissiveFactor)?[...m.emissiveFactor]:[0,0,0],
      };
    }),
    skins:(doc.skins||[]).map(sk=>({
      name:typeof sk.name==='string'?sk.name:null,
      joints:[...(sk.joints||[])],
      skeleton:Number.isInteger(sk.skeleton)?sk.skeleton:null,
      inverseBindMatrices:sk.inverseBindMatrices===undefined?null:readFloat(sk.inverseBindMatrices),
    })),
    animations:(doc.animations||[]).map(anim=>{
      let durationSeconds=0;
      const channels=(anim.channels||[]).map(ch=>{
        const sm=anim.samplers[ch.sampler],input=readFloat(sm.input),output=readFloat(sm.output);
        if(input.length)durationSeconds=Math.max(durationSeconds,input[input.length-1]);
        return {node:ch.target.node,path:ch.target.path,interpolation:sm.interpolation||'LINEAR',input,output};
      });
      return {name:typeof anim.name==='string'?anim.name:null,durationSeconds,channels};
    }),
  };
}
`;

/**
 * Generates sandboxed guest script providing `window.StudyVerseAssets` across all
 * four game categories without embedding large binary blobs into `srcdoc`.
 */
export function buildGuestAssetRuntimeScript(options: GuestAssetRuntimeOptions): string {
  const manifestJson = safeJsonForInlineScript(
    (options.manifest ?? []).map((entry) => ({
      path: entry.path,
      mimeType: entry.mimeType,
      byteLength: entry.byteLength,
      ...(entry.digest ? { digest: entry.digest } : {}),
      ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
      ...(entry.width !== undefined ? { width: entry.width } : {}),
      ...(entry.height !== undefined ? { height: entry.height } : {}),
    }))
  );

  return String.raw`
  ${options.manifest?.length ? LARGE_GAME_RUNTIME + PHYSICS_WORKER_RUNTIME + PROGRESSIVE_ASSET_RUNTIME + TEXTURE_RUNTIME : ''}
  const __assetManifest = new Map();
  for (const __entry of ${manifestJson}) {
    if (__entry && typeof __entry.path === 'string') __assetManifest.set(__entry.path, __entry);
  }
  const __policy = typeof window !== 'undefined' && window.__STUDYVERSE_POLICY__ && typeof window.__STUDYVERSE_POLICY__ === 'object'
    ? window.__STUDYVERSE_POLICY__
    : null;
  const __maxEncodedCacheBytes = __policy && typeof __policy.encodedCacheBudgetBytes === 'number' && __policy.encodedCacheBudgetBytes > 0
    ? __policy.encodedCacheBudgetBytes
    : 48 * 1024 * 1024;
  const __v2RangeSupported = __policy && typeof __policy.v2RangeSupported === 'boolean'
    ? __policy.v2RangeSupported
    : true;
  const __maxConcurrentGuestRequests = 4;
  const __maxQueuedGuestRequests = 32;
  const __inlineAssetStore = new Map();
  const __cachedAssetUrls = new Map();
  const __cachedUrlBytes = new Map();
  const __urlUse = new Map();
  const __cachedEncodedEntries = new Map();
  const __pinnedPaths = new Set();
  const __leasesByToken = new Map();
  const __leasesByPath = new Map();
  const __pendingAssetRequests = new Map();
  const __queuedAssetRequests = [];
  const __inflightByKey = new Map();
  const __pendingUrlPromises = new Map();
  const __wasmModules = new Map();
  const __wasmCompiling = new Map();
  let __knownHostRevision = null;
  let __assetDisposed = false;
  let __underPressure = false, __trimmedCacheBytes = 0;
  let __streamedBytes=0, __rangeReads=0;
  let __assetReqSeq = 1;
  let __leaseSeq = 1;
  let __useSeq = 1;
  ${options.includeLegacyGlbDecoder ? LEGACY_GLB_DECODER_SNIPPET : ''}
  function __normAssetPath(p) {
    if (typeof p !== 'string') throw Error('Asset path must be a string.');
    const path=p.normalize('NFC');
    if(!path||path.length>240||/[\\:%?#\u0000-\u001f\u007f]/u.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'||part!==part.trim()))throw Error('Invalid asset path.');
    return path;
  }
  function __decodeBase64Bytes(b64) {
    const s = atob(b64), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function __getLeaseCount(path) {
    const set = __leasesByPath.get(path);
    return set ? set.size : 0;
  }
  function __isPathProtected(path) {
    return __pinnedPaths.has(path) || __getLeaseCount(path) > 0;
  }
  function __computeAssetMetricSnapshot() {
    let encodedCachedBytes = 0;
    let pinnedBytes = 0;
    const countedPinned = new Set();
    for (const [p, entry] of __cachedEncodedEntries.entries()) {
      encodedCachedBytes += entry.byteLength;
      if (__isPathProtected(p)) {
        pinnedBytes += entry.byteLength;
        countedPinned.add(p);
      }
    }
    for (const [p, urlSize] of __cachedUrlBytes.entries()) {
      encodedCachedBytes += urlSize;
      if (!countedPinned.has(p) && __isPathProtected(p)) {
        pinnedBytes += urlSize;
      }
    }
    return {
      encodedCachedBytes,
      trimmedCacheBytes: __trimmedCacheBytes,
      streamedBytes: __streamedBytes, rangeReads: __rangeReads,
      pinnedBytes,
      cachedResourceCount: __cachedEncodedEntries.size + __cachedAssetUrls.size,
      ${options.manifest?.length ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes,' : ''}
      activeRequests: __pendingAssetRequests.size,
      queuedRequests: __queuedAssetRequests.length,
      v2RangeSupported: __v2RangeSupported,
    };
  }
  let __lastAssetSummary = -Infinity;
  function __emitAssetDiagnostic(code, stage, severity, safeNote) {
    if (typeof window === 'undefined' || typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__ !== 'function') return;
    if (severity === 'info') {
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
  function __trimByteCopies(total,goal,keepPath) {
    if (total<=goal) return total;
    const candidates=[];
    for (const [path,entry] of __cachedEncodedEntries) {
      if (path!==keepPath && !__isPathProtected(path) && !__pendingUrlPromises.has(path)) {
        candidates.push({path,entry});
      }
    }
    candidates.sort((a,b)=>a.entry.lastUsed-b.entry.lastUsed);
    for (const {path,entry} of candidates) {
      if (total<=goal) break;
      if (__cachedEncodedEntries.delete(path)) {
        total-=entry.byteLength;
        __trimmedCacheBytes+=entry.byteLength;
      }
    }
    return total;
  }
  function __setMemoryPressure(active) {
    if (__assetDisposed) return;
    __underPressure=active===true;
    if (__underPressure) __evictUnprotectedEncodedCache();
  }
  function __onAssetVisibility() {
    if (!__assetDisposed && document.hidden) {
      const before=__computeAssetMetricSnapshot().encodedCachedBytes;
      if (__trimByteCopies(before,0)<before) __emitAssetDiagnostic('unknown_error','decode','info');
    }
  }
  if (typeof document!=='undefined' && document.addEventListener)
    document.addEventListener('visibilitychange',__onAssetVisibility);
  function __evictUnprotectedEncodedCache(keepPath) {
    const stats = __computeAssetMetricSnapshot();
    let total=stats.encodedCachedBytes;
    if (__underPressure || total>=__maxEncodedCacheBytes*0.9) {
      total=__trimByteCopies(total,__maxEncodedCacheBytes*(__underPressure?0.5:0.75),keepPath);
    }
    if (total <= __maxEncodedCacheBytes) return;
    const candidates = [];
    for (const [p, entry] of __cachedEncodedEntries.entries()) {
      if (p !== keepPath && !__isPathProtected(p)) {
        candidates.push({ kind: 'bytes', path: p, lastUsed: entry.lastUsed, byteLength: entry.byteLength });
      }
    }
    for (const [p, size] of __cachedUrlBytes.entries()) {
      if (p !== keepPath && !__isPathProtected(p)) {
        candidates.push({ kind: 'url', path: p, lastUsed: __urlUse.get(p) || 0, byteLength: size });
      }
    }
    candidates.sort((a, b) => a.lastUsed - b.lastUsed);
    for (const item of candidates) {
      if (total <= __maxEncodedCacheBytes) break;
      if (item.kind === 'bytes') {
        if (__cachedEncodedEntries.delete(item.path)) {
          total = Math.max(0, total - item.byteLength);
        }
      } else {
        const url = __cachedAssetUrls.get(item.path);
        if (url) {
          __revokeBlobUrl(url);
          __cachedAssetUrls.delete(item.path);
          __cachedUrlBytes.delete(item.path);
          __urlUse.delete(item.path);
          total = Math.max(0, total - item.byteLength);
        }
      }
    }
  }
  function __classifyBrokerErrorCode(brokerCode) {
    if (brokerCode === 'integrity_failed' || brokerCode === 'revision_mismatch') return 'asset_integrity';
    if (brokerCode === 'not_found') return 'asset_missing';
    if (brokerCode === 'too_large' || brokerCode === 'backpressure') return 'asset_too_large';
    if (brokerCode === 'range_unsupported') return 'capability_unsupported';
    return 'unknown_error';
  }
  function __pumpGuestAssetQueue() {
    if (__assetDisposed) return;
    while (__pendingAssetRequests.size < __maxConcurrentGuestRequests && __queuedAssetRequests.length > 0) {
      const first = __queuedAssetRequests.findIndex(job=>!job.background);
      const [tx] = __queuedAssetRequests.splice(Math.max(0,first),1);
      if (!tx || tx.settled || tx.callers.length === 0) continue;
      __dispatchTx(tx);
    }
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
    // Hand the original isolated buffer to the last caller, copying only for other readers.
    for (const c of pendingCallers) {
      if (c.abortCleanup) c.abortCleanup();
      if (value instanceof Uint8Array && c !== pendingCallers[pendingCallers.length - 1]) {
        c.resolve(Uint8Array.from(value));
      } else {
        c.resolve(value);
      }
    }
    __emitAssetDiagnostic('unknown_error', tx.kind === 'range' ? 'stream' : 'decode', 'info');
    __pumpGuestAssetQueue();
  }
  function __dispatchTx(tx) {
    if (__assetDisposed || tx.settled || tx.callers.length === 0) return;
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
      const outBytes = new Uint8Array(d.buffer);
      if (tx.cache !== false && outBytes.byteLength <= Math.floor(__maxEncodedCacheBytes * 0.5)) {
        __cachedEncodedEntries.set(tx.path, { bytes: outBytes, byteLength: outBytes.byteLength, lastUsed: __useSeq++ });
        __evictUnprotectedEncodedCache(tx.path);
        __settleTxSuccess(tx, Uint8Array.from(outBytes));
      } else {
        __settleTxSuccess(tx, outBytes);
      }
    } else {
      __settleTxFailure(tx, Error('Invalid asset transfer payload from host.'), 'read_failed');
    }
  }
  window.addEventListener('message', __onAssetBrokerMessage);

  function __attachCallerToTx(tx, opts) {
    const signal = opts && opts.signal;
    if (signal && signal.aborted) {
      return Promise.reject(Error('Asset request aborted.'));
    }
    return new Promise((resolve, reject) => {
      const caller = { resolve, reject, abortCleanup: null };
      const onAbort = () => {
        const idx = tx.callers.indexOf(caller);
        if (idx >= 0) tx.callers.splice(idx, 1);
        if (caller.abortCleanup) caller.abortCleanup();
        reject(Error('Asset request aborted.'));
        if (tx.callers.length === 0 && !tx.settled) {
          tx.settled = true;
          if (tx.coalesceKey && __inflightByKey.get(tx.coalesceKey) === tx) {
            __inflightByKey.delete(tx.coalesceKey);
          }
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
      };
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
        caller.abortCleanup = () => signal.removeEventListener('abort', onAbort);
      }
      // A foreground reader promotes an already queued prefetch.
      if (!tx.callers.length || opts?.priority !== 'background') tx.background = opts?.priority === 'background';
      tx.callers.push(caller);
      if (signal && signal.aborted) {
        onAbort();
        return;
      }
      if (!tx.dispatched && !tx.enqueued) {
        if (__pendingAssetRequests.size < __maxConcurrentGuestRequests) {
          __dispatchTx(tx);
        } else if (__queuedAssetRequests.length < __maxQueuedGuestRequests) {
          tx.enqueued = true;
          __queuedAssetRequests.push(tx);
        } else {
          __settleTxFailure(tx, Error('Too many queued asset requests. Load assets in smaller batches.'), 'backpressure');
        }
      }
    });
  }

  function __requestFromHost(rawPath, mode, opts) {
    if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
    const path = __normAssetPath(rawPath);
    const signal = opts && opts.signal;
    if (signal && signal.aborted) return Promise.reject(Error('Asset request aborted.'));
    if (mode === 'bytes' && __inlineAssetStore.has(path)) {
      return Promise.resolve(Uint8Array.from(__inlineAssetStore.get(path).bytes));
    }
    if (mode === 'bytes' && opts?.cache !== false && __cachedEncodedEntries.has(path)) {
      const hit = __cachedEncodedEntries.get(path);
      hit.lastUsed = __useSeq++;
      return Promise.resolve(Uint8Array.from(hit.bytes));
    }
    if (!__assetManifest.has(path) && !__inlineAssetStore.has(path)) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    ${options.manifest?.length ? `
    const size = __assetManifest.get(path)?.byteLength;
    // Older stores may have full-object verification only. Keep the existing
    // full-read path below the broker ceiling unless streaming was requested.
    if (mode === 'bytes' && (size > 64 * __chunkBytes ||
        (opts?.progressive === true && __v2RangeSupported && size > __chunkBytes))) {
      return __readLargeAsset(path,size,opts);
    }
    ` : ''}
    const cache = opts?.cache !== false;
    const coalesceKey = 'full:' + mode + ':' + path + ':' + (cache ? 'cached' : 'owned');
    let tx = __inflightByKey.get(coalesceKey);
    if (!tx) {
      tx = {
        kind: 'full',
        cache,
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
      __inflightByKey.set(coalesceKey, tx);
    }
    return __attachCallerToTx(tx, opts);
  }

  function __requestRangeFromHost(rawPath, offset, length, opts) {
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
    if (__inlineAssetStore.has(path)) {
      const bytes = __inlineAssetStore.get(path).bytes;
      if (offset > bytes.byteLength - length) {
        return Promise.reject(Error('Asset byte range is out of bounds.'));
      }
      return Promise.resolve(bytes.slice(offset, offset + length));
    }
    if (!meta) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    if (!__v2RangeSupported) {
      return Promise.reject(Error('Verified byte ranges are unavailable for this asset source.'));
    }
    const expectedRevision = (opts && typeof opts.revision === 'string' && opts.revision) || __knownHostRevision || undefined;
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

  function __installInlineLegacyAssets(rawAssets) {
    if (!Array.isArray(rawAssets)) return;
    for (const item of rawAssets) {
      if (!item || typeof item.path !== 'string' || typeof item.mediaType !== 'string' || typeof item.dataBase64 !== 'string') {
        throw Error('Invalid session asset delivery.');
      }
      const bytes = __decodeBase64Bytes(item.dataBase64);
      const path = __normAssetPath(item.path);
      __inlineAssetStore.set(path, { path, mediaType: item.mediaType, dataBase64: item.dataBase64, bytes });
      if (!__assetManifest.has(path)) {
        __assetManifest.set(path, { path, mimeType: item.mediaType, mediaType: item.mediaType, byteLength: bytes.byteLength });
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
      __evictUnprotectedEncodedCache();
      return true;
    }
    // A released token must never fall through to a different path lease.
    if (/^lease_[0-9]+$/.test(tokenOrPath)) return false;
    try {
      const clean = __normAssetPath(tokenOrPath);
      const set = __leasesByPath.get(clean);
      if (!set || set.size === 0) return false;
      const firstToken = set.values().next().value;
      if (firstToken !== undefined) {
        set.delete(firstToken);
        __leasesByToken.delete(firstToken);
      }
      if (set.size === 0) __leasesByPath.delete(clean);
      __evictUnprotectedEncodedCache();
      return true;
    } catch {
      return false;
    }
  }

  function __disposeUniversalAssets() {
    if (__assetDisposed) return;
    __assetDisposed = true;
    if (typeof document!=='undefined' && document.removeEventListener)
      document.removeEventListener('visibilitychange',__onAssetVisibility);
    ${options.manifest?.length ? '__stopLargeGameWork();' : ''}
    window.removeEventListener('message', __onAssetBrokerMessage);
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
    for (const url of __cachedAssetUrls.values()) {
      __revokeBlobUrl(url);
    }
    __cachedAssetUrls.clear();
    __cachedUrlBytes.clear();
    __urlUse.clear();
    __cachedEncodedEntries.clear();
    __wasmModules.clear();
    __wasmCompiling.clear();
    __pinnedPaths.clear();
    __leasesByToken.clear();
    __leasesByPath.clear();
    __inlineAssetStore.clear();
  }

  // Only immutable modules are shared. Each instantiation has its own imports and state.
  async function __compileProjectWasm(path) {
    if (__assetDisposed) throw Error('Asset runtime disposed.');
    const clean = __normAssetPath(path);
    const meta = __assetManifest.get(clean);
    if (!meta || meta.mimeType !== 'application/wasm' || !/\.wasm$/i.test(clean))
      throw Error('Choose a declared WebAssembly asset.');
    if (typeof WebAssembly !== 'object' || typeof WebAssembly.compile !== 'function')
      throw Error('This device cannot compile WebAssembly.');
    const hit = __wasmModules.get(clean);
    if (hit) {
      __wasmModules.delete(clean);
      __wasmModules.set(clean, hit);
      return hit.module;
    }
    if (__wasmCompiling.has(clean)) return __wasmCompiling.get(clean);
    const task = __requestFromHost(clean, 'bytes', {cache:false}).then(bytes => {
      if (__assetDisposed || __wasmCompiling.get(clean) !== task) throw Error('WebAssembly asset released.');
      return WebAssembly.compile(bytes);
    }).then(module => {
      if (__assetDisposed || __wasmCompiling.get(clean) !== task) throw Error('WebAssembly asset released.');
      const limit = Math.min(16 * 1024 * 1024, __maxEncodedCacheBytes);
      if (meta.byteLength <= limit) {
        let total = meta.byteLength;
        for (const entry of __wasmModules.values()) total += entry.size;
        for (const [key,entry] of __wasmModules) {
          if (__wasmModules.size < 3 && total <= limit) break;
          __wasmModules.delete(key);
          total -= entry.size;
        }
        __wasmModules.set(clean, {module, size:meta.byteLength});
      }
      return module;
    }).finally(() => {
      if (__wasmCompiling.get(clean) === task) __wasmCompiling.delete(clean);
    });
    __wasmCompiling.set(clean, task);
    return task;
  }

  const __studyVerseAssetsApi = Object.freeze({
    list: () => Array.from(new Set([...__inlineAssetStore.keys(), ...__assetManifest.keys()])),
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
        return __inlineAssetStore.has(clean) || __assetManifest.has(clean);
      } catch { return false; }
    },
    getMetadata: path => {
      const clean = __normAssetPath(path);
      const m = __assetManifest.get(clean);
      return m ? Object.assign({}, m) : null;
    },
    getMediaType: path => {
      const clean = __normAssetPath(path);
      const inline = __inlineAssetStore.get(clean);
      if (inline) return inline.mediaType;
      const m = __assetManifest.get(clean);
      if (m) return m.mediaType || m.mimeType;
      throw Error('Unknown local asset.');
    },
    getImageUrl: path => {
      const clean = __normAssetPath(path);
      if (__cachedAssetUrls.has(clean)) return __cachedAssetUrls.get(clean);
      const entry = __inlineAssetStore.get(clean);
      if (!entry) throw Error('Asset "' + clean + '" is not synchronously preloaded; use await getObjectUrl(path).');
      const mime = entry.mediaType || 'image/png';
      if (!mime.startsWith('image/')) throw Error('Local asset is not an image.');
      const url = typeof URL === 'function' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(new Blob([entry.bytes], { type: mime }))
        : 'data:' + mime + ';base64,' + entry.dataBase64;
      __cachedAssetUrls.set(clean, url);
      __cachedUrlBytes.set(clean, entry.bytes.byteLength);
      __evictUnprotectedEncodedCache(clean);
      return url;
    },
    getGlbBytes: path => {
      const clean = __normAssetPath(path);
      const entry = __inlineAssetStore.get(clean);
      if (!entry) throw Error('Model "' + clean + '" is not synchronously preloaded; use await readBytes(path).');
      if (entry.mediaType !== 'model/gltf-binary') throw Error('Local asset is not a GLB model.');
      return Uint8Array.from(entry.bytes);
    },
    ${options.includeLegacyGlbDecoder ? `getModelData: path => {
      const clean = __normAssetPath(path);
      const entry = __inlineAssetStore.get(clean);
      if (!entry) throw Error('Model "' + clean + '" is not synchronously preloaded; use await readBytes(path).');
      if (entry.mediaType !== 'model/gltf-binary') throw Error('Local asset is not a GLB model.');
      return decodeGlbModel(entry.bytes);
    },` : ''}
    ${options.manifest?.length ? `
    streamBytes: __streamAsset,
    readRanges: __readRanges,
    loadProgressive: __loadProgressive,
    createLod: __createLod,
    loadDds: __loadDds,
    loadTextureBitmap: __loadTextureBitmap,
    setTextureQuality: __setTextureQuality,
    getTextureLimit: () => __textureLimit(),
    reportTextureSavings: bytes => {
      if (!__assetDisposed && Number.isSafeInteger(bytes) && bytes>0 && bytes<=96*1024*1024)
        __recordTextureReduction(bytes);
    },
    supportsTextureQuality: Array.from(__assetManifest.values()).some(e =>
      __rasterTypes.has(e.mimeType) || __rasterTypes.has(e.mediaType) || e.path.toLowerCase().endsWith('.dds') || e.path.toLowerCase().endsWith('.ktx2')),
    fitColorMap: __fitColorMap,
    runWasm: __runWasm,
    createPhysicsWorker: __createPhysicsWorker,
    createPhysicsPool: __createPhysicsPool,
    ` : ''}
    compileWasm: __compileProjectWasm,
    instantiateWasm: async (path, imports = {}) => {
      const module = await __compileProjectWasm(path);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      const instance = await WebAssembly.instantiate(module, imports);
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      return {module, instance};
    },
    readBytes: (path, opts) => __requestFromHost(path, 'bytes', opts),
    // Loader.parse/parseAsync consumes local bytes directly; no network URL or relaxed CSP is needed.
    readArrayBuffer: async (path, opts) => {
      const bytes = await __requestFromHost(path, 'bytes', opts);
      return bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    },
    readRange: (path, offset, length, opts) => __requestRangeFromHost(path, offset, length, opts),
    readText: (path, opts) => {
      if (__assetDisposed || opts?.signal?.aborted) return Promise.reject(Error('Asset request aborted.'));
      const clean = __normAssetPath(path);
      if (__inlineAssetStore.has(clean)) {
        return Promise.resolve(new TextDecoder('utf-8').decode(__inlineAssetStore.get(clean).bytes));
      }
      return __requestFromHost(clean, 'text', opts);
    },
    readJson: async (path, opts) => JSON.parse(await __studyVerseAssetsApi.readText(path, opts)),
    getObjectUrl: (path, opts) => {
      const clean = __normAssetPath(path);
      if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
      if (opts && opts.signal && opts.signal.aborted) return Promise.reject(Error('Asset request aborted.'));
      if (__cachedAssetUrls.has(clean)) {
        __urlUse.set(clean, __useSeq++);
        return Promise.resolve(__cachedAssetUrls.get(clean));
      }
      // Each URL caller owns its own cancellation; the byte broker already
      // coalesces the transport. A shared group fences release and disposal.
      let group = __pendingUrlPromises.get(clean);
      if (!group) {
        group = { callers: 0 };
        __pendingUrlPromises.set(clean, group);
      }
      if (!opts?.signal && group.shared) return group.shared;
      group.callers++;
      // The blob owns the bytes once created. Avoid pinning a second copy.
      const request = __cachedEncodedEntries.has(clean) ? opts : { ...opts, cache: false };
      const task = __requestFromHost(clean, 'bytes', request).then(bytes => {
        if (__assetDisposed || __pendingUrlPromises.get(clean) !== group || opts?.signal?.aborted) throw Error('Asset URL request released.');
        if (__cachedAssetUrls.has(clean)) return __cachedAssetUrls.get(clean);
        const meta = __assetManifest.get(clean);
        const mime = (meta && (meta.mimeType || meta.mediaType)) || 'application/octet-stream';
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        __cachedAssetUrls.set(clean, url);
        __cachedUrlBytes.set(clean, bytes.byteLength);
        __urlUse.set(clean, __useSeq++);
        __evictUnprotectedEncodedCache(clean);
        return url;
      }).finally(() => {
        group.callers--;
        if (group.callers === 0 && __pendingUrlPromises.get(clean) === group) __pendingUrlPromises.delete(clean);
      });
      if (!opts?.signal) group.shared = task;
      return task;
    },
    acquireLease: path => {
      if (__assetDisposed) throw Error('Asset runtime disposed.');
      const clean = __normAssetPath(path);
      if (!__assetManifest.has(clean) && !__inlineAssetStore.has(clean)) {
        throw Error('Unknown project asset: ' + clean);
      }
      const token = 'lease_' + (__leaseSeq++);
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
      __pinnedPaths.add(clean);
      const encHit = __cachedEncodedEntries.get(clean);
      if (encHit) encHit.lastUsed = __useSeq++;
      return clean;
    },
    unpin: path => {
      const clean = __normAssetPath(path);
      const removed = __pinnedPaths.delete(clean);
      __evictUnprotectedEncodedCache();
      return removed;
    },
    release: path => {
      const clean = __normAssetPath(path);
      if (__isPathProtected(clean)) {
        return false;
      }
      __pendingUrlPromises.delete(clean);
      __wasmCompiling.delete(clean);
      __wasmModules.delete(clean);
      __cachedEncodedEntries.delete(clean);
      const url = __cachedAssetUrls.get(clean);
      if (url) __revokeBlobUrl(url);
      __cachedAssetUrls.delete(clean);
      __cachedUrlBytes.delete(clean);
      __urlUse.delete(clean);
      window.parent.postMessage({ version: 1, token: ${options.tokenExpr}, type: 'STUDYVERSE_ASSET_RELEASE', path: clean }, '*');
      return true;
    },
    setMemoryPressure: __setMemoryPressure,
    getStats: () => {
      const metrics = __computeAssetMetricSnapshot();
      let cachedUrlBytes = 0;
      for (const size of __cachedUrlBytes.values()) cachedUrlBytes += size;
      return {
        manifestCount: __assetManifest.size,
        ${options.manifest?.length ? 'optimizedTextures:__optimizedTextures, avoidedTextureBytes:__avoidedTextureBytes, textureLimit:__textureLimit(),' : ''}
        ${options.manifest?.length ? 'physicsWorkers:__physicsWorkers,physicsBatches:__physicsBatches,streamedBytes:__streamedBytes,rangeReads:__rangeReads,' : ''}
        compiledWasmCount: __wasmModules.size,
        inlineCount: __inlineAssetStore.size,
        cachedUrlCount: __cachedAssetUrls.size,
        cachedUrlBytes,
        encodedCachedBytes: metrics.encodedCachedBytes,
        trimmedCacheBytes: __trimmedCacheBytes,
        cachedResourceCount: metrics.cachedResourceCount,
        pinnedBytes: metrics.pinnedBytes,
        leasedCount: __leasesByToken.size,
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
