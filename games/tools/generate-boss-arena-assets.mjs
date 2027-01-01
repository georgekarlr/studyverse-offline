import {buildShieldGlb,buildShieldMask} from './boss-arena-shield-authoring.mjs';
// Offline authoring only; never imported by the game. Build the effect library, painted scenery, shield and UI assets.
import {readFile,writeFile} from 'node:fs/promises';
import {hudSvg} from './boss-arena-presentation-authoring.mjs';
import {bakeScenery} from './boss-arena-bake-scenery.mjs';
import {BASE_NAMES} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-mesh-library.js';
const profiles={"plinth":[[-1,1,1],[-0.6,1,1],[0.45,0.84,0.84],[1,0.76,0.76]],"crystal":[[-1,0.12,0.12],[-0.62,0.68,0.64],[0.06,1,1],[0.65,0.62,0.61],[1,0.07,0.08]]};
const icons=["dash","blink","barrier","heal","awakening","attack","camera","menu","info","study","finish"];
const shapes={"dash":["M3 6l6 6-6 6","M11 6l6 6-6 6","M19 8l4 4-4 4"],"blink":["M13 2 5 13h6l-1 9 9-12h-6z"],"barrier":["M12 2 3.5 5.5v6.2c0 4.8 3.8 8 8.5 10.3 4.7-2.3 8.5-5.5 8.5-10.3V5.5z","M8 12l3 3 5-6"],"heal":["M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"],"awakening":["M12 2v3M12 19v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2","M12 7l1.8 3.2L17 12l-3.2 1.8L12 17l-1.8-3.2L7 12l3.2-1.8z"],"attack":["M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z","M12 8v8M8 12h8"],"camera":["M4 7h4l2-3h4l2 3h4v13H4z","M15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z"],"menu":["M4 6h16M4 12h16M4 18h16"],"info":["M12 10v7m0-10v.1","M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20z"],"study":["M12 6C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 2v15","M5 8h4m6 0h4M5 12h4m6 0h4"],"finish":["M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z","M9 12l2 2 4-4"]};
const emblems={"dash":{"color":"#86d7ff","dark":"#21547b","paths":["M2 5 11 12 2 19 6 12Z","M10 3 22 12 10 21 15 12Z"],"lines":["M3 5 11 12 3 19","M11 3 22 12 11 21"]},"blink":{"color":"#c4b9ff","dark":"#443888","paths":["M12 1 15 8 23 12 15 15 12 23 9 15 1 12 9 8Z","M12 5 14 10 19 12 14 14 12 19 10 14 5 12 10 10Z"],"lines":["M12 5v14M5 12h14"]},"barrier":{"color":"#a1edff","dark":"#235f86","paths":["M12 1.7 21 5v6.8c0 5.5-4 9.1-9 11-5-1.9-9-5.5-9-11V5Z","M12 5 18 7.1v4.5c0 3.9-2.5 6.7-6 8.4-3.5-1.7-6-4.5-6-8.4V7.1Z"],"lines":["M12 7 15 12 12 17 9 12Z","M12 7v10"]},"heal":{"color":"#b4f5c6","dark":"#216b51","paths":["M12 1 14.6 8 22 9 16.3 13.6 17.5 21 12 17.7 6.5 21 7.7 13.6 2 9 9.4 8Z","M10 7h4v3h3v4h-3v3h-4v-3H7v-4h3Z"],"lines":["M10 7h4v3h3v4h-3v3h-4v-3H7v-4h3Z"]},"awakening":{"color":"#ffe1a0","dark":"#926129","paths":["M12 0 14.8 6.8 21 3 17.2 9.2 24 12 17.2 14.8 21 21 14.8 17.2 12 24 9.2 17.2 3 21 6.8 14.8 0 12 6.8 9.2 3 3 9.2 6.8Z","M12 5 16 12 12 19 8 12Z"],"lines":["M12 5v14M8 12h8"]},"attack":{"color":"#d3f5ff","dark":"#28678f","paths":["M12 1 15.4 8.6 23 12 15.4 15.4 12 23 8.6 15.4 1 12 8.6 8.6Z","M12 5 15 12 12 19 9 12Z"],"lines":["M12 1v7M12 16v7M1 12h7m8 0h7","M12 5 15 12 12 19 9 12Z"]}};
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}

function sub(a,b){return a.map((x,i)=>x-b[i])}

function unit(a){const l=Math.hypot(...a)||1;return a.map(x=>x/l)}

function finish(vertices,indices){const v=new Float32Array(vertices),out=[];for(let k=0;k<indices.length;k+=3){const a=indices[k],b=indices[k+1],c=indices[k+2],ab=sub(Array.from(v.subarray(b*6,b*6+3)),Array.from(v.subarray(a*6,a*6+3))),ac=sub(Array.from(v.subarray(c*6,c*6+3)),Array.from(v.subarray(a*6,a*6+3)));if(Math.hypot(...cross(ab,ac))>1e-9)out.push(a,b,c)}return {vertices:v,indices:new Uint16Array(out)}}

function profileMesh(profile){const outline=[[-.72,-1],[.72,-1],[1,-.72],[1,.72],[.72,1],[-.72,1],[-1,.72],[-1,-.72]],rings=profile.map(([y,w,d])=>outline.map(([x,z])=>[x*w,y,z*d])),v=[],idx=[];function face(points){const n=unit(cross(sub(points[1],points[0]),sub(points[2],points[0]))),base=v.length/6;for(const p of points)v.push(...p,...n);for(let j=1;j<points.length-1;j++)idx.push(base,base+j,base+j+1)}for(let j=0;j<rings.length-1;j++)for(let k=0;k<8;k++){const q=(k+1)%8;face([rings[j][k],rings[j+1][k],rings[j+1][q],rings[j][q]])}face(rings[0]);face([...rings.at(-1)].reverse());return finish(v,idx)}

function surface(rows,columns,sample){const v=[],idx=[];for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++)v.push(...sample(y/rows,x/columns));for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){const a=y*(columns+1)+x,b=a+columns+1;idx.push(a,b,a+1,a+1,b,b+1)}return finish(v,idx)}

function sphere(rows,columns){return surface(rows,columns,(v,u)=>{const a=v*Math.PI,b=u*Math.PI*2,x=Math.sin(a)*Math.cos(b),y=Math.cos(a),z=Math.sin(a)*Math.sin(b);return [x,y,z,x,y,z]})}

function baseMeshes(){return {...Object.fromEntries(Object.entries(profiles).map(([n,v])=>[n,profileMesh(v)])),ball:sphere(16,24),facet:sphere(5,8),low_ball:sphere(8,12),energyArc:surface(4,24,(v,u)=>{const a=(u-.5)*Math.PI*1.35,b=v*2*Math.PI,ca=Math.cos(a),sa=Math.sin(a),tube=.025+.035*Math.sin(Math.PI*u),r=1+tube*Math.cos(b);return [ca*r,sa*r,tube*Math.sin(b),ca*Math.cos(b),sa*Math.cos(b),Math.sin(b)]})}}


function encodeGlb(meshes){let offset=0;const views=[],accessors=[],chunks=[],models=[];for(const [name,m] of Object.entries(meshes)){const v=m.vertices,idx=m.indices,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<v.length;i+=6)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[i+k]);max[k]=Math.max(max[k],v[i+k])}const raw=new Uint8Array(v.byteLength),dv=new DataView(raw.buffer);v.forEach((x,i)=>dv.setFloat32(i*4,x,true));const bv=views.length;views.push({buffer:0,byteOffset:offset,byteLength:raw.length,byteStride:24,target:34962});chunks.push(raw);offset+=raw.length;const a=accessors.length;accessors.push({bufferView:bv,byteOffset:0,componentType:5126,count:v.length/6,type:'VEC3',min,max},{bufferView:bv,byteOffset:12,componentType:5126,count:v.length/6,type:'VEC3'});const rawI=new Uint8Array((idx.byteLength+3)&~3),iv=new DataView(rawI.buffer);idx.forEach((x,i)=>iv.setUint16(i*2,x,true));views.push({buffer:0,byteOffset:offset,byteLength:idx.byteLength,target:34963});chunks.push(rawI);offset+=rawI.length;accessors.push({bufferView:bv+1,componentType:5123,count:idx.length,type:'SCALAR'});const attributes={POSITION:a,NORMAL:a+1};
 if(m.colors){
   attributes.COLOR_0=accessors.length;
   accessors.push({bufferView:views.length,componentType:5121,normalized:true,count:v.length/6,type:'VEC4'});
   views.push({buffer:0,byteOffset:offset,byteLength:m.colors.length,target:34962});
   chunks.push(m.colors);offset+=m.colors.length;
 }
 models.push({name,primitives:[{attributes,indices:a+2,mode:4}]});
}const doc={asset:{version:'2.0',generator:'StudyVerse original arena library'},buffers:[{byteLength:offset}],bufferViews:views,accessors,meshes:models,nodes:models.map((m,i)=>({name:m.name,mesh:i})),scenes:[{nodes:models.map((_,i)=>i)}],scene:0};let json=JSON.stringify(doc);while(json.length%4)json+=' ';const out=new Uint8Array(28+json.length+offset),d=new DataView(out.buffer);d.setUint32(0,0x46546c67,true);d.setUint32(4,2,true);d.setUint32(8,out.length,true);d.setUint32(12,json.length,true);d.setUint32(16,0x4e4f534a,true);for(let i=0;i<json.length;i++)out[20+i]=json.charCodeAt(i);d.setUint32(20+json.length,offset,true);d.setUint32(24+json.length,0x004e4942,true);let at=28+json.length;for(const c of chunks){out.set(c,at);at+=c.length}return out}

function buildAtlas(){let body='',defs='';for(let i=0;i<icons.length;i++){const id=icons[i],e=emblems[id];let item='';if(e){defs+=`<linearGradient id="g${i}" x2=".75" y2="1"><stop stop-color="#fff"/><stop offset=".26" stop-color="${e.color}"/><stop offset=".72" stop-color="${e.dark}"/><stop offset="1" stop-color="${e.color}"/></linearGradient>`;item=e.paths.map((d,j)=>`<path d="${d}" fill="${j?'#101c2b':`url(#g${i})`}" stroke="${j?e.color:'#141f30'}" stroke-width=".8" stroke-linejoin="round"/>`).join('')+e.lines.map(d=>`<path d="${d}" fill="none" stroke="${e.color}" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}else item=shapes[id].map(d=>`<path d="${d}" fill="none" stroke="#e3edf3" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`).join('');body+=`<g transform="translate(0 ${i*24})">${item}</g>`}for(const [i,id] of ['stick','thumb','orb','primary'].entries()){const colors=[['#23384a','#0c1522'],['#becbd1','#213249'],['#43566a','#0d1725'],['#6f9cb4','#101d30']][i];defs+=`<radialGradient id="${id}" cx=".35" cy=".25"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></radialGradient>`;body+=`<g transform="translate(0 ${(11+i)*24})"><circle cx="12" cy="12" r="11.4" fill="url(#${id})" stroke="#a9946e" stroke-width=".7"/><circle cx="12" cy="12" r="10.4" fill="none" stroke="#192534" stroke-width=".65"/><circle cx="12" cy="12" r="9.8" fill="none" stroke="#d0b98c" stroke-opacity=".24" stroke-width=".35"/></g>`}return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="1440" viewBox="0 0 24 360"><defs>${defs}</defs>${body}</svg>`}
const folder=new URL('../study-session-games/boss-arena-3d-playcanvas/',import.meta.url);
const base=baseMeshes();
const geometry=Object.fromEntries(BASE_NAMES.map(name=>[name,base[name]]));
const scenery=bakeScenery(await readFile(new URL('./boss-arena-scenery.bin',import.meta.url)));
const files={
 'assets/celestial-base.glb':encodeGlb(geometry),
 'assets/celestial-scenery.glb':encodeGlb(scenery),
 'assets/celestial-ui.svg':buildAtlas(),
 'assets/celestial-hud.svg':hudSvg(),
 'assets/celestial-shield.glb':buildShieldGlb(),
 'assets/celestial-shield-mask.bin':buildShieldMask()
};
for(const [path,data] of Object.entries(files)){
 const file=new URL(path,folder);
 if(process.argv.includes('--check')){
  if(!Buffer.from(data).equals(await readFile(file)))throw Error('Regenerate '+path);
 }else await writeFile(file,data);
}
