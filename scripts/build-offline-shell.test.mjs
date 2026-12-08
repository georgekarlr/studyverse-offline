import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync,truncateSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createPrecacheEntries,writeOfflineShell} from './build-offline-shell.mjs';

const required=['index.html','manifest.webmanifest','studyverse-icon.svg','apple-touch-icon.png','pwa-192x192.png','pwa-512x512.png','pwa-maskable-512x512.png','sql-wasm.wasm','sql-wasm-browser.wasm','assets/studyverse-three-0.183.2.js','assets/studyverse-babylon-9.32.0.js','assets/studyverse-session-host-v1.js','assets/studyverse-adventure-host-v1.js'];
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'studyverse-offline-shell-')),dist=join(root,'dist');
  mkdirSync(dist);
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const put=(path,value=path)=>{const absolute=join(dist,path);mkdirSync(dirname(absolute),{recursive:true});writeFileSync(absolute,value);return absolute;};
  for(const path of required)put(path);
  return {root,dist,put};
}
test('offline manifest is deterministic, hashes exact public bytes and excludes non-public paths',t=>{
  const {dist,put}=fixture(t);
  put('assets/a b.js','first');put('assets/z.css');put('api/account.json');put('auth/token.json');put('v1/me.json');put('_routes.json');put('assets/.secret.json');put('assets/script.js.map');put('dev-sw.js');put('sw.js');put('tests/browser/unrelated.html');
  const before=createPrecacheEntries(dist);
  assert.deepEqual(before,createPrecacheEntries(dist));
  assert.deepEqual(before.map(e=>e.url),[...required,'assets/a b.js','assets/z.css'].sort().map(p=>p.split('/').map(encodeURIComponent).join('/')));
  assert.ok(before.every(e=>/^[a-f0-9]{64}$/.test(e.revision)));
  put('assets/a b.js','second');
  const after=createPrecacheEntries(dist);
  assert.deepEqual(after.filter(e=>e.url!=='assets/a%20b.js'),before.filter(e=>e.url!=='assets/a%20b.js'));
  assert.notEqual(after.find(e=>e.url==='assets/a%20b.js').revision,before.find(e=>e.url==='assets/a%20b.js').revision);
});
test('fixture page is required only for isolated build and forbidden in ordinary build',t=>{
  const {dist,put}=fixture(t);
  assert.throws(()=>createPrecacheEntries(dist,true),/Missing required offline asset/);
  put('tests/browser/p06-restart.html');put('tests/browser/unrelated.html');
  assert.throws(()=>createPrecacheEntries(dist,false),/Unexpected release-candidate/);
  assert.ok(createPrecacheEntries(dist,true).some(e=>e.url==='tests/browser/p06-restart.html'));
  assert.ok(!createPrecacheEntries(dist,true).some(e=>e.url==='tests/browser/unrelated.html'));
});
test('missing required assets, oversized cacheable assets and symlinks fail closed',t=>{
  const {root,dist,put}=fixture(t);
  const huge=put('assets/huge.js');truncateSync(huge,16*1024*1024+1);
  assert.throws(()=>createPrecacheEntries(dist),/exceeds 16 MiB/);
  rmSync(huge);symlinkSync(join(root,'outside'),join(dist,'assets/link.js'));
  assert.throws(()=>createPrecacheEntries(dist),/symbolic link/);
  rmSync(join(dist,'assets/link.js'));rmSync(join(dist,'sql-wasm.wasm'));
  assert.throws(()=>createPrecacheEntries(dist),/Missing required offline asset: sql-wasm.wasm/);
});
test('injects exactly one marker, keeps worker behavior and excludes generated worker from cache',t=>{
  const {root,dist}=fixture(t),source=join(root,'worker.js');
  writeFileSync(source,'const manifest = self.__STUDYVERSE_PRECACHE_MANIFEST;\nself.addEventListener("install",()=>{});');
  const entries=writeOfflineShell(dist,source);
  const worker=readFileSync(join(dist,'sw.js'),'utf8');
  assert.ok(worker.includes(JSON.stringify(entries)));assert.ok(worker.includes('self.addEventListener("install",()=>{});'));
  assert.ok(!worker.includes('__STUDYVERSE_PRECACHE_MANIFEST'));
  assert.deepEqual(writeOfflineShell(dist,source),entries);
  writeFileSync(source,'no marker');assert.throws(()=>writeOfflineShell(dist,source),/exactly one/);
});

// Exercise the real worker source with an isolated cache and client transport.
function workerFixture({failPath = null} = {}) {
  const origin='https://offline.example', handlers=new Map(), notices=[], stores=new Map();
  const paths=['/index.html','/sql-wasm.wasm','/sql-wasm-browser.wasm','/assets/main.js','/assets/main.css'];
  const self={location:{origin},__STUDYVERSE_PRECACHE_MANIFEST:paths.map(url=>({url,revision:'test'})),
    addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>{},
    clients:{matchAll:async()=>[{postMessage:value=>notices.push(value)}],claim:async()=>{}}};
  const caches={
    async open(name){
      if(!stores.has(name))stores.set(name,new Map());
      const entries=stores.get(name);
      return {keys:async()=>[...entries.keys()].map(path=>({url:origin+path})),
        put:async(path,value)=>{entries.set(path,value);}};
    },
    async has(name){return stores.has(name);},
    async delete(name){return stores.delete(name);},
    async keys(){return [...stores.keys()];}
  };
  const fetch=async url=>{
    const path=new URL(url).pathname;
    if(path===failPath)throw Error('network interrupted');
    const type=path==='/'||path.endsWith('.html')?'text/html':path.endsWith('.wasm')?'application/wasm':path.endsWith('.css')?'text/css':'application/javascript';
    return {ok:true,type:'basic',url,headers:{get:()=>type},clone(){return this;}};
  };
  vm.runInNewContext(readFileSync(new URL('../src/pwa/sw.js',import.meta.url),'utf8'),{self,caches,fetch,crypto:webcrypto,TextEncoder,URL});
  const dispatch=(name,extras={})=>new Promise((resolve,reject)=>{
    handlers.get(name)({...extras,waitUntil:task=>Promise.resolve(task).then(resolve,reject)});
  });
  async function status(){
    const replies=[];
    await dispatch('message',{data:{type:'STUDYVERSE_OFFLINE_STATUS'},ports:[{postMessage:message=>replies.push(message)}]});
    assert.equal(replies.length,1);
    return replies[0];
  }
  return {install:()=>dispatch('install'),status,notices,stores,total:paths.length+1};
}
test('worker reports actual aggregate cached assets, then verifies readiness using the original status contract',async()=>{
  const worker=workerFixture();
  const initial=await worker.status();
  assert.equal(initial.ready,false);assert.equal(initial.cached,0);
  await worker.install();
  assert.equal(worker.notices[0].cached,0);
  assert.equal(worker.notices[1].cached,2); // Launch and index aliases.
  assert.ok(worker.notices.every(message=>message.total===worker.total&&message.cached<=message.total));
  assert.equal(worker.notices.at(-1).phase,'verifying');
  assert.equal(worker.notices.at(-1).cached,worker.total);
  const final=await worker.status();
  assert.equal(final.type,'STUDYVERSE_OFFLINE_STATUS');
  assert.equal(final.ready,true);
  assert.equal(final.cached,final.total);
  const entries=[...worker.stores.values()][0];
  entries.delete('/sql-wasm.wasm');
  const partial=await worker.status();
  assert.equal(partial.ready,false);assert.equal(partial.cached,worker.total-1);
});
test('failed asset batch drains writes, deletes incomplete cache and reports failure rather than ready',async()=>{
  const worker=workerFixture({failPath:'/assets/main.js'});
  await assert.rejects(worker.install(),/network interrupted/);
  assert.equal(worker.stores.size,0);
  assert.equal(worker.notices.at(-1).phase,'failed');
  assert.equal(worker.notices.at(-1).cached,0);
  const final=await worker.status();
  assert.equal(final.ready,false);assert.equal(final.cached,0);
});
