export function transform(x,y,z,sx=1,sy=1,sz=1,ry=0,rx=0,rz=0){
  const cy=Math.cos(ry),s=Math.sin(ry),cx=Math.cos(rx),t=Math.sin(rx),cz=Math.cos(rz),u=Math.sin(rz);
  // T * Ry * Rx * Rz * S, expanded to avoid four matrices and three products.
  return new Float32Array([
    (cy*cz+s*t*u)*sx,cx*u*sx,(-s*cz+cy*t*u)*sx,0,
    (-cy*u+s*t*cz)*sy,cx*cz*sy,(s*u+cy*t*cz)*sy,0,
    s*cx*sz,-t*sz,cy*cx*sz,0,x,y,z,1
  ]);
}
