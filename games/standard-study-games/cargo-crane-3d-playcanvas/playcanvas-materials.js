import {StandardMaterial,Texture} from 'playcanvas';

// Expand the offline grayscale layers once per material, on demand.
export function createMaterials(device,assets,lighting){
  const maps=new Map(),materials=new Map();
  function map(layer,surface,grain){
    const key=[layer,surface,grain].join('/');
    if(maps.has(key))return maps.get(key);
    const n=assets.size,texture=new Texture(device,{width:n,height:n,mipmaps:true});
    const data=texture.lock();
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
      const u=(x+.5)/n-.5,v=(y+.5)/n-.5;
      let value=grain?222+assets.pixels[layer*n*n+i]*.13:255;
      if(surface===4&&Math.min(x,y,n-x-1,n-y-1)<3)value*=.6;
      if(surface===3&&(x<1||y<1))value*=.86;
      data[4*i]=data[4*i+1]=data[4*i+2]=value;
      data[4*i+3]=surface===-1?255*Math.max(0,1-4*(u*u+v*v)):255;
    }
    texture.unlock();maps.set(key,texture);
    return texture;
  }
  function get(layer,surface,grain,opacity,baked=false){
    const key=layer+'/'+surface+'/'+grain+'/'+opacity+'/'+baked;
    if(materials.has(key))return materials.get(key);
    const mat=new StandardMaterial();
    mat.diffuse.set(1,1,1);mat.diffuseVertexColor=true;
    // The palette stores display RGB bytes. Decode once before lighting.
    mat.vertexColorGamma=true;
    mat.specular.set(0,0,0);mat.cull=0;
    mat.useLighting=surface===0;
    if(surface===-1){
      mat.opacityMap=map(0,-1,false);mat.opacityMapChannel='a';
    }else if(surface!==1&&(grain||surface===4)){
      mat.diffuseMap=map(layer,surface,grain);
    }
    if(opacity<1){
      mat.opacity=opacity;mat.blendType=2;mat.depthWrite=false;
    }
    if(baked)lighting.configure(mat);
    else mat.update();
    materials.set(key,mat);
    return mat;
  }
  function dispose(){
    for(const mat of materials.values())mat.destroy();
    for(const texture of maps.values())texture.destroy();
    materials.clear();maps.clear();
  }
  return {get,dispose};
}
