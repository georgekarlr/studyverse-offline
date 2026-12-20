import type {BinaryWorkBudget} from './binary-validation-budget.ts';
import {parseBudgetedJson} from './binary-json-budget.ts';
import {BINARY_ASSET_SLICE_BYTES as SLICE,inspectStreamedImageDimensions} from './binary-image-inspection.ts';
import {inspectSessionSceneMetadata} from './binary-glb-session-scene.ts';
import {requireLocalAsset} from './binary-asset-references.ts';
import {createSessionValueInspector,type SessionAccessorLayout,type SessionValueInspector} from './binary-glb-session-values.ts';

type ReadSlice=(length:number)=>Promise<Uint8Array>;
type JsonRecord=Record<string,unknown>;
const MiB=1024*1024;
function uriLimit(buffer:Record<string,unknown>):number{return (buffer.uri===undefined?128:256)*MiB;}
const SESSION_IMAGE_LIMIT=2048;
const SESSION_DECODED_IMAGE_BYTES=32*MiB;
function invalid():never{throw new Error('Invalid streamed GLB structure.');}
function record(v:unknown):JsonRecord{
 if(!v||typeof v!=='object'||Array.isArray(v))return invalid();
 return v as JsonRecord;
}
function integer(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number{
 if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)return invalid();
 return v;
}
function array(doc:JsonRecord,key:string,max:number):JsonRecord[]{
 const list=doc[key]===undefined?[]:doc[key];
 if(!Array.isArray(list)||list.length>max)return invalid();
 return list.map(record);
}
function offset(v:unknown):number{return v===undefined?0:integer(v);}
function ref(v:unknown,n:number):number{return integer(v,0,n-1);}
const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const decoder=new TextDecoder('utf-8',{fatal:true});

/** Validate URI spelling and resolve exact case-sensitive package membership.
 * A data URI is checked structurally; no payload decode is implied. */
function resource(path:string,value:unknown,assets:ReadonlyMap<string,number>):number{
 if(typeof value!=='string')return invalid();
 const uri=value.trim();
 if(uri.startsWith('data:')){
  const match=/^data:(?:application\/octet-stream|application\/gltf-buffer|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(uri);
  if(!match||match[1].length%4!==0)return invalid();
  const payload=match[1];
  return payload.length/4*3-(payload.endsWith('==')?2:payload.endsWith('=')?1:0);
 }
 return requireLocalAsset(path,uri,assets);
}
function checkTree(doc:JsonRecord,session:boolean):void{
 const stack:{value:unknown;depth:number}[]=[{value:doc,depth:0}];
 let entries=0;
 const max=session?60000:250000;
 while(stack.length){
  const {value,depth}=stack.pop()!;
  if(++entries>max||depth>64)invalid();
  if(value&&typeof value==='object'){
   for(const [key,child] of Object.entries(value)){
    if(['__proto__','constructor','prototype'].includes(key)||
     (session&&['uri','extensions','extensionsUsed','extensionsRequired'].includes(key)))invalid();
    // Limit queued entries as well as visited entries.
    if(entries+stack.length>=max)invalid();
    stack.push({value:child,depth:depth+1});
   }
  }
 }
}
type BufferInfo={length:number;embedded:boolean};
type ViewInfo={buffer:number;start:number;length:number;stride?:number;target?:unknown};
type EmbeddedImage={start:number;length:number;format:'png'|'jpeg';declarations:number};
type EmbeddedPlan={length:number;images:EmbeddedImage[];values?:SessionValueInspector};
/** Exact duplicate views of the same image may share inspection, but each
 * declaration consumes its own decoded-image budget. Reject partial overlap
 * or conflicting MIME declarations rather than rewind the object stream. */
function orderImages(images:EmbeddedImage[]):EmbeddedImage[]{
 const ordered:EmbeddedImage[]=[];
 for(const image of images.sort((a,b)=>a.start-b.start||a.length-b.length)){
  const last=ordered.at(-1);
  if(last&&image.start<last.start+last.length){
   if(image.start!==last.start||image.length!==last.length||image.format!==last.format)invalid();
   last.declarations+=image.declarations;
  }else ordered.push({...image});
 }
 return ordered;
}
function inspectMetadata(doc:JsonRecord,session:boolean,path:string,assets:ReadonlyMap<string,number>,binLength:number|undefined,budget:BinaryWorkBudget):EmbeddedPlan{
 const info=record(doc.asset);
 if(info.version!=='2.0'||(info.minVersion!==undefined&&info.minVersion!=='2.0'))invalid();
 checkTree(doc,session);
 const buffers=array(doc,'buffers',session?1:4096);
 if(session&&buffers.length!==1)invalid();
 let embeddedLength=0;
 const bufferInfo:BufferInfo[]=buffers.map((b,i)=>{
  const length=integer(b.byteLength,1,uriLimit(b));
  if(b.uri===undefined){
   if(i!==0||binLength===undefined||length>binLength||binLength-length>3)invalid();
   embeddedLength=length;return {length,embedded:true};
  }
  if(session||resource(path,b.uri,assets)<length)invalid();
  return {length,embedded:false};
 });
 if((binLength!==undefined)!==(embeddedLength>0)||session&&!embeddedLength)invalid();
 const views=array(doc,'bufferViews',session?1024:16384).map((b):ViewInfo=>{
  const buffer=ref(b.buffer,bufferInfo.length),start=offset(b.byteOffset),length=integer(b.byteLength,1);
  if(start>bufferInfo[buffer].length||length>bufferInfo[buffer].length-start)invalid();
  const stride=b.byteStride===undefined?undefined:integer(b.byteStride,4,252);
  if(stride!==undefined&&stride%4)invalid();
  return {buffer,start,length,stride,target:b.target};
 });
 const images=array(doc,'images',session?8:4096),imageViews=new Set<number>();
 const embeddedImages:EmbeddedImage[]=[];
 for(const image of images){
  if(image.uri!==undefined){
   if(session||image.bufferView!==undefined)invalid();
   resource(path,image.uri,assets);
  }else{
   const i=ref(image.bufferView,views.length),v=views[i];
   if(typeof image.mimeType!=='string'||!['image/png','image/jpeg',...(session?[]:['image/webp','image/ktx2'])].includes(image.mimeType)||
    v.stride!==undefined||v.target!==undefined||(session&&(!bufferInfo[v.buffer].embedded||v.length>4*MiB)))invalid();
   imageViews.add(i);
   if(session)embeddedImages.push({start:v.start,length:v.length,format:image.mimeType==='image/png'?'png':'jpeg',declarations:1});
  }
 }
 // Validate ordinary dense accessor ranges. Sparse and extension-specific
 // accessor semantics remain the client validator's responsibility.
 const widths:Readonly<Record<string,number>>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
 const sizes:Readonly<Record<string,number>>={'5120':1,'5121':1,'5122':2,'5123':2,'5125':4,'5126':4};
 let scalars=0;
 const layouts:SessionAccessorLayout[]=[];
 for(const accessor of array(doc,'accessors',session?1024:16384)){
  const type=accessor.type,componentType=accessor.componentType;
  if(typeof type!=='string'||!Object.hasOwn(widths,type)||typeof componentType!=='number'||!Object.hasOwn(sizes,String(componentType)))invalid();
  const count=integer(accessor.count,1),component=sizes[String(componentType)],width=widths[type];
  if(session){
   if(accessor.sparse!==undefined||count>Math.floor((8000000-scalars)/width))invalid();
   budget.charge('sessionScalars',count*width);
   scalars+=count*width;
  }
  if(accessor.bufferView===undefined){if(session)invalid();continue;}
  const i=ref(accessor.bufferView,views.length),v=views[i],start=offset(accessor.byteOffset);
  if(imageViews.has(i))invalid();
  // Distinct views must not alias embedded raster bytes in the Session subset.
  if(session&&embeddedImages.some(image=>v.start<image.start+image.length&&image.start<v.start+v.length))invalid();
  // Matrix columns are padded to four-byte boundaries for small components.
  const side=type==='MAT2'?2:type==='MAT3'?3:type==='MAT4'?4:0;
  const element=side?side*Math.ceil(side*component/4)*4:component*width;
  const stride=v.stride??element;
  if(start%component||(v.start+start)%component||stride<element||stride%component||
   start>v.length||element>v.length-start||count-1>Math.floor((v.length-start-element)/stride))invalid();
  if(session)layouts.push({start:v.start+start,stride,count,width,component,componentType,
   normalized:accessor.normalized===true,min:accessor.min,max:accessor.max});
 }
 if(session)inspectSessionSceneMetadata(doc,budget);
 return {length:embeddedLength,images:orderImages(embeddedImages),
  ...(session?{values:createSessionValueInspector(doc,layouts,embeddedLength)}:{})};
}

/** Inspect each Session raster as an exact bounded substream of the BIN
 * payload. The parent reader remains the sole source of bytes/digests. */
async function inspectEmbeddedPayload(plan:EmbeddedPlan,take:ReadSlice,budget:BinaryWorkBudget):Promise<void>{
 let position=0,decodedRemaining=SESSION_DECODED_IMAGE_BYTES;
 async function readPayload(size:number):Promise<Uint8Array>{
  const bytes=await take(size);
  plan.values?.consume(position,bytes);
  position+=size;return bytes;
 }
 async function consume(length:number):Promise<void>{
  if(!Number.isSafeInteger(length)||length<0||length>plan.length-position)invalid();
  while(length>0){
   const size=Math.min(SLICE,length);
   await readPayload(size);length-=size;
  }
 }
 for(const image of plan.images){
  await consume(image.start-position);
  let imageRemaining=image.length;
  const dimensions=await inspectStreamedImageDimensions(image.format,image.length,async size=>{
   if(!Number.isSafeInteger(size)||size<1||size>SLICE||size>imageRemaining||size>plan.length-position)invalid();
   const bytes=await readPayload(size);
   imageRemaining-=size;
   return bytes;
  },budget);
  if(imageRemaining!==0||position!==image.start+image.length||
   dimensions.width>SESSION_IMAGE_LIMIT||dimensions.height>SESSION_IMAGE_LIMIT)invalid();
  const bytes=4*dimensions.width*dimensions.height*image.declarations;
  if(bytes>decodedRemaining)invalid();
  budget.charge('imagePixels',dimensions.width*dimensions.height*image.declarations);
  decodedRemaining-=bytes;
 }
 await consume(plan.length-position);
 if(position!==plan.length)invalid();
 plan.values?.finish();
}

/** Standalone glTF has no implicit BIN chunk. Reuse the ordinary GLB
 * metadata and package-reference contract with an absent embedded buffer.
 * The Session-specific GLB decoder does not apply to standalone glTF in
 * the current client; do not silently impose that separate profile. */
export function inspectStandaloneGltf(path:string,value:unknown,assets:ReadonlyMap<string,number>,budget:BinaryWorkBudget):void{
 const plan=inspectMetadata(record(value),false,path,assets,undefined,budget);
 if(plan.length!==0||plan.images.length!==0||plan.values!==undefined)invalid();
}

/** One forward-only container read. Only bounded JSON metadata is retained;
 * the BIN payload is consumed in slices, with exact zero padding checks. */
export async function inspectStreamedGlb(path:string,length:number,session:boolean,
 assets:ReadonlyMap<string,number>,budget:BinaryWorkBudget,readSlice:ReadSlice):Promise<void>{
 if(!Number.isSafeInteger(length)||length<20||length>128*MiB)invalid();
 let remaining=length;
 async function take(n:number):Promise<Uint8Array>{
  if(!Number.isSafeInteger(n)||n<0||n>SLICE||n>remaining)invalid();
  const bytes=await readSlice(n);
  if(bytes.byteLength!==n)invalid();
  remaining-=n;return bytes;
 }
 const fixed=view(await take(20)),jsonLength=fixed.getUint32(12,true);
 if(fixed.getUint32(0,true)!==0x46546c67||fixed.getUint32(4,true)!==2||fixed.getUint32(8,true)!==length||
  !jsonLength||jsonLength%4||jsonLength>remaining||jsonLength>(session?1:8)*MiB||fixed.getUint32(16,true)!==0x4e4f534a)invalid();
 budget.charge('textBytes',jsonLength);
 const raw=new Uint8Array(jsonLength);
 for(let at=0;at<jsonLength;at+=SLICE)raw.set(await take(Math.min(SLICE,jsonLength-at)),at);
 const text=decoder.decode(raw);
 if(text.includes('\u0000')||/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*sourceMappingURL\s*=/i.test(text))invalid();
 const doc=record(parseBudgetedJson(text,budget,session?120000:500000));
 let binLength:number|undefined;
 if(remaining){
  if(remaining<8)invalid();
  const chunk=view(await take(8));
  binLength=chunk.getUint32(0,true);
  if(!binLength||binLength%4||binLength!==remaining||chunk.getUint32(4,true)!==0x004e4942)invalid();
 }
 const embedded=inspectMetadata(doc,session,path,assets,binLength,budget);
 await inspectEmbeddedPayload(embedded,take,budget);
 if(remaining>3)invalid();
 if(remaining&&(await take(remaining)).some(n=>n!==0))invalid();
 if(remaining!==0)invalid();
}
