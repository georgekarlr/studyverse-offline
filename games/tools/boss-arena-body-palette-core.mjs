// Offline authoring: capture complete actor-local rigid part palettes.
// Each layer is sampled from the original presentation rig; no rig executes in the game.
export function createBodyPaletteAuthor({createCharacterRenderer,renderFamiliar,guardianPoseTarget,transform,multiply,beginMatrixFrame,endMatrixFrame,packCompositePart}){
 const TAU=Math.PI*2,types=['crystal','astral','stone','solar'],labels=['Crystal Minion','Astral Wisp','Stone Familiar','Solar Wisp'];
 const zero={moving:0,bossMoving:0,gaitPhase:0,heroGaitPhase:0,reducedMotion:false,phase:1,awaken:0,effects:[],victory:0,phaseTransition:0};
 const one=v=>({count:1,stride:1,values:[v,v],times:null});
 const matrixChannels=[0,1,2,3,4,5,6,7,8,9,10,11,15];
 const sampleCount=24,periodCount=24,actionCount=24;
 function capture(kind,variant,detail,state,reduced,opts={}){
  const rows=new Float32Array(variant.shapes.length*20), tracks={};
  for(const [k,v] of Object.entries(opts.scalars||{}))tracks[k]=one(v);
  const motion={tracks};
  const world={...zero,...opts.world,reducedMotion:reduced,awaken:kind==='hero'?state:0,phase:kind==='guardian'?state:1,heroMotion:motion,guardianMotion:motion};
  if(kind==='guardian')world.guardianPose=guardianPoseTarget(world);
  let at=0;
  const record=(m,shape,color,local,glow=0,metal=.2)=>{
   if(variant.shapes[at]!==shape||variant.locals[at]!==local)throw Error('Authored body topology does not match geometry.');
   packCompositePart(rows,at++,m,color,glow,metal,0);
  };
  function part(parent,shape,color,x,y,z,sx,sy,sz,ry=0,rx=0,rz=0,glow=0,metal=.2){record(multiply(parent,transform(x,y,z,sx,sy,sz,ry,rx,rz)),shape,color,-1,glow,metal);}
  part.fixed=(parent,shape,color,local,glow=0,metal=.2)=>record(parent,shape,color,local,glow,metal);
  part.effect=()=>{};part.effect.fixed=()=>{};part.castFocus=()=>{};
  const actor={x:0,z:0,heading:0};
  beginMatrixFrame();try{
   if(kind==='hero'||kind==='guardian'){const r=createCharacterRenderer({draw:()=>{},part,getBudget:()=>({detail})});if(kind==='hero')r.hero(actor,0,world);else r.guardian(actor,0,false,world);}
   else{const type=types.indexOf(kind);renderFamiliar({id:1,type,kind:labels[type],x:0,z:0,heading:0,age:0,gait:0,state:'roam',health:1,maximum:1,...opts.familiar},opts.time||0,{part,detail,reducedMotion:reduced,motion});}
  }finally{endMatrixFrame();}
  if(at!==variant.shapes.length)throw Error('Incomplete authored body palette.');
  return rows;
 }
 function plans(kind,state){
  const common=[['gait',sampleCount,p=>kind==='hero'?{world:{moving:1,heroGaitPhase:p}}:kind==='guardian'?{world:{bossMoving:1,gaitPhase:p}}:{familiar:{state:'roam',gait:p}}]];
  if(kind==='hero'){const casts=Array.from({length:5},(_,i)=>['cast'+i,actionCount,p=>({world:{swing:{index:i,progress:p}}})]);return {normal:[...common,...casts,['dash',actionCount,p=>({world:{dashing:true,effects:[{kind:'dash',duration:.22,remaining:.22*(1-p)}]}})],['blink',actionCount,p=>({world:{effects:[{kind:'blink',duration:1,remaining:1-p}]}})],['breath',periodCount,p=>({scalars:{breath:.025*Math.sin(TAU*p)}})],['nod',periodCount,p=>({scalars:{nod:.025*Math.sin(TAU*p)}})],...(state?[['wing',periodCount,p=>({scalars:{wing:.09*Math.sin(TAU*p)}})]]:[])],reduced:[...common,...casts]};}
  if(kind==='guardian'){const actions=['dash_warning','dash_travel','blink_warning','blink_travel','orb_warning','orb_release','smash_warning','smash_effect'].map(k=>[k,actionCount,p=>({world:{guardianAction:{kind:k,progress:p}}})]);return {normal:[...common,...actions,['breath',periodCount,p=>({scalars:{breath:.025*Math.sin(TAU*p)}})],['pulse',periodCount,p=>({scalars:{pulse:.6+.25*Math.sin(TAU*p)}})],['core',periodCount,p=>({world:{authorClock:{core:TAU*p/.45}}})],['victory',actionCount,p=>({world:{victory:p}})],...(state>=2?[['orbit',periodCount,p=>({world:{authorClock:{phase:TAU*p/.48}}})],['unfold',actionCount,p=>({world:{phaseTransition:p*1.2}})]]:[])],reduced:[...common,...actions,['victory',actionCount,p=>({world:{victory:p}})]]};}
  const floating=kind==='astral'||kind==='solar',life=[['appear',actionCount,p=>({familiar:{state:'appear',clock:.35*(1-p)}})],['disperse',actionCount,p=>({familiar:{state:'disperse',clock:.42*p}})]],ground=[['charge',1,()=>({familiar:{state:'charge',clock:0}})],['rest',1,()=>({familiar:{state:'rest',clock:0}})]];
  return {normal:[...life,...(floating?[['hover',periodCount,p=>({scalars:{hover:.14*Math.sin(TAU*p)}})],['wing',periodCount,p=>({scalars:{wing:.28*Math.sin(TAU*p)}})],...(kind==='solar'?[['spin',periodCount,p=>({time:TAU*p/.45})]]:[]),...ground]:[...common,...ground,['breath',periodCount,p=>({familiar:{state:'rest'},scalars:{breath:.025*Math.sin(TAU*p)}})]])],reduced:[...life,...(floating?ground:[...common,...ground])]};
 }
 function appendBodyPalette(input,kind){
  if(!['hero','guardian',...types].includes(kind))return input;
  const bytes=new Uint8Array(input.buffer,input.byteOffset,input.byteLength),header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),oldLength=header.getUint32(8,true);
  const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(24,24+oldLength))),desc={version:1,variants:{}},parts=[];let total=0;
  function push(buf){const offset=total;parts.push(buf);total+=buf.byteLength;return offset;}
  for(const [key,variant] of Object.entries(meta.variants)){
   const [,d,s]=key.split(':'),detail=Number(d),state=Number(s),id=d+':'+s;if(desc.variants[id])continue;
   const n=variant.shapes.length,group={parts:n,modes:{}},plan=plans(kind,state);desc.variants[id]=group;
   for(const reduced of [false,true]){
    // Neutral base for ground summons is standing, not a walking sample.
    const neutral=kind==='crystal'||kind==='stone'?{familiar:{state:'rest'}}:{};
    const base=capture(kind,variant,detail,state,reduced,neutral),baseBytes=new Uint8Array(base.length*4),dv=new DataView(baseBytes.buffer);for(let k=0;k<base.length;k++)dv.setFloat32(k*4,base[k],true);
    const mode={base:push(baseBytes),tracks:{}};group.modes[reduced?'reduced':'normal']=mode;
    for(const [name,count,opts] of plan[reduced?'reduced':'normal']){
     const values=new Uint8Array((count+1)*n*13*2),view=new DataView(values.buffer);
     for(let f=0;f<=count;f++){const rows=capture(kind,variant,detail,state,reduced,{...neutral,...opts(f/count)});for(let j=0;j<n;j++)for(let k=0;k<13;k++){
       const q=(rows[j*20+matrixChannels[k]]-base[j*20+matrixChannels[k]])*2048;
       if(!Number.isFinite(q)||Math.abs(q)>32767)throw Error('Invalid baked body sample.');view.setInt16(((f*n+j)*13+k)*2,Math.round(q),true);
     }}
     mode.tracks[name]={offset:push(values),count};
    }
   }
  }
  desc.bytes=total;meta.bodyPalette=desc;delete meta.motion.joints;delete meta.motion.skeleton;let json=JSON.stringify(meta);while(json.length%4)json+=' ';const encoded=new TextEncoder().encode(json),geometry=bytes.subarray(24+oldLength),out=new Uint8Array(24+encoded.length+geometry.length+total);
  out.set(bytes.subarray(0,24));out.set(encoded,24);out.set(geometry,24+encoded.length);let at=24+encoded.length+geometry.length;for(const part of parts){out.set(part,at);at+=part.length;}
  const h=new DataView(out.buffer);h.setUint32(8,encoded.length,true);h.setUint32(20,out.length,true);return out;
 }
 return {appendBodyPalette};
}

// Required physical pages keep each integrated character package transportable.
export function splitBodyPalette(input,kind){
 const h=new DataView(input.buffer,input.byteOffset,input.byteLength),oldLength=h.getUint32(8,true),meta=JSON.parse(new TextDecoder().decode(input.subarray(24,24+oldLength))),bytes=meta.bodyPalette.bytes,start=input.length-bytes,limit=1024*1024,pages=[];
 if(start<24+oldLength||!Number.isSafeInteger(bytes)||bytes<1)throw Error('Invalid authored palette payload.');
 for(let offset=0;offset<bytes;offset+=limit)pages.push({name:'celestial-'+kind+'-pose-'+pages.length+'.bin',data:input.slice(start+offset,start+Math.min(bytes,offset+limit))});
 meta.bodyPalette.pageBytes=pages.map(p=>p.data.length);let json=JSON.stringify(meta);while(json.length%4)json+=' ';const encoded=new TextEncoder().encode(json),geometry=input.subarray(24+oldLength,start),asset=new Uint8Array(24+encoded.length+geometry.length);asset.set(input.subarray(0,24));asset.set(encoded,24);asset.set(geometry,24+encoded.length);const view=new DataView(asset.buffer);view.setUint32(8,encoded.length,true);view.setUint32(20,asset.length,true);return {asset,pages};
}
