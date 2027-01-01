import {BLEND_NORMAL,Entity,Mesh,MeshInstance,StandardMaterial} from 'playcanvas';
import {createInstances} from './native-instances.js';

// One feathered disc per contact. Share the mesh, material and instance
// stream across the arena, without a render target or texture fetch.
export function createContacts(app){
  const device=app.graphicsDevice,node=new Entity('Ground contacts',app);
  const mesh=new Mesh(device),material=new StandardMaterial();
  const positions=[0,0,0],colors=[255,255,255,188],indices=[];
  const sides=12;
  for(let i=0;i<sides;i++){
    const angle=i*Math.PI*2/sides;
    const x=Math.cos(angle),z=Math.sin(angle),a=1+2*i,b=1+2*((i+1)%sides);
    positions.push(x*.48,0,z*.48,x,0,z);
    colors.push(255,255,255,144,255,255,255,0);
    indices.push(0,b,a,a,b,b+1,a,b+1,a+1);
  }
  mesh.setPositions(positions);mesh.setColors32(new Uint8Array(colors));
  mesh.setIndices(indices);mesh.update();
  material.useLighting=false;material.useSkybox=false;
  material.emissive.set(.04,.055,.092);
  material.blendType=BLEND_NORMAL;
  material.opacityVertexColor=true;material.opacityVertexColorChannel='a';
  material.depthWrite=false;material.update();
  const instance=new MeshInstance(mesh,material,node);
  node.addComponent('render',{meshInstances:[instance],castShadows:false,receiveShadows:false});
  app.root.addChild(node);
  const batch=createInstances(device,instance);
  function add(x,y,z,width,depth){
    batch.addY(x,y,z,width,1,depth,0);
  }
  function flush(){
    const draw=batch.count>0;
    batch.flush();
    return draw?1:0;
  }
  function dispose(){batch.dispose();node.destroy();material.destroy();}
  return {add,flush,dispose};
}
