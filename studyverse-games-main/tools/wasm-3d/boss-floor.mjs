// Offline authoring for Boss Arena WASM. Reads the original material and
// writes only the WASM edition's environment and matching visibility bounds.
import {readFile,writeFile} from 'node:fs/promises';
import {buildEnvironmentAsset} from '../boss-arena-composite-authoring.mjs';
import {decodeCompositeAsset} from '../../study-session-games/boss-arena-3d-wasm/src/arena-composite-format.js';
import {groupArenaEnvironment} from '../../study-session-games/boss-arena-3d-wasm/src/arena-environment.js';
import {sceneryBounds} from '../../study-session-games/boss-arena-3d-wasm/src/arena-visibility.js';
import {BASE_NAMES,DETAIL_NAMES,decodeMeshLibrary} from '../../study-session-games/boss-arena-3d-wasm/src/arena-mesh-library.js';

const boss=new URL('../../study-session-games/boss-arena-3d-wasm/',import.meta.url);
const segments=128;

// Adjacent bands share exactly the same quantized positions. Only their
// material IDs differ. No two triangles cover the same patch of ground.
function band(inner,outer){
 const vertices=[],indices=[];
 function row(radius){
  const base=vertices.length/6;
  for(let i=0;i<segments;i++){
   const a=i*2*Math.PI/segments;
   vertices.push(radius*Math.cos(a)/2,0,radius*Math.sin(a)/2,0,1,0);
  }
  return base;
 }
 const outside=row(outer),inside=inner?row(inner):segments;
 if(!inner)vertices.push(0,0,0,0,1,0);
 for(let i=0;i<segments;i++){
  const j=(i+1)%segments;
  indices.push(inner?inside+i:inside,outside+j,outside+i);
  if(inner)indices.push(inside+i,inside+j,outside+j);
 }
 return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
}

function buildFloor(props,geometry){
 const base=props.find(p=>p.shape==='plinth');
 const stone=props.find(p=>p.shape==='floor');
 const rings=props.filter(p=>p.shape==='ring');
 const gold=rings.filter(p=>p.color==='gold');
 const slate=rings.find(p=>p.color==='slate'),marble=rings.find(p=>p.color==='marble');
 if(!base||!stone||!slate||!marble||gold.length!==4)throw Error('Unexpected arena layout');
 // Recess the foundation below the playable surface, preserving its bottom.
 const foundation={...base,m:base.m.slice()};
 foundation.m[5]=.59;foundation.m[13]=-.84;
 const parts=[foundation];
 // Shared scale keeps every packed coordinate below the format limit of 8.
 const m=new Float32Array([2,0,0,0,0,1,0,0,0,0,2,0,0,0,0,1]);
 let inner=0;
 function add(outer,material){
  if(!(outer>inner))throw Error('Invalid inlay radius');
  const shape='inlay'+parts.length;
  geometry[shape]=band(inner,outer);
  parts.push({...material,shape,m,ground:material===stone?1:2,detail:0});
  inner=outer;
 }
 // Retain the authored ring centers, using stone between the inner markings.
 const widths=[.16,.22,.30,.20];
 gold.forEach((ring,index)=>{
  const radius=ring.m[0],half=widths[index];
  add(radius-half,index===3?slate:stone);
  add(radius+half,ring);
 });
 add(13.55,marble);
 add(13.90,slate);
 return parts;
}

// Use the same prop order as the precompiled environment draw ranges.
async function library(file,names){
 const data=await readFile(new URL('assets/'+file,boss));
 return decodeMeshLibrary(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),names);
}
const basic=await library('celestial-base.glb',BASE_NAMES);
const detailed=await library('celestial-rigid-detail.glb',DETAIL_NAMES);
const geometry={...basic,...Object.fromEntries(Object.entries(detailed).map(([key,m])=>['high_'+key,m]))};
const radii={};
for(const [name,m] of Object.entries(geometry)){
 let radius=0;
 for(let i=0;i<m.vertices.length;i+=6)radius=Math.max(radius,Math.hypot(m.vertices[i],m.vertices[i+1],m.vertices[i+2]));
 radii[name]=radius;
}
const boundsCache=new Map();
const layout=groupArenaEnvironment();
const center=layout.find(g=>g.props.some(p=>p.shape==='floor'));
if(!center)throw Error('Missing arena floor');
center.props=buildFloor(center.props,geometry);
const groups=layout.map(({id,obstruction,props})=>{
 const bounds=sceneryBounds(props,geometry,boundsCache);
 if(!bounds)throw Error('Missing scenery bounds for group '+id);
 return {id,obstruction,count:props.length,bounds};
});

const file='assets/celestial-environment.bin';
const source=await readFile(new URL('../../study-session-games/boss-arena-3d/'+file,import.meta.url));
const {material}=decodeCompositeAsset(source.buffer.slice(source.byteOffset,source.byteOffset+source.length),'environment');
const data=buildEnvironmentAsset(geometry,material,layout);
decodeCompositeAsset(data.buffer,'environment');
await writeFile(new URL(file,boss),data);
const table='// Baked offline by the WASM scenery builder.\n'+
 'export const RADII='+JSON.stringify(radii)+';\nexport const GROUPS='+JSON.stringify(groups)+';\n';
await writeFile(new URL('scenery-data.js',boss),table);
