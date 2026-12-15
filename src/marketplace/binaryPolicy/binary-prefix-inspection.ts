// Portable prefix checks extracted from Worker 1a0b87f54532e885fe254117923cf8bd7625e26b; keep in sync.
import {BINARY_WIRE_LIMITS,type BinaryWorkBudget} from './binary-validation-budget.ts';
import {inspectKtxMipBudget,inspectDdsMipBudget,inspectHdrBudget} from './binary-texture-budget.ts';
interface Asset {ext:string;byteLength:number;width?:number;height?:number}
const MAX_PIXELS=BINARY_WIRE_LIMITS.imagePixels;
function invalid():never{throw new Error('Invalid or unsupported runnable asset package.');}
export function matchDimensions(a:Asset,width:number,height:number):void{
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
    width>MAX_PIXELS/height||width!==a.width||height!==a.height)invalid();
}
/** Prefix-contained format checks mirror the client registry without
 * buffering the full asset. PNG/JPEG/AVIF use separate forward-only walkers. */
export function signature(a:Asset,b:Uint8Array,budget:BinaryWorkBudget){
 const starts=(values:number[])=>values.every((n,i)=>b[i]===n);
 const ascii=(offset:number,value:string)=>Array.from(value).every((c,i)=>b[offset+i]===c.charCodeAt(0));
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
 switch(a.ext){
  case 'webp':{
   if(b.length<20||!ascii(0,'RIFF')||!ascii(8,'WEBP')||view.getUint32(4,true)+8!==a.byteLength)invalid();
   if(ascii(12,'VP8X')&&b.length>=30){
    if(b[20]&2)invalid();
    matchDimensions(a,1+(b[24]|b[25]<<8|b[26]<<16),1+(b[27]|b[28]<<8|b[29]<<16));
   }else if(ascii(12,'VP8L')&&b.length>=25){
    const bits=view.getUint32(21,true);matchDimensions(a,(bits&0x3fff)+1,((bits>>14)&0x3fff)+1);
   }else if(ascii(12,'VP8 ')&&b.length>=30&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a){
    matchDimensions(a,view.getUint16(26,true)&0x3fff,view.getUint16(28,true)&0x3fff);
   }else invalid();
   break;
  }
  case 'ktx2':{
   if(b.length<80||!starts([171,75,84,88,32,50,48,187,13,10,26,10]))invalid();
   const width=view.getUint32(20,true),height=Math.max(1,view.getUint32(24,true));
   const depth=view.getUint32(28,true),layers=view.getUint32(32,true),faces=view.getUint32(36,true),levels=view.getUint32(40,true);
   if(depth>1||layers>1||faces!==1||levels<1||levels>16||80+levels*24>b.length)invalid();
   matchDimensions(a,width,height);
   inspectKtxMipBudget(view,width,height,levels,a.byteLength,budget);
   break;
  }
  case 'dds':{
   if(b.length<128||!ascii(0,'DDS ')||view.getUint32(4,true)!==124||
    Math.max(1,view.getUint32(28,true))>16||view.getUint32(24,true)>1||view.getUint32(112,true)!==0||
    view.getUint32(76,true)!==32)invalid();
   const width=view.getUint32(16,true),height=view.getUint32(12,true);
   matchDimensions(a,width,height);
   inspectDdsMipBudget(width,height,Math.max(1,view.getUint32(28,true)),budget);break;
  }
  case 'hdr':{
   const header=new TextDecoder('ascii').decode(b.subarray(0,2048));
   if(!header.startsWith('#?RADIANCE')&&!header.startsWith('#?RGBE'))invalid();
   const dims=/(?:\r?\n|^)([+-][XY])\s+(\d+)\s+([+-][XY])\s+(\d+)\r?\n/.exec(header);
   if(!dims)invalid();
   const [,axisA,rawA,axisB,rawB]=dims;
   if(axisA.endsWith('Y')&&axisB.endsWith('X'))matchDimensions(a,Number(rawB),Number(rawA));
   else if(axisA.endsWith('X')&&axisB.endsWith('Y'))matchDimensions(a,Number(rawA),Number(rawB));
   else invalid();
   inspectHdrBudget(a.width!,a.height!,budget);
   break;
  }
  case 'wav':if(b.length<44||!ascii(0,'RIFF')||!ascii(8,'WAVE'))invalid();break;
  case 'mp3':if(!ascii(0,'ID3')&&!(b.length>=4&&b[0]===255&&(b[1]&224)===224))invalid();break;
  case 'ogg':if(b.length<28||!ascii(0,'OggS'))invalid();break;
  case 'flac':if(b.length<12||!ascii(0,'fLaC'))invalid();break;
  case 'woff':if(b.length<44||!ascii(0,'wOFF'))invalid();break;
  case 'woff2':if(b.length<48||!ascii(0,'wOF2'))invalid();break;
  case 'otf':if(b.length<12||!ascii(0,'OTTO'))invalid();break;
  case 'ttf':if(b.length<12||(!starts([0,1,0,0])&&!ascii(0,'true')))invalid();break;
  case 'wasm':if(!starts([0,97,115,109,1,0,0,0]))invalid();break;
  // Raw buffers and text formats have no universal magic. Full asset decoding
  // and graph validation remain the existing client validator's responsibility.
 }
}
