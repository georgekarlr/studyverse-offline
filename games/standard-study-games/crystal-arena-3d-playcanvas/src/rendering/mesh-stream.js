import {createSkin} from '../native-skin.js';
import {samplePalette} from './animation-playback.js';
import {Mesh} from 'playcanvas';
import {PART_FLOATS,VERTEX_FLOATS} from './composite-format.js';

// The authoring format stores one rigid part index per vertex. Keep one
// PlayCanvas mesh per actor, independent of the number of animated parts.
function buffers(count){
  return {positions:new Float32Array(3*count),normals:new Float32Array(3*count),
    colors:new Uint8Array(4*count)};
}
function upload(mesh,streams){
  mesh.setPositions(streams.positions);
  mesh.setNormals(streams.normals);
  mesh.setColors32(streams.colors);
  mesh.update();
}
function paint(value){return Math.round(Math.min(1,Math.max(0,value))*255);}
function write(asset,pose,command,out,offset,world){
  const v=asset.vertices,p=pose;
  const {positions,normals,colors}=out;
  const {x,y,z,sx,sy,sz,angle,color,glow}=command;
  const c=Math.cos(angle),s=Math.sin(angle);
  let last=-1,r,g,b;
  for(let i=0,j=offset;i<v.length;i+=VERTEX_FLOATS,j++){
    const a=v[i+9]*PART_FLOATS;
    if(a!==last){
      last=a;
      const gain=1+.55*(p[a+27]+glow);
      r=paint(p[a+24]*color[0]*gain);
      g=paint(p[a+25]*color[1]*gain);
      b=paint(p[a+26]*color[2]*gain);
    }
    const u=v[i],w=v[i+1],t=v[i+2];
    const px=p[a]*u+p[a+1]*w+p[a+2]*t+p[a+3];
    const py=p[a+4]*u+p[a+5]*w+p[a+6]*t+p[a+7];
    const pz=p[a+8]*u+p[a+9]*w+p[a+10]*t+p[a+11];
    const l=v[i+3],m=v[i+4],n=v[i+5];
    const nx=p[a+12]*l+p[a+13]*m+p[a+14]*n;
    const ny=p[a+16]*l+p[a+17]*m+p[a+18]*n;
    const nz=p[a+20]*l+p[a+21]*m+p[a+22]*n;
    const h=j*3,k=j*4;
    positions[h]=world?x+c*px*sx+s*pz*sz:px;
    positions[h+1]=world?y+py*sy:py;
    positions[h+2]=world?z-s*px*sx+c*pz*sz:pz;
    normals[h]=world?c*nx/sx+s*nz/sz:nx;
    normals[h+1]=world?ny/sy:ny;
    normals[h+2]=world?c*nz/sz-s*nx/sx:nz;
    colors[k]=r;colors[k+1]=g;colors[k+2]=b;colors[k+3]=255;
  }
}

// Bake stationary details together once. Keep the slab separate so the
// repeating matte material doesn't affect seals or the gold perimeter.
export function bakeScenery(device,meshes,items,floor){
  let count=0,length=0;
  for(const item of items){
    const asset=meshes[item.mesh];
    count+=asset.vertices.length/VERTEX_FLOATS;length+=asset.indices.length;
  }
  const out=buffers(count),indices=new Uint32Array(length);
  let offset=0,index=0;
  for(const item of items){
    const asset=meshes[item.mesh];
    write(asset,asset.palette,item,out,offset,true);
    for(const i of asset.indices)indices[index++]=offset+i;
    offset+=asset.vertices.length/VERTEX_FLOATS;
  }
  const mesh=new Mesh(device);
  if(floor){
    const uv=new Float32Array(count*2);
    for(let i=0;i<count;i++){
      uv[i*2]=out.positions[i*3]*.49;
      uv[i*2+1]=out.positions[i*3+2]*.49;
    }
    mesh.setUvs(0,uv);
  }
  mesh.setIndices(indices);upload(mesh,out);
  return mesh;
}

export function createActorMesh(device,asset,actor,template){
  if(actor){
    const skin=createSkin(device,asset,false,template);
    const pose=new Float32Array(asset.slots*PART_FLOATS);
    return {mesh:skin.mesh,bind:skin.bind,template:skin.template,update(item){
      samplePalette(asset,item,pose,0);
      skin.update(pose,item.color,item.glow);
    }};
  }
  const mesh=new Mesh(device);
  const out=buffers(asset.vertices.length/VERTEX_FLOATS);
  const previous=asset.animated?new Float32Array(asset.slots*PART_FLOATS):null;
  const poseBuffer=previous?new Float32Array(previous.length):null;
  let ready=false,tint=null,glow=0;
  mesh.setIndices(asset.indices);
  function update(item){
    if(poseBuffer&&!item.pose)samplePalette(asset,item,poseBuffer,0);
    const pose=item.pose||poseBuffer||asset.palette;
    if(ready&&tint===item.color&&glow===item.glow){
      if(!previous)return;
      let i=0;
      while(i<previous.length&&previous[i]===pose[i])i++;
      if(i===previous.length)return;
    }
    write(asset,pose,item,out,0,false);
    upload(mesh,out);
    previous?.set(pose);
    tint=item.color;glow=item.glow;ready=true;
  }
  return {mesh,update};
}
