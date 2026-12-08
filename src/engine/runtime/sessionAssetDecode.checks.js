import {decodeSessionGlb} from './sessionGlbDecode.js';
import {inspectSessionAssetEntries} from './sessionAssetInspection.js';
import {decodeStaticPng,inspectStaticPng} from './staticPngDecode.js';
function model(){return {asset:{version:'2.0'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};}
function glb(doc,bin){const json=new TextEncoder().encode(JSON.stringify(doc)),j=Math.ceil(json.length/4)*4,n=Math.ceil(bin.length/4)*4,out=new Uint8Array(28+j+n),v=new DataView(out.buffer);v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,out.length,true);v.setUint32(12,j,true);v.setUint32(16,0x4e4f534a,true);out.fill(32,20,20+j);out.set(json,20);v.setUint32(20+j,n,true);v.setUint32(24+j,0x004e4942,true);out.set(bin,28+j);return out;}
function triangle(){const b=new Uint8Array(36),v=new DataView(b.buffer);[0,0,0,1,0,0,0,1,0].forEach((n,i)=>v.setFloat32(i*4,n,true));return b;}
function entry(path,mediaType,bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return {path,mediaType,byteLength:bytes.length,sha256:'0'.repeat(64),dataBase64:btoa(s)};}
function animated(){const d=model(),b=new Uint8Array(68);b.set(triangle());const v=new DataView(b.buffer);v.setFloat32(40,1,true);v.setFloat32(56,1,true);d.buffers[0].byteLength=b.length;d.bufferViews.push({buffer:0,byteOffset:36,byteLength:8},{buffer:0,byteOffset:44,byteLength:24});d.accessors.push({bufferView:1,count:2,componentType:5126,type:'SCALAR'},{bufferView:2,count:2,componentType:5126,type:'VEC3'});d.animations=[{samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}];return {d,b};}
function skinned(){const d=model(),b=new Uint8Array(96);b.set(triangle());const v=new DataView(b.buffer);for(let i=0;i<3;i++)v.setFloat32(48+i*16,1,true);d.buffers[0].byteLength=b.length;d.bufferViews.push({buffer:0,byteOffset:36,byteLength:12},{buffer:0,byteOffset:48,byteLength:48});d.accessors.push({bufferView:1,count:3,componentType:5121,type:'VEC4'},{bufferView:2,count:3,componentType:5126,type:'VEC4'});d.meshes[0].primitives[0].attributes.JOINTS_0=1;d.meshes[0].primitives[0].attributes.WEIGHTS_0=2;d.nodes[0].skin=0;d.nodes.push({});d.skins=[{joints:[1]}];d.scenes[0].nodes.push(1);return {d,b};}
export async function runSessionAssetDecodeChecks(pngBytes,actualDecode){
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};const reject=async(fn,m)=>{let threw=false;try{await fn();}catch(e){threw=e instanceof Error;}check(threw,m);};
 const d=model(),b=triangle(),raw=glb(d,b),good=decodeSessionGlb(raw);check(good.triangles===1&&good.sceneTriangles===1&&good.decodedScalars===9,'Actual geometry decode');check(Object.isFrozen(good),'Immutable model summary');
 const bad=async(mut,msg)=>{const d=model(),b=triangle();mut(d,b,new DataView(b.buffer));await reject(()=>decodeSessionGlb(glb(d,b)),msg);};
 await bad((d,b,v)=>v.setFloat32(0,NaN,true),'NaN rejected');await bad((d,b,v)=>v.setFloat32(0,Infinity,true),'Infinity rejected');await bad((d,b,v)=>v.setFloat32(0,20000,true),'Position cap');await bad(d=>d.accessors[0].min=[1,0,0],'Forged bounds');await bad(d=>d.accessors[0].normalized=true,'Float normalization');await bad(d=>d.nodes[0].rotation=[0,0,0,0],'Invalid quaternion');await bad(d=>d.nodes[0].translation=[1,2],'Invalid transform');await bad(d=>d.nodes[0].scale=[1,1,2000],'Scale cap');await bad(d=>d.meshes[0].primitives[0].attributes.NORMAL=0,'Invalid normal values');await bad(d=>d.meshes[0].primitives[0].attributes.JOINTS_0=0,'Invalid joint format');await bad(d=>d.meshes[0].primitives[0].attributes._CUSTOM=0,'Unsupported attribute');await bad(d=>d.materials=[{pbrMetallicRoughness:{roughnessFactor:2}}],'Material factor');await bad(d=>d.materials=[{normalTexture:{index:0}}],'Unsupported texture reference');
 const a=animated();check(decodeSessionGlb(glb(a.d,a.b)).durationSeconds===1,'Decoded animation timing');new DataView(a.b.buffer).setFloat32(40,0,true);await reject(()=>decodeSessionGlb(glb(a.d,a.b)),'Non-increasing animation times');
 const skin=skinned();check(decodeSessionGlb(glb(skin.d,skin.b)).skins===1,'Decoded skin weights');skin.b[36]=1;await reject(()=>decodeSessionGlb(glb(skin.d,skin.b)),'Joint index bounds');skin.b[36]=0;new DataView(skin.b.buffer).setFloat32(48,.25,true);await reject(()=>decodeSessionGlb(glb(skin.d,skin.b)),'Weight sum');
 const p=entry('texture.png','image/png',pngBytes),m=entry('hero.glb','model/gltf-binary',raw);
 const dims=inspectStaticPng(pngBytes);check(dims.width===1&&dims.height===1,'Shared PNG header');
 const result=await inspectSessionAssetEntries([p,m],actualDecode);check(result.length===2&&result[0].metadata.kind==='png'&&result[1].metadata.kind==='glb','Mixed asset preparation');check(Object.isFrozen(result)&&Object.isFrozen(result[0].entry)&&Object.isFrozen(result[1].metadata),'Immutable prepared entries');
 let called=0;await reject(()=>inspectSessionAssetEntries([p,{...m,dataBase64:'x'}],async()=>{called++;return dims;}),'Bad model rejected before decode');check(called===0,'Cheap checks before image decoder');
 await reject(()=>inspectSessionAssetEntries([p],async()=>({width:2,height:1})),'Decoded PNG mismatch');
 await reject(()=>inspectSessionAssetEntries([{...p,mediaType:'image/jpeg'}],actualDecode),'Other media rejected');
 await reject(()=>inspectSessionAssetEntries([p,p,p,p,p],actualDecode),'Aggregate count');
 const big=pngBytes.slice();new DataView(big.buffer).setUint32(16,4096);await reject(()=>inspectSessionAssetEntries([entry('big.png','image/png',big)],async()=>{called++;return dims;}),'Pixel cap before decode');check(called===0,'Oversize decode not invoked');
 const truncated=pngBytes.slice(0,-4);await reject(()=>inspectSessionAssetEntries([entry('bad.png','image/png',truncated)],actualDecode),'Truncated PNG');
 // Multiple individually valid resources may exceed the aggregate budget.
 const heavy=model(),heavyBin=new Uint8Array(260036);heavyBin.set(triangle());heavy.buffers[0].byteLength=heavyBin.length;heavy.bufferViews.push({buffer:0,byteOffset:36,byteLength:260000});heavy.accessors.push({bufferView:1,count:260000,componentType:5121,type:'SCALAR'});
 const heavyRaw=glb(heavy,heavyBin);check(decodeSessionGlb(heavyRaw).decodedScalars===260009,'Individually bounded model');
 await reject(()=>inspectSessionAssetEntries([entry('a.glb','model/gltf-binary',heavyRaw),entry('b.glb','model/gltf-binary',heavyRaw)],actualDecode),'Combined model scalar budget');
 const largePng=pngBytes.slice();const largeView=new DataView(largePng.buffer);largeView.setUint32(16,1024);largeView.setUint32(20,1024);
 await reject(()=>inspectSessionAssetEntries(['a','b','c'].map(n=>entry(n+'.png','image/png',largePng)),async()=>{called++;return {width:1024,height:1024};}),'Combined decoded pixel budget');
 check(called===0,'Combined budget checked before browser decode');
 // Ensure prepared snapshots are independent of later source mutation while awaiting decoder.
 let release;const pending=inspectSessionAssetEntries([p,m],()=>new Promise(r=>{release=r;}));p.path='changed.png';m.path='changed.glb';release(dims);const snap=await pending;check(snap[0].entry.path==='texture.png'&&snap[1].entry.path==='hero.glb','Async mutation isolation');
 return {checks};
}
export async function runRealSessionAssetDecodeChecks(){
 const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.fillStyle='#6366f1';ctx.fillRect(0,0,1,1);const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)throw Error('PNG fixture generation failed');
 const bytes=new Uint8Array(await blob.arrayBuffer());return runSessionAssetDecodeChecks(bytes,decodeStaticPng);
}
