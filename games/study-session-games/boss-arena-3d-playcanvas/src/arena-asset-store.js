import {readAsset,loadPairs} from './asset-stream.js';
import {bodyPalettePageName,decodeBodyPalette} from './arena-body-palettes.js';
import {COMPOSITE_FILES,COMPOSITE_KEYS,decodeCompositeAsset} from './arena-composite-format.js';
import {loadLibrary} from './model-library.js';
import {BASE_NAMES} from './arena-mesh-library.js';
async function read(path,limit,signal){
 const api=window.StudyVerseAssets;
 if(signal.aborted||!api?.has?.(path)||typeof api.readArrayBuffer!=='function')throw Error('Required arena resources are missing.');
 const meta=api.getMetadata?.(path);if(meta&&(!Number.isSafeInteger(meta.byteLength)||meta.byteLength<1||meta.byteLength>limit))throw Error('Invalid arena resource size.');
 const bytes=await readAsset(api,path,meta,signal);
 if(signal.aborted||!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>limit||(meta&&bytes.byteLength!==meta.byteLength))throw Error('Arena resource read failed.');return bytes;
}
export async function loadArenaAssets(app,signal,onProgress=()=>{}){
 // High-detail rigid pieces are baked into the composed actor assets offline.
 const {meshes:base}=await loadLibrary(app,'assets/celestial-base.glb',BASE_NAMES,signal,512*1024);
 onProgress(1,14);
 const environment=decodeCompositeAsset(await read('assets/'+COMPOSITE_FILES.environment,8*1024*1024,signal),'environment');
 const material=environment.material;if(material.byteLength!==256*256*5)throw Error('Invalid arena material data.');onProgress(2,14);
 const art=await read('assets/celestial-ui.svg',64*1024,signal),svg=new TextDecoder('utf-8',{fatal:true}).decode(art);
 if(!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')||!svg.endsWith('</svg>')||!svg.includes('viewBox="0 0 24 360"')||/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(svg))throw Error('Invalid arena interface artwork.');
 onProgress(3,14);
 const hud=await read('assets/celestial-hud.svg',64*1024,signal),hudSvg=new TextDecoder('utf-8',{fatal:true}).decode(hud);
 if(!hudSvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')||!hudSvg.endsWith('</svg>')||!hudSvg.includes('viewBox="0 0 24 264"')||/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(hudSvg))throw Error('Invalid arena HUD artwork.');
 onProgress(4,14);
 const {meshes}=await loadLibrary(app,'assets/celestial-shield.glb',['Celestial Shield'],signal,16*1024);
 onProgress(5,14);
 const mask=new Uint8Array(await read('assets/celestial-shield-mask.bin',256*256,signal));
 if(mask.length!==256*256||mask.some(value=>value>112||value%16))throw Error('Invalid shield mask.');
 const shield={mesh:meshes['Celestial Shield'],mask,size:256};
 onProgress(6,14);const composites=Object.create(null);composites.environment=environment;
 for(let i=0;i<COMPOSITE_KEYS.length;i++){const kind=COMPOSITE_KEYS[i];if(kind==='environment'){onProgress(7+i,14);continue;}
  const asset=decodeCompositeAsset(await read('assets/'+COMPOSITE_FILES[kind],8*1024*1024,signal),kind);if(kind!=='effects'){
   const descriptor=asset.bodyDescriptor,body=new Uint8Array(descriptor.bytes);
   let offset=0;
   const pages=descriptor.pageBytes.map((size,index)=>{
    const start=offset;offset+=size;return {size,index,start};
   });
   if(offset!==body.length)throw Error('Invalid character animation size.');
   await loadPairs(pages,signal,async ({size,index,start},signal)=>{
    const bytes=await read(bodyPalettePageName(kind,index),size,signal);
    if(bytes.byteLength!==size)throw Error('Required character animation data is incomplete.');
    body.set(new Uint8Array(bytes),start);
   });
   asset.body=decodeBodyPalette(descriptor,body.buffer);
  }composites[kind]=asset;onProgress(7+i,14);
 }
 if(signal.aborted)throw Error('Arena loading canceled.');
 const uiUrl=URL.createObjectURL(new Blob([art],{type:'image/svg+xml'})),hudUrl=URL.createObjectURL(new Blob([hud],{type:'image/svg+xml'}));onProgress(14,14);
 let disposed=false;return {base,shield,composites,material:{bytes:material,size:256},uiUrl,hudUrl,dispose(){if(disposed)return;disposed=true;URL.revokeObjectURL(uiUrl);URL.revokeObjectURL(hudUrl);}};
}
