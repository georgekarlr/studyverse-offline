import {loadLibrary} from './model-library.js';
import {extractBatches,combineParts} from './playcanvas-batches.js';
import {readAsset} from './asset-stream.js';
import * as startup from './startup-errors.js';
const BASE=Object.freeze(["study-detail","container-roof","lock-bar","barrier","fork-chassis","fork-body","fork-cab","crane-leg","wheel-base","gantry-beam","spreader","bay-marker","slab","block","trolley","cable","door"]),HIGH=Object.freeze(["study-detail","container-roof","gantry-beam","crane-leg"]);
function check(ok){if(!ok)throw startup.failAt('asset_integrity','decode','Offline graphics failed validation. Re-import the complete game.');}
async function read(path,limit,signal){const api=window.StudyVerseAssets;if(signal.aborted)throw Error('Graphics preparation cancelled.');if(!api?.has?.(path)||typeof api.readArrayBuffer!=='function')throw startup.failAt('asset_missing','decode','Required offline graphics are unavailable. Re-import the complete game.');const meta=api.getMetadata?.(path);if(meta)check(Number.isSafeInteger(meta.byteLength)&&meta.byteLength>0&&meta.byteLength<=limit);let b;try{b=await readAsset(api,path,meta,signal);}catch(error){if(signal.aborted)throw error;throw startup.failAt('asset_integrity','decode','StudyVerse could not deliver the offline graphics. Retry or re-import the game.');}check(!signal.aborted&&b instanceof ArrayBuffer&&b.byteLength>0&&b.byteLength<=limit&&(!meta||b.byteLength===meta.byteLength));return b;}
export function sampleMotion(curve,t){const x=Math.max(0,Math.min(1,Number.isFinite(t)?t:0));if(!curve)return x*x*(3-2*x);const at=x*(curve.length-1),i=Math.floor(at),j=Math.min(curve.length-1,i+1);return curve[i]+(curve[j]-curve[i])*(at-i);}
function assemble(library,base){
 library.container=combineParts([
  [library['study-detail'],0,0,0,.69,.69,.43],[library['container-roof'],0,0,.43,.63,.63,.025],
  [base.door,-.16,.345,.025,.29,.018,.35],[base.door,.16,.345,.025,.29,.018,.35]
 ],.69,.71,.455);
 return library;
}
export async function loadStudyAssets(app,signal,progress){
 const base=extractBatches(app,await loadLibrary(app,'assets/study-base.glb',BASE,signal,2*1024*1024));
 assemble(base,base);
 const loadHigh=async()=>assemble(extractBatches(app,await loadLibrary(app,'assets/study-high.glb',HIGH,signal,2*1024*1024)),base);
 progress(1);
 const b=await read('assets/study-surface.bin',512*1024,signal),d=new DataView(b),size=256,offset=16+size*size*4;
 check(b.byteLength===offset+65*4&&d.getUint32(0,true)===0x32505653&&d.getUint32(4,true)===size&&d.getUint32(8,true)===65&&d.getUint32(12,true)===b.byteLength);
 const pixels=new Uint8Array(b,16,size*size*4),curve=new Float32Array(b,offset,65);for(let i=0;i<65;i++)check(Number.isFinite(curve[i])&&curve[i]>=0&&curve[i]<=1&&(!i||curve[i]>=curve[i-1]));check(curve[0]===0&&curve[64]===1);progress(2);
 const art=await read('assets/operator-ui.svg',65536,signal),svg=new TextDecoder('utf-8',{fatal:true}).decode(art);
 check(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')&&svg.endsWith('</svg>')&&svg.includes('viewBox="0 0 24 240"')&&!/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(svg));
 const url=URL.createObjectURL(new Blob([art],{type:'image/svg+xml'}));try{await loadArtwork(url,signal);check(!signal.aborted);progress(3);let disposed=false;return {base,loadHigh,size,pixels,curve,url,dispose(){if(!disposed){disposed=true;URL.revokeObjectURL(url)}}};}catch(e){URL.revokeObjectURL(url);throw e;}
}

// Wait for actual SVG blob loading, with bounded wait and abort cleanup.
function loadArtwork(url,signal){return new Promise((resolve,reject)=>{const image=new Image();let settled=false,timer;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);image.onload=image.onerror=null;if(error)reject(error);else resolve();};const cancel=()=>finish(Error('Graphics preparation cancelled.'));if(signal.aborted){cancel();return;}image.onload=()=>finish();image.onerror=()=>finish(startup.failAt('asset_integrity','decode','Interface artwork could not be loaded. Re-import the complete game.'));signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>finish(startup.failAt('startup_timeout','decode','Interface artwork did not finish loading. Retry launch.')),10000);image.src=url;if(image.complete&&image.naturalWidth>0)finish();});}
