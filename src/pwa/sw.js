// Production-only static app shell. The offline build step injects the revisioned asset list.
// No user data, authenticated requests, or network API responses enter this cache.
const manifest = self.__STUDYVERSE_PRECACHE_MANIFEST;
const CACHE_PREFIX = 'studyverse-offline-shell-v2-';
const origin = self.location.origin;
const urls = [...new Set(manifest.map(entry => new URL(typeof entry === 'string' ? entry : entry.url, origin).pathname))].filter(path =>
  path !== '/sw.js' && !/^\/(?:api|auth)(?:\/|$)/.test(path) && !path.startsWith('/_')
);
const paths = new Set(urls);
const launch = '/';
const required = [...new Set([launch, ...urls])];
const cacheName = crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(manifest)))
  .then(hash => CACHE_PREFIX + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('').slice(0, 24));

function validResponse(response, path) {
  if (!response.ok || response.type === 'opaque' || new URL(response.url || origin, origin).origin !== origin) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (path === '/' || /\.html?$/i.test(path)) return type.includes('text/html');
  if (/\.(js|mjs)$/i.test(path)) return /javascript|ecmascript/.test(type);
  if (/\.css$/i.test(path)) return type.includes('text/css');
  if (/\.wasm$/i.test(path)) return /application\/(wasm|octet-stream)/.test(type);
  return !type.includes('text/html');
}
async function fetchStatic(path) {
  const response = await fetch(new URL(path, origin).href, {cache: 'reload', credentials: 'omit'});
  if (!validResponse(response, path)) throw new Error('Invalid offline asset: ' + path);
  return response;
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
function prepareShell() {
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
    // Cache the actual launch URL, rather than depend on an index.html redirect.
    const home = await fetchStatic('/');
    await cache.put('/', home.clone());
    await cache.put('/index.html', home);
    await publishProgress('caching', (await inspectCache(cache)).cached);
    const remaining = urls.filter(path => path !== '/' && path !== '/index.html');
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
    const final = await inspectCache(cache);
    await publishProgress('verifying', final.cached);
    if (!final.ready) throw new Error('Incomplete application cache');
  } catch (error) {
    await caches.delete(name);
    await publishProgress('failed', 0);
    throw error;
  }
}
self.addEventListener('install', event => {
  event.waitUntil(prepareShell().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const name = await cacheName;
    // Retain at most one previous version for already-open tabs with hashed chunks.
    const names = await caches.keys();
    const previous = names.filter(key => key.startsWith(CACHE_PREFIX) && key !== name);
    await Promise.all(previous.slice(0, -1).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (!['STUDYVERSE_OFFLINE_STATUS', 'STUDYVERSE_OFFLINE_PREPARE'].includes(event.data?.type) || !event.ports[0]) return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    try {
      if (event.data.type === 'STUDYVERSE_OFFLINE_PREPARE') await prepareShell();
      const name = await cacheName;
      const result = await inspectCache(await caches.has(name) ? await caches.open(name) : null);
      // Preserve the original one-response status contract for existing clients.
      port.postMessage({type: 'STUDYVERSE_OFFLINE_STATUS', ...result});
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
  if (request.mode === 'navigate') {
    // Cache-first launch: a fully installed shell must work even when DNS fails.
    // Do not turn a navigation to another actual static HTML asset into the app.
    const target = paths.has(url.pathname) && /\.html?$/i.test(url.pathname) ? url.pathname : '/';
    event.respondWith((async () => {
      const cache = await caches.open(await cacheName);
      const cached = await cache.match(target);
      if (cached) return cached;
      return fetch(request);
    })());
    return;
  }
  if (url.search || url.pathname === '/sw.js') return;
  if (paths.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(await cacheName);
      return await cache.match(url.pathname) || fetch(request);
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
