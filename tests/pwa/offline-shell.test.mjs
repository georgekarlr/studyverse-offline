import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {BASIS_PATH,AMMO_PATH,LOCAL_PLAYCANVAS_PATH} from '../../src/engine/runtime/playCanvasPackage.js';

const workerSource=readFileSync(new URL('../../src/pwa/sw.js',import.meta.url),'utf8');
const origin='https://studyverse.example';
const html='<!doctype html><html><body>Verified build</body></html>';
const nestedPath='/assets/aistudio/nested.html';
const nestedHtml='<!doctype html><html><body>Nested offline document</body></html>';
const assets={
  'index.html':html,
  [nestedPath.slice(1)]:nestedHtml,
  'sql-wasm.wasm':'sqlite',
  'sql-wasm-browser.wasm':'sqlite-browser',
  [BASIS_PATH.slice(1)]:'/* Optional Basis */',
  [AMMO_PATH.slice(1)]:'/* Optional Ammo */',
  [LOCAL_PLAYCANVAS_PATH.slice(1)]:'/* AppBase */',
  'assets/studyverse-test.js':'export const ready=true;',
};
const digest=value=>createHash('sha256').update(value).digest('hex');
const entries=Object.entries(assets).map(([url,bytes])=>({url,revision:digest(bytes)}));
const shellPath='/assets/offline-shell-'+digest(html)+'.bin';
const nestedBinary='/assets/offline-shell-'+digest(nestedHtml)+'.bin';
const oldCache='studyverse-offline-shell-v2-old';
const olderCache='studyverse-offline-shell-v2-older';

function fixture({badShell=false,badAsset=false,badNested=false,networkFailure=false,windows=[{id:'window-a'}]}={}){
  const stores=new Map();
  const handlers=new Map();
  const requested=[];
  const registration={installing:null,waiting:null};
  const caches={
    async open(name){
      if(!stores.has(name))stores.set(name,new Map());
      const map=stores.get(name);
      const key=value=>new URL(typeof value==='string'?value:value.url,origin).href;
      return {
        async keys(){return [...map.keys()].map(url=>new Request(url));},
        async match(value){return map.get(key(value))?.clone();},
        async put(value,response){map.set(key(value),response.clone());},
      };
    },
    async match(path,{cacheName}){return stores.get(cacheName)?.get(new URL(path,origin).href)?.clone();},
    async has(name){return stores.has(name);},
    async keys(){return [...stores.keys()];},
    async delete(name){return stores.delete(name);},
  };
  const context=vm.createContext({
    self:{
      location:{origin},
      registration,
      clients:{matchAll:async()=>windows,claim:async()=>{}},
      addEventListener:(type,handler)=>handlers.set(type,handler),
    },
    caches,crypto:webcrypto,TextEncoder,URL,Request,Response,Headers,
    console:{warn(){}},
    fetch:async value=>{
      const url=new URL(value);
      requested.push(url);
      // Root HTML is deliberately changed by the hosting layer.
      if(url.pathname==='/')return new Response('<html>Injected</html>',{headers:{'Content-Type':'text/html'}});
      if(url.pathname===shellPath)return new Response(badShell?'corrupted':html,{headers:{'Content-Type':'application/octet-stream'}});
      if(url.pathname===nestedPath)throw new TypeError('Failed to fetch: canonical redirect');
      if(url.pathname===nestedBinary)return new Response(badNested?'corrupted':nestedHtml,{headers:{'Content-Type':'application/octet-stream'}});
      if(networkFailure&&url.pathname.endsWith('.js'))throw new TypeError('Failed to fetch');
      const key=url.pathname.slice(1);
      if(!(key in assets))return new Response('not found',{status:404});
      assert.equal(url.searchParams.get('__sv_revision'),digest(assets[key]));
      const type=key.endsWith('.wasm')?'application/wasm':'application/javascript';
      return new Response(badAsset&&key.endsWith('.js')?'stale':assets[key],{headers:{'Content-Type':type}});
    },
  });
  vm.runInContext(workerSource.replace('self.__STUDYVERSE_PRECACHE_MANIFEST',JSON.stringify(entries))
    .replace('/* __STUDYVERSE_BUILD_ID__ */ null','"test-build"'),context);
  const invoke=(type,fields={})=>{
    let pending;
    handlers.get(type)({...fields,waitUntil:p=>{pending=p;}});
    return pending;
  };
  return {caches,requested,registration,windows,install:()=>invoke('install'),invoke,cacheName:()=>vm.runInContext('cacheName',context)};
}

test('install verifies the canonical shell without fetching the transformed root',async()=>{
  const f=fixture();
  await f.install();
  const cache=await f.caches.open(await f.cacheName());
  for(const path of ['/','/index.html']){
    const response=await cache.match(path);
    assert.equal(await response.text(),html);
    assert.match(response.headers.get('content-type'),/text\/html/);
  }
  assert.equal(f.requested.some(url=>url.pathname==='/'),false);
  assert.equal(f.requested.filter(url=>url.pathname===shellPath).length,1);
});

for (const path of [LOCAL_PLAYCANVAS_PATH,AMMO_PATH,BASIS_PATH]) {
  test('Offline preparation verifies the optional renderer '+path,async()=>{
    const f=fixture();
    const old=await f.caches.open(oldCache);
    await old.put(path.replace(/\d+\.\d+\.\d+/,'0.0.0'),new Response('previous renderer'));
    await f.install();
    assert.ok(!f.requested.some(url=>url.pathname===path));
    const messages=[];
    const prepare=()=>f.invoke('message',{data:{type:'STUDYVERSE_OFFLINE_VERIFY_PACKAGES',
      paths:[path],prepareOptionalPath:path,buildId:'test-build'},ports:[{postMessage:m=>messages.push(m)}]});
    await prepare();
    assert.equal(messages.at(-1).ok,true);
    const cache=await f.caches.open(await f.cacheName());
    assert.equal(await (await cache.match(path)).text(),assets[path.slice(1)]);
    await prepare();
    assert.equal(f.requested.filter(url=>url.pathname===path).length,1);
    assert.equal(f.requested.filter(url=>[BASIS_PATH,AMMO_PATH,LOCAL_PLAYCANVAS_PATH].includes(url.pathname)).length,1);
  });
}

test('nested HTML bypasses canonical redirects and preserves verified document bytes',async()=>{
  const f=fixture();
  await f.install();
  const cache=await f.caches.open(await f.cacheName());
  const response=await cache.match(nestedPath);
  assert.equal(await response.text(),nestedHtml);
  assert.match(response.headers.get('content-type'),/text\/html/);
  assert.equal(f.requested.some(url=>url.pathname===nestedPath),false);
  assert.equal(f.requested.filter(url=>url.pathname===nestedBinary).length,1);
  // Repair follows the same verified, redirect-free download path.
  await cache.put(nestedPath,new Response('damaged',{headers:{'Content-Type':'text/html'}}));
  const messages=[];
  await f.invoke('message',{data:{type:'STUDYVERSE_OFFLINE_REPAIR'},ports:[{postMessage:m=>messages.push(m)}]});
  assert.equal(messages.at(-1).ready,true);
  assert.equal(await (await cache.match(nestedPath)).text(),nestedHtml);
});

test('network failure rejects the candidate without removing the existing shell',async()=>{
  const f=fixture({networkFailure:true});
  const previous=await f.caches.open(oldCache);
  await previous.put('/',new Response('previous'));
  await assert.rejects(f.install(),/Offline asset network request failed/);
  assert.equal(await f.caches.has(await f.cacheName()),false);
  assert.equal(await (await previous.match('/')).text(),'previous');
});

for(const failure of ['badShell','badAsset','badNested']){
  test(failure+' rejects installation and preserves the previous shell',async()=>{
    const f=fixture({[failure]:true});
    const previous=await f.caches.open(oldCache);
    await previous.put('/',new Response('previous'));
    await assert.rejects(f.install(),/Offline asset revision mismatch/);
    assert.equal(await f.caches.has(await f.cacheName()),false);
    assert.equal(await (await previous.match('/')).text(),'previous');
  });
}

test('explicit repair uses the verified binary shell for a damaged navigation response',async()=>{
  const f=fixture();
  await f.install();
  const cache=await f.caches.open(await f.cacheName());
  await cache.put('/',new Response('damaged',{headers:{'Content-Type':'text/html'}}));
  const messages=[];
  await f.invoke('message',{data:{type:'STUDYVERSE_OFFLINE_REPAIR'},ports:[{postMessage:m=>messages.push(m)}]});
  assert.equal(messages.at(-1).ready,true);
  assert.equal(await (await cache.match('/')).text(),html);
});

test('pruning preserves a fallback, unrelated caches and any installing worker',async()=>{
  const f=fixture();
  await f.caches.open(olderCache);
  await f.caches.open(oldCache);
  await f.caches.open('unrelated-cache');
  await f.install();
  const prune=()=>f.invoke('message',{data:{type:'STUDYVERSE_PRUNE_SHELLS',buildId:'test-build'},source:{id:'window-a'}});
  f.registration.installing={};
  await prune();
  assert.equal(await f.caches.has(olderCache),true);
  f.registration.installing=null;
  f.windows.push({id:'window-b'});
  await prune();
  assert.equal(await f.caches.has(olderCache),true);
  f.windows.pop();
  await prune();
  assert.equal(await f.caches.has(olderCache),false);
  assert.equal(await f.caches.has(oldCache),true);
  assert.equal(await f.caches.has('unrelated-cache'),true);
  assert.equal(await f.caches.has(await f.cacheName()),true);
});
