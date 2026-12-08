// Internal A02 mixed-media preparation. Inputs have already passed the shared
// bounded hash/backup codec. No runtime capability or installation is granted.
import {inspectStaticPng,decodeStaticPng} from './staticPngDecode.js';
import {decodeSessionGlb} from './sessionGlbDecode.js';
export const SESSION_ASSET_LIMITS=Object.freeze({
 assets:Object.freeze({maxFiles:4,maxFileBytes:1024*1024,maxTotalBytes:1536*1024}),
 maxDimension:1024,maxTotalPixels:2*1024*1024,maxModelScalars:500000,maxTriangles:200000,maxEncodedBytes:2100000
});
export async function inspectSessionAssetEntries(entries,decodePng=decodeStaticPng){
 const limits=SESSION_ASSET_LIMITS;
 if(!Array.isArray(entries)||entries.length>limits.assets.maxFiles)throw Error('Invalid Session asset count.');
 let bytes=0,encoded=0,pixels=0,scalars=0,triangles=0;const candidates=[];
 // Snapshot bounded encoded entries before asynchronous image decode.
 for(const e of entries){
   if(!e||!Number.isSafeInteger(e.byteLength)||e.byteLength<=0||e.byteLength>limits.assets.maxFileBytes||e.byteLength>limits.assets.maxTotalBytes-bytes||typeof e.dataBase64!=='string'||e.dataBase64.length!==4*Math.ceil(e.byteLength/3))throw Error('Invalid Session asset byte budget.');
   bytes+=e.byteLength;encoded+=e.dataBase64.length;if(encoded>limits.maxEncodedBytes)throw Error('Encoded Session asset budget exceeded.');
   const entry=Object.freeze({...e});const raw=Uint8Array.from(atob(entry.dataBase64),c=>c.charCodeAt(0));if(raw.length!==entry.byteLength)throw Error('Session asset length mismatch.');
   if(entry.mediaType==='image/png'){
     const size=inspectStaticPng(raw);if(size.width>limits.maxDimension||size.height>limits.maxDimension||size.width>Math.floor((limits.maxTotalPixels-pixels)/size.height))throw Error('PNG decoded pixel budget exceeded.');
     pixels+=size.width*size.height;candidates.push({entry,raw,metadata:{kind:'png',...size}});
   }else if(entry.mediaType==='model/gltf-binary'){
     const model=decodeSessionGlb(raw);scalars+=model.decodedScalars;triangles+=model.sceneTriangles;
     if(scalars>limits.maxModelScalars||triangles>limits.maxTriangles)throw Error('Aggregate model budget exceeded.');
     candidates.push({entry,metadata:{kind:'glb',...model}});
   }else throw Error('Only static PNG and self-contained GLB candidates are supported.');
 }
 for(const c of candidates)if(c.raw){const size=await decodePng(c.raw);if(size.width!==c.metadata.width||size.height!==c.metadata.height)throw Error('PNG decoded dimensions do not match header.');}
 return Object.freeze(candidates.map(c=>Object.freeze({entry:c.entry,metadata:Object.freeze(c.metadata)})));
}
