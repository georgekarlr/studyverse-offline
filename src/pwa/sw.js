// Production-only static app shell. The offline build step injects the revisioned asset list.
// No user data, authenticated requests, or network API responses enter this cache.
const manifest = self.__STUDYVERSE_PRECACHE_MANIFEST;
const WORKER_BUILD_ID = /* __STUDYVERSE_BUILD_ID__ */ null;
const CACHE_PREFIX = 'studyverse-offline-shell-v2-';
const origin = self.location.origin;
const urls = [...new Set(manifest.map(entry => new URL(typeof entry === 'string' ? entry : entry.url, origin).pathname))].filter(path =>
  path !== '/sw.js' && path !== '/build-meta.json' && !/^\/(?:api|auth)(?:\/|$)/.test(path) && !path.startsWith('/_')
);
const paths = new Set(urls);
const revisions = new Map(manifest.map(entry => [new URL(entry.url, origin).pathname, entry.revision]));
const hexDigest = bytes => crypto.subtle.digest('SHA-256', bytes).then(hash =>
  Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
);
const launch = '/';
// PlayCanvas stays in the revisioned build inventory, not the initial
// shell download. Only exact, versioned paths in this worker's manifest qualify.
const optionalRenderers = new Set(urls.filter(path =>
  /^\/assets\/studyverse-(?:playcanvas-\d+\.\d+\.\d+-modules-v5|ammo-\d+\.\d+\.\d+|basis-\d+\.\d+\.\d+-worker-v1)\.js$/.test(path)
));
const required = [...new Set([launch, ...urls.filter(path => !optionalRenderers.has(path))])];
const cacheName = crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({buildId:WORKER_BUILD_ID,manifest})))
  .then(hash => CACHE_PREFIX + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('').slice(0, 24) + '-verified-v2');

function validResponse(response, path) {
  if (!response.ok || response.type === 'opaque' || new URL(response.url || origin, origin).origin !== origin) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (path === '/' || /\.html?$/i.test(path)) return type.includes('text/html');
  if (/\.(js|mjs)$/i.test(path)) return /javascript|ecmascript/.test(type);
  if (/\.css$/i.test(path)) return type.includes('text/css');
  if (/\.wasm$/i.test(path)) return /application\/(wasm|octet-stream)/.test(type);
  return !type.includes('text/html');
}
async function matchesRevision(response,path) {
  if(!response || !validResponse(response,path))return false;
  const expected=revisions.get(path==='/'?'/index.html':path);
  return typeof expected==='string' && /^[a-f0-9]{64}$/.test(expected) &&
    await hexDigest(await response.clone().arrayBuffer())===expected;
}
async function fetchStatic(path) {
  const html = path === '/' || /\.html?$/i.test(path);
  const expected = revisions.get(path === '/' ? '/index.html' : path);
  if (!/^[a-f0-9]{64}$/.test(expected || '')) throw new Error('Invalid offline asset revision');
  const url = new URL(html ? '/assets/offline-shell-' + expected + '.bin' : path, origin);
  // Stable asset names may change between builds; use a revision-specific
  // network URL rather than a stale intermediary cache entry.
  if (!html) url.searchParams.set('__sv_revision', expected);
  let response;
  try {
    response = await fetch(url.href, {cache:'no-store',credentials:'omit',redirect:'error'});
  } catch (error) {
    // Diagnostic paths stay in DevTools, not user-facing status messages.
    console.warn('[StudyVerse offline] Asset network request failed', path, error);
    throw new Error('Offline asset network request failed', {cause:error});
  }
  if (!response.ok || response.type === 'opaque' || new URL(response.url || url.href).origin !== origin) {
    console.warn('[StudyVerse offline] Asset fetch failed', path, response.status);
    throw new Error('Offline asset request failed');
  }
  if (html) {
    const bytes = await response.arrayBuffer();
    if (await hexDigest(bytes) !== expected) {
      console.warn('[StudyVerse offline] HTML revision mismatch', path);
      throw new Error('Offline asset revision mismatch');
    }
    // This response has no redirect or alternate URL metadata.
    return new Response(bytes,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache, must-revalidate'}});
  }
  if (!await matchesRevision(response,path)) {
    console.warn('[StudyVerse offline] Asset revision or content type mismatch', path, response.status, response.headers.get('content-type'));
    throw new Error('Offline asset revision mismatch');
  }
  return response;
}

// Store optional renderers in the build-specific shell only. Concurrent IDE
// previews share the write but each fetch receives its own response body.
const rendererWrites = new Map();
async function prepareRenderer(cache, path, onlyIfPreviouslyUsed = false) {
  if (!optionalRenderers.has(path)) throw new Error('Unknown renderer');
  if (rendererWrites.has(path)) {
    await rendererWrites.get(path);
    if (onlyIfPreviouslyUsed || await cache.match(path)) return;
  }
  const write = (async () => {
    const current = await cache.match(path);
    if (await matchesRevision(current, path).catch(() => false)) return;
    let used = !!current;
    const name = await cacheName;
    for (const key of (await caches.keys()).reverse()) {
      if (!key.startsWith(CACHE_PREFIX) || key === name) continue;
      const previous = await caches.match(path, {cacheName:key});
      if (!previous) continue;
      used = true;
      if (await matchesRevision(previous, path).catch(() => false)) {
        await cache.put(path, previous);
        return;
      }
    }
    if (onlyIfPreviouslyUsed && !used) return;
    await cache.put(path, await fetchStatic(path));
  })();
  rendererWrites.set(path, write);
  try { await write; }
  finally { if (rendererWrites.get(path) === write) rendererWrites.delete(path); }
}
async function inspectCache(cache) {
  const keys = new Set(cache ? (await cache.keys()).map(request => new URL(request.url).pathname) : []);
  const cached = required.filter(path => keys.has(path)).length;
  const total = required.length;
  const ready = paths.has('/index.html') && paths.has('/sql-wasm.wasm') &&
    paths.has('/sql-wasm-browser.wasm') && cached === total;
  return {cached, total, ready};
}
async function publishProgress(phase, cached) {
  // Only aggregate static-cache counts; no filenames, account data or responses.
  // A failed notification must never interfere with cache preparation.
  try {
    const clients = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for (const client of clients) {
      try { client.postMessage({type:'STUDYVERSE_OFFLINE_PROGRESS', phase, cached, total:required.length}); } catch {}
    }
  } catch {}
}
let preparation = null;
let repairPreparation=null;
function prepareShell() {
  if(repairPreparation)return repairPreparation;
  if (!preparation) preparation = populateShell().finally(() => { preparation = null; });
  return preparation;
}
async function populateShell() {
  const name = await cacheName;
  const cache = await caches.open(name);
  const initial = await inspectCache(cache);
  if (initial.ready) return;
  try {
    await publishProgress('caching', initial.cached);
    // Store the same verified, canonical shell under both navigation keys.
    const home = await fetchStatic('/');
    await cache.put('/', home.clone());
    await cache.put('/index.html', home);
    await publishProgress('caching', (await inspectCache(cache)).cached);
    const remaining = required.filter(path => path !== '/' && path !== '/index.html');
    // Bounded batches keep installation responsive even on a slow connection.
    for (let offset = 0; offset < remaining.length; offset += 6) {
      // Drain all writes before deleting a failed cache; do not race cleanup.
      const results = await Promise.allSettled(remaining.slice(offset, offset + 6).map(async path => {
        const response = await fetchStatic(path);
        await cache.put(path, response);
      }));
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      await publishProgress('caching', (await inspectCache(cache)).cached);
    }
    // Carry installed optional renderers forward without downloading unused ones.
    for (const path of optionalRenderers) await prepareRenderer(cache, path, true);
    const final = await inspectCache(cache);
    await publishProgress('verifying', final.cached);
    if (!final.ready) throw new Error('Incomplete application cache');
  } catch (error) {
    await caches.delete(name);
    await publishProgress('failed', 0);
    throw error;
  }
}
// Explicit repair checks content, not just key presence. Only replace an
// invalid/missing static response after verifying its replacement.
function repairShell(){
  if(!repairPreparation)repairPreparation=(async()=>{
    if(preparation)await preparation.catch(()=>undefined);
    const cache=await caches.open(await cacheName);
    for(let offset=0;offset<required.length;offset+=4){
      const results=await Promise.allSettled(required.slice(offset,offset+4).map(async path=>{
        const existing=await cache.match(path);
        if(await matchesRevision(existing,path).catch(()=>false))return;
        const replacement=await fetchStatic(path);
        await cache.put(path,replacement);
      }));
      const failure=results.find(result=>result.status==='rejected');
      if(failure)throw failure.reason;
      await publishProgress('verifying',Math.min(offset+4,required.length));
    }
    // Explicit repair also prepares the complete renderer set for offline use.
    for (const path of optionalRenderers) await prepareRenderer(cache, path);
    if(!(await inspectCache(cache)).ready)throw new Error('Offline repair is incomplete');
  })().finally(()=>{repairPreparation=null;});
  return repairPreparation;
}
self.addEventListener('install', event => {
  event.waitUntil(prepareShell());
});
const PACKAGE_BUNDLE_CACHE = 'studyverse-package-bundles-v1';

async function syncPackageBundles(shellCache) {
  try {
    const pkgCache = await caches.open(PACKAGE_BUNDLE_CACHE);
    for (const path of urls) {
      if (optionalRenderers.has(path) || !/^\/assets\/studyverse-[^/]+\.js$/i.test(path)) continue;
      const match = await shellCache.match(path);
      if (match) await pkgCache.put(path, match.clone());
    }
  } catch {}
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const name = await cacheName;
    if (await caches.has(name)) {
      await syncPackageBundles(await caches.open(name));
    }
    // Activation may occur while the old page still executes. Defer pruning
    // until the new running application confirms its verified controller.
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  const type = event.data?.type;
  if (type === 'STUDYVERSE_PRUNE_SHELLS') {
    event.waitUntil((async()=>{
      try {
        if(event.data.buildId!==WORKER_BUILD_ID || self.registration.installing || self.registration.waiting)return;
        const requester=event.source;
        const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
        if(!requester || windows.length!==1 || windows[0].id!==requester.id)return;
        const name=await cacheName;
        const cache=await caches.has(name)?await caches.open(name):null;
        if(!(await inspectCache(cache)).ready)return;
        const previous=(await caches.keys()).filter(key=>key.startsWith(CACHE_PREFIX)&&key!==name);
        // Keep one previous verified shell as a compatibility fallback.
        for(const key of previous.slice(0,-1)){
          if(self.registration.installing||self.registration.waiting)return;
          if((await self.clients.matchAll({type:'window',includeUncontrolled:true})).length!==1)return;
          await caches.delete(key);
        }
      } catch {}
    })());
    return;
  }
  if (type === 'STUDYVERSE_SKIP_WAITING') {
    const port = event.ports && event.ports[0] ? event.ports[0] : null;
    event.waitUntil(
      (async () => {
        const name = await cacheName;
        const cache = await caches.has(name) ? await caches.open(name) : null;
        if (!(await inspectCache(cache)).ready) {
          if (port) port.postMessage({type: 'STUDYVERSE_SKIP_WAITING_REJECTED'});
          return;
        }
        // skipWaiting affects the entire origin, not just the requesting window.
        // Do not take over another tab/PWA that may still hold unsaved work.
        const requester = event.source;
        const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
        if (!requester || typeof requester.id !== 'string' ||
            !windows.some(client => client.id === requester.id) ||
            windows.some(client => client.id !== requester.id)) {
          if (port) port.postMessage({type: 'STUDYVERSE_SKIP_WAITING_REJECTED', reason:'other_clients'});
          return;
        }
        await self.skipWaiting();
        if (port) {
          try { port.postMessage({type: 'STUDYVERSE_SKIP_WAITING_ACK'}); } catch {}
        }
      })()
    );
    return;
  }
  if (!event.ports[0]) return;
  const port = event.ports[0];
  if (type === 'STUDYVERSE_CONSOLIDATE') {
    event.waitUntil((async()=>{
      try{
        const requester=event.source;
        const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
        const name=await cacheName;
        const cache=await caches.has(name)?await caches.open(name):null;
        if(!(await inspectCache(cache)).ready){
          port.postMessage({type:'STUDYVERSE_CONSOLIDATION_RESULT',ok:false});
          return;
        }
        if(!requester||typeof requester.id!=='string'||
           !windows.some(client=>client.id===requester.id)||
           windows.some(client=>client.id!==requester.id)){
          port.postMessage({type:'STUDYVERSE_CONSOLIDATION_RESULT',ok:false,reason:'other_clients'});
          return;
        }
        if(event.data.claim===true)await self.clients.claim();
        port.postMessage({type:'STUDYVERSE_CONSOLIDATION_RESULT',ok:true});
      }catch{port.postMessage({type:'STUDYVERSE_CONSOLIDATION_RESULT',ok:false});}
    })());
    return;
  }
  if (type === 'STUDYVERSE_BUILD_INFO') {
    port.postMessage({
      type: 'STUDYVERSE_BUILD_INFO',
      buildId: typeof WORKER_BUILD_ID === 'string' ? WORKER_BUILD_ID : null,
    });
    return;
  }
  if (type === 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES') {
    const requested = Array.isArray(event.data?.paths)
      ? event.data.paths.filter(p => typeof p === 'string' && p.startsWith('/'))
      : [];
    event.waitUntil((async () => {
      try {
        const name = await cacheName;
        const shellCache = await caches.has(name) ? await caches.open(name) : null;
        // Only the active build can prepare a single optional package from its own manifest.
        const prepare = event.data.prepareOptionalPath;
        if (prepare && shellCache && WORKER_BUILD_ID && event.data.buildId === WORKER_BUILD_ID &&
            optionalRenderers.has(prepare) && requested.includes(prepare)) {
          // Still report the other packages if the download or cache write fails.
          await prepareRenderer(shellCache, prepare).catch(() => {});
        }
        const pkgCache = await caches.has(PACKAGE_BUNDLE_CACHE) ? await caches.open(PACKAGE_BUNDLE_CACHE) : null;
        const cached = [];
        const missing = [];
        for (const p of requested) {
          const hit = (shellCache && await shellCache.match(p)) || (!optionalRenderers.has(p) && pkgCache && await pkgCache.match(p));
          if (hit && (!optionalRenderers.has(p) || await matchesRevision(hit,p))) cached.push(p);
          else missing.push(p);
        }
        port.postMessage({type: 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES', ok: missing.length === 0, cached, missing});
      } catch {
        port.postMessage({type: 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES', ok: false, cached: [], missing: requested});
      }
    })());
    return;
  }
  if (!['STUDYVERSE_OFFLINE_STATUS', 'STUDYVERSE_OFFLINE_PREPARE','STUDYVERSE_OFFLINE_REPAIR'].includes(type)) return;
  event.waitUntil((async () => {
    try {
      if (type === 'STUDYVERSE_OFFLINE_PREPARE') await prepareShell();
      if (type === 'STUDYVERSE_OFFLINE_REPAIR') await repairShell();
      const name = await cacheName;
      const shellCache = await caches.has(name) ? await caches.open(name) : null;
      if (shellCache) await syncPackageBundles(shellCache);
      const result = await inspectCache(shellCache);
      // Preserve the original one-response status contract for existing clients.
      port.postMessage({
        type: 'STUDYVERSE_OFFLINE_STATUS',
        ...result,
        buildId: typeof WORKER_BUILD_ID === 'string' ? WORKER_BUILD_ID : null,
      });
    } catch {
      port.postMessage({type: 'STUDYVERSE_OFFLINE_STATUS', ready: false});
    }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== origin || request.headers.has('Authorization')) return;
  if (/^\/(?:api|auth)(?:\/|$)/.test(url.pathname)) return;
  if (url.pathname === '/build-meta.json') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() =>
        new Response(JSON.stringify({ error: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        })
      )
    );
    return;
  }
  if (request.mode === 'navigate') {
    // Cache-first launch: a fully installed shell must work even when DNS fails.
    // Do not turn a navigation to another actual static HTML asset into the app.
    const target = paths.has(url.pathname) && /\.html?$/i.test(url.pathname) ? url.pathname : '/';
    event.respondWith((async () => {
      const cache = await caches.open(await cacheName);
      const cached = await cache.match(target);
      if (cached) {
        if(target!=='/' || url.pathname==='/')return cached;
        // Serve the cached shell as a fresh navigation response, not as a
        // response carrying the root document's URL/redirect metadata.
        // The requested deep path remains the browser's location.
        const headers=new Headers(cached.headers);
        headers.delete('location');
        headers.delete('content-encoding');
        headers.delete('content-length');
        headers.delete('content-range');
        headers.set('Cache-Control','no-cache, must-revalidate');
        return new Response(cached.body,{status:200,headers});
      }
      return fetch(request);
    })());
    return;
  }
  if (url.search || url.pathname === '/sw.js') return;
  if (optionalRenderers.has(url.pathname)) {
    event.respondWith((async () => {
      try {
        const cache = await caches.open(await cacheName);
        await prepareRenderer(cache, url.pathname);
        const renderer = await cache.match(url.pathname);
        if (renderer) return renderer;
      } catch { /* Never fall back to unverified JavaScript. */ }
      return new Response('Renderer unavailable. Reconnect and repair offline access.', {status:503});
    })());
    return;
  }
  if (paths.has(url.pathname) || /^\/assets\/studyverse-[^/]+\.js$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(await cacheName);
      const direct = await cache.match(url.pathname);
      if (direct) return direct;
      if (/^\/assets\/studyverse-[^/]+\.js$/i.test(url.pathname) && await caches.has(PACKAGE_BUNDLE_CACHE)) {
        const pkgCache = await caches.open(PACKAGE_BUNDLE_CACHE);
        const preserved = await pkgCache.match(url.pathname);
        if (preserved) return preserved;
      }
      if (!paths.has(url.pathname)) {
        return new Response('Missing offline package bundle.', {status: 503, statusText: 'Offline Package Missing'});
      }
      try {
        const res = await fetch(request);
        if (validResponse(res, url.pathname)) return res;
        return new Response('Invalid offline asset response.', {status: 503, statusText: 'Offline Asset Invalid'});
      } catch {
        return new Response('Offline asset is unavailable in cache.', {status: 503, statusText: 'Offline Cache Miss'});
      }
    })());
    return;
  }
  if (/^\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      for (const key of (await caches.keys()).filter(key => key.startsWith(CACHE_PREFIX)).reverse()) {
        const cached = await (await caches.open(key)).match(url.pathname);
        if (cached) return cached;
      }
      return fetch(request);
    })());
  }
});
