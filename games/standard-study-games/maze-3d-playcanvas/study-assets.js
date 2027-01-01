import {loadLibrary} from './model-library.js';
import {extractBatches} from './playcanvas-batches.js';
import {readAsset,loadPairs} from './asset-stream.js';
import {BASE_NAMES,DETAIL_NAMES} from './scenery-data.js';
// Restricted local rigid GLB + versioned detail/curve pack. No network or executable content.
const BASE='assets/study-base.glb',MODEL='assets/study-model.glb',DETAIL='assets/study-surface.bin';
const MAX_MODEL=2*1024*1024;
function validateAsset(ok){if(!ok)throw Error('Invalid offline graphics asset.');}
// SVP1 legacy or SVP2: four square R8 material layers, then 65 normalized motion samples.
export function decodeSurfacePack(buffer){
 validateAsset(buffer instanceof ArrayBuffer&&buffer.byteLength>=16&&buffer.byteLength<=512*1024);
 const d=new DataView(buffer),size=d.getUint32(4,true),count=d.getUint32(8,true),magic=d.getUint32(0,true),layers=magic===0x32505653?4:1,offset=16+size*size*layers;
 validateAsset([0x31505653,0x32505653].includes(magic)&&[64,128,256].includes(size)&&count===65&&d.getUint32(12,true)===buffer.byteLength&&buffer.byteLength===offset+count*4);
 const pixels=new Uint8Array(size*size*4),raw=new Uint8Array(buffer,16,size*size*layers),curve=new Float32Array(count);if(layers===4)pixels.set(raw);else for(let i=0;i<4;i++)pixels.set(raw,i*size*size);
 for(let i=0;i<count;i++){const v=d.getFloat32(offset+i*4,true);validateAsset(Number.isFinite(v)&&v>=0&&v<=1&&(!i||v>=curve[i-1]));curve[i]=v;}
 validateAsset(curve[0]===0&&curve[count-1]===1);return {size,pixels,curve};
}
export function sampleMotion(curve,t){const x=Math.max(0,Math.min(1,Number.isFinite(t)?t:0));if(!curve)return x*x*(3-2*x);const at=x*(curve.length-1),i=Math.floor(at),j=Math.min(curve.length-1,i+1);return curve[i]+(curve[j]-curve[i])*(at-i);}
async function read(path,limit,signal){
 const api=window.StudyVerseAssets;if(!api||typeof api.readArrayBuffer!=='function'||signal.aborted)return null;
 if(typeof api.has==='function'&&!api.has(path))return null;
 const meta=api.getMetadata?.(path);if(meta&&(!Number.isSafeInteger(meta.byteLength)||meta.byteLength<1||meta.byteLength>limit))return null;
 const value=await readAsset(api,path,meta,signal);if(signal.aborted||!(value instanceof ArrayBuffer)||value.byteLength>limit||value.byteLength===0)return null;if(meta&&value.byteLength!==meta.byteLength)return null;return value;
}
// One validated library for the entire session and graphics recovery.
export async function loadStudyAssets(app,signal){
 const [base,high]=await loadPairs([[BASE,BASE_NAMES],[MODEL,DETAIL_NAMES]],signal,
  async ([path,names],signal)=>extractBatches(app,await loadLibrary(app,path,names,signal,MAX_MODEL)));
 const materials=await read(DETAIL,512*1024,signal);
 validateAsset(!signal.aborted);
 return {base,high,...decodeSurfacePack(materials)};
}
