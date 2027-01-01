// Ordinary golems share the lit material until they actually flash. Changing
// the array alone does not notify PlayCanvas that an override needs uploading.
export function createActorTint(mesh,individual){
  const color=new Float32Array([1,1,1]);
  if(individual)mesh.setParameter('material_diffuse',color);
  return function tint(r=1,g=1,b=1){
    r=Math.fround(r);g=Math.fround(g);b=Math.fround(b);
    if(color[0]===r&&color[1]===g&&color[2]===b)return;
    color[0]=r;color[1]=g;color[2]=b;
    if(!individual&&r===1&&g===1&&b===1)mesh.deleteParameter('material_diffuse');
    else mesh.setParameter('material_diffuse',color);
  };
}
