export function boundPoint(p,r){
  const d=Math.hypot(p.x,p.z);
  return d>r?{x:p.x*r/d,z:p.z*r/d}:{x:p.x,z:p.z};
}
