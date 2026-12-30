import { IDLE_LIST_SOURCE } from '../universal/idleListSource';

// Link the bounded byte cache separately from object URLs and ownership.
// Text and JSON readers need none of these stores.
export function cacheRuntime(urls:boolean,protectedPaths:boolean) {
  return String.raw`
  ${IDLE_LIST_SOURCE}
  const __idleBytes=idleList();
  const __cachedEncodedEntries=new Map();
  ${urls ? URL_CACHE : ''}
  ${protectedPaths ? PROTECTION : 'function __isPathProtected(){return false;}'}
  ${protectedPaths ? `
  // Account for both resident copies, but count a protected path only once.
  function __pathBytes(path) {
    const bytes=__cachedEncodedEntries.get(path);
    ${urls ? `const urls=__cachedAssetUrls.get(path);
    return (urls?.byteLength ?? 0)+(bytes && !__urlFor(urls,bytes.revision) ? bytes.byteLength : 0);` :
      'return bytes?.byteLength ?? 0;'}
  }` : ''}
  ${urls || protectedPaths ? `
  // Only idle entries participate in eviction. URL construction temporarily
  // holds both copies outside the queues, independently of pins and leases.
  function __holdCache(path) {
    const bytes=__cachedEncodedEntries.get(path);
    bytes?.queue?.remove(bytes);
    ${urls ? 'const url=__cachedAssetUrls.get(path); url?.queue?.remove(url);' : ''}
  }
  function __resumeCache(path) {
    if (${urls ? '__pendingUrlPromises.has(path) || ' : ''}__isPathProtected(path)) return;
    const bytes=__cachedEncodedEntries.get(path);
    if (bytes) __idleBytes.touch(bytes);
    ${urls ? 'const url=__cachedAssetUrls.get(path); if (url) __idleUrls.touch(url);' : ''}
  }
  ` : ''}
  function __changeCache(store,path,entry) {
    const old=store.get(path);
    if (!entry && !old) return;
    ${protectedPaths ? `const protectedPath=__isPathProtected(path);
    const before=protectedPath ? __pathBytes(path) : 0;` : ''}
    const delta=(entry?.byteLength ?? 0)-(old?.byteLength ?? 0);
    old?.queue?.remove(old);
    if (entry) {
      store.set(path,entry);
      ${protectedPaths ? 'if (!protectedPath)' : ''}
      ${urls ? 'if (!__pendingUrlPromises.has(path)) (store===__cachedAssetUrls ? __idleUrls : __idleBytes).touch(entry);' : '__idleBytes.touch(entry);'}
    } else store.delete(path);
    __cacheBytes+=delta;
    ${urls ? `if (store===__cachedAssetUrls) {
      __urlBytes+=delta;
      if (old && !entry) __releaseUrls(old);
    }` : ''}
    ${protectedPaths ? 'if (protectedPath) __pinnedBytes+=__pathBytes(path)-before;' : ''}
  }
  // Reclaim only private byte copies under soft pressure. Object URLs
  // may still be in use by image/audio consumers outside the broker.
  function __trimCache(goal,keepPath,soft) {
    // The soft pass exhausts eligible private copies before the hard
    // budget can require a URL revocation. Skip only the just-added key.
    const queue=${urls ? 'soft ? __idleBytes : __idleUrls' : '__idleBytes'};
    const store=${urls ? 'soft ? __cachedEncodedEntries : __cachedAssetUrls' : '__cachedEncodedEntries'};
    while (__cacheBytes>goal) {
      let entry=queue.first;
      if (entry && entry.path===keepPath) entry=entry.next;
      if (!entry) break;
      __changeCache(store,entry.path);
      if (soft) __trimmedCacheBytes+=entry.byteLength;
    }
  }
  function __evictUnprotectedEncodedCache(keepPath,keepUrl=keepPath) {
    if (__underPressure || __cacheBytes>=__maxEncodedCacheBytes*0.9)
      __trimCache(__maxEncodedCacheBytes*(__underPressure ? 0.5 : 0.75),keepPath,true);
    ${urls ? 'if (__cacheBytes>__maxEncodedCacheBytes) __trimCache(__maxEncodedCacheBytes,keepUrl,false);' : ''}
  }
  function __disposeCache(){
    ${urls ? `__pendingUrlPromises.clear();
    for (const entry of __cachedAssetUrls.values()) __releaseUrls(entry);
    __cachedAssetUrls.clear();
    __idleUrls.clear();` : ''}
    __cacheBytes=__urlBytes=__urlCount=__pinnedBytes=0;
    __cachedEncodedEntries.clear();
    __idleBytes.clear();
    ${protectedPaths ? `__pinnedPaths.clear();
    __leasesByToken.clear();
    __leasesByPath.clear();` : ''}
  }
`;
}

const PROTECTION=String.raw`
  const __pinnedPaths=new Set(), __leasesByToken=new Map(), __leasesByPath=new Map();
  let __leaseSeq = 1;
  function __isPathProtected(path) {
    return __pinnedPaths.has(path) || __leasesByPath.has(path);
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

`;

const URL_CACHE=String.raw`
  const __idleUrls=idleList(), __cachedAssetUrls=new Map(), __pendingUrlPromises=new Map();
  function __revokeBlobUrl(url) {
    if (typeof url === 'string' && url.startsWith('blob:') && typeof URL === 'function' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(url); } catch {}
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
`;

export const RELEASE_URLS=String.raw`
      const jobs=__pendingUrlPromises.get(clean);
      if (jobs) {
        __pendingUrlPromises.delete(clean);
        for (const job of jobs.values()) job.controller.abort();
      }
      __changeCache(__cachedAssetUrls,clean);
`;

export const URL_API=String.raw`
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
`;

export const PROTECTION_API=String.raw`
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
`;
