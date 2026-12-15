import type {BinaryWorkBudget} from './binary-validation-budget.ts';
import {BINARY_ASSET_SLICE_BYTES as SLICE} from './binary-image-inspection.ts';

const HEADER=84,RECORD=50,MAX_TRIANGLES=2000000;
const MAX_ASCII_BYTES=32*1024*1024,MAX_LINE=4096;
type ReadSlice=(length:number)=>Promise<Uint8Array>;
function invalid():never{throw new Error('Invalid streamed STL geometry.');}
function finiteDecimal(token:string):boolean{
 return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)&&Number.isFinite(Number(token));
}
function vector(fields:string[],prefix:readonly string[]):void{
 if(fields.length!==prefix.length+3||prefix.some((word,i)=>fields[i]!==word)||
  !fields.slice(prefix.length).every(finiteDecimal))invalid();
}
/** Conservative ASCII STL subset: one named or unnamed solid, exact
 * triangle facet grammar, no arbitrary commands or trailing payload. */
function asciiInspector(budget:BinaryWorkBudget){
 type State='solid'|'facet'|'loop'|'vertex'|'endloop'|'endfacet'|'done';
 let state:State='solid',name='',triangles=0,vertices=0;
 const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 let pending='';
 function line(raw:string):void{
  if(raw.length>MAX_LINE)invalid();
  // Permit LF or CRLF only and printable ASCII labels/fields.
  const text=raw.endsWith('\r')?raw.slice(0,-1):raw;
  if(/[^\x20-\x7e\t]/.test(text))invalid();
  const trimmed=text.trim();
  if(!trimmed)return;
  budget.charge('structuralRecords',1);
  const fields=trimmed.split(/[ \t]+/);
  switch(state){
   case 'solid':
    if(fields[0]!=='solid')invalid();
    name=trimmed.slice(5).trim();state='facet';break;
   case 'facet':
    if(fields[0]==='endsolid'){
     const closing=trimmed.slice(8).trim();
     if(!triangles||(closing&&closing!==name))invalid();
     state='done';break;
    }
    vector(fields,['facet','normal']);state='loop';break;
   case 'loop':
    if(fields.length!==2||fields[0]!=='outer'||fields[1]!=='loop')invalid();
    vertices=0;state='vertex';break;
   case 'vertex':
    vector(fields,['vertex']);
    if(++vertices===3)state='endloop';
    break;
   case 'endloop':
    if(trimmed!=='endloop')invalid();
    state='endfacet';break;
   case 'endfacet':
    if(trimmed!=='endfacet'||++triangles>MAX_TRIANGLES)invalid();
    budget.charge('triangles',1);
    state='facet';break;
   case 'done':invalid();
  }
 }
 function consumeText(text:string):void{
  const combined=pending+text;
  let start=0;
  while(start<combined.length){
   const end=combined.indexOf('\n',start);
   if(end<0)break;
   if(end-start>MAX_LINE)invalid();
   line(combined.slice(start,end));start=end+1;
  }
  if(combined.length-start>MAX_LINE)invalid();
  pending=combined.slice(start);
 }
 return {
  consume(bytes:Uint8Array):void{consumeText(decoder.decode(bytes,{stream:true}));},
  finish():void{
   consumeText(decoder.decode());
   if(pending)line(pending);
   if(state!=='done')invalid();
  },
 };
}
function inspectBinaryRecords(bytes:Uint8Array):void{
 if(bytes.length%RECORD)invalid();
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let at=0;at<bytes.length;at+=RECORD){
  // Three normal components and nine vertex components; the final
  // two-byte attribute word is opaque, as in the client validator.
  for(let k=0;k<12;k++)if(!Number.isFinite(view.getFloat32(at+k*4,true)))invalid();
 }
}
/** The only input is the caller's sequential hashed asset reader.
 * Binary detection uses the client's exact record length rule even
 * when the arbitrary 80-byte header begins with "solid". */
export async function inspectStreamedStl(length:number,budget:BinaryWorkBudget,readSlice:ReadSlice):Promise<void>{
 if(!Number.isSafeInteger(length)||length<1||length>64*1024*1024)invalid();
 let remaining=length;
 async function take(n:number):Promise<Uint8Array>{
  if(!Number.isSafeInteger(n)||n<1||n>SLICE||n>remaining)invalid();
  const bytes=await readSlice(n);
  if(bytes.byteLength!==n)invalid();
  remaining-=n;return bytes;
 }
 const prefix=await take(Math.min(HEADER,length));
 const triangles=prefix.length===HEADER?new DataView(prefix.buffer,prefix.byteOffset,prefix.byteLength).getUint32(80,true):0;
 if(triangles>0&&triangles<=MAX_TRIANGLES&&HEADER+triangles*RECORD===length){
  budget.charge('triangles',triangles);
  const batch=Math.floor(SLICE/RECORD)*RECORD;
  while(remaining)inspectBinaryRecords(await take(Math.min(batch,remaining)));
 }else{
  // The existing client inspects only the first 32 MiB of ASCII STL.
  // Reject larger ASCII assets instead of accepting an uninspected suffix.
  if(length>MAX_ASCII_BYTES)invalid();
  const inspector=asciiInspector(budget);
  inspector.consume(prefix);
  while(remaining)inspector.consume(await take(Math.min(SLICE,remaining)));
  inspector.finish();
 }
 if(remaining!==0)invalid();
}
