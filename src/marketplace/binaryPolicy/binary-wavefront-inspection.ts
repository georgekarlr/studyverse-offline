import type {BinaryWorkBudget} from './binary-validation-budget.ts';
import {requireLocalAsset,requireLocalPath} from './binary-asset-references.ts';

const MAX_GEOMETRY=2000000,MAX_FACE_VERTICES=64,MAX_LINE=65536;
const MAX_NAMES_PER_ASSET=4096,MAX_PACKAGE_NAMES=16384,MAX_NAME_LENGTH=128;
const MAX_LIBRARIES=256;
const MATERIALS=new Set(['mtl']);
const TEXTURES=new Set(['png','jpg','jpeg','webp','avif','svg','ktx2','dds','hdr']);
const MAP_COMMANDS=new Set(['map_ka','map_kd','map_ks','map_ns','map_d','map_bump','bump','norm',
 'map_roughness','map_metallic','map_pr','map_pm','map_ps','map_ke','disp','decal','refl']);
function invalid():never{throw new Error('Invalid packaged Wavefront asset.');}
/** The enclosing wire text validator already enforces UTF-8, NUL/source-map
 * rejection and 8 MiB encoded size. Avoid a whole-file array of lines. */
function* lines(text:string):Iterable<string>{
 let start=0;
 while(start<text.length){
  const next=text.indexOf('\n',start),end=next<0?text.length:next;
  if(end-start>MAX_LINE)invalid();
  const line=text.slice(start,end).trim();
  // A continuation changes path/token interpretation between loaders.
  if(line.endsWith('\\'))invalid();
  if(line&&!line.startsWith('#'))yield line;
  start=end+1;
 }
}
function numeric(token:string):boolean{
 return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)&&Number.isFinite(Number(token));
}
function numberFields(fields:string[],minimum:number):void{
 if(fields.length<minimum||!fields.every(numeric))invalid();
}
type Counts=[number,number,number];
type ObjSummary={libraries:ReadonlySet<string>;used:ReadonlySet<string>};
type MtlSummary={defined:ReadonlySet<string>};
function materialName(value:string):string{
 // A single exact token avoids disagreement among Wavefront loaders.
 if(!value||value.length>MAX_NAME_LENGTH||value!==value.normalize('NFC')||
  /[\s\u0000-\u001f\u007f#"'\\]/u.test(value))invalid();
 return value;
}
function addBounded(set:Set<string>,name:string,max:number):void{
 set.add(name);
 if(set.size>max)invalid();
}
function faceIndex(raw:string,kind:number,counts:Counts,largest:Counts):void{
 if(!/^[+-]?\d+$/.test(raw))invalid();
 const value=Number(raw);
 if(!Number.isSafeInteger(value)||value===0)invalid();
 if(value<0){
  if(-value>counts[kind])invalid();
 }else largest[kind]=Math.max(largest[kind],value);
}
function inspectObj(path:string,text:string,assets:ReadonlyMap<string,number>,budget:BinaryWorkBudget):ObjSummary{
 const counts:Counts=[0,0,0],largest:Counts=[0,0,0];
 const libraries=new Set<string>(),used=new Set<string>();
 let faces=0,triangles=0;
 for(const line of lines(text)){
  budget.charge('structuralRecords',1);
  const split=line.search(/\s/),cmd=split<0?line:line.slice(0,split);
  const value=split<0?'':line.slice(split).trim();
  if(cmd==='v'||cmd==='vt'||cmd==='vn'){
   const fields=value?value.split(/\s+/):[];
   numberFields(fields,cmd==='vt'?2:3);
   const kind=cmd==='v'?0:cmd==='vt'?1:2;
   if(++counts[kind]>MAX_GEOMETRY)invalid();
  }else if(cmd==='f'){
   const vertices=value?value.split(/\s+/):[];
   if(vertices.length<3||vertices.length>MAX_FACE_VERTICES||
     ++faces>MAX_GEOMETRY||(triangles+=vertices.length-2)>MAX_GEOMETRY)invalid();
   budget.charge('triangles',vertices.length-2);
   for(const vertex of vertices){
    const parts=vertex.split('/');
    if(parts.length>3||!parts[0]||(parts.length===2&&!parts[1])||
     (parts.length===3&&!parts[2]))invalid();
    faceIndex(parts[0],0,counts,largest);
    if(parts[1])faceIndex(parts[1],1,counts,largest);
    if(parts[2])faceIndex(parts[2],2,counts,largest);
   }
  }else if(cmd==='mtllib'){
   // The client treats the full remainder as one library reference.
   // Reject ambiguity with loaders that tokenize multiple libraries.
   if(!value||/\s/.test(value))invalid();
   addBounded(libraries,requireLocalPath(path,value,assets,MATERIALS),MAX_LIBRARIES);
  }else if(cmd==='usemtl'){
   addBounded(used,materialName(value),MAX_NAMES_PER_ASSET);
  }else if(!['o','g','s'].includes(cmd)){
   // The marketplace subset is polygonal, not arbitrary Wavefront commands.
   invalid();
  }
 }
 if(!counts[0]||largest.some((n,i)=>n>counts[i])||(used.size&&!libraries.size))invalid();
 return {libraries,used};
}
/** Texture option subset with explicit arity. A single trailing path must
 * remain; do not guess a filename from an unknown option or extra token. */
function texturePath(value:string):string{
 const tokens=value?value.split(/\s+/):[];
 let i=0;
 while(i<tokens.length&&tokens[i].startsWith('-')){
  const option=tokens[i++];
  if(['-o','-s','-t'].includes(option)){
   let n=0;
   while(n<3&&i<tokens.length-1&&numeric(tokens[i])){i++;n++;}
   if(!n)invalid();
  }else if(['-bm','-boost','-texres'].includes(option)){
   if(i>=tokens.length-1||!numeric(tokens[i++]))invalid();
  }else if(option==='-mm'){
   if(i+1>=tokens.length-1||!numeric(tokens[i++])||!numeric(tokens[i++]))invalid();
  }else if(['-blendu','-blendv','-clamp','-cc'].includes(option)){
   if(i>=tokens.length-1||!['on','off'].includes(tokens[i++]))invalid();
  }else if(option==='-imfchan'){
   if(i>=tokens.length-1||!['r','g','b','m','l','z'].includes(tokens[i++]))invalid();
  }else if(option==='-type'){
   if(i>=tokens.length-1||!['sphere','cube_top','cube_bottom','cube_front','cube_back','cube_left','cube_right'].includes(tokens[i++]))invalid();
  }else invalid();
 }
 if(i!==tokens.length-1||!tokens[i]||tokens[i].startsWith('-'))invalid();
 return tokens[i];
}
const COLOR_PROPERTIES=new Set(['ka','kd','ks','ke','tf']);
const FRACTION_PROPERTIES=new Set(['d','tr','pr','pm','ps','pc','pcr','aniso','anisor']);
function scalar(value:string,min:number,max:number,whole=false):number{
 if(!numeric(value))invalid();
 const n=Number(value);
 if(n<min||n>max||(whole&&!Number.isInteger(n)))invalid();
 return n;
}
function inspectMtl(path:string,text:string,assets:ReadonlyMap<string,number>,budget:BinaryWorkBudget):MtlSummary{
 const defined=new Set<string>();
 let current=false,properties=new Set<string>(),opacity:number|undefined,transparency:number|undefined;
 for(const line of lines(text)){
  budget.charge('structuralRecords',1);
  const split=line.search(/\s/),cmd=(split<0?line:line.slice(0,split)).toLowerCase();
  const value=split<0?'':line.slice(split).trim();
  if(cmd==='newmtl'){
   const name=materialName(value);
   if(defined.has(name))invalid();
   addBounded(defined,name,MAX_NAMES_PER_ASSET);
   current=true;properties=new Set<string>();opacity=undefined;transparency=undefined;
   continue;
  }
  if(!current)invalid();
  // Reflection maps can specify multiple cube faces; repeated properties
  // otherwise leave loader-dependent precedence. Keep a conservative subset.
  if(properties.has(cmd))invalid();
  properties.add(cmd);
  if(MAP_COMMANDS.has(cmd)){
   requireLocalAsset(path,texturePath(value),assets,TEXTURES);
  }else if(COLOR_PROPERTIES.has(cmd)){
   const parts=value.split(/\s+/);
   if(parts.length!==3)invalid();
   for(const part of parts)scalar(part,0,1);
  }else if(FRACTION_PROPERTIES.has(cmd)){
   const n=scalar(value,0,1);
   if(cmd==='d')opacity=n;
   if(cmd==='tr')transparency=n;
   if(opacity!==undefined&&transparency!==undefined&&Math.abs(opacity+transparency-1)>1e-6)invalid();
  }else if(cmd==='ns')scalar(value,0,1000);
  else if(cmd==='ni')scalar(value,0.001,10);
  else if(cmd==='illum')scalar(value,0,10,true);
  else invalid();
 }
 if(!defined.size)invalid();
 return {defined};
}

/** Package-scoped dependency summaries, not retained material text.
 * Every asset is inspected in stream order; linkage runs only after all
 * asset digests have matched, so later libraries are allowed. */
export function createWavefrontInspector(assets:ReadonlyMap<string,number>,budget:BinaryWorkBudget){
 const objects=new Map<string,ObjSummary>(),materials=new Map<string,MtlSummary>();
 let names=0;
 function charge(count:number){
  names+=count;
  if(names>MAX_PACKAGE_NAMES)invalid();
 }
 return {
  inspect(path:string,ext:'obj'|'mtl',text:string):void{
   if(objects.has(path)||materials.has(path))invalid();
   if(ext==='obj'){
    const summary=inspectObj(path,text,assets,budget);
    charge(summary.used.size);objects.set(path,summary);
   }else{
    const summary=inspectMtl(path,text,assets,budget);
    charge(summary.defined.size);materials.set(path,summary);
   }
  },
  finish():void{
   for(const obj of objects.values()){
    // Resolve exact case-sensitive names only from this object's declared
    // libraries. An unrelated library cannot satisfy a missing material.
    const available=new Set<string>();
    for(const path of obj.libraries){
     const library=materials.get(path);
     if(!library)invalid();
     for(const name of library.defined){
      if(available.has(name))invalid();
      available.add(name);
     }
    }
    for(const name of obj.used)if(!available.has(name))invalid();
   }
  },
 };
}
