// Run with Node from any directory. The source game is read only.
// Only scenery, attack cues and particles are baked here.
import {readFileSync,writeFileSync} from 'node:fs';
import {OBJECTS} from '../study-session-games/crystal-arena-3d-playcanvas/src/rendering/asset-manifest.js';
import {decodeObject} from '../study-session-games/crystal-arena-3d-playcanvas/src/rendering/composite-format.js';
const root=new URL('../study-session-games/',import.meta.url);
const dest=new URL('crystal-boss-arena-3d-playcanvas/',root);
const manifest={};
const raw=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const header=(...values)=>raw(Uint32Array.from(values));
function source(key){
 const d=OBJECTS[key],data=readFileSync(new URL('crystal-arena-3d-playcanvas/'+d.path,root));
 const m=decodeObject(Uint8Array.from(data).buffer,d);
 return {...m,clips:structuredClone(m.clips),vertices:Array.from(m.vertices),indices:Array.from(m.indices)};
}
function save(name,m){
 const id=Object.keys(manifest).length+1,path='assets/'+name+'.bin';
 const vertices=Float32Array.from(m.vertices),indices=Uint32Array.from(m.indices);
 const model=Buffer.concat([header(0x31414343,2,vertices.length/10,indices.length,m.slots,m.frames,Number(m.frames>1),id),
  raw(vertices),raw(indices),...(m.frames===1?[raw(m.palette)]:[])]);
 const desc={id,path,bytes:model.length,slots:m.slots,frames:m.frames,radius:m.radius,shadow:m.shadow,clips:m.clips};
 if(m.frames>1){
  const track=Buffer.concat([header(0x31414d43,id,m.slots,m.frames),raw(m.palette)]);
  desc.motion={path:'assets/'+name+'-motion.bin',bytes:track.length};
  writeFileSync(new URL(desc.motion.path,dest),track);
 }
 writeFileSync(new URL(path,dest),model);
 manifest[name]=desc;
}
function row(frame,slot){return frame.subarray(slot*32,slot*32+32);}
function appendClip(m,key,count,author){
 const stride=m.slots*32,p=new Float32Array((m.frames+count)*stride);
 p.set(m.palette);
 m.clips[key]={start:m.frames,count};
 for(let i=0;i<count;i++){
  const frame=p.subarray((m.frames+i)*stride,(m.frames+i+1)*stride);
  frame.set(m.palette.subarray(0,stride));
  author(frame,i/Math.max(1,count-1));
 }
 m.frames+=count;m.palette=p;
}
// Flat-shaded stones, fins and armor plates attached to existing joints.
// Their vertices follow the same pose texture as the body in a single draw.
function facet(m,slot,center,size,lean=0){
 const point=(x,y,z)=>[center[0]+x*size[0]+lean*y,center[1]+y*size[1],center[2]+z*size[2]];
 const ring=[point(1,0,0),point(0,0,1),point(-1,0,0),point(0,0,-1)];
 for(const sign of [-1,1])for(let j=0;j<4;j++){
  const a=point(0,sign,0),b=ring[j],c=ring[(j+(sign>0?3:1))%4];
  const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
  const normal=u.map((_,i)=>u[(i+1)%3]*v[(i+2)%3]-u[(i+2)%3]*v[(i+1)%3]);
  const n=normal.map(x=>x/Math.hypot(...normal));
  for(const p of [a,b,c]){m.indices.push(m.vertices.length/10);m.vertices.push(...p,...n,...p,slot);}
 }
}
const navy=[.09,.16,.34],azure=[.12,.48,.82],gold=[.98,.66,.22],silver=[.73,.86,.99];
const obsidian=[.18,.12,.32],amethyst=[.45,.25,.68],ice=[.2,.95,1],ruby=[1,.24,.44];
function tower(){
 const m=source('tower');
 for(const s of [-1,1])facet(m,2,[s*.56,1.92,0],[.14,.58,.13],s*.15);
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4;
  facet(m,2,[Math.cos(a)*.5,.84,Math.sin(a)*.5],[.09,.55,.09]);
 }
 const gem=row(m.palette,4);
 gem.set([1,.42,.09],24);
 function light(p,t){
  const stone=row(p,4),angle=t*2*Math.PI;
  stone[0]=stone[10]=stone[12]=stone[22]=Math.cos(angle);
  stone[2]=stone[14]=Math.sin(angle);stone[8]=stone[20]=-Math.sin(angle);
  stone[7]=.32*t;stone[27]+=.95*t;row(p,2)[27]+=.57*t;
 }
 appendClip(m,'charge',25,light);
 appendClip(m,'release',9,(p,t)=>light(p,1-t));
 m.radius=3.3;
 return m;
}
function projectile(){
 const m=source('fireball');
 // A faceted core and tapering trail share the existing orbital animation.
 m.vertices=[];m.indices=[];
 for(const i of [0,2,3,4])facet(m,i,[0,0,0],[1.1,1.15,1.1]);
 for(let i=0;i<6;i++){
  const a=i*Math.PI/3;
  facet(m,1,[Math.cos(a),0,Math.sin(a)],[.22,.18,.22]);
 }
 // Keep a stationary core for reduced motion, with the tail inside it.
 appendClip(m,'reduced',1,p=>{
  for(let i=1;i<m.slots;i++){
   const part=row(p,i);part[11]=0;
   for(const k of [0,1,2,4,5,6,8,9,10])part[k]*=.1;
  }
 });
 return m;
}
function marker(){
 const m=source('floorFacet');
 m.vertices=[];m.indices=[];m.radius=.58;m.shadow=false;
 m.palette.set([1,.42,.21,.82,.2,3],24);
 for(const sign of [-1,1])facet(m,0,[sign*.103,0,0],[.085,.05,.21],0);
 // Tilt each half inward towards the firing direction.
 for(let j=0;j<m.vertices.length;j+=10){
  const c=.88,s=Math.sign(m.vertices[j])*Math.sqrt(1-c*c);
  for(const at of [j,j+3]){
   const x=m.vertices[at],z=m.vertices[at+2];
   m.vertices[at]=x*c-z*s;m.vertices[at+2]=x*s+z*c;
  }
 }
 return m;
}
save('aim',marker());
save('tower',tower());save('fireball',projectile());
for(const [name,key] of Object.entries({platform:'platform11',floorSeal:'floorSealLow',floorFacet:'floorFacet',
 goldRing:'goldRing',target:'target',pulse:'pulse',pulseImpact:'pulseImpact',
 protection:'protection',dashTrail:'dashTrail',dashEffect:'dashEffect',blinkEffect:'blinkEffect'}))save(name,source(key));
writeFileSync(new URL('src/rendering/asset-manifest.js',dest),
 '// Generated by the Crystal duel authoring tool. One mesh per object.\nexport const OBJECTS='+JSON.stringify(manifest,null,2)+';\n');
