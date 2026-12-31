import {buildShieldGlb,buildShieldMask} from './boss-arena-shield-authoring.mjs';
// Offline authoring only; never imported by the game. Rebuild the five canonical assets and generated scene/animation data.
import {readFile,writeFile} from 'node:fs/promises';
import {consolidateMeshes,hudSvg,generatedScene,generatedAnimation,generatedRigidLocal,gridLayer} from './boss-arena-presentation-authoring.mjs';
const profiles={
  "helmet": [
    [
      -0.94,
      0.55,
      0.64
    ],
    [
      -0.45,
      0.92,
      0.88
    ],
    [
      0.38,
      1,
      0.94
    ],
    [
      0.78,
      0.7,
      0.73
    ],
    [
      0.98,
      0.35,
      0.42
    ]
  ],
  "chest": [
    [
      -0.98,
      0.6,
      0.62
    ],
    [
      -0.55,
      0.78,
      0.72
    ],
    [
      0.3,
      1,
      0.96
    ],
    [
      0.78,
      0.88,
      0.83
    ],
    [
      0.96,
      0.55,
      0.54
    ]
  ],
  "shoulder": [
    [
      -0.85,
      0.62,
      0.6
    ],
    [
      -0.25,
      1,
      0.86
    ],
    [
      0.45,
      0.92,
      1
    ],
    [
      0.9,
      0.52,
      0.6
    ]
  ],
  "greave": [
    [
      -0.98,
      0.63,
      0.68
    ],
    [
      -0.4,
      0.85,
      0.82
    ],
    [
      0.45,
      1,
      0.96
    ],
    [
      0.96,
      0.78,
      0.72
    ]
  ],
  "guardianCrown": [
    [
      -0.98,
      0.65,
      0.75
    ],
    [
      -0.52,
      1,
      0.96
    ],
    [
      0.48,
      0.92,
      0.83
    ],
    [
      0.83,
      0.72,
      0.62
    ],
    [
      0.98,
      0.44,
      0.42
    ]
  ],
  "guardianPlate": [
    [
      -0.99,
      0.62,
      0.54
    ],
    [
      -0.45,
      0.91,
      0.84
    ],
    [
      0.35,
      1,
      1
    ],
    [
      0.85,
      0.72,
      0.82
    ],
    [
      0.99,
      0.48,
      0.57
    ]
  ],
  "plinth": [
    [
      -1,
      1,
      1
    ],
    [
      -0.6,
      1,
      1
    ],
    [
      0.45,
      0.84,
      0.84
    ],
    [
      1,
      0.76,
      0.76
    ]
  ],
  "crystal": [
    [
      -1,
      0.12,
      0.12
    ],
    [
      -0.62,
      0.68,
      0.64
    ],
    [
      0.06,
      1,
      1
    ],
    [
      0.65,
      0.62,
      0.61
    ],
    [
      1,
      0.07,
      0.08
    ]
  ],
  "templeShaft": [
    [
      -1,
      0.94,
      0.94
    ],
    [
      -0.92,
      1,
      1
    ],
    [
      -0.82,
      0.89,
      0.89
    ],
    [
      -0.72,
      0.76,
      0.76
    ],
    [
      0.58,
      0.71,
      0.71
    ],
    [
      0.72,
      0.79,
      0.79
    ],
    [
      0.83,
      0.94,
      0.94
    ],
    [
      0.94,
      1,
      1
    ],
    [
      1,
      0.9,
      0.9
    ]
  ],
  "heroFauld": [
    [
      -1,
      0.83,
      0.77
    ],
    [
      -0.77,
      1,
      0.92
    ],
    [
      -0.2,
      0.91,
      1
    ],
    [
      0.45,
      0.85,
      0.87
    ],
    [
      1,
      0.72,
      0.71
    ]
  ],
  "guardianMask": [
    [
      -1,
      0.58,
      0.71
    ],
    [
      -0.77,
      0.88,
      0.89
    ],
    [
      -0.25,
      1,
      1
    ],
    [
      0.24,
      0.92,
      0.94
    ],
    [
      0.67,
      0.77,
      0.82
    ],
    [
      1,
      0.47,
      0.57
    ]
  ],
  "armorRib": [
    [
      -1,
      0.48,
      0.61
    ],
    [
      -0.76,
      0.78,
      0.84
    ],
    [
      0,
      1,
      1
    ],
    [
      0.76,
      0.83,
      0.87
    ],
    [
      1,
      0.52,
      0.57
    ]
  ]
};
const highNames=["helmet","chest","shoulder","greave","guardianCrown","guardianPlate","crystal"];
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

function ring(rows,columns){return surface(rows,columns,(v,u)=>{const a=u*Math.PI*2,b=v*Math.PI*2,x=Math.cos(a),z=Math.sin(a),n=[x*Math.cos(b),Math.sin(b),z*Math.cos(b)];return [x*(1+.09*Math.cos(b)),.09*Math.sin(b),z*(1+.09*Math.cos(b)),...n]})}

function ornaments(){const out={},ids=['engravedSeal','templeFiligree','crystalMount'];for(let n=0;n<ids.length;n++){const v=[],idx=[],segments=[32,24,12][n],teeth=[8,6,4][n],rings=[[.58,-.10],[.64,.04],[.76,.13],[.91,.13],[1,.02],[.92,-.10],[.58,-.10]];for(let j=0;j<rings.length;j++)for(let i=0;i<=segments;i++){const a=i*2*Math.PI/segments,p=.94+.06*Math.cos(a*teeth),[r,z]=rings[j],prev=rings[Math.max(0,j-1)],next=rings[Math.min(rings.length-1,j+1)],dr=next[0]-prev[0],dz=next[1]-prev[1],l=Math.hypot(dr,dz)||1;v.push(r*p*Math.cos(a),r*p*Math.sin(a),z,dz/l*Math.cos(a),dz/l*Math.sin(a),-dr/l)}for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){const a=j*(segments+1)+i,b=a+segments+1;idx.push(a,a+1,b,a+1,b+1,b)}out[ids[n]]=finish(v,idx)}return out}

function baseMeshes(){return {...Object.fromEntries(Object.entries(profiles).map(([n,v])=>[n,profileMesh(v)])),ball:sphere(16,24),facet:sphere(5,8),spike:surface(1,7,(v,u)=>{const a=u*Math.PI*2,r=1-.98*v,x=Math.cos(a),z=Math.sin(a);return [x*r,2*v-1,z*r,...unit([x,.49,z])]}),ring:ring(12,48),floor:surface(1,64,(v,u)=>[v*Math.cos(u*Math.PI*2),0,v*Math.sin(u*Math.PI*2),0,1,0]),low_ball:sphere(8,12),low_ring:ring(6,24),energyArc:surface(4,24,(v,u)=>{const a=(u-.5)*Math.PI*1.35,b=v*2*Math.PI,ca=Math.cos(a),sa=Math.sin(a),tube=.025+.035*Math.sin(Math.PI*u),r=1+tube*Math.cos(b);return [ca*r,sa*r,tube*Math.sin(b),ca*Math.cos(b),sa*Math.cos(b),Math.sin(b)]}),...ornaments()}}

function highMeshes(){const out={};for(const id of highNames){const p=profiles[id],rings=[];for(let i=0;i<p.length-1;i++){const a=p[i],b=p[i+1];rings.push(a);for(const t of [.16,.48,.84]){const inset=id==='crystal'?1:t===.48?.965:.992;rings.push([a[0]+(b[0]-a[0])*t,(a[1]+(b[1]-a[1])*t)*inset,(a[2]+(b[2]-a[2])*t)*inset])}}rings.push(p.at(-1));out[id]=profileMesh(rings)}return out}

function encodeGlb(meshes){let offset=0;const views=[],accessors=[],chunks=[],models=[];for(const [name,m] of Object.entries(meshes)){const v=m.vertices,idx=m.indices,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<v.length;i+=6)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[i+k]);max[k]=Math.max(max[k],v[i+k])}const raw=new Uint8Array(v.byteLength),dv=new DataView(raw.buffer);v.forEach((x,i)=>dv.setFloat32(i*4,x,true));const bv=views.length;views.push({buffer:0,byteOffset:offset,byteLength:raw.length,byteStride:24,target:34962});chunks.push(raw);offset+=raw.length;const a=accessors.length;accessors.push({bufferView:bv,byteOffset:0,componentType:5126,count:v.length/6,type:'VEC3',min,max},{bufferView:bv,byteOffset:12,componentType:5126,count:v.length/6,type:'VEC3'});const rawI=new Uint8Array((idx.byteLength+3)&~3),iv=new DataView(rawI.buffer);idx.forEach((x,i)=>iv.setUint16(i*2,x,true));views.push({buffer:0,byteOffset:offset,byteLength:idx.byteLength,target:34963});chunks.push(rawI);offset+=rawI.length;accessors.push({bufferView:bv+1,componentType:5123,count:idx.length,type:'SCALAR'});models.push({name,primitives:[{attributes:{POSITION:a,NORMAL:a+1},indices:a+2,mode:4}]})}const doc={asset:{version:'2.0',generator:'StudyVerse original arena library'},buffers:[{byteLength:offset}],bufferViews:views,accessors,meshes:models,nodes:models.map((m,i)=>({name:m.name,mesh:i})),scenes:[{nodes:models.map((_,i)=>i)}],scene:0};let json=JSON.stringify(doc);while(json.length%4)json+=' ';const out=new Uint8Array(28+json.length+offset),d=new DataView(out.buffer);d.setUint32(0,0x46546c67,true);d.setUint32(4,2,true);d.setUint32(8,out.length,true);d.setUint32(12,json.length,true);d.setUint32(16,0x4e4f534a,true);for(let i=0;i<json.length;i++)out[20+i]=json.charCodeAt(i);d.setUint32(20+json.length,offset,true);d.setUint32(24+json.length,0x004e4942,true);let at=28+json.length;for(const c of chunks){out.set(c,at);at+=c.length}return out}

function buildAtlas(){let body='',defs='';for(let i=0;i<icons.length;i++){const id=icons[i],e=emblems[id];let item='';if(e){defs+=`<linearGradient id="g${i}" x2=".75" y2="1"><stop stop-color="#fff"/><stop offset=".26" stop-color="${e.color}"/><stop offset=".72" stop-color="${e.dark}"/><stop offset="1" stop-color="${e.color}"/></linearGradient>`;item=e.paths.map((d,j)=>`<path d="${d}" fill="${j?'#101c2b':`url(#g${i})`}" stroke="${j?e.color:'#141f30'}" stroke-width=".8" stroke-linejoin="round"/>`).join('')+e.lines.map(d=>`<path d="${d}" fill="none" stroke="${e.color}" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}else item=shapes[id].map(d=>`<path d="${d}" fill="none" stroke="#e3edf3" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`).join('');body+=`<g transform="translate(0 ${i*24})">${item}</g>`}for(const [i,id] of ['stick','thumb','orb','primary'].entries()){const colors=[['#23384a','#0c1522'],['#becbd1','#213249'],['#43566a','#0d1725'],['#6f9cb4','#101d30']][i];defs+=`<radialGradient id="${id}" cx=".35" cy=".25"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></radialGradient>`;body+=`<g transform="translate(0 ${(11+i)*24})"><circle cx="12" cy="12" r="11.4" fill="url(#${id})" stroke="#a9946e" stroke-width=".7"/><circle cx="12" cy="12" r="10.4" fill="none" stroke="#192534" stroke-width=".65"/><circle cx="12" cy="12" r="9.8" fill="none" stroke="#d0b98c" stroke-opacity=".24" stroke-width=".35"/></g>`}return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="1440" viewBox="0 0 24 360"><defs>${defs}</defs>${body}</svg>`}
function materialArray(){
 const size=256,map=new Uint8Array(size*size*5);
 for(let l=0;l<4;l++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size*2*Math.PI,v=y/size*2*Math.PI;
  const terms=[35*Math.sin(u*5+Math.sin(v*3))*Math.cos(v*7)+22*Math.cos(u*2-v*3),28*Math.cos(u*12+v*2)+14*Math.sin(v*24),38*Math.sin(u*3+v*4)*Math.sin(u*7-v*2),24*Math.cos(u*16)*Math.cos(v*16)+12*Math.sin(u*3-v*7)];
  map[l*size*size+y*size+x]=Math.round(Math.max(0,Math.min(255,128+terms[l]+9*Math.cos(u*11+v*9))));
 }map.set(gridLayer(),size*size*4);return map;
}

const folder=new URL('../study-session-games/boss-arena-3d/assets/',import.meta.url);
const base=baseMeshes(),sharedMaterial=materialArray();
for(const [name,bytes] of Object.entries({'celestial-base.glb':encodeGlb({...base,...consolidateMeshes(base)}),'celestial-rigid-detail.glb':encodeGlb(highMeshes()),'celestial-ui.svg':buildAtlas(),'celestial-hud.svg':hudSvg(),'celestial-shield.glb':buildShieldGlb(),'celestial-shield-mask.bin':buildShieldMask()}))await writeFile(new URL(name,folder),bytes);

await writeFile(new URL('../src/arena-scene-data.js',folder),generatedScene());
await writeFile(new URL('../src/arena-animation-data.js',folder),generatedAnimation());

await writeFile(new URL('../src/arena-rigid-local-data.js',folder),generatedRigidLocal());

 // Rebuild the composed assets from the exact exported source geometry, after
 // authored poses and placements are written. The authoring module is offline-only.
const {buildCompositeAssets}=await import('./boss-arena-composite-authoring.mjs');
const {appendBodyPalette}=await import('./boss-arena-body-palette-authoring.mjs');
const {splitBodyPalette}=await import('./boss-arena-body-palette-core.mjs');
const bodyKinds={'celestial-hero-body.bin':'hero','celestial-guardian-body.bin':'guardian','celestial-crystal-minion.bin':'crystal','celestial-astral-wisp.bin':'astral','celestial-stone-familiar.bin':'stone','celestial-solar-wisp.bin':'solar'};
const {decodeMeshLibrary,BASE_NAMES,DETAIL_NAMES}=await import('../study-session-games/boss-arena-3d/src/arena-mesh-library.js');
async function decode(name,names){const b=await readFile(new URL(name,folder));return decodeMeshLibrary(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),names);}
const decodedBase=await decode('celestial-base.glb',BASE_NAMES),decodedHigh=await decode('celestial-rigid-detail.glb',DETAIL_NAMES);
for(const [name,bytes] of Object.entries(buildCompositeAssets({...decodedBase,...Object.fromEntries(Object.entries(decodedHigh).map(([k,v])=>['high_'+k,v]))},sharedMaterial))){const kind=bodyKinds[name];if(kind){const {asset,pages}=splitBodyPalette(appendBodyPalette(bytes,kind),kind);await writeFile(new URL(name,folder),asset);for(const page of pages)await writeFile(new URL(page.name,folder),page.data);}else await writeFile(new URL(name,folder),bytes);}
