import type {BinaryWorkBudget} from './binary-validation-budget.ts';
/** Metadata-only validation of the client's universal Study Session GLB subset.
 * No binary accessor decoding, graph traversal of unbounded input, or renderer.
 * Call after container, buffer-view, and accessor range validation. */
type JsonRecord=Record<string,unknown>;
function invalid():never{throw new Error('Invalid Session GLB scene metadata.');}
function record(v:unknown):JsonRecord{
 if(!v||typeof v!=='object'||Array.isArray(v))invalid();
 return v as JsonRecord;
}
function array(value:unknown,max:number,optional=false):JsonRecord[]{
 if(value===undefined&&optional)return [];
 if(!Array.isArray(value)||value.length>max)invalid();
 return value.map(record);
}
function ref(value:unknown,length:number):number{
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>=length)invalid();
 return value;
}
function refs(value:unknown,length:number,required=false):number[]{
 if(value===undefined&&!required)return [];
 if(!Array.isArray(value)||value.length>length||(required&&!value.length))invalid();
 const result=value.map(v=>ref(v,length));
 if(new Set(result).size!==result.length)invalid();
 return result;
}
function vector(value:unknown,length:number,max:number):number[]{
 if(!Array.isArray(value)||value.length!==length||
  value.some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>max))invalid();
 return value as number[];
}
function optionalEnum(value:unknown,allowed:readonly unknown[]):void{
 if(value!==undefined&&!allowed.includes(value))invalid();
}
function accessorMatches(a:JsonRecord,type:string,components:readonly number[],normalized:boolean):boolean{
 return a.type===type&&components.includes(a.componentType as number)&&
  (normalized?a.normalized===true:a.normalized===undefined||a.normalized===false);
}
function checkAttribute(name:string,a:JsonRecord):void{
 const float=(type:string)=>accessorMatches(a,type,[5126],false);
 const unsignedNormalized=(type:string)=>accessorMatches(a,type,[5121,5123],true);
 switch(name){
  case 'POSITION':case 'NORMAL':if(!float('VEC3'))invalid();break;
  case 'TANGENT':if(!float('VEC4'))invalid();break;
  case 'TEXCOORD_0':case 'TEXCOORD_1':if(!float('VEC2')&&!unsignedNormalized('VEC2'))invalid();break;
  case 'COLOR_0':if(!['VEC3','VEC4'].some(t=>float(t)||unsignedNormalized(t)))invalid();break;
  case 'JOINTS_0':if(!accessorMatches(a,'VEC4',[5121,5123],false))invalid();break;
  case 'WEIGHTS_0':if(!float('VEC4')&&!unsignedNormalized('VEC4'))invalid();break;
  default:invalid();
 }
}
function optionalBound(value:unknown,min:number,max:number):void{
 if(value!==undefined&&(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max))invalid();
}
function optionalFractionVector(value:unknown,length:number):void{
 if(value!==undefined&&vector(value,length,1).some(x=>x<0))invalid();
}
function checkMaterialFactors(m:JsonRecord,p:JsonRecord):void{
 optionalEnum(m.alphaMode,['OPAQUE','MASK','BLEND']);
 optionalBound(m.alphaCutoff,0,1);
 if(m.doubleSided!==undefined&&typeof m.doubleSided!=='boolean')invalid();
 optionalFractionVector(p.baseColorFactor,4);
 optionalBound(p.metallicFactor,0,1);
 optionalBound(p.roughnessFactor,0,1);
 optionalFractionVector(m.emissiveFactor,3);
 if(m.normalTexture!==undefined)optionalBound(record(m.normalTexture).scale,-10,10);
 if(m.occlusionTexture!==undefined)optionalBound(record(m.occlusionTexture).strength,0,1);
}
function materialUvs(doc:JsonRecord):Set<string>[]{
 const images=array(doc.images,8,true),samplers=array(doc.samplers,16,true),textures=array(doc.textures,16,true);
 for(const sampler of samplers){
  optionalEnum(sampler.magFilter,[9728,9729]);
  optionalEnum(sampler.minFilter,[9728,9729,9984,9985,9986,9987]);
  optionalEnum(sampler.wrapS,[33071,33648,10497]);optionalEnum(sampler.wrapT,[33071,33648,10497]);
 }
 for(const texture of textures){
  ref(texture.source,images.length);
  if(texture.sampler!==undefined)ref(texture.sampler,samplers.length);
 }
 return array(doc.materials,256,true).map(m=>{
  const uvs=new Set<string>();
  const p=m.pbrMetallicRoughness===undefined?{}:record(m.pbrMetallicRoughness);
  checkMaterialFactors(m,p);
  for(const value of [p.baseColorTexture,p.metallicRoughnessTexture,m.normalTexture,m.occlusionTexture,m.emissiveTexture]){
   if(value===undefined)continue;
   const tex=record(value);
   ref(tex.index,textures.length);
   const coord=tex.texCoord===undefined?0:ref(tex.texCoord,2);
   uvs.add('TEXCOORD_'+coord);
  }
  return uvs;
 });
}
function meshSummaries(doc:JsonRecord,accessors:JsonRecord[],views:JsonRecord[],uvs:Set<string>[]):{triangles:number;skinned:boolean[]}[]{
 const meshes=array(doc.meshes,256,true);
 if(!meshes.length)invalid();
 let primitiveCount=0;
 return meshes.map(mesh=>{
  const primitives=array(mesh.primitives,256);
  if(!primitives.length||(primitiveCount+=primitives.length)>256||mesh.weights!==undefined)invalid();
  let triangles=0;
  const skinned:boolean[]=[];
  for(const p of primitives){
   if(p.targets!==undefined||(p.mode!==undefined&&p.mode!==4))invalid();
   const attrs=record(p.attributes);
   if(!Object.hasOwn(attrs,'POSITION'))invalid();
   const position=accessors[ref(attrs.POSITION,accessors.length)];
   for(const [name,value] of Object.entries(attrs)){
    const a=accessors[ref(value,accessors.length)];
    if(a.count!==position.count)invalid();
    checkAttribute(name,a);
   }
   const joints=Object.hasOwn(attrs,'JOINTS_0'),weights=Object.hasOwn(attrs,'WEIGHTS_0');
   if(joints!==weights)invalid();
   skinned.push(joints);
   let count=position.count as number;
   if(p.indices!==undefined){
    const index=accessors[ref(p.indices,accessors.length)];
    if(!accessorMatches(index,'SCALAR',[5121,5123,5125],false)||
     views[ref(index.bufferView,views.length)].byteStride!==undefined)invalid();
    count=index.count as number;
   }
   if(!Number.isSafeInteger(count)||count<=0||count%3)invalid();
   triangles+=count/3;
   if(p.material!==undefined){
    for(const uv of uvs[ref(p.material,uvs.length)])if(!Object.hasOwn(attrs,uv))invalid();
   }
  }
  return {triangles,skinned};
 });
}
function checkTransform(node:JsonRecord):void{
 if(node.camera!==undefined||node.weights!==undefined)invalid();
 if(node.matrix!==undefined){
  const m=vector(node.matrix,16,10000);
  if(node.translation!==undefined||node.rotation!==undefined||node.scale!==undefined||
   m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1)invalid();
 }
 if(node.translation!==undefined)vector(node.translation,3,10000);
 if(node.scale!==undefined)vector(node.scale,3,1000);
 if(node.rotation!==undefined&&Math.abs(Math.hypot(...vector(node.rotation,4,1))-1)>=0.02)invalid();
}
function checkAnimations(doc:JsonRecord,nodes:JsonRecord[],accessors:JsonRecord[]):void{
 let channels=0;
 for(const animation of array(doc.animations,32,true)){
  const samplers=array(animation.samplers,512),items=array(animation.channels,512);
  if(!samplers.length||!items.length||(channels+=items.length)>512)invalid();
  for(const s of samplers){
   const input=accessors[ref(s.input,accessors.length)];
   ref(s.output,accessors.length);
   if(!accessorMatches(input,'SCALAR',[5126],false))invalid();
   optionalEnum(s.interpolation,['LINEAR','STEP']);
  }
  const targets=new Set<string>();
  for(const item of items){
   const target=record(item.target),node=ref(target.node,nodes.length);
   if(!['translation','rotation','scale'].includes(target.path as string)||nodes[node].matrix!==undefined)invalid();
   const key=node+':'+target.path;
   if(targets.has(key))invalid();
   targets.add(key);
   const s=samplers[ref(item.sampler,samplers.length)];
   const input=accessors[ref(s.input,accessors.length)],output=accessors[ref(s.output,accessors.length)];
   if(!accessorMatches(output,target.path==='rotation'?'VEC4':'VEC3',[5126],false)||output.count!==input.count)invalid();
  }
 }
}
export function inspectSessionSceneMetadata(doc:JsonRecord,budget:BinaryWorkBudget):void{
 const accessors=array(doc.accessors,1024,true),views=array(doc.bufferViews,1024,true);
 for(const a of accessors){
  if((a.normalized!==undefined&&typeof a.normalized!=='boolean')||
   (a.normalized===true&&![5120,5121,5122,5123].includes(a.componentType as number))||
   (typeof a.type==='string'&&a.type.startsWith('MAT')&&a.componentType!==5126))invalid();
 }
 const meshes=meshSummaries(doc,accessors,views,materialUvs(doc));
 const nodes=array(doc.nodes,512,true),scenes=array(doc.scenes,512,true),skins=array(doc.skins,16,true);
 for(const skin of skins){
  const joints=refs(skin.joints,nodes.length,true);
  if(skin.skeleton!==undefined)ref(skin.skeleton,nodes.length);
  if(skin.inverseBindMatrices!==undefined){
   const a=accessors[ref(skin.inverseBindMatrices,accessors.length)];
   if(!accessorMatches(a,'MAT4',[5126],false)||a.count!==joints.length)invalid();
  }
 }
 const parents=new Uint16Array(nodes.length);
 let instancedTriangles=0;
 const children=nodes.map((node,i)=>{
  checkTransform(node);
  if(node.skin!==undefined)ref(node.skin,skins.length);
  if(node.mesh!==undefined){
   const mesh=meshes[ref(node.mesh,meshes.length)];
   instancedTriangles+=mesh.triangles;
   if(instancedTriangles>500000||mesh.skinned.some(flag=>flag!==(node.skin!==undefined)))invalid();
  }else if(node.skin!==undefined)invalid();
  const list=refs(node.children,nodes.length);
  for(const child of list)if(child===i||++parents[child]>1)invalid();
  return list;
 });
 // Every root, not only the selected scene, participates in cycle/depth checks.
 const queue:{node:number;depth:number}[]=[];
 for(let i=0;i<nodes.length;i++)if(!parents[i])queue.push({node:i,depth:0});
 for(let i=0;i<queue.length;i++){
  const {node,depth}=queue[i];
  if(depth>64)invalid();
  for(const child of children[node])queue.push({node:child,depth:depth+1});
 }
 if(queue.length!==nodes.length)invalid();
 for(const scene of scenes)for(const root of refs(scene.nodes,nodes.length))if(parents[root])invalid();
 if(doc.scene!==undefined)ref(doc.scene,scenes.length);
 budget.charge('triangles',Math.max(instancedTriangles,meshes.reduce((sum,mesh)=>sum+mesh.triangles,0)));
 checkAnimations(doc,nodes,accessors);
}
