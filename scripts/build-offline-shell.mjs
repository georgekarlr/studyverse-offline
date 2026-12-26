// Build-time only. The existing worker owns cache installation, verification,
// activation and routing; no Workbox runtime is used. Only public build output
// is eligible, never source directories, authenticated responses or user data.
import {createHash} from 'node:crypto';
import {readdirSync,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {join,extname} from 'node:path';

const marker='self.__STUDYVERSE_PRECACHE_MANIFEST';
const buildIdMarker='/* __STUDYVERSE_BUILD_ID__ */ null';
const fixturePath='tests/browser/p06-restart.html';
const allowedExtensions=new Set(['.js','.mjs','.css','.html','.ico','.png','.svg','.wasm','.woff','.woff2','.webmanifest','.json','.jpg','.jpeg','.webp','.gif','.ttf','.otf']);
const required=[
  'index.html',
  'manifest.webmanifest',
  'studyverse-icon.svg',
  'apple-touch-icon.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'sql-wasm.wasm',
  'sql-wasm-browser.wasm',
  'assets/studyverse-three-0.183.2.js',
  'assets/studyverse-three-addons-0.183.2.js',
  // Required in the release inventory. The worker downloads these only on demand.
  'assets/studyverse-three-webgpu-0.183.2.js',
  'assets/studyverse-playcanvas-2.10.0.js',
  'assets/studyverse-decoders-0.183.2.js',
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
];
const maxBytes=16*1024*1024;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;

function normalizeEnvBuildId(raw){
  if(typeof raw!=='string')return null;
  const trimmed=raw.trim();
  if(!trimmed)return null;
  const cleaned=trimmed.replace(/[^A-Za-z0-9._-]/g,'');
  if(!cleaned)return null;
  return /^[a-f0-9]{20,64}$/i.test(cleaned)?cleaned.slice(0,12):cleaned.slice(0,48);
}

export function resolveBuildMetadata(rootDir=process.cwd()){
  const envBuildId=normalizeEnvBuildId(
    process.env.VITE_STUDYVERSE_BUILD_ID||
    process.env.CF_PAGES_COMMIT_SHA||
    process.env.GITHUB_SHA||
    process.env.COMMIT_REF
  );
  const builtAt=new Date().toISOString();
  if(envBuildId){
    return{buildId:envBuildId,builtAt};
  }
  const hasher=createHash('sha256');
  const rootFiles=['package.json','index.html','vite.config.ts','tsconfig.json'];
  for(const rel of rootFiles){
    const abs=join(rootDir,rel);
    try{
      if(lstatSync(abs).isFile()){
        hasher.update(rel+'\0');
        hasher.update(readFileSync(abs));
      }
    }catch{}
  }
  for(const dirName of ['src','public','scripts']){
    const base=join(rootDir,dirName);
    const walk=(dir,prefix)=>{
      let names=[];
      try{names=readdirSync(dir).sort(order);}catch{return;}
      for(const name of names){
        if(name.startsWith('.'))continue;
        const abs=join(dir,name);
        const rel=prefix+name;
        const stat=lstatSync(abs);
        if(stat.isSymbolicLink())continue;
        if(stat.isDirectory()){walk(abs,rel+'/');continue;}
        if(!stat.isFile())continue;
        hasher.update(rel+'\0');
        hasher.update(readFileSync(abs));
      }
    };
    walk(base,dirName+'/');
  }
  return{
    buildId:'sv-'+hasher.digest('hex').slice(0,12),
    builtAt,
  };
}

function permitted(path){
  const segments=path.split('/');
  if(segments.some(s=>s.startsWith('.')||s.startsWith('_')))return false;
  if(['api','auth','v1'].includes(segments[0]))return false;
  if(segments[0]==='tests')return false;
  if(path==='sw.js'||path==='dev-sw.js'||path==='build-meta.json')return false;
  return allowedExtensions.has(extname(path).toLowerCase());
}
export function createPrecacheEntries(dist){
  const paths=[];
  function scan(directory,prefix=''){
    for(const name of readdirSync(directory).sort(order)){
      const path=prefix+name,absolute=join(directory,name);
      // Reject symlinks rather than follow a path outside the public output.
      const stat=lstatSync(absolute);
      if(stat.isSymbolicLink())throw Error('Unexpected symbolic link in offline build: '+path);
      if(name.startsWith('.')||name.startsWith('_'))continue;
      if(!prefix&&['api','auth','v1'].includes(name))continue;
      if(!prefix&&name==='tests')continue;
      if(stat.isDirectory()){scan(absolute,path+'/');continue;}
      if(!stat.isFile()||!permitted(path))continue;
      if(stat.size>maxBytes)throw Error('Offline asset exceeds 16 MiB: '+path);
      paths.push(path);
    }
  }
  scan(dist);
  const present=new Set(paths);
  for(const path of required)if(!present.has(path))throw Error('Missing required offline asset: '+path);
  {
    // Fail closed even if a stale candidate page somehow exists in dist.
    try{lstatSync(join(dist,fixturePath));}catch(error){if(error?.code!=='ENOENT')throw error;return entries();}
    throw Error('Unexpected release-candidate fixture in normal build.');
  }
  function entries(){return paths.sort(order).map(path=>({url:path.split('/').map(encodeURIComponent).join('/'),revision:digest(readFileSync(join(dist,path)))}));}
}
export function writeOfflineShell(dist,workerSource,buildMeta={}){
  const source=readFileSync(workerSource,'utf8');
  if(source.split(marker).length!==2)throw Error('Expected exactly one offline worker manifest marker.');
  if(source.split(buildIdMarker).length!==2)throw Error('Expected exactly one offline worker build identity marker.');
  const entries=createPrecacheEntries(dist);
  // All HTML documents, including nested documents, need exact bytes from a
  // non-HTML URL: static hosts can canonicalize any .html request.
  for(const entry of entries.filter(entry=>/\.html?$/i.test(entry.url))){
    const asset=entry.url.split('/').map(decodeURIComponent).join('/');
    writeFileSync(join(dist,'assets',`offline-shell-${entry.revision}.bin`),readFileSync(join(dist,asset)));
  }
  const resolvedBuildId=normalizeEnvBuildId(buildMeta.buildId)||('sv-'+digest(JSON.stringify(entries)).slice(0,12));
  const resolvedBuiltAt=typeof buildMeta.builtAt==='string'&&buildMeta.builtAt?buildMeta.builtAt:new Date().toISOString();
  const output=source.replace(marker,JSON.stringify(entries)).replace(buildIdMarker,JSON.stringify(resolvedBuildId));
  writeFileSync(join(dist,'sw.js'),output,'utf8');
  writeFileSync(
    join(dist,'build-meta.json'),
    JSON.stringify(
      {
        buildId:resolvedBuildId,
        builtAt:resolvedBuiltAt,
        precacheCount:entries.length,
      },
      null,
      2
    )+'\n',
    'utf8'
  );
  console.log('Offline shell generated: '+entries.length+' revisioned static assets (build '+resolvedBuildId+').');
  return entries;
}

