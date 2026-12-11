// Build guard: fail deployment rather than publish an incomplete offline app.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const dist=path.resolve('dist');
const read=name=>fs.readFileSync(path.join(dist,name),'utf8');
const manifest=JSON.parse(read('manifest.webmanifest'));
const buildMeta=JSON.parse(read('build-meta.json'));
const worker=read('sw.js');
const index=read('index.html');
const manifestMatch=worker.match(/const manifest = (\[[^\n]+\]);/);
if(!manifestMatch)throw Error('Missing injected revision list');
const entries=JSON.parse(manifestMatch[1]);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const entry of entries){
  const asset=entry.url.split('/').map(decodeURIComponent).join('/');
  if(digest(fs.readFileSync(path.join(dist,asset)))!==entry.revision)throw Error('Offline asset revision mismatch: '+asset);
}
if(!entries.some(entry=>entry.url==='index.html'))throw Error('Missing offline launch shell');
for(const entry of entries.filter(entry=>/\.html?$/i.test(entry.url))){
  if(digest(fs.readFileSync(path.join(dist,'assets','offline-shell-'+entry.revision+'.bin')))!==entry.revision)throw Error('Offline HTML revision mismatch: '+entry.url);
}
if(manifest.start_url!=='/'||manifest.scope!=='/'||manifest.display!=='standalone')throw Error('Invalid PWA launch configuration');
if(!/rel=["']manifest["']/i.test(index))throw Error('Missing manifest link');
if(worker.includes('__WB_MANIFEST')||worker.includes('__STUDYVERSE_PRECACHE_MANIFEST'))throw Error('Service worker precache list was not injected');
if(worker.includes('__STUDYVERSE_BUILD_ID__'))throw Error('Service worker build identity was not injected');
if(!buildMeta||typeof buildMeta.buildId!=='string'||!/^[A-Za-z0-9._-]{1,64}$/.test(buildMeta.buildId))throw Error('Invalid build-meta.json buildId');
if(!worker.includes(JSON.stringify(buildMeta.buildId)))throw Error('Service worker build identity does not match build-meta.json');
if(/["']url["']\s*:\s*["']build-meta\.json["']/.test(worker))throw Error('build-meta.json must never enter precache manifest');
const fixturePath='tests/browser/p06-restart.html';
if(fs.existsSync(path.join(dist,fixturePath))||worker.includes(fixturePath))throw Error('Unexpected test fixture in production build.');
const assets=[
  'index.html',
  'sql-wasm.wasm',
  'sql-wasm-browser.wasm',
  'assets/studyverse-three-0.183.2.js',
  'assets/studyverse-three-addons-0.183.2.js',
  'assets/studyverse-babylon-9.32.0.js',
  'assets/studyverse-babylon-loaders-9.32.0.js',
  'assets/studyverse-babylon-gui-9.32.0.js',
  'assets/studyverse-babylon-materials-9.32.0.js',
  'assets/studyverse-pixi-8.23.0.js',
  'assets/studyverse-matter-0.20.0.js',
  'assets/studyverse-howler-2.2.4.js',
  'assets/studyverse-rapier2d-0.21.0.js',
  'assets/studyverse-rapier3d-0.21.0.js',
  'assets/studyverse-session-host-v1.js',
  'assets/studyverse-adventure-host-v1.js',
  'assets/studyverse-independent-host-v1.js',
  ...Array.from(index.matchAll(/(?:src|href)=["']\/?(assets\/[^"']+)["']/g),match=>match[1])
];
if(!assets.some(asset=>/\.js$/.test(asset)))throw Error('Missing application script');
for(const asset of new Set(assets)){
  if(!fs.statSync(path.join(dist,asset)).isFile()||!worker.includes(asset))throw Error('Missing offline asset: '+asset);
}
execFileSync(process.execPath,['--check',path.join(dist,'sw.js')],{stdio:'inherit'});
console.log('Offline PWA build verified: manifest, launch shell, SQLite WASM, build metadata ('+buildMeta.buildId+'), and application bundles.');
