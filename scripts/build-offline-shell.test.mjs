import assert from 'node:assert/strict';
import test from 'node:test';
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
