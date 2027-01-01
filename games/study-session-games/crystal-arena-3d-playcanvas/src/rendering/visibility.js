import {BoundingSphere,Frustum,Mat4} from 'playcanvas';

// PlayCanvas updates its render frustum later. Use this frame's lens and
// transform before scheduling poses, including the first frame after resize.
export function createVisibility(){
  const frustum=new Frustum(),projection=new Mat4(),matrix=new Mat4();
  const bounds=new BoundingSphere();
  function update(camera,width,height){
    projection.setPerspective(camera.fov,width/height,camera.nearClip,camera.farClip);
    frustum.setFromMat4(matrix.mul2(projection,camera.viewMatrix));
  }
  function visible(x,y,z,radius){
    bounds.center.set(x,y,z);
    bounds.radius=radius;
    return frustum.containsSphere(bounds)!==0;
  }
  return {update,visible,frustum};
}
