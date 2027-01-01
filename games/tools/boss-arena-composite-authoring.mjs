// Authoring helpers for the source scenery groups.
import {COMPOSITE_STRIDE,MAX_COMPOSITE_PARTS,COMPOSITE_FLOATS,packCompositePart} from './boss-arena-scenery-format.mjs';

const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
const snorm=n=>Math.max(-32767,Math.min(32767,Math.round(n*32767)));
function resolve(geometry,shape,level){return geometry[level+'_'+shape]?level+'_'+shape:shape;}
function makeBuilder(kind,geometry){
 const vertexChunks=[],indices=[],variants=Object.create(null),dedup=new Map();let vertexCount=0;
 function add(slot,shape,level,space=''){
  const name=resolve(geometry,shape,level),key=space+'|'+slot+'|'+name;
  if(dedup.has(key))return dedup.get(key);
  const mesh=geometry[name];if(!mesh)throw Error('Unknown composite source '+name);
  // Store only referenced vertices, in order of first use.
  const ids=new Map(),order=[];
  const used=mesh.indices.map(index=>{
   if(!ids.has(index)){ids.set(index,order.length);order.push(index);}
   return ids.get(index);
  });
  const src=mesh.vertices,n=order.length,bytes=new Uint8Array(n*COMPOSITE_STRIDE),v=new DataView(bytes.buffer);
  for(let i=0;i<n;i++){
   const s=order[i]*6,at=i*COMPOSITE_STRIDE,x=src[s],y=src[s+1],z=src[s+2],nx=src[s+3],ny=src[s+4],nz=src[s+5];
   const p=[x,y,z],l=Math.hypot(nx,ny,nz)||1;
   for(let k=0;k<3;k++){if(Math.abs(p[k])>8)throw Error('Composite coordinate exceeds encoding');v.setInt16(at+k*2,snorm(p[k]/8),true);}
   v.setInt16(at+6,snorm(nx/l),true);v.setInt16(at+8,snorm(ny/l),true);v.setInt16(at+10,snorm(nz/l),true);
   v.setInt16(at+12,snorm((x+z*.57)/4),true);v.setInt16(at+14,snorm((y-z*.43)/4),true);v.setUint16(at+16,slot,true);
  }
  const result={first:vertexCount,indices:used};vertexChunks.push(bytes);vertexCount+=n;if(vertexCount>65535)throw Error('Composite vertex budget: '+kind);dedup.set(key,result);return result;
 }
 function append(slot,shape,level,space){const part=add(slot,shape,level,space);for(const j of part.indices)indices.push(part.first+j);}
 return {
 range(records,level,space){const offset=indices.length;for(const p of records)append(p.slot,p.shape,level,space);return indices.length>offset?{offset,count:indices.length-offset}:null;},
 finish(extra={}){let json=JSON.stringify({kind,version:1,variants,...extra});while(json.length%4)json+=' ';const bytes=new Uint8Array(24+json.length+vertexCount*COMPOSITE_STRIDE+indices.length*2),v=new DataView(bytes.buffer);v.setUint32(0,0x50435653,true);v.setUint32(4,1,true);v.setUint32(8,json.length,true);v.setUint32(12,vertexCount,true);v.setUint32(16,indices.length,true);v.setUint32(20,bytes.length,true);bytes.set(ascii(json),24);let at=24+json.length;for(const a of vertexChunks){bytes.set(a,at);at+=a.length;}for(const i of indices){v.setUint16(at,i,true);at+=2;}if(bytes.length>8*1024*1024)throw Error('Composite exceeds asset budget: '+kind);return bytes;}};
}
export function buildEnvironmentAsset(geometry,groups){
 const env=makeBuilder('environment',geometry),chunks=[];let chunk={groups:[],rows:[]},n=0;
 function finishChunk(){
  if(!chunk.groups.length)return;
  // Each tier's visible-group index ranges are contiguous, enabling coalesced draws.
  for(const g of chunk.groups)g[1]=env.range(g.records.filter(p=>p.detail<=1),'base','');
  for(const g of chunk.groups)delete g.records;chunks.push(chunk);
 }
 for(const group of groups){
  if(group.props.length>MAX_COMPOSITE_PARTS)throw Error('Oversized scenery group');
  if(n+group.props.length>MAX_COMPOSITE_PARTS){finishChunk();chunk={groups:[],rows:[]};n=0;}
  const records=group.props.map((p,i)=>({...p,slot:n+i})),rows=new Float32Array(group.props.length*COMPOSITE_FLOATS);
  group.props.forEach((p,i)=>packCompositePart(rows,i,p.m,p.color,p.glow,p.metal,p.ground));chunk.rows.push(...rows);n+=records.length;
  chunk.groups.push({id:group.id,records});
 }finishChunk();return env.finish({chunks,groupCount:groups.length});
}
