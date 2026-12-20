import {BINARY_PACKAGE_WORK_LIMITS,MiB,BINARY_WIRE_LIMITS,createBinaryWorkBudget,type BinaryWorkBudget} from './binaryPolicy/binary-validation-budget';
import {parseBudgetedJson} from './binaryPolicy/binary-json-budget';
import {inspectStandaloneGltf,inspectStreamedGlb} from './binaryPolicy/binary-glb-inspection';
import {inspectStreamedImageDimensions} from './binaryPolicy/binary-image-inspection';
import {inspectStreamedStl} from './binaryPolicy/binary-stl-inspection';
import {inspectWasmModule} from './binaryPolicy/binary-wasm-inspection';
import {inspectStaticSvg} from './binaryPolicy/binary-svg-inspection';
import {createWavefrontInspector} from './binaryPolicy/binary-wavefront-inspection';
import {matchDimensions,signature} from './binaryPolicy/binary-prefix-inspection';
import {getUniversalAssetFormatSpec} from '../engine/runtime/assets/assetFormatRegistry';

export {BINARY_WIRE_LIMITS,createBinaryWorkBudget,parseBudgetedJson};
interface Descriptor {path:string;byteLength:number;width?:number;height?:number}
const dimensionFormats=new Set(['png','jpg','jpeg','webp','avif','ktx2','dds','hdr']);
const decoder=new TextDecoder('utf-8',{fatal:true});
const message='This runnable exceeds the supported binary package limits or contains unsupported asset data.';
function fail():never{throw new Error(message);}
function abort(signal?:AbortSignal){if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');}
/** Charge known manifest work before loading individual asset bytes.
 * The provider read-count/deadline budgets remain Worker-only. */
export function prechargePackage(guestLength:number,assets:readonly Descriptor[],budget:BinaryWorkBudget):void{
 let wasmBytes=0;
 for(const a of assets){
  if(!/\.wasm$/i.test(a.path))continue;
  if(a.byteLength>BINARY_WIRE_LIMITS.wasm)
   throw new Error(`Each packaged WebAssembly module must fit within ${BINARY_WIRE_LIMITS.wasm/MiB} MiB.`);
  wasmBytes+=a.byteLength;
  if(wasmBytes>BINARY_PACKAGE_WORK_LIMITS.wasmBytes)
   throw new Error(`Packaged WebAssembly modules together must fit within ${BINARY_PACKAGE_WORK_LIMITS.wasmBytes/MiB} MiB.`);
 }
 try{
  budget.charge('textBytes',guestLength);
  for(const a of assets){
   const spec=getUniversalAssetFormatSpec(a.path);
   if(spec.isText)budget.charge('textBytes',a.byteLength);
   if(spec.extension==='wasm'){
    if(a.byteLength>BINARY_WIRE_LIMITS.wasm)fail();
    budget.charge('wasmBytes',a.byteLength);
   }
   const dimensions=dimensionFormats.has(spec.extension);
   if(dimensions?(a.width===undefined||a.height===undefined):(a.width!==undefined||a.height!==undefined))fail();
   if(a.width!==undefined&&a.height!==undefined)budget.charge('imagePixels',a.width*a.height);
  }
 }catch{return fail();}
}
/** Inspect exact already-hashed asset bytes with the pinned Worker policy.
 * This does not replace the browser-specific decoder or server verification. */
export function createLocalPackageInspector(assets:readonly Descriptor[],session:boolean,budget:BinaryWorkBudget){
 const sizes=new Map(assets.map(a=>[a.path,a.byteLength] as const));
 const wavefront=createWavefrontInspector(sizes,budget);
 return {
  async inspectPrefix(a:Descriptor,prefix:Uint8Array,signal?:AbortSignal):Promise<void>{
   abort(signal);
   const spec=getUniversalAssetFormatSpec(a.path);
   if(prefix.length!==Math.min(a.byteLength,BINARY_WIRE_LIMITS.slice) ||
      (spec.extension!=='bin' && spec.category!=='audio'))fail();
   signature({...a,ext:spec.extension},prefix,budget);
  },
  async inspect(a:Descriptor,raw:Uint8Array,signal?:AbortSignal):Promise<void>{
   abort(signal);
   try{
    if(raw.byteLength!==a.byteLength)fail();
    const spec=getUniversalAssetFormatSpec(a.path),ext=spec.extension;
    let offset=0;
    const read=async(length:number)=>{
     abort(signal);
     if(!Number.isSafeInteger(length)||length<1||length>BINARY_WIRE_LIMITS.slice||length>raw.length-offset)fail();
     const part=raw.subarray(offset,offset+length);offset+=length;return part;
    };
    if(spec.isText){
     const text=decoder.decode(raw);
     if(text.includes('\u0000')||/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*sourceMappingURL\s*=/i.test(text))fail();
     if(ext==='svg')inspectStaticSvg(text,raw,budget);
     else if(ext==='gltf')inspectStandaloneGltf(a.path,parseBudgetedJson(text,budget),sizes,budget);
     else if(ext==='obj'||ext==='mtl')wavefront.inspect(a.path,ext,text);
     else if(ext==='json')parseBudgetedJson(text,budget);
    }else if(ext==='wasm'){
     inspectWasmModule(raw,budget);
     // Native browser validation checks instruction and segment semantics.
     // No module is instantiated or executed during package inspection.
     const bytes=raw.buffer instanceof ArrayBuffer
       ?new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength):Uint8Array.from(raw);
     if(!WebAssembly.validate(bytes))fail();
    }else if(ext==='stl'){
     await inspectStreamedStl(raw.length,budget,read);
     if(offset!==raw.length)fail();
    }else if(ext==='glb'){
     await inspectStreamedGlb(a.path,raw.length,session,sizes,budget,read);
     if(offset!==raw.length)fail();
    }else if(ext==='png'||ext==='jpg'||ext==='jpeg'||ext==='avif'){
     const dims=await inspectStreamedImageDimensions(ext,raw.length,read,budget);
     if(offset!==raw.length)fail();
     matchDimensions({...a,ext},dims.width,dims.height);
    }else signature({...a,ext},raw.subarray(0,BINARY_WIRE_LIMITS.slice),budget);
   }catch{abort(signal);return fail();}
   abort(signal);
  },
  finish():void{try{wavefront.finish();}catch{return fail();}},
 };
}
