
export function readGlb(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=d.getUint32(12,true),doc=JSON.parse(String.fromCharCode(...bytes.subarray(20,20+n)).trim()),start=28+n,out={};
 for(const m of doc.meshes){const p=m.primitives[0],a=doc.accessors[p.attributes.POSITION],b=doc.bufferViews[a.bufferView],i=doc.accessors[p.indices],ib=doc.bufferViews[i.bufferView];out[m.name]={vertices:new Float32Array(bytes.buffer,bytes.byteOffset+start+b.byteOffset,a.count*6),indices:new Uint16Array(bytes.buffer,bytes.byteOffset+start+ib.byteOffset+(i.byteOffset||0),i.count)};}return out;
}
export function sourceModules(read){
 const order=["src/gameplay/attack-combo.js","src/gameplay/arena-hazards.js","src/gameplay/arena-layout.js","src/rendering/presentation-effects.js","src/rendering/hazard-visuals.js","src/rendering/golem-visuals.js","src/rendering/temple-scene.js"],names=["CAST_COMBO,castPose","towerPosition","createArenaLayout","renderAmbient,renderMobility,renderTransfer","renderHazards","renderGolem,renderPlayerPulse","dynamicScene,createTemple"],out={};for(let i=0;i<order.length;i++){const s=read(order[i]).replace(/^import .*?;\s*$/gm,'').replace(/\bexport\s+(?=(const|function|class)\b)/g,'');Object.assign(out,new Function(...Object.keys(out),s+'\nreturn {'+names[i]+'};')(...Object.values(out)));}return out;
}
export function bake(meshes,source){
 const {createArenaLayout,createTemple,dynamicScene,renderGolem,renderMobility,renderHazards,renderAmbient,renderTransfer}=source;
 const P={slate:[.20,.27,.32],stone:[.33,.40,.43],gold:[.72,.54,.29],silver:[.64,.72,.74],ice:[.29,.78,.96],violet:[.56,.34,.79],indigo:[.17,.23,.38],dark:[.08,.13,.17],ivory:[.84,.80,.65],amber:[.96,.43,.12],white:[1,1,1]};
 const C=(mesh,color,x,y,z,sx,sy,sz,angle=0,glow=0,metal=0,layer=0,pitch=0)=>({mesh,color:typeof color==='string'?P[color]:color,x,y,z,sx,sy,sz,angle,glow,metal,layer,pitch});
 const capture=fn=>{const out=[];fn((...a)=>out.push(C(...a)));return out;},frames=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n)),one=fn=>[fn()],N=32;
 const neutral={player:{x:0,z:0,heading:0,effects:[],skill:null,gait:0,speed:0,protected:false},layout:{radius:11,waveRadius:9.6},crystals:[],hazards:null,pulse:null,recovery:0,elapsed:0};
 const merge=(v={},p={})=>({...neutral,...v,player:{...neutral.player,...p}});
 const layouts=Array.from({length:99},(_,i)=>createArenaLayout(i+2)),radii=[...new Set(layouts.map(x=>x.radius))],maxWave=Math.max(...layouts.map(x=>x.waveRadius)),key=r=>String(r).replace('.','p');
 const manifest={},binaries={};
 function matrix(c,identity=false){
  const a=c.angle||0,p=c.pitch||0,ca=Math.cos(a),sa=Math.sin(a),cp=Math.cos(p),sp=Math.sin(p),R=[ca,sa*sp,sa*cp,0,cp,-sp,-sa,ca*sp,ca*cp],s=[c.sx,c.sy,c.sz],t=[c.x,c.y,c.z],out=[];
  for(let r=0;r<3;r++)out.push(...[0,1,2].map(k=>identity?(r===k?1:0):R[r*3+k]*s[k]),identity?0:t[r]);
  for(let r=0;r<3;r++)out.push(...[0,1,2].map(k=>identity?(r===k?1:0):R[r*3+k]/s[k]),0);
  out.push(...c.color,c.glow,c.metal,c.layer,c.blend??0,c.lift??0);return out;
 }
 const transform=(m,v,w)=>[0,1,2].map(i=>m[i*4]*v[0]+m[i*4+1]*v[1]+m[i*4+2]*v[2]+m[i*4+3]*w);
 function make(name,clips,shadow=true,low=false){
  const list=Object.entries(clips),base=list[0][1][0],animated=list.length>1||list.some(([,a])=>a.length>1),parts=base.map(c=>meshes[low&&meshes[c.mesh+'Low']?c.mesh+'Low':c.mesh]);
  if(!base.length||base.length>128||parts.some(x=>!x))throw Error('invalid topology '+name);
  const vc=parts.reduce((s,m)=>s+m.vertices.length/6,0),ic=parts.reduce((s,m)=>s+m.indices.length,0),verts=new Float32Array(vc*10),ix=new Uint32Array(ic);
  let vi=0,ii=0,radius=0;
  for(let j=0;j<parts.length;j++){const m=parts[j],row=matrix(base[j]),start=vi;for(let k=0;k<m.vertices.length;k+=6){const p=Array.from(m.vertices.subarray(k,k+3)),n=Array.from(m.vertices.subarray(k+3,k+6)),bp=animated?p:transform(row,p,1),bn=animated?n:transform(row.slice(12),n,0),len=Math.hypot(...bn)||1;verts.set([...bp,...bn.map(v=>v/len),...p,j],vi++*10);}for(const index of m.indices)ix[ii++]=start+index;}
  const records=[],desc={};let fi=0;
  for(const [clip,fs] of list){desc[clip]={start:fi,count:fs.length};for(const cmds of fs){if(cmds.length!==base.length)throw Error('frame topology '+name);for(let j=0;j<cmds.length;j++){const c=cmds[j];if(c.mesh!==base[j].mesh)throw Error('slot topology '+name);const row=matrix(c,!animated);if(!row.every(Number.isFinite))throw Error('nonfinite '+name);records.push(...row);const full=matrix(c),m=parts[j];for(let k=0;k<m.vertices.length;k+=6)radius=Math.max(radius,Math.hypot(...transform(full,m.vertices.subarray(k,k+3),1)));}fi++;}}
  const header=new Uint32Array([0x31414343,1,vc,ic,base.length,fi,animated?1:0,0]),pal=new Float32Array(records),bytes=new Uint8Array(32+verts.byteLength+ix.byteLength+pal.byteLength);let at=0;for(const a of [header,verts,ix,pal]){bytes.set(new Uint8Array(a.buffer),at);at+=a.byteLength;}
  manifest[name]={path:'assets/'+name+'.bin',bytes:bytes.length,slots:base.length,frames:fi,radius:radius*1.1+.15,shadow,clips:desc};binaries[name]=bytes;
 }
 function variants(name,clips,shadow=true){make(name,clips,shadow);if(Object.values(clips)[0][0].some(c=>meshes[c.mesh+'Low']))make(name+'Low',clips,shadow,true);}
 const S=(name,c,shadow=true)=>variants(name,{base:[c]},shadow);
 const pose=(g=0,run=0,dash=0,hit=0,breath=0,cast=null,red=false)=>{const arms=[],legs=[];for(const side of [-1,1]){const phase=g+(side===1?Math.PI:0),s=Math.sin(phase)*run,v=Math.max(0,Math.min(1,Math.cos(phase))),step=v*v*(3-2*v),use=cast&&side===cast.side;arms.push({side,shoulder:use?cast.pitch:red?0:-s*.52*(1-dash)-.72*dash,elbow:use?cast.elbow:red?0:.24+Math.max(0,-s)*.36});legs.push({side,thigh:red?0:s*.56*(1-dash)+side*.25*dash,knee:red?0:Math.max(0,-s)*.75,lift:red?0:step*run*.11});}return {body:red?0:Math.abs(Math.cos(g))*run*.045+breath,lean:red?0:.09*run+.26*dash-.13*hit+(cast?.lean||0),arms,legs};};
 const hero=p=>dynamicScene(neutral,true,[],p).slice(1),h={base:one(()=>hero(pose())),gait:frames(N,t=>hero(pose(t*Math.PI*2,1))),breath:frames(N,t=>hero(pose(0,0,0,0,Math.sin(t*Math.PI*2)*.012))),dash:one(()=>hero(pose(0,0,1))),recovery:one(()=>hero(pose(0,0,0,1))),blink:one(()=>hero(pose())),reduced:one(()=>hero(pose(0,0,0,0,0,null,true)))};
 for(let i=0;i<5;i++){const cast=(t,red)=>{const power=red?1:Math.sin(Math.PI*t);return {side:i%2?-1:1,pitch:[-1.4,-1.5,-2.1,-1.7,-2.35][i]*power,elbow:.35+.35*(1-power),lean:red?0:.13*power};};h['cast'+i]=frames(N,t=>hero(pose(0,0,0,0,0,cast(t,false))));h['reducedCast'+i]=one(()=>hero(pose(0,0,0,0,0,cast(1,true),true)));}
 variants('hero',h);
 const golem=(g,flash=false,red=false)=>capture(add=>renderGolem(neutral,{x:0,z:0,heading:0,gait:g,flash,id:'g'},red,add)).slice(1);
 variants('golem',{base:one(()=>golem(0)),gait:frames(N,t=>golem(t*Math.PI*2)),flash:one(()=>golem(0,true)),reduced:one(()=>golem(0,false,true))});
 for(const r of radii){const layout=layouts.find(l=>l.radius===r);S('platform'+key(r),createTemple(layout).slice(0,2));}
 const pillar=(h,color)=>[C('plinth','gold',0,.16,0,.65,.16,.65,0,0,.65,1),C('templeColumn','slate',0,h*.5+.25,0,.44,h*.5,.44,0,0,.22,0),C('reliefSeal','gold',0,h*.67,0,.47,.045,.47,0,0,.75,1),...[.43,h*.65,h+.18].map(y=>C('plinth','gold',0,y,0,.48,.09,.48,0,0,.7,1)),C('crystal',color,0,h+.58,0,.17,.37,.17,0,.62,.2,3)];
 S('pillarTall',pillar(3.1,'ice'));S('pillarViolet',pillar(3.1,'violet'));S('pillarShort',pillar(2.2,'ice'));
 const temple=createTemple(layouts[0]),tower=source.towerPosition(layouts[0]);S('tower',temple.slice(-11,-6).map(c=>({...c,x:c.x-tower.x,z:c.z-tower.z})));S('altar',temple.slice(-5));
 S('floorSeal',[C('reliefSeal','gold',0,.033,0,.23,.022,.23,0,.04,.6,1)],false);S('floorFacet',[C('facet','gold',0,.045,0,.16,.035,.52,0,0,.6,1)],false);
 S('goldRing',[C('ring','gold',0,.025,0,1,.16,1,0,.08,.55,1)],false);S('collectionRing',[C('ring','violet',0,.025,0,1,.16,1,0,.32,.55,1)],false);S('startRing',[C('ring','ice',0,.045,0,.46,.24,.46,0,.55,.3,3)],false);
 S('shadow',[C('disc','dark',0,0,0,1,1,1)],false);S('target',[C('ring','ice',0,.045,0,.68,.3,.68,0,.9,.2,3)],false);variants('answerCrystal',{base:one(()=>[C('answerGem','ice',0,0,0,1,1,1,0,.55,.30,3)]),transfer:frames(N,t=>[{...C('answerGem','ice',0,0,0,1,1,1,0,.55,.30,3),blend:t*t*(3-2*t),lift:Math.sin(t*Math.PI)*.21}])});
 S('pulse',[C('answerGem','white',0,.94,0,.14,.15,.14,0,1.1,.1,3)],false);make('pulseImpact',{base:frames(N,t=>[C('ring','white',0,.06,0,.44+t*.4,.34,.44+t*.4,0,.7*(1-t),.1,3)])},false);
 make('waveWarning',{base:frames(N,t=>{const p=.66+.34*Math.sin(t*Math.PI*2);return [C('ring','violet',0,1.17,0,.60,.55,.60,0,p,.2,3),C('ring','violet',0,.055,0,1.15,.50,1.15,0,p,.15,3)];}),reduced:one(()=>[C('ring','violet',0,1.17,0,.60,.55,.60,0,1,.2,3),C('ring','violet',0,.055,0,1.15,.50,1.15,0,1,.15,3)])},false);
 S('waveBoundary',[C('ring','violet',0,.035,0,1,.38,1,0,.55,.15,3)],false);
 const wave=(t,red)=>capture(add=>renderHazards(merge({hazards:{wave:{warning:false,radius:Math.max(.08,t*maxWave)},tower:{},orbs:[],effects:[]},elapsed:t*2.2}),red,add));make('wave',{base:frames(96,t=>wave(t,false))},false);make('waveReduced',{base:frames(96,t=>wave(t,true))},false);
 S('towerWarning',[C('ring','amber',0,.065,0,1.2,.65,1.2,0,.95,.2,3),C('ring','amber',0,2.14,0,.52,.65,.52,0,1.05,.15,3)],false);
 const orb=(t,red)=>capture(add=>renderHazards(merge({elapsed:t*4*Math.PI,hazards:{tower:{},orbs:[{x:0,z:0,dx:0,dz:1}],effects:[]}}),red,add)).filter(c=>c.mesh!=='disc');make('fireball',{base:frames(80,t=>orb(t,false))},false);S('fireballReduced',orb(0,true),false);
 make('hazardImpact',{base:frames(N,t=>capture(add=>renderHazards(merge({hazards:{tower:{},orbs:[],effects:[{x:0,z:0,left:1-t,life:1}]}}),false,add))),reduced:one(()=>capture(add=>renderHazards(merge({hazards:{tower:{},orbs:[],effects:[{x:0,z:0,left:1,life:1}]}}),true,add)))},false);
 S('protection',[C('ring','ice',0,.045,0,.58,.65,.58,0,.85,.2,3)],false);
 for(const kind of ['dash','blink','respawn']){const m=(t,red)=>capture(add=>renderMobility(merge({}, {effects:[{kind,x:0,z:0,life:1,remaining:1-t}]}),red,add));make(kind+'Effect',{base:frames(N,t=>m(t,false))},false);make(kind+'EffectReduced',{base:frames(N,t=>m(t,true))},false);}
 S('dashTrail',capture(add=>renderMobility(merge({}, {skill:'dash'}),false,add)),false);
 const ambient=(t,r)=>capture(add=>renderAmbient(merge({elapsed:t,layout:{radius:r}}),false,add));for(const r of radii)make('ambientPerimeter'+key(r),{base:frames(96,t=>ambient(t*24,r).slice(0,8))},false);
 make('ambientCore',{base:frames(96,t=>ambient(t*12,11).slice(8))},false);make('transfer',{base:frames(N,t=>capture(add=>renderTransfer(neutral,[{transition:Math.max(.0001,t),x:0,y:0,z:0}],false,add)))},false);
 return {manifest,binaries,maxWave,radii};
}

// One logical object owns all authored variants. Split only at the delivery-page boundary.
export function packAssets(b){
 const groups={};for(const [name,desc] of Object.entries(b.manifest)){
  const base=name.replace(/Low$/,'').replace(/Reduced$/,''),key=/^pillar/.test(base)?'pillar':/^platform\d/.test(base)?'platform':/^ambientPerimeter\d/.test(base)?'ambientPerimeter':base;
  (groups[key]??=[]).push(name);
 }
 const files={},packages={},manifest={};
 for(const [key,names] of Object.entries(groups)){
  const chunks=[];let current=[],size=0;
  for(const name of names){const bytes=b.binaries[name];if(current.length&&size+bytes.length>1024*1024){chunks.push(current);current=[];size=0;}current.push(name);size+=bytes.length;}
  if(current.length)chunks.push(current);const pages=[];
  for(let i=0;i<chunks.length;i++){const variants=chunks[i],total=variants.reduce((n,k)=>n+b.binaries[k].length,0),page=new Uint8Array(total);
   const path=names.length===1?b.manifest[names[0]].path:'assets/object-'+key.toLowerCase()+(chunks.length>1?'-'+i:'')+'.bin';
   let offset=0;for(const name of variants){const bytes=b.binaries[name];page.set(bytes,offset);manifest[name]={...b.manifest[name],path,offset,package:key};offset+=bytes.length;}
   files[path]=page;pages.push({path,bytes:total,variants});
  }
  packages[key]={pages};
 }
 return {manifest,packages,files,maxWave:b.maxWave,radii:b.radii};
}
