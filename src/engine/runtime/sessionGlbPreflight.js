// Staged Session Game GLB candidate validation, NOT a runtime loader.
// Deliberately limited to self-contained, uncompressed GLB 2.0 models.
// No external references, extension decoders, embedded image decode or GPU upload.
const DEFAULT_LIMITS=Object.freeze({maxBytes:1024*1024,maxJsonBytes:256*1024,maxNodes:256,maxMeshes:128,maxAccessors:512,maxViews:512,maxElements:500000,maxAnimations:32,maxChannels:256,maxSkins:16,maxDepth:64,maxJsonEntries:20000});
// Larger assets can use quota-backed storage, but model decoding still needs its own working-set limits.
export const UNIVERSAL_SESSION_GLB_LIMITS=Object.freeze({...DEFAULT_LIMITS,maxBytes:16*1024*1024,maxJsonBytes:1024*1024,maxElements:2000000,maxNodes:512,maxMeshes:256,maxAccessors:1024,maxViews:1024,maxChannels:512,maxJsonEntries:60000});
const fail=message=>{throw new Error('Session GLB: '+message);};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const uint=v=>Number.isSafeInteger(v)&&v>=0;
const positive=v=>uint(v)&&v>0;
const ref=(v,n,label)=>{if(!uint(v)||v>=n)fail('Invalid '+label+' reference.');};
const arr=(doc,key,max)=>{const a=doc[key]===undefined?[]:doc[key];if(!Array.isArray(a)||a.length>max||a.some(v=>!record(v)))fail('Invalid or oversized '+key+'.');return a;};
const offset=(v,label)=>{if(v===undefined)return 0;if(!uint(v))fail('Invalid '+label+' offset.');return v;};
const TYPES=Object.freeze({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16});
const COMPONENTS=Object.freeze({5120:1,5121:1,5122:2,5123:2,5125:4,5126:4});
/** Structural preflight only. Limits are staged candidate caps, not production quotas. */
export function inspectSessionGlb(bytes,overrides={},profile='legacy'){
 const ceiling=profile==='universal'?UNIVERSAL_SESSION_GLB_LIMITS:DEFAULT_LIMITS;
 const limits={...ceiling,...overrides};
 if(Object.keys(limits).some(k=>!Object.hasOwn(ceiling,k)||!positive(limits[k])||limits[k]>ceiling[k]))fail('Invalid candidate limits.');
 if(!(bytes instanceof Uint8Array)||bytes.length<24||bytes.length>limits.maxBytes)fail('Invalid byte budget.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==bytes.length)fail('Invalid container header.');
 const jsonLength=v.getUint32(12,true);
 if(!positive(jsonLength)||jsonLength%4||jsonLength>limits.maxJsonBytes||jsonLength>bytes.length-20||v.getUint32(16,true)!==0x4e4f534a)fail('Invalid JSON chunk.');
 let doc;try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,20+jsonLength)));}catch{fail('Invalid UTF-8 JSON.');}
 if(!record(doc)||!record(doc.asset)||doc.asset.version!=='2.0'||(doc.asset.minVersion!==undefined&&doc.asset.minVersion!=='2.0'))fail('Unsupported asset version.');
 // Walk all JSON values, including extras; do not allow nested URI or extension payloads.
 const stack=[[doc,0]];let entries=0;
 while(stack.length){const [value,depth]=stack.pop();if(++entries>limits.maxJsonEntries||depth>limits.maxDepth)fail('JSON complexity budget exceeded.');if(value&&typeof value==='object'){
   for(const [key,child] of Object.entries(value)){if(['uri','extensions','extensionsUsed','extensionsRequired','__proto__','constructor','prototype'].includes(key))fail('External references or extensions are not supported.');stack.push([child,depth+1]);}
 }}
 // Exactly one JSON chunk and, for this subset, exactly one embedded BIN chunk.
 const binStart=20+jsonLength;
 if(binStart+8>bytes.length||v.getUint32(binStart+4,true)!==0x004e4942)fail('Missing embedded binary chunk.');
 const binLength=v.getUint32(binStart,true);
 if(!positive(binLength)||binLength%4||binLength!==bytes.length-binStart-8)fail('Invalid binary chunk bounds.');
 const buffers=arr(doc,'buffers',1);
 if(buffers.length!==1||!positive(buffers[0].byteLength)||buffers[0].byteLength>binLength||binLength-buffers[0].byteLength>3)fail('Invalid embedded buffer.');
 const bufferLength=buffers[0].byteLength;
 if(bytes.subarray(binStart+8+bufferLength).some(n=>n!==0))fail('Invalid binary padding.');
 if(['images','textures','samplers'].some(k=>doc[k]!==undefined&&(!Array.isArray(doc[k])||doc[k].length)))fail('Embedded textures require a separate decoder gate.');
 const views=arr(doc,'bufferViews',limits.maxViews),accessors=arr(doc,'accessors',limits.maxAccessors),nodes=arr(doc,'nodes',limits.maxNodes),meshes=arr(doc,'meshes',limits.maxMeshes),skins=arr(doc,'skins',limits.maxSkins),animations=arr(doc,'animations',limits.maxAnimations),materials=arr(doc,'materials',limits.maxMeshes),scenes=arr(doc,'scenes',limits.maxNodes);
 for(const view of views){const start=offset(view.byteOffset,'buffer view');if(view.buffer!==0||!positive(view.byteLength)||start>bufferLength||view.byteLength>bufferLength-start)fail('Buffer view exceeds embedded data.');if(view.byteStride!==undefined&&(!uint(view.byteStride)||view.byteStride<4||view.byteStride>252||view.byteStride%4))fail('Invalid buffer view stride.');}
 let elements=0;
 for(const a of accessors){
   if(a.sparse!==undefined||!Object.hasOwn(COMPONENTS,a.componentType)||!Object.hasOwn(TYPES,a.type)||!positive(a.count))fail('Unsupported accessor.');
   ref(a.bufferView,views.length,'accessor buffer view');
   const view=views[a.bufferView],component=COMPONENTS[a.componentType],components=TYPES[a.type],start=offset(a.byteOffset,'accessor');
   // glTF matrix columns require four-byte alignment. Restrict candidate matrices to FLOAT.
   if(a.type.startsWith('MAT')&&a.componentType!==5126)fail('Unsupported packed matrix accessor.');
   const size=component*components,stride=view.byteStride??size;
   if(start%component||((view.byteOffset??0)+start)%component||stride<size||stride%component||start>view.byteLength||size>view.byteLength-start||a.count>1+Math.floor((view.byteLength-start-size)/stride))fail('Accessor exceeds its buffer view.');
   if(a.count>Math.floor((limits.maxElements-elements)/components))fail('Accessor element budget exceeded.');
   elements+=a.count*components;
 }
 let primitives=0;
 for(const mesh of meshes){if(!Array.isArray(mesh.primitives)||!mesh.primitives.length||mesh.primitives.length>limits.maxMeshes-primitives)fail('Primitive budget exceeded.');primitives+=mesh.primitives.length;
   for(const p of mesh.primitives){if(!record(p)||!record(p.attributes)||!Object.hasOwn(p.attributes,'POSITION')||p.targets!==undefined||(p.mode!==undefined&&p.mode!==4))fail('Only triangle primitives without morph targets are candidates.');
     for(const i of Object.values(p.attributes))ref(i,accessors.length,'attribute');
     const position=accessors[p.attributes.POSITION];if(position.type!=='VEC3'||position.componentType!==5126)fail('Invalid position accessor.');
     if(Object.values(p.attributes).some(i=>accessors[i].count!==position.count))fail('Mismatched attribute counts.');
     if(p.indices!==undefined){ref(p.indices,accessors.length,'indices');const a=accessors[p.indices];if(a.type!=='SCALAR'||![5121,5123,5125].includes(a.componentType)||a.count%3)fail('Invalid index accessor.');const view=views[a.bufferView];if(view.byteStride!==undefined)fail('Strided indices are unsupported.');const start=binStart+8+(view.byteOffset??0)+(a.byteOffset??0),width=COMPONENTS[a.componentType];for(let i=0;i<a.count;i++){const at=start+i*width,index=width===1?v.getUint8(at):width===2?v.getUint16(at,true):v.getUint32(at,true);if(index>=position.count)fail('Index exceeds position count.');}}
     else if(position.count%3)fail('Invalid nonindexed triangle count.');
     if(p.material!==undefined)ref(p.material,materials.length,'material');
   }}
 if(!meshes.length)fail('No candidate mesh.');
 const parents=new Uint16Array(nodes.length),children=nodes.map((node,i)=>{
   if(node.mesh!==undefined)ref(node.mesh,meshes.length,'node mesh');if(node.skin!==undefined)ref(node.skin,skins.length,'node skin');
   const a=node.children??[];if(!Array.isArray(a)||a.length>nodes.length||new Set(a).size!==a.length)fail('Invalid node children.');
   for(const child of a){ref(child,nodes.length,'child node');if(child===i||++parents[child]>1)fail('Invalid node hierarchy.');}return a;
 });
 const queue=[];for(let i=0;i<nodes.length;i++)if(!parents[i])queue.push([i,0]);let visited=0;
 for(let i=0;i<queue.length;i++){const [n,depth]=queue[i];if(depth>limits.maxDepth)fail('Node hierarchy too deep.');visited++;for(const child of children[n])queue.push([child,depth+1]);}
 if(visited!==nodes.length)fail('Cyclic node hierarchy.');
 for(const scene of scenes){const roots=scene.nodes??[];if(!Array.isArray(roots)||roots.length>nodes.length||new Set(roots).size!==roots.length)fail('Invalid scene roots.');for(const n of roots){ref(n,nodes.length,'scene node');if(parents[n])fail('Scene root has a parent.');}}
 if(doc.scene!==undefined)ref(doc.scene,scenes.length,'default scene');
 for(const skin of skins){if(!Array.isArray(skin.joints)||!skin.joints.length||skin.joints.length>nodes.length||new Set(skin.joints).size!==skin.joints.length)fail('Invalid skin joints.');for(const j of skin.joints)ref(j,nodes.length,'skin joint');if(skin.skeleton!==undefined)ref(skin.skeleton,nodes.length,'skin skeleton');if(skin.inverseBindMatrices!==undefined){ref(skin.inverseBindMatrices,accessors.length,'bind matrices');const a=accessors[skin.inverseBindMatrices];if(a.type!=='MAT4'||a.componentType!==5126||a.count!==skin.joints.length)fail('Invalid inverse bind matrices.');}}
 let channels=0;
 for(const animation of animations){const a=animation.samplers,c=animation.channels;if(!Array.isArray(a)||!Array.isArray(c)||!a.length||!c.length||a.length>limits.maxChannels||c.length>limits.maxChannels-channels)fail('Animation budget exceeded.');channels+=c.length;
   for(const sampler of a){if(!record(sampler))fail('Invalid animation sampler.');ref(sampler.input,accessors.length,'animation input');ref(sampler.output,accessors.length,'animation output');const input=accessors[sampler.input];if(input.type!=='SCALAR'||input.componentType!==5126||!['LINEAR','STEP'].includes(sampler.interpolation??'LINEAR'))fail('Unsupported animation sampler.');}
   for(const channel of c){if(!record(channel)||!record(channel.target)||!['translation','rotation','scale'].includes(channel.target.path))fail('Unsupported animation channel.');ref(channel.sampler,a.length,'animation sampler');ref(channel.target.node,nodes.length,'animation node');const sampler=a[channel.sampler],input=accessors[sampler.input],output=accessors[sampler.output];if(output.componentType!==5126||output.count!==input.count||output.type!==(channel.target.path==='rotation'?'VEC4':'VEC3'))fail('Invalid animation output.');}
 }
 // Deliberately return only an immutable summary, not a runtime-ready model.
 return Object.freeze({byteLength:bytes.length,jsonBytes:jsonLength,bufferBytes:bufferLength,meshes:meshes.length,nodes:nodes.length,primitives,accessors:accessors.length,elements,skins:skins.length,animations:animations.length,channels});
}
/** The production Session path must reject supplied assets until all lifecycle gates are ready. */
export function assertNoUnsupportedSessionAssets(assets){
 if(assets?.length)throw new Error('Session Game binary assets are not enabled yet. Existing assets and source were not changed.');
}
