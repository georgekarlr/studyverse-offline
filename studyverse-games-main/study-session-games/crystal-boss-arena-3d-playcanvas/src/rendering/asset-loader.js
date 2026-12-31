import {readAsset,loadPairs} from './asset-stream.js';
import {fail} from '../arena-errors.js';
import {OBJECTS} from './asset-manifest.js';
import {decodeObject} from './composite-format.js';
// Large reads yield between verified chunks. Small assets stay on the single
// request path. A failed range must not be retried against another revision.
async function read(path,limit,signal){
 if(signal.aborted)fail('cancelled');
 const api=window.StudyVerseAssets;let value;
 if(api){
  if(typeof api.has!=='function'||typeof api.readArrayBuffer!=='function')fail('asset_service');if(!api.has(path))fail('asset_missing');
  const meta=api.getMetadata?.(path);if(meta&&(!Number.isSafeInteger(meta.byteLength)||meta.byteLength<1||meta.byteLength>limit))fail('asset_read');
  try{
   value=await readAsset(api,path,meta,signal);
  }catch{fail(signal.aborted?'cancelled':'asset_read');}if(meta&&value?.byteLength!==meta.byteLength)fail('asset_read');
 }else fail('asset_service');
 if(signal.aborted)fail('cancelled');if(!(value instanceof ArrayBuffer)||value.byteLength<1||value.byteLength>limit)fail('asset_read');
 return value;
}

export async function loadArenaAssets(signal,onProgress=()=>{}){
 const api=window.StudyVerseAssets;
 if(!api?.has||!api.readArrayBuffer)fail('asset_service');
 const meshes=Object.create(null),entries=Object.entries(OBJECTS);
 const total=entries.reduce((n,[,d])=>n+1+Number(!!d.motion),1);
 let done=0,material;
 await loadPairs([null,...entries],signal,async (entry,signal)=>{
  async function asset(desc){
   const buffer=await read(desc.path,desc.bytes,signal);
   if(buffer.byteLength!==desc.bytes)fail('mesh');
   onProgress(++done,total);
   return buffer;
  }
  if(!entry){
   const data=await read('assets/celestial-material-array.bin',262144,signal);
   if(data.byteLength!==262144)fail('material');
   material=new Uint8Array(data);onProgress(++done,total);return;
  }
  const [name,desc]=entry;
  const model=await asset(desc),motion=desc.motion?await asset(desc.motion):null;
  try{meshes[name]=decodeObject(model,desc,motion);}catch{fail('mesh');}
 });
 const ordered=Object.create(null);
 for(const [name] of entries)ordered[name]=meshes[name];
 return {meshes:ordered,material};
}
