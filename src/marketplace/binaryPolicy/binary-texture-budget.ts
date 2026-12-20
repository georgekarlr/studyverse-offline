import {BINARY_WIRE_LIMITS,MiB,type BinaryWorkBudget} from './binary-validation-budget.ts';
function invalid():never{throw new Error('Invalid or oversized texture mip layout.');}
function mipEstimate(width:number,height:number,levels:number):number{
 if(levels>1+Math.floor(Math.log2(Math.max(width,height))))invalid();
 let bytes=0;
 for(let i=0;i<levels;i++){
  bytes+=Math.max(1,Math.floor(width/2**i))*Math.max(1,Math.floor(height/2**i))*16;
 }
 return bytes;
}
function charge(bytes:number,budget:BinaryWorkBudget):void{
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>384*MiB)invalid();
 budget.charge('textureDecodedBytes',bytes);
}
/** Model a conservative 16-byte-per-pixel decoded mip chain and check
 * claimed KTX2 lengths independently. No decoder allocation is implied. */
export function inspectKtxMipBudget(view:DataView,width:number,height:number,levels:number,length:number,budget:BinaryWorkBudget):void{
 const ranges:{start:bigint;end:bigint}[]=[];
 let decoded=0;
 for(let i=0;i<levels;i++){
  const at=80+i*24,start=view.getBigUint64(at,true),size=view.getBigUint64(at+8,true),raw=view.getBigUint64(at+16,true);
  if(!size||start<BigInt(80+levels*24)||start+size>BigInt(length)||raw>BigInt(BINARY_WIRE_LIMITS.imagePixels*16))invalid();
  const estimate=Math.max(1,Math.floor(width/2**i))*Math.max(1,Math.floor(height/2**i))*16;
  if(raw>BigInt(estimate))invalid();
  decoded+=Number(raw);
  ranges.push({start,end:start+size});
 }
 ranges.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0);
 for(let i=1;i<ranges.length;i++)if(ranges[i].start<ranges[i-1].end)invalid();
 charge(Math.max(decoded,mipEstimate(width,height,levels)),budget);
}
export function inspectDdsMipBudget(width:number,height:number,levels:number,budget:BinaryWorkBudget,view?:DataView,length?:number):void{
 const estimate=mipEstimate(width,height,levels);
 if(estimate<=384*MiB){charge(estimate,budget);return;}
 // Larger DDS assets must already be GPU-compressed, with an exact BC mip chain.
 if(!view||!(view.getUint32(80,true)&4))invalid();
 const fourCC=view.getUint32(84,true);
 const block=fourCC===0x31545844?8:fourCC===0x33545844||fourCC===0x35545844?16:0;
 if(!block)invalid();
 let encoded=0;
 for(let level=0;level<levels;level++){
  encoded+=Math.ceil(Math.max(1,width>>level)/4)*Math.ceil(Math.max(1,height>>level)/4)*block;
 }
 if(length!==128+encoded)invalid();
 charge(encoded,budget);
}
export function inspectHdrBudget(width:number,height:number,budget:BinaryWorkBudget):void{
 charge(width*height*16,budget);
}
