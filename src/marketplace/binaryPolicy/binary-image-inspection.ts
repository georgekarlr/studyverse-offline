import {BINARY_WIRE_LIMITS,type BinaryWorkBudget} from './binary-validation-budget.ts';
/** Bounded forward-only inspection of JPEG, AVIF and static PNG asset structure.
 * The supplied reader consumes exactly the requested bytes and hashes them.
 * No random access, remote read, decoder or full asset allocation. */
export const BINARY_ASSET_SLICE_BYTES=BINARY_WIRE_LIMITS.slice;
const MAX_PIXELS=BINARY_WIRE_LIMITS.imagePixels;
const MAX_JPEG_MARKERS=65536;
const MAX_AVIF_BOXES=8192;
const MAX_AVIF_DEPTH=5;
const MAX_PNG_CHUNKS=65536;
type Dimensions={width:number;height:number};
type ReadSlice=(length:number)=>Promise<Uint8Array>;
function invalid():never{throw new Error('Invalid streamed image structure.');}

class AssetCursor{
 private window:Uint8Array=new Uint8Array(0);
 private offset=0;
 private loaded=0;
 private consumed=0;
 constructor(readonly length:number,private readonly readSlice:ReadSlice){
  if(!Number.isSafeInteger(length)||length<1)invalid();
 }
 get position(){return this.consumed;}
 get remaining(){return this.length-this.consumed;}
 private assertLength(n:number){
  if(!Number.isSafeInteger(n)||n<0||n>this.remaining)invalid();
 }
 private async refill(){
  if(this.offset!==this.window.length)return;
  const length=Math.min(BINARY_ASSET_SLICE_BYTES,this.length-this.loaded);
  if(length<1)invalid();
  const next=await this.readSlice(length);
  if(next.byteLength!==length)invalid();
  this.window=next;this.offset=0;this.loaded+=length;
 }
 private advance(n:number){this.offset+=n;this.consumed+=n;}
 async read(n:number):Promise<Uint8Array>{
  this.assertLength(n);
  // Only small structural fields may be materialized.
  if(n>4096)invalid();
  if(n===0)return new Uint8Array(0);
  await this.refill();
  if(n<=this.window.length-this.offset){
   const result=this.window.subarray(this.offset,this.offset+n);
   this.advance(n);return result;
  }
  const result=new Uint8Array(n);
  let written=0;
  while(written<n){
   await this.refill();
   const count=Math.min(n-written,this.window.length-this.offset);
   result.set(this.window.subarray(this.offset,this.offset+count),written);
   this.advance(count);written+=count;
  }
  return result;
 }
 async consume(n:number,visit?:(bytes:Uint8Array)=>void):Promise<void>{
  this.assertLength(n);
  while(n>0){
   await this.refill();
   const count=Math.min(n,this.window.length-this.offset);
   if(visit)visit(this.window.subarray(this.offset,this.offset+count));
   this.advance(count);n-=count;
  }
 }
 async skip(n:number):Promise<void>{await this.consume(n);}
 /** JPEG fill bytes may span many slices. Avoid a promise per fill byte. */
 async skipRepeatedByte(byte:number):Promise<void>{
  while(this.remaining>0){
   await this.refill();
   let end=this.offset;
   while(end<this.window.length&&this.window[end]===byte)end++;
   this.advance(end-this.offset);
   if(end<this.window.length)return;
  }
 }
}

const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const ascii=new TextDecoder('ascii');
function checkPixels(width:number,height:number):Dimensions{
 if(!width||!height||width>MAX_PIXELS/height)invalid();
 return {width,height};
}
async function jpegDimensions(cursor:AssetCursor,budget:BinaryWorkBudget):Promise<Dimensions>{
 if(cursor.length<4||view(await cursor.read(2)).getUint16(0)!==0xffd8)invalid();
 let markers=0;
 while(cursor.remaining>=4){
  budget.charge('structuralRecords',1);
  if(++markers>MAX_JPEG_MARKERS||(await cursor.read(1))[0]!==0xff)invalid();
  await cursor.skipRepeatedByte(0xff);
  if(cursor.remaining<1)invalid();
  const marker=(await cursor.read(1))[0];
  if(marker===0xd8||marker===0xd9||marker===1||(marker>=0xd0&&marker<=0xd7))continue;
  if(cursor.remaining<2)invalid();
  const segment=view(await cursor.read(2)).getUint16(0);
  if(segment<2||segment-2>cursor.remaining)invalid();
  const isSof=(marker>=0xc0&&marker<=0xc3)||(marker>=0xc5&&marker<=0xc7)||
   (marker>=0xc9&&marker<=0xcb)||(marker>=0xcd&&marker<=0xcf);
  if(isSof){
   // Precision, height and width must fit within the declared segment.
   if(segment<7)invalid();
   const frame=view(await cursor.read(5));
   return checkPixels(frame.getUint16(3),frame.getUint16(1));
  }
  await cursor.skip(segment-2);
 }
 return invalid();
}
async function avifDimensions(cursor:AssetCursor,budget:BinaryWorkBudget):Promise<Dimensions>{
 if(cursor.length<16)invalid();
 const first=await cursor.read(8),ftypSize=view(first).getUint32(0);
 if(ascii.decode(first.subarray(4))!=='ftyp'||ftypSize<16||ftypSize>4096||ftypSize>cursor.length)invalid();
 const brands=ascii.decode(await cursor.read(ftypSize-8));
 if(!brands.includes('avif')||brands.includes('avis'))invalid();
 budget.charge('structuralRecords',1);
 let largest:Dimensions|undefined,count=1;
 async function walk(end:number,depth:number):Promise<void>{
  if(depth>MAX_AVIF_DEPTH)invalid();
  while(cursor.position<end){
   budget.charge('structuralRecords',1);
   if(++count>MAX_AVIF_BOXES||end-cursor.position<8)invalid();
   const start=cursor.position,header=await cursor.read(8),size=view(header).getUint32(0);
   if(size<8||size>end-start)invalid();
   const type=ascii.decode(header.subarray(4)),stop=start+size;
   if(type==='ispe'){
    if(size!==20)invalid();
    const extent=view(await cursor.read(12));
    const dims=checkPixels(extent.getUint32(4),extent.getUint32(8));
    if(!largest||dims.width*dims.height>largest.width*largest.height)largest=dims;
   }else if(type==='meta'){
    if(size<12)invalid();
    await cursor.skip(4);
    await walk(stop,depth+1);
   }else if(type==='iprp'||type==='ipco'){
    await walk(stop,depth+1);
   }else await cursor.skip(size-8);
   if(cursor.position!==stop)invalid();
  }
  if(cursor.position!==end)invalid();
 }
 await walk(cursor.length,0);
 if(!largest)return invalid();
 return largest;
}

// PNG CRC-32 uses the reflected IEEE polynomial, initialized and finalized
// with all bits set. One fixed table; no chunk-sized checksum allocation.
const PNG_CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{
 let c=i;
 for(let bit=0;bit<8;bit++)c=(c>>>1)^((c&1)?0xedb88320:0);
 return c>>>0;
});
function updatePngCrc(crc:number,bytes:Uint8Array):number{
 for(let i=0;i<bytes.length;i++)crc=PNG_CRC_TABLE[(crc^bytes[i])&255]^(crc>>>8);
 return crc>>>0;
}
const PNG_DEPTHS:Readonly<Record<number,readonly number[]>>={
 0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16],
};
async function pngDimensions(cursor:AssetCursor,budget:BinaryWorkBudget):Promise<Dimensions>{
 if(cursor.length<33)invalid();
 const magic=view(await cursor.read(8));
 if(magic.getUint32(0)!==0x89504e47||magic.getUint32(4)!==0x0d0a1a0a)invalid();
 let dimensions:Dimensions|undefined,depth=0,color=-1,paletteEntries=0;
 let chunks=0,idatBytes=0,hasIdat=false,idatClosed=false,hasTransparency=false;
 while(cursor.remaining>=12){
  budget.charge('structuralRecords',1);
  if(++chunks>MAX_PNG_CHUNKS)invalid();
  const header=await cursor.read(8),length=view(header).getUint32(0),typeBytes=header.subarray(4);
  if(length>0x7fffffff||length>cursor.remaining-4)invalid();
  // Chunk codes consist of ASCII letters, with an uppercase reserved bit.
  if(!typeBytes.every(c=>(c>=65&&c<=90)||(c>=97&&c<=122))||(typeBytes[2]&32)!==0)invalid();
  const kind=ascii.decode(typeBytes);
  if((chunks===1)!==(kind==='IHDR')||kind==='acTL'||kind==='fcTL'||kind==='fdAT')invalid();
  let crc=updatePngCrc(0xffffffff,typeBytes);
  const update=(bytes:Uint8Array)=>{crc=updatePngCrc(crc,bytes);};
  if(hasIdat&&kind!=='IDAT')idatClosed=true;
  switch(kind){
   case 'IHDR':{
    if(length!==13)invalid();
    const data=await cursor.read(13);update(data);
    dimensions=checkPixels(view(data).getUint32(0),view(data).getUint32(4));
    depth=data[8];color=data[9];
    if(!PNG_DEPTHS[color]?.includes(depth)||data[10]!==0||data[11]!==0||data[12]>1)invalid();
    break;
   }
   case 'PLTE':
    if(hasIdat||paletteEntries||hasTransparency||color===0||color===4||
     length<3||length>768||length%3!==0||(color===3&&length/3>2**depth))invalid();
    paletteEntries=length/3;await cursor.consume(length,update);break;
   case 'tRNS':
    if(hasTransparency||hasIdat||!(
     (color===0&&length===2)||(color===2&&length===6)||
     (color===3&&paletteEntries>0&&length>0&&length<=paletteEntries)))invalid();
    hasTransparency=true;await cursor.consume(length,update);break;
   case 'IDAT':
    if(idatClosed||(color===3&&!paletteEntries))invalid();
    hasIdat=true;idatBytes+=length;await cursor.consume(length,update);break;
   case 'IEND':
    if(length!==0||!hasIdat||idatBytes===0||!dimensions)invalid();
    break;
   default:
    // Unknown critical chunks cannot be interpreted by this static parser.
    if((typeBytes[0]&32)===0)invalid();
    await cursor.consume(length,update);
  }
  if(view(await cursor.read(4)).getUint32(0)!==((crc^0xffffffff)>>>0))invalid();
  if(kind==='IEND'){
   if(cursor.remaining!==0||!dimensions)invalid();
   return dimensions;
  }
 }
 return invalid();
}

/** Always consume the remainder after structural inspection so the caller
 * includes every byte in the asset and whole-package digests, including
 * skipped metadata and compressed payloads. */
export async function inspectStreamedImageDimensions(
 ext:'png'|'jpg'|'jpeg'|'avif',length:number,readSlice:ReadSlice,budget:BinaryWorkBudget,
):Promise<Dimensions>{
 const cursor=new AssetCursor(length,readSlice);
 const dimensions=ext==='png'?await pngDimensions(cursor,budget):ext==='avif'?await avifDimensions(cursor,budget):await jpegDimensions(cursor,budget);
 await cursor.skip(cursor.remaining);
 return dimensions;
}
