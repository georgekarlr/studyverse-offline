import {BoundingSphere,Entity,Frustum,Mat4,Mesh,MeshInstance,SEMANTIC_BLENDINDICES,
  SEMANTIC_BLENDWEIGHT,Vec3} from 'playcanvas';
import {createInstances} from '../native-instances.js';

// Sample one cycle with the actual AnimComponent. The compact GLB has rigid
// pieces, each vertex follows one joint. Keep its exact colors and normals.
const poses=16,maxSpareRigs=24;
function sampleWalk(app,actor,capacity,batches){
  const source=actor.render.meshInstances[0],skin=source.skinInstance;
  const mesh=source.mesh,n=mesh.vertexBuffer.numVertices;
  const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
  const colors=new Uint8Array(n*4),joints=new Uint8Array(n*4),weights=new Uint8Array(n*4);
  const indices=new Uint16Array(mesh.primitive[0].count);
  mesh.getVertexStream(SEMANTIC_BLENDINDICES,joints);
  mesh.getVertexStream(SEMANTIC_BLENDWEIGHT,weights);
  // A future model with blended joints keeps its ordinary native skin.
  for(let i=0;i<n;i++)if(weights[4*i]!==255)return;
  mesh.getPositions(positions);mesh.getNormals(normals);
  mesh.getColors(colors);mesh.getIndices(indices);
  const points=new Float32Array(n*3),directions=new Float32Array(n*3),v=new Vec3();
  for(let pose=0;pose<poses;pose++){
    actor.animation.gait(pose/poses);
    skin.updateMatrixPalette(source.node,-2-pose);
    for(let i=0;i<n;i++){
      const m=skin.matrices[joints[i*4]],k=3*i;
      m.transformPoint(v.set(positions[k],positions[k+1],positions[k+2]),v);
      points[k]=v.x;points[k+1]=v.y;points[k+2]=v.z;
      m.transformVector(v.set(normals[k],normals[k+1],normals[k+2]),v);
      directions[k]=v.x;directions[k+1]=v.y;directions[k+2]=v.z;
    }
    const body=new Mesh(app.graphicsDevice);
    body.setPositions(points);body.setNormals(directions);
    body.setColors32(colors);body.setIndices(indices);body.update();
    const node=new Entity('Distant golems',app);
    const instance=new MeshInstance(body,source.material,node);
    node.addComponent('render',{meshInstances:[instance],castShadows:true,receiveShadows:true});
    app.root.addChild(node);
    const copies=createInstances(app.graphicsDevice,instance,capacity);
    // Allocate each matrix buffer now, including phases absent from the opening view.
    copies.addY(0,0,0,1,1,1,0);copies.flush();copies.flush();
    batches.push({node,copies});
  }
}

export function createCrowd(app,actors,count){
  const batches=[],frustum=new Frustum(),projection=new Mat4(),matrix=new Mat4();
  const bounds=new BoundingSphere(new Vec3(),2);
  function dispose(){
    for(const {node,copies} of batches){copies.dispose();node.destroy();}
    batches.length=0;
  }
  try{
    actors.begin(true);
    const actor=actors.acquire('golem',true);
    sampleWalk(app,actor,Math.max(maxSpareRigs,count),batches);
    actor.id=null;
    // A dash or a wave can bring the whole ring close at once. Touch each
    // slot in order so any parked rigs from an earlier question are reused.
    const reserve=Math.min(maxSpareRigs,count);
    for(let i=1;i<reserve;i++){
      const spare=actors.acquire('golem',true);
      spare.animation.gait(0);
      spare.id=null;
    }
  }catch(error){dispose();throw error;}

  // Leave close, targeted and reacting actors on their individual rigs.
  // All gameplay, movement, shadows and answer labels retain their own state.
  function submit(commands,view,camera,size,warm){
    if(!batches.length)return;
    projection.setPerspective(camera.fov,size.width/size.height,camera.nearClip,camera.farClip);
    frustum.setFromMat4(matrix.mul2(projection,camera.viewMatrix));
    const eye=camera.entity.getPosition(),player=view.player;
    // Medium phones still use the detailed GLB up close. Only group actors
    // already small enough for the compact mesh in presentCharacter.
    const threshold=size.lowPower?88:48;
    let keep=0,warmRig=warm;
    for(const item of commands){
      const g=item.golem;
      if(g&&warmRig)warmRig=false;
      else if(g&&!g.aimed&&!g.flash&&view.crystals.length>=8){
        const dx=item.x-player.x,dz=item.z-player.z;
        const distance=Math.hypot(eye.x-item.x,eye.y-item.y,eye.z-item.z);
        if(dx*dx+dz*dz>5.5*5.5&&size.height*1.5*item.sy<distance*threshold){
          bounds.center.set(item.x,item.y+.9*item.sy,item.z);
          bounds.radius=2*item.sy;
          if(frustum.containsSphere(bounds)){
            const phase=g.reduced?0:Math.round(g.gait*poses/(2*Math.PI))%poses;
            batches[phase].copies.addY(item.x,item.y,item.z,item.sx,item.sy,item.sz,item.angle);
          }
          continue;
        }
      }
      commands[keep++]=item;
    }
    commands.length=keep;
    if(warm)batches[0].copies.addY(0,0,0,1,1,1,0);
    for(const batch of batches)batch.copies.flush();
  }
  return {submit,dispose};
}
