// Build guard: fail deployment rather than publish an incomplete offline app.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const dist=path.resolve('dist');
const read=name=>fs.readFileSync(path.join(dist,name),'utf8');
const manifest=JSON.parse(read('manifest.webmanifest'));
const worker=read('sw.js');
const index=read('index.html');
if(manifest.start_url!=='/'||manifest.scope!=='/'||manifest.display!=='standalone')throw Error('Invalid PWA launch configuration');
if(!/rel=["']manifest["']/i.test(index))throw Error('Missing manifest link');
if(worker.includes('__WB_MANIFEST')||worker.includes('__STUDYVERSE_PRECACHE_MANIFEST'))throw Error('Service worker precache list was not injected');
const fixturePath='tests/browser/p06-restart.html';
const fixture=process.env.STUDYVERSE_P06_RESTART_FIXTURE==='1';
if(fs.existsSync(path.join(dist,fixturePath))!==fixture||worker.includes(fixturePath)!==fixture)throw Error('P06 restart fixture inclusion does not match the isolated build flag.');
const assets=['index.html','sql-wasm.wasm','sql-wasm-browser.wasm','assets/studyverse-three-0.183.2.js','assets/studyverse-babylon-9.32.0.js','assets/studyverse-session-host-v1.js','assets/studyverse-adventure-host-v1.js','assets/studyverse-independent-host-v1.js',...Array.from(index.matchAll(/(?:src|href)=["']\/?(assets\/[^"']+)["']/g),match=>match[1])];
if(!assets.some(asset=>/\.js$/.test(asset)))throw Error('Missing application script');
for(const asset of new Set(assets)){
  if(!fs.statSync(path.join(dist,asset)).isFile()||!worker.includes(asset))throw Error('Missing offline asset: '+asset);
}
execFileSync(process.execPath,['--check',path.join(dist,'sw.js')],{stdio:'inherit'});
console.log('Offline PWA build verified: manifest, launch shell, SQLite WASM and application bundles.');
