// Build guard: fail deployment rather than publish an incomplete offline app.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createPrecacheEntries} from './build-offline-shell.mjs';
const dist=path.resolve('dist');
const read=name=>fs.readFileSync(path.join(dist,name),'utf8');
const manifest=JSON.parse(read('manifest.webmanifest'));
const buildMeta=JSON.parse(read('build-meta.json'));
const worker=read('sw.js');
const index=read('index.html');
const manifestMatch=worker.match(/const manifest = (\[[^\n]+\]);/);
if(!manifestMatch)throw Error('Missing injected revision list');
const entries=JSON.parse(manifestMatch[1]);
// Reuse the generator's public-file inventory and required assets. Compare
// exact canonical URLs and digests, not arbitrary worker-text substrings.
// Never resolve paths from an unverified injected manifest.
const expected=createPrecacheEntries(dist);
if(!Array.isArray(entries)||entries.length!==expected.length)throw Error('Offline precache inventory count mismatch.');
for(let i=0;i<expected.length;i++){
  const actual=entries[i],entry=expected[i];
  if(!actual||typeof actual!=='object'||Array.isArray(actual)||Object.keys(actual).length!==2||
    actual.url!==entry.url||actual.revision!==entry.revision)
    throw Error('Offline precache entry mismatch: '+entry.url);
}
const urls=new Set(expected.map(entry=>entry.url));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
if(!urls.has('index.html'))throw Error('Missing offline launch shell');
for(const entry of entries.filter(entry=>/\.html?$/i.test(entry.url))){
  if(digest(fs.readFileSync(path.join(dist,'assets','offline-shell-'+entry.revision+'.bin')))!==entry.revision)throw Error('Offline HTML revision mismatch: '+entry.url);
}
if(manifest.start_url!=='/'||manifest.scope!=='/'||manifest.display!=='standalone')throw Error('Invalid PWA launch configuration');
if(!/rel=["']manifest["']/i.test(index))throw Error('Missing manifest link');
if(worker.includes('__WB_MANIFEST')||worker.includes('__STUDYVERSE_PRECACHE_MANIFEST'))throw Error('Service worker precache list was not injected');
if(worker.includes('__STUDYVERSE_BUILD_ID__'))throw Error('Service worker build identity was not injected');
if(!buildMeta||typeof buildMeta.buildId!=='string'||!/^[A-Za-z0-9._-]{1,64}$/.test(buildMeta.buildId))throw Error('Invalid build-meta.json buildId');
const workerIdMatches=[...worker.matchAll(/^const WORKER_BUILD_ID = ("[^"\r\n]*");$/gm)];
if(workerIdMatches.length!==1||JSON.parse(workerIdMatches[0][1])!==buildMeta.buildId)throw Error('Service worker build identity does not match build-meta.json');
if(buildMeta.precacheCount!==expected.length)throw Error('Offline build metadata precache count mismatch.');
if(/["']url["']\s*:\s*["']build-meta\.json["']/.test(worker))throw Error('build-meta.json must never enter precache manifest');
const fixturePath='tests/browser/p06-restart.html';
if(fs.existsSync(path.join(dist,fixturePath))||worker.includes(fixturePath))throw Error('Unexpected test fixture in production build.');
// Required engines, category hosts, icons and both SQLite WASM files are
// already checked by createPrecacheEntries. Check actual HTML asset links
// against the verified inventory, including the built application script.
const linkedAssets=Array.from(index.matchAll(/(?:src|href)=["']\/?(assets\/[^"']+)["']/g),match=>match[1]);
const scripts=Array.from(index.matchAll(/<script\b[^>]*\bsrc=["']\/?(assets\/[^"']+)["'][^>]*>/gi),match=>match[1]);
if(!scripts.some(asset=>/\.m?js$/i.test(asset)))throw Error('Missing application script');
for(const asset of new Set([...linkedAssets,...scripts])){
  // Vite emits URL paths; accept only exact generated canonical entries.
  if(!urls.has(asset))throw Error('Missing offline asset: '+asset);
}
execFileSync(process.execPath,['--check',path.join(dist,'sw.js')],{stdio:'inherit'});
console.log('Offline PWA build verified: manifest, launch shell, SQLite WASM, build metadata ('+buildMeta.buildId+'), and application bundles.');
