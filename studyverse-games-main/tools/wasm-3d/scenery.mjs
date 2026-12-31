// Offline-only authoring. Keep every playable folder self-contained.
import {writeFile,readFile,copyFile} from 'node:fs/promises';
import {encodeGlb} from './mesh-packing.mjs';
import {buildLibraries} from '../generate-standard-study-assets.mjs';
import {buildTrack} from '../../standard-study-games/car-parking-3d-wasm/driving-physics.js';

const folder=(name,session=false)=>new URL('../../'+(session?'study-session':'standard-study')+'-games/'+name+'-3d-wasm/',import.meta.url);
const maze=folder('maze');
const table=async(dir,values)=>{
 const data=Object.entries(values).map(([name,value])=>'export const '+name+'='+JSON.stringify(value)+';').join('\n');
 await writeFile(new URL('scenery-data.js',dir),'// Baked offline by the WASM scenery builder.\n'+data+'\n');
};
for(const name of ['car-parking','cargo-crane','maze']){
 await copyFile(new URL('mesh-renderer.js',import.meta.url),new URL('mesh-renderer.js',folder(name)));
}

// Flat-shaded low-detail silhouettes in the same coordinate space as the
// high-detail components. All triangle construction happens at build time.
function prism(outline,top=1,flat=false){
 const positions=[],normals=[],indices=[];
 function face(points,n){
  const start=positions.length/3;
  for(const p of points){positions.push(...p);normals.push(...n);}
  for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
 }
 const low=outline.map(([x,y])=>[x,y,0]),high=outline.map(([x,y])=>[x*top,y*top,1]);
 if(flat)face(low,[0,0,1]);
 else{
  face(high,[0,0,1]);face([...low].reverse(),[0,0,-1]);
  for(let i=0;i<low.length;i++){
   const j=(i+1)%low.length,dx=low[j][0]-low[i][0],dy=low[j][1]-low[i][1];
   const z=dx*(high[i][1]-low[i][1])-dy*(high[i][0]-low[i][0]);
   const length=Math.hypot(dx,dy,z);
   face([low[i],low[j],high[j],high[i]],[dy/length,-dx/length,z/length]);
  }
 }
 return {positions,normals,indices};
}
const square=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
const circle=n=>Array.from({length:n},(_,i)=>[Math.cos(i*2*Math.PI/n)*.5,Math.sin(i*2*Math.PI/n)*.5]);
const models=Object.keys(buildLibraries()['maze-3d']);
const rounded=new Set(['portal-column','floor-inlay','explorer-arm','explorer-head','explorer-hat']);
const base=Object.fromEntries(models.map(name=>[name,prism(rounded.has(name)?circle(8):square,
  ['wall-cap','explorer-torso','explorer-boot'].includes(name)?.86:1)]));
base.slab=prism(square,1,true);
base.hazard=prism([[-.5,-.32],[0,-.5],[.5,0],[0,.5],[-.5,.32]],.75);
await writeFile(new URL('assets/study-base.glb',maze),encodeGlb(base));
const curve=fn=>Array.from({length:65},(_,i)=>Number(fn(i/64).toFixed(7)));
await table(maze,{
 BASE_NAMES:Object.keys(base),DETAIL_NAMES:models,
 STEP:curve(t=>Math.sin(t*Math.PI*2)*.10),BOB:curve(t=>Math.sin(t*Math.PI)*.035),
 PULSE:curve(t=>(Math.sin(t*Math.PI*2)+1)*.5),
 TILES:{
  stone:['#adb9b7','#536966','#758985'],wall:['#a9bac3','#536d7d','#728995'],cap:['#b6c5c7','#627b87','#849ba4'],
  target:['#da9cf8','#8644af','#b777d2'],gate:['#a79bdc','#54477e','#8174b5'],
  panel:['#a59cce','#65568d','#9586b6'],rune:['#d9c2f2','#9279c0','#b8a3df'],
  start:['#699b8c','#315950','#4a776a'],inlay:['#3d555c','#2f464d','#354f54'],
  cloth:['#4adbc2','#137f7c','#268e86'],boots:['#728697','#344753','#4e6471'],
  skin:['#f6d3a3','#b98c60','#e3b37c'],hazard:['#fce7ad','#b68136','#f6cf73']
 },
 GATE_PARTS:[[-.34,-.26,0,.2,.22,.77,'portal-column'],[.34,-.26,0,.2,.22,.77,'portal-column'],[0,-.26,.77,.88,.22,.18,'portal-lintel']]
});

// Repeatable environment pieces. Their placement still follows the active study item.
const curb=['#a7b1b3','#627178','#849195','#59686e','#78888b'],metal=['#8c9da5','#4e626c','#687e88','#43565f','#71828a'];
const street=[],maxWidth=buildTrack(24).width;
for(let x=75;x<maxWidth-55;x+=150)street.push([x,35,0,125,18,7,curb,'curb',3,55]);
for(let x=95;x<maxWidth-55;x+=340){
 street.push([x,-27,0,15,15,100,metal,'lamp-post',2,55]);
 street.push([x,-27,100,43,22,10,['#fff4b4','#d9b95c','#e0c46d','#ba9b4f','#e6cb79'],'lamp-head',1,55]);
}
for(let x=90;x<maxWidth-50;x+=190)street.push([x,-44,0,180,15,26,metal,'curb',2,50]);
await table(folder('car-parking'),{STREET:street,LANES:[382,477,572,667,762]});
const steel=['#6e8186','#36484f','#52676e'],yellow=['#d4b16a','#806838','#ae904d'];
await table(folder('cargo-crane'),{
 BACK_EDGE:[[0,1.88,.28,.20,steel,'barrier',3],[.20,.12,.12,.22,yellow,'bay-marker',0]],
 SIDE_EDGE:[[0,.26,.36,.20,steel,'barrier',3],[.20,.12,.12,.18,yellow,'bay-marker',0]],
 START_PAD:[[.98,'#a0c3bd'],[.86,'#3b575a']],CARGO_PAD:[[.97,'#8e784e'],[.87,'#48575a']]
});
for(const session of [false,true]){
 const decor=[];
 function ring(count,phase,radiusOffset,mesh,rotation){
  for(let i=0;i<count;i++){
   const a=i*2*Math.PI/count+phase;
   decor.push([mesh(i),Math.cos(a),Math.sin(a),radiusOffset,a*rotation]);
  }
 }
 ring(24,0,-.65,()=>'floorSeal',1);
 if(!session)ring(16,0,.65,i=>i%2?'pillarShort':i%4===0?'pillarViolet':'pillarTall',1);
 ring(16,.12,-2,()=>'floorFacet',-1);
 await table(folder('crystal-arena',session),{DECOR:decor});
}

await import('./boss-floor.mjs');
// Validate the generated and retained GLB libraries with the deployed decoder.
const {decodeStudyModel,decodeSurfacePack}=await import(new URL('study-assets.js',maze));
async function bytes(name){
 const data=await readFile(new URL('assets/'+name,maze));
 return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
}
decodeStudyModel(await bytes('study-base.glb'),Object.keys(base));
decodeStudyModel(await bytes('study-model.glb'),models);
decodeSurfacePack(await bytes('study-surface.bin'));
console.log('Baked six WASM scenery libraries and',models.length,'Maze detail pairs.');
