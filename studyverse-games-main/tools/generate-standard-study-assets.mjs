// Original StudyVerse rigid asset generator; no external dependencies.
import {mkdir,writeFile} from 'node:fs/promises';
function makeGeometry(){
 const positions=[],normals=[],indices=[];
 function face(points){const a=points[1].map((x,i)=>x-points[0][i]),b=points[2].map((x,i)=>x-points[0][i]),n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],length=Math.hypot(...n);if(length<1e-10)return;const start=positions.length/3;for(const pt of points){positions.push(...pt);normals.push(...n.map(x=>x/length));}for(let i=1;i<points.length-1;i++)indices.push(start,start+i,start+i+1);}
 function profile(rows,segments=8,origin=[0,0,0],scale=[1,1,1]){
  const rings=rows.map(([z,w,d,c=0.1])=>Array.from({length:segments},(_,i)=>{
   let x,y;if(segments===8){[x,y]=[[-.5+c,-.5],[.5-c,-.5],[.5,-.5+c],[.5,.5-c],[.5-c,.5],[-.5+c,.5],[-.5,.5-c],[-.5,-.5+c]][i];}else{const a=i*Math.PI*2/segments;x=.5*Math.cos(a);y=.5*Math.sin(a);}
   return [origin[0]+x*w*scale[0],origin[1]+y*d*scale[1],origin[2]+z*scale[2]];
  }));
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){const k=(i+1)%segments;face([rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i]]);}face([...rings[0]].reverse());face(rings.at(-1));
 }
 function block(x,y,z,w,d,h,c=.04){profile([[0,.92,.92,c],[.12,1,1,c],[.88,1,1,c],[1,.92,.92,c]],8,[x,y,z],[w,d,h]);}
 return {profile,block,finish:()=>({positions,normals,indices})};
}

export function buildLibraries(){
 const libs={};function add(game,name,fn){const g=makeGeometry();fn(g);(libs[game]??={})[name]=g.finish();}
 const car='car-parking-3d',cargo='cargo-crane-3d',maze='maze-3d';
 add(car,'study-detail',g=>g.profile([[0,.84,.90,.14],[.08,.94,.96,.14],[.25,1,1,.14],[.52,1,1,.13],[.78,.96,.98,.15],[.92,.88,.94,.17],[1,.80,.88,.18]]));
 add(car,'cabin',g=>g.profile([[0,1,1,.12],[.12,.99,.99,.12],[.55,.79,.83,.14],[.9,.65,.70,.17],[1,.60,.65,.18]]));
 add(car,'roof',g=>g.profile([[0,.86,.92,.15],[.2,1,1,.15],[.8,.95,.94,.14],[1,.80,.85,.15]]));
 add(car,'mirror',g=>g.profile([[0,.48,.8,.18],[.25,.92,1,.18],[.70,1,.92,.20],[1,.6,.65,.2]]));
 add(car,'trim',g=>g.block(0,0,0,1,1,1,.2));
 add(car,'grille',g=>{g.block(0,0,0,.98,.8,1,.08);for(let i=-3;i<=3;i++)g.block(i*.125,.44,.12,.055,.11,.76,.1);});
 add(car,'bumper',g=>g.profile([[0,.82,.85,.1],[.18,1,1,.16],[.8,1,.95,.2],[1,.88,.88,.2]]));
 add(car,'curb',g=>g.profile([[0,1,1,.015],[.70,1,1,.015],[1,.96,.82,.03]]));
 add(car,'lamp-post',g=>{g.profile([[0,1,1],[.08,1,1],[.10,.55,.55],[.87,.38,.38],[.96,.43,.43],[1,.43,.43]],16);});
 add(car,'lamp-head',g=>g.profile([[0,.88,.80,.16],[.35,1,1,.16],[.75,.90,.9,.14],[1,.6,.62,.12]]));
 add(cargo,'study-detail',g=>{g.block(0,0,0,.96,.88,1,.025);for(const side of [-1,1])for(let i=-5;i<=5;i++){g.block(i*.083,side*.466,.06,.038,.068,.88,.06);g.block(side*.466,i*.083,.06,.068,.038,.88,.06);}for(const x of [-.455,.455])for(const y of [-.455,.455])g.block(x,y,0,.09,.09,1,.03);});
 add(cargo,'container-roof',g=>{g.block(0,0,0,1,1,.45,.02);for(let i=-4;i<=4;i++)g.block(i*.106,0,.45,.045,.96,.55,.05);});
 add(cargo,'lock-bar',g=>g.profile([[0,1,1],[.12,.55,.55],[.88,.55,.55],[1,1,1]],12));
 add(cargo,'barrier',g=>g.profile([[0,1,1,.04],[.20,1,1,.04],[.40,.76,.76,.04],[.85,.63,.63,.06],[1,.58,.58,.08]]));
 add(cargo,'fork-chassis',g=>{g.block(0,0,.18,.82,.80,.82,.07);for(const x of [-.36,.36])for(const y of [-.36,.36])g.block(x,y,0,.28,.28,.76,.22);});
 add(cargo,'fork-body',g=>g.profile([[0,.88,.92,.1],[.15,1,1,.1],[.72,1,.93,.1],[1,.78,.76,.12]]));
 add(cargo,'fork-cab',g=>{g.block(0,0,.92,1,1,.08,.025);for(const x of [-.43,.43])for(const y of [-.43,.43])g.block(x,y,0,.12,.12,.92,.05);g.block(0,.44,0,.80,.12,.48,.02);});
 add(cargo,'crane-leg',g=>{g.profile([[0,1,1,.02],[.08,1,1,.02],[.1,.72,.72,.02],[.90,.72,.72,.02],[.92,1,1,.02],[1,1,1,.02]]);for(const z of [.26,.5,.74])g.block(0,0,z,.95,.95,.028,.03);});
 add(cargo,'wheel-base',g=>{g.block(0,0,.15,1,.72,.85,.12);for(const y of [-.36,.36])g.block(0,y,0,.76,.28,.75,.23);});
 add(cargo,'gantry-beam',g=>{g.block(0,0,0,1,1,.18,.02);g.block(0,0,.82,1,1,.18,.02);g.block(0,0,.18,.95,.42,.64,.02);for(let x=-.4;x<=.401;x+=.2)g.block(x,0,.18,.06,.94,.64,.025);});
 add(cargo,'spreader',g=>{g.block(0,0,.25,1,.70,.5,.04);g.block(0,0,.25,.65,1,.5,.04);for(const x of [-.4,.4])for(const y of [-.4,.4])g.block(x,y,0,.18,.18,1,.06);});
 add(cargo,'bay-marker',g=>g.profile([[0,1,1],[.25,1,1],[.75,.7,.7],[1,.4,.4]],12));
 add(maze,'study-detail',g=>{g.block(0,0,0,.94,.94,1,.025);for(let row=0;row<3;row++)for(let i=0;i<3;i++){const x=(i-1)*.32+(row%2?.025:-.025);for(const side of [-1,1]){g.block(x,side*.478,row/3+.015,.29,.044,.29,.08);g.block(side*.478,x,row/3+.015,.044,.29,.29,.08);}}});
 add(maze,'wall-cap',g=>g.profile([[0,.92,.92,.06],[.15,1,1,.045],[.64,1,1,.045],[1,.88,.88,.08]]));
 add(maze,'portal-column',g=>{g.profile([[0,1,1],[.10,1,1],[.14,.66,.66],[.83,.66,.66],[.88,.93,.93],[1,.93,.93]],16);for(const z of [.26,.51,.74])g.profile([[0,1,1],[1,1,1]],16,[0,0,z],[.79,.79,.022]);});
 add(maze,'portal-lintel',g=>{g.block(0,0,0,.93,.87,.70,.05);g.block(0,0,.65,1,1,.35,.06);g.block(0,0,.08,.23,1,.73,.16);});
 add(maze,'portal-panel',g=>g.profile([[0,.75,.85,.18],[.12,1,1,.2],[.85,1,1,.2],[1,.5,.9,.2]]));
 add(maze,'floor-inlay',g=>{g.profile([[0,1,1],[.5,1,1],[1,.92,.92]],16);g.profile([[0,.45,.45],[1,.4,.4]],8,[0,0,.5],[1,1,.5]);});
 add(maze,'explorer-boot',g=>g.profile([[0,1,1,.14],[.18,1,1,.14],[.40,.88,.88,.12],[.90,.72,.67,.1],[1,.72,.67,.1]]));
 add(maze,'explorer-arm',g=>g.profile([[0,.76,.76],[.15,.92,.92],[.42,.82,.82],[.75,1,1],[1,.65,.65]],12));
 add(maze,'explorer-torso',g=>g.profile([[0,.75,.72,.15],[.18,.83,.82,.14],[.65,1,.93,.1],[.86,.90,.87,.14],[1,.54,.64,.15]]));
 add(maze,'explorer-pack',g=>{g.block(0,0,0,.88,.88,1,.12);g.block(0,.43,.15,.7,.14,.40,.1);g.block(0,0,.78,1,1,.22,.1);});
 add(maze,'explorer-head',g=>g.profile([[0,.45,.48],[.12,.68,.70],[.32,.92,.94],[.62,1,1],[.84,.88,.9],[1,.47,.48]],16));
 add(maze,'explorer-hat',g=>{g.profile([[0,1,1],[.25,1,1],[.3,.64,.64],[.85,.60,.60],[1,.45,.45]],20);});
 return libs;
}

function encodeGlb(lib){
 const views=[],accessors=[],chunks=[],meshes=[],nodes=[];let offset=0;
 for(const [name,m] of Object.entries(lib)){const ids=[];for(const [i,a] of [new Float32Array(m.positions),new Float32Array(m.normals),new Uint16Array(m.indices)].entries()){const raw=new Uint8Array((a.byteLength+3)&~3),v=new DataView(raw.buffer);for(let j=0;j<a.length;j++)i===2?v.setUint16(j*2,a[j],true):v.setFloat32(j*4,a[j],true);const index=views.length;views.push({buffer:0,byteOffset:offset,byteLength:a.byteLength,target:i===2?34963:34962});const acc={bufferView:index,componentType:i===2?5123:5126,count:i===2?a.length:a.length/3,type:i===2?'SCALAR':'VEC3'};if(i===0){acc.min=[0,1,2].map(k=>Math.min(...m.positions.filter((_,j)=>j%3===k)));acc.max=[0,1,2].map(k=>Math.max(...m.positions.filter((_,j)=>j%3===k)));}ids.push(accessors.length);accessors.push(acc);chunks.push(raw);offset+=raw.length;}nodes.push({mesh:meshes.length});meshes.push({name,primitives:[{attributes:{POSITION:ids[0],NORMAL:ids[1]},indices:ids[2],mode:4}]});}
 const doc={asset:{version:'2.0',generator:'StudyVerse original rigid component library'},buffers:[{byteLength:offset}],bufferViews:views,accessors,meshes,nodes,scenes:[{nodes:nodes.map((_,i)=>i)}],scene:0};const json=JSON.stringify(doc),len=(json.length+3)&~3,total=28+len+offset,out=new Uint8Array(total),dv=new DataView(out.buffer);dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,len,true);dv.setUint32(16,0x4e4f534a,true);out.fill(32,20,20+len);for(let i=0;i<json.length;i++)out[20+i]=json.charCodeAt(i);dv.setUint32(20+len,offset,true);dv.setUint32(24+len,0x004e4942,true);let at=28+len;for(const chunk of chunks){out.set(chunk,at);at+=chunk.length;}return out;
}

export function encodeSurface(kind){
 const size=256,count=65,offset=16+4*size*size,out=new Uint8Array(offset+count*4),d=new DataView(out.buffer);d.setUint32(0,0x32505653,true);d.setUint32(4,size,true);d.setUint32(8,count,true);d.setUint32(12,out.length,true);
 for(let layer=0;layer<4;layer++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){const u=x/size*Math.PI*2,v=y/size*Math.PI*2,seed=(Math.imul(x+1,73856093)^Math.imul(y+1,19349663)^Math.imul(layer+1+kind*4,83492791))>>>0,noise=((seed^(seed>>>13))&255)/255-.5;let grain=0;if(layer===0)grain=kind===2?25*Math.sin(u*24)*Math.sin(v*24)+12*noise:12*Math.sin(u*17+v*9)+20*noise;else if(layer===1)grain=kind===1?42*Math.cos(u*14)+8*Math.sin(v*30):12*Math.sin(u*3+v*2)+8*noise;else if(layer===2)grain=24*Math.sin(u*21)*Math.cos(v*12)+26*noise;else grain=31*Math.sin(u*5+Math.sin(v*3))*Math.cos(v*7)+18*Math.cos(u*13-v*11)+35*noise;out[16+layer*size*size+y*size+x]=Math.round(Math.max(0,Math.min(255,128+grain)));}
 for(let i=0;i<count;i++){const t=i/(count-1);d.setFloat32(offset+i*4,t*t*(3-2*t),true);}return out;
}
if(process.argv[1]&&new URL('file://'+process.argv[1]).href===import.meta.url)for(const [name,lib] of Object.entries(buildLibraries()).filter(([name])=>name==='maze-3d')){const dir=new URL('../standard-study-games/'+name+'-playcanvas/assets/',import.meta.url);await mkdir(dir,{recursive:true});await writeFile(new URL('study-model.glb',dir),encodeGlb(lib));await writeFile(new URL('study-surface.bin',dir),encodeSurface(2));}
