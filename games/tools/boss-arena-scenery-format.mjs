// Bounded, offline-authored composite geometry. A part is one rigid skin
// palette entry, not a separate draw. Vertex records are 18 bytes:
// snorm16 position (*8), normal, source material UV (*4), uint16 part.
export const COMPOSITE_STRIDE=18;
export const MAX_COMPOSITE_PARTS=128;
export const COMPOSITE_FLOATS=20;
import {PALETTE} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-art.js';
export function packCompositePart(out,i,m,c,glow=0,metal=.2,ground=0){
 const o=i*COMPOSITE_FLOATS,rgb=PALETTE[c]||c;
 out[o]=m[0];out[o+1]=m[1];out[o+2]=m[2];out[o+3]=m[12];
 out[o+4]=m[4];out[o+5]=m[5];out[o+6]=m[6];out[o+7]=m[13];
 out[o+8]=m[8];out[o+9]=m[9];out[o+10]=m[10];out[o+11]=m[14];
 out[o+12]=rgb[0];out[o+13]=rgb[1];out[o+14]=rgb[2];out[o+15]=glow;
 out[o+16]=metal;out[o+17]=ground;out[o+18]=out[o+19]=0;
}
const check=ok=>{if(!ok)throw Error('Invalid composed arena asset.');};
export function decodeScenery(buffer){
 const kind='environment';
 check(buffer instanceof ArrayBuffer&&buffer.byteLength>=24&&buffer.byteLength<=8*1024*1024);
 const h=new DataView(buffer),j=h.getUint32(8,true),v=h.getUint32(12,true),i=h.getUint32(16,true),start=24+j,end=start+v*COMPOSITE_STRIDE;
 check(h.getUint32(0,true)===0x50435653&&h.getUint32(4,true)===1&&h.getUint32(20,true)===buffer.byteLength&&j>0&&j%4===0&&j<=256*1024&&v>0&&v<=65535&&i>0&&i<=1200000&&end+i*2<=buffer.byteLength);
 const meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,24,j)));
 check(end+i*2===buffer.byteLength&&meta.materialBytes===undefined);
 check(meta.kind===kind&&meta.version===1&&meta.variants&&typeof meta.variants==='object'&&Object.keys(meta.variants).length<=64);
 const vertices=new Uint8Array(buffer,start,v*COMPOSITE_STRIDE),indices=new Uint16Array(buffer,end,i),dv=new DataView(buffer,start,vertices.byteLength),parts=new Uint16Array(v);
 for(let k=0;k<v;k++){const at=k*COMPOSITE_STRIDE;
  const nx=dv.getInt16(at+6,true)/32767,ny=dv.getInt16(at+8,true)/32767,nz=dv.getInt16(at+10,true)/32767;check(Math.abs(Math.hypot(nx,ny,nz)-1)<.003);
  const id=dv.getUint16(at+16,true);check(id<MAX_COMPOSITE_PARTS);parts[k]=id;
 }
 for(const k of indices)check(k<v);
 function range(r,partCount,allowed=null){check(Number.isSafeInteger(r.offset)&&Number.isSafeInteger(r.count)&&r.offset>=0&&r.count>0&&r.count%3===0&&r.offset+r.count<=i);for(let k=r.offset;k<r.offset+r.count;k++)check(parts[indices[k]]<partCount&&(!allowed||allowed.has(parts[indices[k]])));}

  check(Array.isArray(meta.chunks)&&meta.chunks.length>0&&meta.chunks.length<=8&&Number.isInteger(meta.groupCount)&&meta.groupCount>0&&meta.groupCount<=64);
  const seen=new Set();
  for(const ch of meta.chunks){check(Array.isArray(ch.rows)&&ch.rows.length%COMPOSITE_FLOATS===0&&ch.rows.length>0&&ch.rows.length<=MAX_COMPOSITE_PARTS*COMPOSITE_FLOATS&&ch.rows.every(x=>Number.isFinite(x)&&Math.abs(x)<=64)&&Array.isArray(ch.groups)&&ch.groups.length>0);
   const count=ch.rows.length/COMPOSITE_FLOATS;
   for(const g of ch.groups){check(Number.isInteger(g.id)&&g.id>=0&&g.id<meta.groupCount&&!seen.has(g.id));seen.add(g.id);check(!g[2]);if(g[1])range(g[1],count);}
  }check(seen.size===meta.groupCount);
 return {vertices,indices,chunks:meta.chunks};
}
