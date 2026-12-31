import {buildMotionLibrary} from './boss-arena-motion-authoring.mjs';
// Offline only: capture the existing production character placements and
// construct shared indexed rigid-skin geometry. No runtime vertex generation.
import {createCharacterRenderer} from '../study-session-games/boss-arena-3d/src/arena-characters.js';
import {renderFamiliar} from '../study-session-games/boss-arena-3d/src/arena-familiar-models.js';
import {renderCastFocus} from '../study-session-games/boss-arena-3d/src/arena-celestial-visuals.js';
import {groupArenaEnvironment} from '../study-session-games/boss-arena-3d/src/arena-environment.js';
import {transform,beginMatrixFrame,endMatrixFrame} from '../study-session-games/boss-arena-3d/src/math3d.js';
import {RIGID_LOCAL_ROWS} from '../study-session-games/boss-arena-3d/src/arena-rigid-local-data.js';
import {COMPOSITE_STRIDE,MAX_COMPOSITE_PARTS,COMPOSITE_FLOATS,COMPOSITE_FILES,actorVariant,castVariant,packCompositePart} from '../study-session-games/boss-arena-3d/src/arena-composite-format.js';

const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
const snorm=n=>Math.max(-32767,Math.min(32767,Math.round(n*32767)));
const tiers=[['low',0],['base',1],['base',2],['high',2]];
function resolve(geometry,shape,level){return geometry[level+'_'+shape]?level+'_'+shape:shape;}
function makeBuilder(kind,geometry){
 const vertexChunks=[],indices=[],variants=Object.create(null),dedup=new Map(),slots=new Map(),variantRanges=new Map();let vertexCount=0;
 function add(slot,shape,local,level,space=''){
  const name=resolve(geometry,shape,level),key=space+'|'+slot+'|'+name+'|'+local;
  if(dedup.has(key))return dedup.get(key);
  const mesh=geometry[name];if(!mesh)throw Error('Unknown composite source '+name);
  const src=mesh.vertices,n=src.length/6,bytes=new Uint8Array(n*COMPOSITE_STRIDE),v=new DataView(bytes.buffer),m=local>=0?RIGID_LOCAL_ROWS[local]:null;
  const ax=m?m[0]*m[0]+m[1]*m[1]+m[2]*m[2]:1,ay=m?m[4]*m[4]+m[5]*m[5]+m[6]*m[6]:1,az=m?m[8]*m[8]+m[9]*m[9]+m[10]*m[10]:1;
  for(let i=0;i<n;i++){
   const s=i*6,at=i*COMPOSITE_STRIDE,x=src[s],y=src[s+1],z=src[s+2],nx=src[s+3],ny=src[s+4],nz=src[s+5];
   const p=m?[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]:[x,y,z];
   const a=m?(m[0]*nx/ax+m[4]*ny/ay+m[8]*nz/az):nx,b=m?(m[1]*nx/ax+m[5]*ny/ay+m[9]*nz/az):ny,c=m?(m[2]*nx/ax+m[6]*ny/ay+m[10]*nz/az):nz,l=Math.hypot(a,b,c)||1;
   for(let k=0;k<3;k++){if(Math.abs(p[k])>8)throw Error('Composite coordinate exceeds encoding');v.setInt16(at+k*2,snorm(p[k]/8),true);}
   v.setInt16(at+6,snorm(a/l),true);v.setInt16(at+8,snorm(b/l),true);v.setInt16(at+10,snorm(c/l),true);
   v.setInt16(at+12,snorm((x+z*.57)/4),true);v.setInt16(at+14,snorm((y-z*.43)/4),true);v.setUint16(at+16,slot,true);
  }
  const result={first:vertexCount,indices:mesh.indices};vertexChunks.push(bytes);vertexCount+=n;if(vertexCount>65535)throw Error('Composite vertex budget: '+kind);dedup.set(key,result);return result;
 }
 function append(slot,shape,local,level,space){const part=add(slot,shape,local,level,space);for(const j of part.indices)indices.push(part.first+j);}
 return {variant(key,records,level){if(!records.length||records.length>MAX_COMPOSITE_PARTS)throw Error('Composite part budget: '+kind+' '+key+' '+records.length);
  const seen=new Map(),ids=records.map(p=>{const k=p.shape+':'+p.local,n=seen.get(k)||0;seen.set(k,n+1);const id=k+':'+n;if(!slots.has(id)){if(slots.size>=MAX_COMPOSITE_PARTS)throw Error('Composite union part budget: '+kind);slots.set(id,slots.size);}return slots.get(id);});
  const signature=records.map((p,i)=>ids[i]+':'+resolve(geometry,p.shape,level)+':'+p.local).join('|');let range=variantRanges.get(signature);
  if(!range){const offset=indices.length;records.forEach((p,i)=>append(ids[i],p.shape,p.local,level,''));range={offset,count:indices.length-offset};variantRanges.set(signature,range);}
  variants[key]={...range,shapes:records.map(p=>p.shape),locals:records.map(p=>p.local),slots:ids};},
 range(records,level,space){const offset=indices.length;for(const p of records)append(p.slot,p.shape,p.local??-1,level,space);return indices.length>offset?{offset,count:indices.length-offset}:null;},
 finish(extra={},material=null){if(material&&(!(material instanceof Uint8Array)||material.byteLength!==256*256*5||kind!=='environment'))throw Error('Invalid shared material data.');let json=JSON.stringify({kind,version:1,variants,...extra,motion:buildMotionLibrary(kind),...(material?{materialBytes:material.byteLength}:{})});while(json.length%4)json+=' ';const bytes=new Uint8Array(24+json.length+vertexCount*COMPOSITE_STRIDE+indices.length*2+(material?.byteLength||0)),v=new DataView(bytes.buffer);v.setUint32(0,0x50435653,true);v.setUint32(4,1,true);v.setUint32(8,json.length,true);v.setUint32(12,vertexCount,true);v.setUint32(16,indices.length,true);v.setUint32(20,bytes.length,true);bytes.set(ascii(json),24);let at=24+json.length;for(const a of vertexChunks){bytes.set(a,at);at+=a.length;}for(const i of indices){v.setUint16(at,i,true);at+=2;}if(material)bytes.set(material,at);if(bytes.length>8*1024*1024)throw Error('Composite exceeds asset budget: '+kind);return bytes;}};
}
function capture(run){const records=[],part=(parent,shape)=>records.push({shape,local:-1});part.fixed=(parent,shape,color,local)=>records.push({shape,local});part.effect=()=>{};part.effect.fixed=()=>{};part.castFocus=()=>{};beginMatrixFrame();try{run(part);}finally{endMatrixFrame();}return records;}
const actor={x:0,z:0,heading:0},world={moving:0,bossMoving:0,gaitPhase:0,heroGaitPhase:0,reducedMotion:true,phase:1,awaken:0,effects:[],victory:0,phaseTransition:0};
export function buildEnvironmentAsset(geometry,material,groups){
 const env=makeBuilder('environment',geometry),chunks=[];let chunk={groups:[],rows:[]},n=0;
 function finishChunk(){
  if(!chunk.groups.length)return;
  // Each tier's visible-group index ranges are contiguous, enabling coalesced draws.
  for(const detail of [1,2])for(const g of chunk.groups)g[detail]=env.range(g.records.filter(p=>p.detail<=detail),'base','');
  for(const g of chunk.groups)delete g.records;chunks.push(chunk);
 }
 for(const group of groups){
  if(group.props.length>MAX_COMPOSITE_PARTS)throw Error('Oversized scenery group');
  if(n+group.props.length>MAX_COMPOSITE_PARTS){finishChunk();chunk={groups:[],rows:[]};n=0;}
  const records=group.props.map((p,i)=>({...p,slot:n+i})),rows=new Float32Array(group.props.length*COMPOSITE_FLOATS);
  group.props.forEach((p,i)=>packCompositePart(rows,i,p.m,p.color,p.glow,p.metal,p.ground));chunk.rows.push(...rows);n+=records.length;
  chunk.groups.push({id:group.id,records});
 }finishChunk();return env.finish({chunks,groupCount:groups.length},material);
}
export function buildCompositeAssets(geometry,material=null){
 const out={};
 for(const kind of ['hero','guardian','crystal','astral','stone','solar']){
  const b=makeBuilder(kind,geometry),states=kind==='hero'?[0,1]:kind==='guardian'?[1,2,3]:[0];
  for(const [level,detail] of tiers)for(const state of states){
   const records=capture(part=>{
    if(kind==='hero'||kind==='guardian'){
     const renderer=createCharacterRenderer({part,draw:()=>{},getBudget:()=>({detail})});
     if(kind==='hero')renderer.hero(actor,0,{...world,awaken:state});else renderer.guardian(actor,0,false,{...world,phase:state});
    }else{
     const types=['crystal','astral','stone','solar'],type=types.indexOf(kind),names=['Crystal Minion','Astral Wisp','Stone Familiar','Solar Wisp'];
     renderFamiliar({id:1,type,kind:names[type],x:0,z:0,heading:0,age:0,gait:0,state:'roam',health:1,maximum:1},0,{part,detail,reducedMotion:true});
    }
   });
   b.variant(actorVariant(level,detail,state),records,level);
  }
  out[COMPOSITE_FILES[kind]]=b.finish();
 }
 out[COMPOSITE_FILES.environment]=buildEnvironmentAsset(geometry,material,groupArenaEnvironment());
 const fx=makeBuilder('effects',geometry);
 for(const [level,detail] of tiers)for(const reduced of [false,true]){
  const records=capture(part=>renderCastFocus(transform(0,0,0),{index:0,progress:.5},{energy:1},'cyan',{part,detail,reducedMotion:reduced}));
  fx.variant('cast:'+castVariant(level,detail,reduced),records,level);
 }
 // The two/three recharge crystals are one independently animated effect.
 for(const count of [2,3])fx.variant('recharge:'+count,Array.from({length:count},()=>({shape:'crystal',local:-1})),'base');
 // Each orb contains two nested authored meshes; runtime uses the existing
 // batched primitive path when more than one projectile is present.
 fx.variant('orb',[{shape:'ball',local:-1},{shape:'ball',local:-1}],'base');
 // Shared multi-shape effect clusters; identical arc/spark topology serves
 // mobility echoes, healing, barrier and ascension. Same-shape repetitions
 // stay in the instanced renderer rather than forcing separate draws.
 for(const [key,shapes] of [['orb-warning',['ball','facet']],['arc-spark',['energyArc','facet']],['phase-transition',['energyArc','crystal','crystal','crystal','crystal']]])fx.variant(key,shapes.map(shape=>({shape,local:-1})),'base');
 out[COMPOSITE_FILES.effects]=fx.finish();return out;
}
