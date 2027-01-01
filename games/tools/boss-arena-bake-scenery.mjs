import {decodeScenery,COMPOSITE_FLOATS,COMPOSITE_STRIDE} from './boss-arena-scenery-format.mjs';
import {sceneryName} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-mesh-library.js';

// Keep visibility groups separate so the camera can hide foreground props.
// Apply transforms and palette colors here, once, including the inverse scale
// for normals. PlayCanvas still lights the authored surface in world space.
export function bakeScenery(source){
  const {vertices,indices,chunks}=decodeScenery(Uint8Array.from(source).buffer);
  const data=new Int16Array(vertices.buffer,vertices.byteOffset,vertices.byteLength/2);
  const meshes={};
  for(const {groups,rows} of chunks)for(const group of groups){
    const range=group[1];
    if(!range)continue;
    const seen=new Map(),values=[],colors=[];
    const local=indices.slice(range.offset,range.offset+range.count);
    for(let k=0;k<local.length;k++){
      const id=local[k];
      if(!seen.has(id)){
        seen.set(id,seen.size);
        const v=id*COMPOSITE_STRIDE/2,a=data[v+8]*COMPOSITE_FLOATS;
        const pos=[rows[a+3],rows[a+7],rows[a+11]],normal=[0,0,0];
        for(let j=0;j<3;j++){
          const i=a+j*4,x=data[v+j]*8/32767;
          const n=data[v+3+j]/Math.max(1e-12,rows[i]**2+rows[i+1]**2+rows[i+2]**2);
          for(let axis=0;axis<3;axis++){
            pos[axis]+=rows[i+axis]*x;
            normal[axis]+=rows[i+axis]*n;
          }
        }
        const length=Math.hypot(...normal);
        if(!length)throw Error('Zero scenery normal');
        values.push(...pos,...normal.map(x=>x/length));
        const light=255*(1+.55*rows[a+15]);
        for(let channel=0;channel<3;channel++)colors.push(Math.min(255,Math.max(0,rows[a+12+channel]*light)));
        colors.push(255);
      }
      local[k]=seen.get(id);
    }
    meshes[sceneryName(group.id)]={vertices:new Float32Array(values),indices:local,colors:new Uint8Array(colors)};
  }
  return meshes;
}
