import {readAsset,loadPairs} from './asset-stream.js';
import {loadActors} from './native-actors.js';
import {ROSTER} from './arena-characters.js';
import {GROUPS} from '../scenery-data.js';
import {loadLibrary} from './model-library.js';
import {BASE_NAMES,sceneryName} from './arena-mesh-library.js';
async function read(path,limit,signal){
 const api=window.StudyVerseAssets;
 if(signal.aborted||!api?.has?.(path)||typeof api.readArrayBuffer!=='function')throw Error('Required arena resources are missing.');
 const meta=api.getMetadata?.(path);if(meta&&(!Number.isSafeInteger(meta.byteLength)||meta.byteLength<1||meta.byteLength>limit))throw Error('Invalid arena resource size.');
 const bytes=await readAsset(api,path,meta,signal);
 if(signal.aborted||!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>limit||(meta&&bytes.byteLength!==meta.byteLength))throw Error('Arena resource read failed.');return bytes;
}
export async function loadArenaAssets({app,profile},signal,onProgress=()=>{}){
 const {meshes:base}=await loadLibrary(app,'assets/celestial-base.glb',BASE_NAMES,signal,512*1024);
 onProgress(1,7);
 const {meshes:environment}=await loadLibrary(app,'assets/celestial-scenery.glb',GROUPS.map(group=>sceneryName(group.id)),signal,256*1024);
 onProgress(2,7);
 const art=await read('assets/celestial-ui.svg',64*1024,signal),svg=new TextDecoder('utf-8',{fatal:true}).decode(art);
 if(!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')||!svg.endsWith('</svg>')||!svg.includes('viewBox="0 0 24 360"')||/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(svg))throw Error('Invalid arena interface artwork.');
 onProgress(3,7);
 const hud=await read('assets/celestial-hud.svg',64*1024,signal),hudSvg=new TextDecoder('utf-8',{fatal:true}).decode(hud);
 if(!hudSvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')||!hudSvg.endsWith('</svg>')||!hudSvg.includes('viewBox="0 0 24 264"')||/<(?:script|foreignObject|image|use|style|a)\b|\son[a-z]+\s*=|\bhref\s*=|<!/i.test(hudSvg))throw Error('Invalid arena HUD artwork.');
 onProgress(4,7);
 const {meshes}=await loadLibrary(app,'assets/celestial-shield.glb',['Celestial Shield'],signal,16*1024);
 onProgress(5,7);
 const mask=new Uint8Array(await read('assets/celestial-shield-mask.bin',256*256,signal));
 if(mask.length!==256*256||mask.some(value=>value>112||value%16))throw Error('Invalid shield mask.');
 const shield={mesh:meshes['Celestial Shield'],mask,size:256};
 onProgress(6,7);
 const actors=await loadActors(app,signal,ROSTER,loadPairs,profile.tier==='low');
 const uiUrl=URL.createObjectURL(new Blob([art],{type:'image/svg+xml'})),hudUrl=URL.createObjectURL(new Blob([hud],{type:'image/svg+xml'}));onProgress(7,7);
 let disposed=false;return {base,shield,actors,environment,uiUrl,hudUrl,dispose(){if(disposed)return;disposed=true;actors.dispose();URL.revokeObjectURL(uiUrl);URL.revokeObjectURL(hudUrl);}};
}
