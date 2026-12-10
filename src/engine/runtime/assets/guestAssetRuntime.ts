import type { AssetDescriptorEntry } from './scopedAssetBroker';
import { safeJsonForInlineScript } from '../universal/sandboxBootstrap';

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
  const __assetManifest = new Map();
  for (const __entry of ${manifestJson}) {
    if (__entry && typeof __entry.path === 'string') __assetManifest.set(__entry.path, __entry);
  }
  const __inlineAssetStore = new Map();
  const __cachedAssetUrls = new Map();
  const __cachedUrlBytes = new Map();
  const __pendingAssetRequests = new Map();
  const __pendingUrlPromises = new Map();
  let __assetDisposed = false;
  let __assetReqSeq = 1;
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
  function __onAssetBrokerMessage(event) {
    if (__assetDisposed || event.source !== window.parent) return;
    const d = event.data;
    if (!d || typeof d !== 'object' || d.version !== 1 || d.token !== ${options.tokenExpr}) return;
    if (d.type !== 'STUDYVERSE_ASSET_RESPONSE' && d.type !== 'STUDYVERSE_ASSET_ERROR') return;
    const pending = __pendingAssetRequests.get(d.requestId);
    if (!pending) return;
    __pendingAssetRequests.delete(d.requestId);
    if (pending.abortCleanup) pending.abortCleanup();
    if (d.type === 'STUDYVERSE_ASSET_ERROR') {
      pending.reject(Error(typeof d.error === 'string' ? d.error : 'Host failed to read asset.'));
      return;
    }
    if (d.path !== pending.path || d.mode !== pending.mode || d.byteLength !== __assetManifest.get(pending.path)?.byteLength) {
      pending.reject(Error('Asset response does not match the request manifest.')); return;
    }
    if (d.mode === 'text' && typeof d.text === 'string') {
      pending.resolve(d.text);
    } else if (d.mode === 'bytes' && d.buffer instanceof ArrayBuffer && d.buffer.byteLength === d.byteLength) {
      pending.resolve(new Uint8Array(d.buffer));
    } else {
      pending.reject(Error('Invalid asset transfer payload from host.'));
    }
  }
  window.addEventListener('message', __onAssetBrokerMessage);

  function __requestFromHost(rawPath, mode, opts) {
    if (__assetDisposed) return Promise.reject(Error('Asset runtime disposed.'));
    const path = __normAssetPath(rawPath);
    const signal = opts && opts.signal;
    if (signal && signal.aborted) return Promise.reject(Error('Asset request aborted.'));
    if (mode === 'bytes' && __inlineAssetStore.has(path)) {
      return Promise.resolve(Uint8Array.from(__inlineAssetStore.get(path).bytes));
    }
    if (!__assetManifest.has(path) && !__inlineAssetStore.has(path)) {
      return Promise.reject(Error('Unknown project asset: ' + path));
    }
    if (__pendingAssetRequests.size >= 4) return Promise.reject(Error('Too many pending asset requests. Load assets in bounded groups.'));
    const requestId = 'ar_' + (__assetReqSeq++);
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup=()=>{clearTimeout(timer);if(signal&&typeof signal.removeEventListener==='function')signal.removeEventListener('abort',onAbort);};
      const fail=(message)=>{
        if(!__pendingAssetRequests.delete(requestId))return;
        cleanup();
        try{window.parent.postMessage({version:1,token:${options.tokenExpr},type:'STUDYVERSE_ASSET_CANCEL',requestId},'*');}catch{}
        reject(Error(message));
      };
      const onAbort=()=>fail('Asset request aborted.');
      __pendingAssetRequests.set(requestId,{path,mode,resolve,reject,abortCleanup:cleanup});
      timer=setTimeout(()=>fail('Asset request timed out. Retry loading the local asset.'),30000);
      if(signal&&typeof signal.addEventListener==='function'){
        signal.addEventListener('abort',onAbort,{once:true});
        if(signal.aborted){onAbort();return;}
      }
      try{
        window.parent.postMessage({version:1,token:${options.tokenExpr},type:'STUDYVERSE_ASSET_REQUEST',requestId,path,mode},'*');
      }catch{fail('Unable to request local asset.');}
    });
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

  function __disposeUniversalAssets() {
    if (__assetDisposed) return;
    __assetDisposed = true;
    window.removeEventListener('message', __onAssetBrokerMessage);
    for (const [requestId,entry] of __pendingAssetRequests) {
      try{window.parent.postMessage({version:1,token:${options.tokenExpr},type:'STUDYVERSE_ASSET_CANCEL',requestId},'*');}catch{}
      if (entry.abortCleanup) entry.abortCleanup();
      entry.reject(Error('Asset runtime disposed.'));
    }
    __pendingAssetRequests.clear();
    __pendingUrlPromises.clear();
    for (const url of __cachedAssetUrls.values()) {
      if (typeof url === 'string' && url.startsWith('blob:') && typeof URL === 'function' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    __cachedAssetUrls.clear();
    __cachedUrlBytes.clear();
    __inlineAssetStore.clear();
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
    readBytes: (path, opts) => __requestFromHost(path, 'bytes', opts),
    // Loader.parse/parseAsync consumes local bytes directly; no network URL or relaxed CSP is needed.
    readArrayBuffer: async (path, opts) => {
      const bytes = await __requestFromHost(path, 'bytes', opts);
      return bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    },
    readText: (path, opts) => {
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
      if (__cachedAssetUrls.has(clean)) return Promise.resolve(__cachedAssetUrls.get(clean));
      if (__pendingUrlPromises.has(clean)) return __pendingUrlPromises.get(clean);
      const task = __requestFromHost(clean, 'bytes', opts).then(bytes => {
        if (__assetDisposed || __pendingUrlPromises.get(clean) !== task) throw Error('Asset URL request released.');
        const meta = __assetManifest.get(clean);
        const mime = (meta && (meta.mimeType || meta.mediaType)) || 'application/octet-stream';
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        __cachedAssetUrls.set(clean, url);
        __cachedUrlBytes.set(clean, bytes.byteLength);
        return url;
      }).finally(() => {
        if (__pendingUrlPromises.get(clean) === task) __pendingUrlPromises.delete(clean);
      });
      __pendingUrlPromises.set(clean, task);
      return task;
    },
    release: path => {
      const clean = __normAssetPath(path);
      __pendingUrlPromises.delete(clean);
      const url = __cachedAssetUrls.get(clean);
      if (typeof url === 'string' && url.startsWith('blob:') && typeof URL === 'function' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(url); } catch {}
      }
      __cachedAssetUrls.delete(clean);
      __cachedUrlBytes.delete(clean);
      window.parent.postMessage({ version: 1, token: ${options.tokenExpr}, type: 'STUDYVERSE_ASSET_RELEASE', path: clean }, '*');
    },
    getStats: () => {
      let cachedUrlBytes = 0;
      for (const size of __cachedUrlBytes.values()) cachedUrlBytes += size;
      return {
        manifestCount: __assetManifest.size,
        inlineCount: __inlineAssetStore.size,
        cachedUrlCount: __cachedAssetUrls.size,
        cachedUrlBytes,
        pendingRequests: __pendingAssetRequests.size,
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
