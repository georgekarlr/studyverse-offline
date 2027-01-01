import {Texture,FILTER_NEAREST,PIXELFORMAT_SRGBA8,BoundingBox,Mat4,Mesh,Skin,SkinInstance,Vec3,SEMANTIC_BLENDINDICES,SEMANTIC_BLENDWEIGHT,TYPE_UINT8} from 'playcanvas';

// Blended gameplay poses already contain actor-local affine matrices. They
// can include shear, so preserve all twelve values instead of decomposing
// and rebuilding a TRS hierarchy. PlayCanvas owns skinning and its texture.
class BakedSkin extends SkinInstance {
  destroy(){
    this.paint?.destroy();
    this.material?.destroy();
    super.destroy();
  }
  updateMatrixPalette(){
    if(this.pending){
      this.uploadBones(this.skin.device);
      this.pending=false;
    }
  }
}

const white=[1,1,1];
function byte(x){return Math.min(255,Math.max(0,Math.round(x*255)));}

// Both arena formats bind each vertex to exactly one rigid part. Compact
// sparse costume slots and bake their rest scale into positions and normals
// once, so non-uniform armor proportions do not skew the lighting.
export function createSkin(device,geometry,boss=false,template){
  const {vertices,indices}=geometry;
  const stride=boss?7:10,part=boss?20:32,paint=boss?12:24;
  const count=template?0:vertices.length/stride,mesh=template?.mesh??new Mesh(device);
  const ids=new Uint8Array(count*4),weights=new Float32Array(count*4);
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const slots=template?.slots??[],mapping=new Map();
  for(let i=0,k=0;i<count;i++,k+=stride){
    const offset=boss?vertices[k+6]:vertices[k+9]*part;
    if(!mapping.has(offset)){
      mapping.set(offset,slots.length);
      slots.push({offset,scale:[1,1,1],rgb:-1});
    }
    ids[i*4]=mapping.get(offset);weights[i*4]=1;
  }
  const skin=mesh.skin??new Skin(device,slots.map(()=>new Mat4()),slots.map(s=>'part'+s.offset));
  const pose=new BakedSkin(skin);
  mesh.skin=skin;
  // The guardian pulses every tick. One texel per part lets its glow change
  // without making every vertex in the costume dynamic.
  const colors=boss?null:new Uint8Array(count*4);
  if(boss){
    pose.paint=new Texture(device,{width:slots.length,height:1,mipmaps:false,format:PIXELFORMAT_SRGBA8,
      minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST});
    const uv=new Float32Array(count*2);
    for(let i=0;i<count;i++){
      uv[i*2]=(ids[i*4]+.5)/slots.length;uv[i*2+1]=.5;
    }
    mesh.setUvs(0,uv);
  }
  let ready=!!template;
  function update(p,tint=white,glow=0){
    let dirty=!ready;
    const matrices=pose.matrixPalette;
    for(let j=0;j<slots.length;j++){
      const slot=slots[j],a=slot.offset;
      for(let col=0;col<3;col++){
        const start=a+(boss?col*4:col),step=boss?1:4;
        if(!ready)slot.scale[col]=Math.hypot(p[start],p[start+step],p[start+step*2])||1;
        for(let row=0;row<3;row++){
          const index=j*12+row*4+col,value=Math.fround(p[start+row*step]/slot.scale[col]);
          if(matrices[index]!==value){matrices[index]=value;pose.pending=true;}
        }
        const index=j*12+col*4+3,value=p[a+col*4+3];
        if(matrices[index]!==value){matrices[index]=value;pose.pending=true;}
      }
      if(template)continue;
      const k=a+paint,gain=1+.55*(p[k+3]+glow);
      const rgb=(byte(p[k]*gain*tint[0])<<16)|(byte(p[k+1]*gain*tint[1])<<8)|byte(p[k+2]*gain*tint[2]);
      if(rgb!==slot.rgb){slot.rgb=rgb;dirty=true;}
    }
    if(!dirty)return;
    if(boss){
      const pixels=pose.paint.lock();
      for(let i=0;i<slots.length;i++){
        const rgb=slots[i].rgb;
        pixels[i*4]=rgb>>16;pixels[i*4+1]=rgb>>8;pixels[i*4+2]=rgb;pixels[i*4+3]=255;
      }
      pose.paint.unlock();
      if(ready)return;
    }
    for(let i=0,k=0;i<count;i++,k+=stride){
      const {scale,rgb}=slots[ids[i*4]];
      if(!ready)for(let c=0;c<3;c++){
        positions[i*3+c]=vertices[k+c]*scale[c];
        normals[i*3+c]=vertices[k+3+c]/scale[c];
      }
      if(!colors)continue;
      colors[i*4]=rgb>>16;colors[i*4+1]=rgb>>8;colors[i*4+2]=rgb;colors[i*4+3]=255;
    }
    if(!ready){
      mesh.setPositions(positions);mesh.setNormals(normals);mesh.setIndices(indices);
      mesh.setVertexStream(SEMANTIC_BLENDINDICES,ids,4,count,TYPE_UINT8);
      mesh.setVertexStream(SEMANTIC_BLENDWEIGHT,weights,4);
    }
    if(colors)mesh.setColors32(colors);
    mesh.update();ready=true;
  }
  function bind(instance){
    const r=geometry.radius||8;
    if(boss){
      const mat=instance.material.clone();
      mat.diffuseVertexColor=false;mat.diffuseMap=pose.paint;mat.update();
      pose.material=mat;instance.material=mat;
    }
    instance.skinInstance=pose;
    // Cover the whole animation envelope, including casts and raised weapons.
    instance.setCustomAabb(new BoundingBox(new Vec3(),new Vec3(r,r,r)));
  }
  return {mesh,update,bind,template:{mesh,slots},bytes:pose.matrixPalette.byteLength};
}
