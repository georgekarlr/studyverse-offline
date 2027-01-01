import {BoundingBox,BoundingSphere,Frustum,Mat4,Vec3} from 'playcanvas';

// Cull before pose sampling, using the camera that will render this frame.
// The camera component's last rendered frustum is stale while the player moves.
export function createVisibility(){
  const frustum=new Frustum(),sphere=new BoundingSphere();
  const view=new Mat4(),clip=new Mat4();
  const bounds=new WeakMap(),min=new Vec3(),max=new Vec3();
  function update(camera){
    view.copy(camera.getWorldTransform()).invert();
    clip.mul2(camera.camera.projectionMatrix,view);
    frustum.setFromMat4(clip);
  }
  function visibleSphere(x,y,z,r){
    sphere.center.set(x,y,z);
    sphere.radius=r;
    return frustum.containsSphere(sphere)!==0;
  }
  function visibleBox(box){
    if(!box)return true;
    // Scenery groups have immutable, authored world-space bounds.
    let aabb=bounds.get(box);
    if(!aabb){
      aabb=new BoundingBox();
      aabb.setMinMax(min.set(...box.min),max.set(...box.max));
      bounds.set(box,aabb);
    }
    return frustum.containsAabb(aabb);
  }
  function visibleActor(m,r){
    return visibleSphere(m[12],m[13],m[14],r*Math.max(Math.hypot(m[0],m[1],m[2]),
      Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10])));
  }
  return {update,visibleActor,visibleBox,visibleSphere};
}
