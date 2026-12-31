import {readAsset,loadPairs} from './asset-stream.js';
import {ArenaStartupError,fail} from '../arena-errors.js';
import {OBJECTS,PACKAGES} from './asset-manifest.js';
import {decodeObject} from './composite-format.js';
async function read(path,limit,signal){
 if(signal.aborted)fail('cancelled');
 const api=window.StudyVerseAssets;let value;
 if(api){
  if(typeof api.has!=='function'||typeof api.readArrayBuffer!=='function')fail('asset_service');if(!api.has(path))fail('asset_missing');
  const meta=api.getMetadata?.(path);if(meta&&(!Number.isSafeInteger(meta.byteLength)||meta.byteLength<1||meta.byteLength>limit))fail('asset_read');
  try{value=await readAsset(api,path,meta,signal);}catch{fail(signal.aborted?'cancelled':'asset_read');}if(meta&&value?.byteLength!==meta.byteLength)fail('asset_read');
 }else if(!window.GameSDK?.module){
  // Development preview served from the game directory only; no remote dependency.
  const response=await fetch('./'+path,{signal,credentials:'same-origin'});if(!response.ok)fail('asset_missing');value=await response.arrayBuffer();
 }else fail('asset_service');
 if(signal.aborted)fail('cancelled');if(!(value instanceof ArrayBuffer)||value.byteLength<1||value.byteLength>limit)fail('asset_read');
 return value;
}

export async function loadArenaAssets(signal,onProgress=()=>{}){
 const meshes=Object.create(null),total=Object.values(PACKAGES).reduce((n,p)=>n+p.pages.length,0)+2;let done=0;
 const pages=Object.entries(PACKAGES).flatMap(([key,pkg])=>pkg.pages.map(page=>({key,page})));
 await loadPairs(pages,signal,async ({key,page},signal)=>{
  const bytes=await read(page.path,page.bytes,signal);if(bytes.byteLength!==page.bytes)fail('mesh');let offset=0;
  for(const name of page.variants){const desc=OBJECTS[name];if(!desc||desc.package!==key||desc.path!==page.path||desc.offset!==offset||Object.hasOwn(meshes,name))fail('mesh');try{meshes[name]=decodeObject(bytes,desc);}catch(e){if(e instanceof ArenaStartupError)throw e;fail('mesh');}offset+=desc.bytes;}
  if(offset!==page.bytes)fail('mesh');onProgress(++done,total);
 });
 if(Object.keys(meshes).length!==Object.keys(OBJECTS).length)fail('mesh');
 const material=await read('assets/celestial-material-array.bin',262144,signal);if(material.byteLength!==262144)fail('material');onProgress(++done,total);
 const ui=await read('assets/crystal-ui.svg',64*1024,signal);
 const svg=new TextDecoder('utf-8',{fatal:true}).decode(ui);
 if(!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')||!svg.endsWith('</svg>')||!svg.includes('viewBox="0 0 24 192"')||/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(svg))fail('ui');
 const uiUrl=URL.createObjectURL(new Blob([ui],{type:'image/svg+xml'}));onProgress(++done,total);

 let closed=false;return {meshes:Object.fromEntries(Object.keys(OBJECTS).map(key=>[key,meshes[key]])),material:new Uint8Array(material),uiUrl,dispose(){if(closed)return;closed=true;URL.revokeObjectURL(uiUrl);}};
}
