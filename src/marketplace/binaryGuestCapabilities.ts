import {buildSandboxDocumentPrefix} from '../engine/runtime/universal/sandboxBootstrap';
import {getUniversalAssetFormatSpec} from '../engine/runtime/assets/assetFormatRegistry';

export function requiresPackagedWasm(assets:readonly {path:string}[]):boolean{
 return assets.some(a=>getUniversalAssetFormatSpec(a.path).extension==='wasm');
}
const variants=[false,true].flatMap(allowWasm=>[false,true].map(allowWorkerBlob=>({
 allowWasm,allowWorkerBlob,prefix:buildSandboxDocumentPrefix({allowWasm,allowWorkerBlob}),
})));
export function hasUniversalGuestPolicy(guest:string,requiresWasm=false):boolean{
 return variants.some(v=>(!requiresWasm||v.allowWasm)&&guest.startsWith(v.prefix));
}
/** Change only the exact builder-owned first-head CSP before sealing or
 * Live Test. Preserve engine-requested WASM and existing worker capability. */
export function enablePackagedWasm(guest:string,required:boolean):string{
 if(!required)return guest;
 const match=variants.find(v=>guest.startsWith(v.prefix));
 if(!match)throw new Error('Invalid isolated game document.');
 if(match.allowWasm)return guest;
 return buildSandboxDocumentPrefix({allowWasm:true,allowWorkerBlob:match.allowWorkerBlob})+guest.slice(match.prefix.length);
}
