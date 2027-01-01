import {Color,SEMANTIC_COLOR,VertexIterator} from 'playcanvas';

// Only fixed scenery uses these colors. Match the scene's directional and
// ambient lights in linear space, including headroom for bright paint.
export function createSceneryLight(app){
  const sun=app.root.findComponent('light');
  if(!sun)return null;
  const ambient=new Color().linear(app.scene.ambientLight);
  const direct=new Color().linear(sun.color).mulScalar(sun.intensity);
  const up=sun.entity.up.clone();
  const peak=Math.max(1,ambient.r+direct.r,ambient.g+direct.g,ambient.b+direct.b);
  const linear=new Float32Array(256),paint=new Color();
  for(let i=0;i<256;i++)linear[i]=paint.set(i/255,0,0).linear().r;
  function bake(normals,colors){
    for(let i=0,j=0;i<normals.length;i+=3,j+=4){
      const x=normals[i],y=normals[i+1],z=normals[i+2];
      const dot=Math.max(0,(x*up.x+y*up.y+z*up.z)/(Math.sqrt(x*x+y*y+z*z)||1));
      paint.set(linear[colors[j]]*(ambient.r+direct.r*dot)/peak,
        linear[colors[j+1]]*(ambient.g+direct.g*dot)/peak,
        linear[colors[j+2]]*(ambient.b+direct.b*dot)/peak).gamma();
      colors[j]=Math.round(255*paint.r);
      colors[j+1]=Math.round(255*paint.g);
      colors[j+2]=Math.round(255*paint.b);
    }
    return colors;
  }
  function configure(mat){
    mat.useLighting=false;
    mat.useSkybox=false;
    mat.diffuse.set(0,0,0);
    mat.diffuseVertexColor=false;
    mat.emissive.set(1,1,1);
    mat.emissiveIntensity=peak;
    mat.emissiveVertexColor=true;
    mat.vertexColorGamma=true;
    mat.emissiveMap=mat.diffuseMap;
    mat.diffuseMap=null;
    mat.update();
    return mat;
  }
  // Reuse the native vertex buffer, including interleaved GLB attributes.
  // A shadow-map override needs the original surface to receive shadows.
  function prepare(instance,material,canSwitch){
    const mesh=instance.mesh,n=mesh.vertexBuffer.numVertices;
    const normals=new Float32Array(3*n),colors=new Uint8Array(4*n);
    mesh.getNormals(normals);mesh.getColors(colors);
    const lit=instance.material,shaded=bake(normals,canSwitch?colors.slice():colors);
    let baked;
    function sync(){
      const next=!canSwitch||!sun.castShadows;
      if(next===baked)return;
      if(next||baked){
        const writer=new VertexIterator(mesh.vertexBuffer);
        writer.writeData(SEMANTIC_COLOR,next?shaded:colors,n);
        writer.end();
        instance.material=next?material:lit;
      }
      baked=next;
    }
    sync();
    return sync;
  }
  return {bake,configure,prepare};
}
