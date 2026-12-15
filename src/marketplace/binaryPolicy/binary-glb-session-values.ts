/** Value checks for the already range-validated Session dense accessor subset.
 * Every row is visited once in file order; only a short cross-slice tail,
 * per-accessor extrema and constraint state are retained. */
type JsonRecord=Record<string,unknown>;
export interface SessionAccessorLayout{
 start:number;stride:number;count:number;width:number;component:number;
 componentType:number;normalized:boolean;min:unknown;max:unknown;
}
function invalid():never{throw new Error('Invalid Session GLB accessor values.');}
const MAX_ROW=64;
type Rule={bound:number;exclusive:number;fraction:boolean;unit:boolean;tangent:boolean;weights:boolean;time:boolean};
type State={layout:SessionAccessorLayout;rule:Rule;next:number;last:number;lo:number[];hi:number[]};
function list(v:unknown):JsonRecord[]{return (v??[]) as JsonRecord[];}
/** All referenced arrays/indices have been checked by scene metadata validation.
 * Combine constraints rather than rescan shared data for every mesh instance. */
function buildRules(doc:JsonRecord,count:number):Rule[]{
 const rules=Array.from({length:count},():Rule=>({
  bound:Infinity,exclusive:Infinity,fraction:false,unit:false,tangent:false,weights:false,time:false,
 }));
 const accessors=list(doc.accessors),meshes=list(doc.meshes),skins=list(doc.skins);
 const get=(i:unknown):Rule=>{
  if(typeof i!=='number'||!Number.isSafeInteger(i)||i<0||i>=rules.length)invalid();
  return rules[i];
 };
 const bound=(r:Rule,n:number)=>{r.bound=Math.min(r.bound,n);};
 const exclusive=(r:Rule,n:number)=>{r.exclusive=Math.min(r.exclusive,n);};
 // A mesh may be instantiated against different skins. Use the smallest
 // joint count across those instances for any shared joint accessor.
 const skinLimits=new Map<number,number>();
 for(const node of list(doc.nodes)){
  if(node.mesh===undefined||node.skin===undefined)continue;
  const mesh=node.mesh as number,joints=(skins[node.skin as number].joints as unknown[]).length;
  skinLimits.set(mesh,Math.min(skinLimits.get(mesh)??Infinity,joints));
 }
 for(let i=0;i<meshes.length;i++){
  for(const p of list(meshes[i].primitives)){
   const attrs=p.attributes as JsonRecord;
   if(p.indices!==undefined)exclusive(get(p.indices),accessors[attrs.POSITION as number].count as number);
   for(const [name,index] of Object.entries(attrs)){
    const r=get(index);
    switch(name){
     case 'POSITION':bound(r,10000);break;
     case 'NORMAL':r.unit=true;break;
     case 'TANGENT':r.tangent=true;break;
     case 'TEXCOORD_0':case 'TEXCOORD_1':bound(r,1000);break;
     case 'COLOR_0':r.fraction=true;break;
     case 'WEIGHTS_0':r.fraction=true;r.weights=true;break;
     case 'JOINTS_0':if(skinLimits.has(i))exclusive(r,skinLimits.get(i)!);break;
     default:invalid();
    }
   }
  }
 }
 for(const animation of list(doc.animations)){
  const samplers=list(animation.samplers);
  for(const channel of list(animation.channels)){
   const s=samplers[channel.sampler as number],target=channel.target as JsonRecord;
   get(s.input).time=true;
   const output=get(s.output);
   if(target.path==='rotation')output.unit=true;
   else bound(output,target.path==='scale'?1000:10000);
  }
 }
 return rules;
}
function read(v:DataView,at:number,type:number):number{
 switch(type){
  case 5120:return v.getInt8(at);
  case 5121:return v.getUint8(at);
  case 5122:return v.getInt16(at,true);
  case 5123:return v.getUint16(at,true);
  case 5125:return v.getUint32(at,true);
  case 5126:return v.getFloat32(at,true);
  default:return invalid();
 }
}
function normalize(x:number,type:number):number{
 switch(type){
  case 5120:return Math.max(-1,x/127);
  case 5121:return x/255;
  case 5122:return Math.max(-1,x/32767);
  case 5123:return x/65535;
  default:return invalid();
 }
}
function checkRow(state:State,v:DataView,at:number):void{
 const a=state.layout,r=state.rule;
 let normSquared=0,tangentSquared=0,sum=0;
 for(let j=0;j<a.width;j++){
  const raw=read(v,at+j*a.component,a.componentType);
  if(!Number.isFinite(raw)||(a.componentType===5126&&Math.abs(raw)>1000000))invalid();
  state.lo[j]=Math.min(state.lo[j],raw);state.hi[j]=Math.max(state.hi[j],raw);
  const x=a.normalized?normalize(raw,a.componentType):raw;
  if(Math.abs(x)>r.bound||(r.fraction&&(x<0||x>1))||
   (r.exclusive!==Infinity&&(!Number.isInteger(x)||x<0||x>=r.exclusive)))invalid();
  if(r.time){if(x<0||x<=state.last||x>600)invalid();state.last=x;}
  if(r.unit)normSquared+=x*x;
  if(r.tangent){
   if(j<3)tangentSquared+=x*x;
   else if(Math.abs(Math.abs(x)-1)>=1e-5)invalid();
  }
  if(r.weights)sum+=x;
 }
 if((r.unit&&Math.abs(Math.sqrt(normSquared)-1)>=0.02)||
  (r.tangent&&Math.abs(Math.sqrt(tangentSquared)-1)>=0.02)||
  (r.weights&&Math.abs(sum-1)>=0.025))invalid();
}
function compareBounds(declared:unknown,actual:number[]):void{
 if(declared===undefined)return;
 if(!Array.isArray(declared)||declared.length!==actual.length||
  declared.some((x,j)=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>4294967295||
    Math.abs(x-actual[j])>Math.max(1e-5,Math.abs(actual[j])*1e-6)))invalid();
}
export interface SessionValueInspector{
 consume(start:number,bytes:Uint8Array):void;
 finish():void;
}
export function createSessionValueInspector(doc:JsonRecord,layouts:SessionAccessorLayout[],length:number):SessionValueInspector{
 const rules=buildRules(doc,layouts.length);
 const states:State[]=layouts.map((layout,i)=>({
  layout,rule:rules[i],next:0,last:-1,lo:Array(layout.width).fill(Infinity),hi:Array(layout.width).fill(-Infinity),
 }));
 for(const {layout:a} of states){
  if(a.width*a.component>MAX_ROW||a.width<1||a.count<1)invalid();
 }
 const tail=new Uint8Array(MAX_ROW-1),scratch=new Uint8Array(MAX_ROW);
 const scratchView=new DataView(scratch.buffer);
 let tailLength=0,position=0;
 return {
  consume(start,bytes){
   if(start!==position||bytes.length<1||bytes.length>length-position)invalid();
   const end=start+bytes.length,v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
   for(const state of states){
    const a=state.layout,rowBytes=a.width*a.component;
    while(state.next<a.count){
     const row=a.start+state.next*a.stride;
     if(row+rowBytes>end)break;
     if(row<start){
      const prefix=start-row;
      if(prefix>tailLength||prefix>=rowBytes)invalid();
      scratch.set(tail.subarray(tailLength-prefix,tailLength),0);
      scratch.set(bytes.subarray(0,rowBytes-prefix),prefix);
      checkRow(state,scratchView,0);
     }else checkRow(state,v,row-start);
     state.next++;
    }
   }
   // Preserve only the suffix needed for a split element, even across tiny reads.
   if(bytes.length>=tail.length){tail.set(bytes.subarray(bytes.length-tail.length));tailLength=tail.length;}
   else{
    const keep=Math.min(tailLength,tail.length-bytes.length);
    tail.copyWithin(0,tailLength-keep,tailLength);
    tail.set(bytes,keep);tailLength=keep+bytes.length;
   }
   position=end;
  },
  finish(){
   if(position!==length)invalid();
   for(const s of states){
    if(s.next!==s.layout.count)invalid();
    compareBounds(s.layout.min,s.lo);compareBounds(s.layout.max,s.hi);
   }
  },
 };
}
