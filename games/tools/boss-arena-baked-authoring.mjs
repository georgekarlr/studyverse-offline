// Offline-only skeletal matrix and effect curve authoring.
export function buildBakedJoints(kind,motion){
 if(!motion||kind==='effects')return undefined;
 const tracks={},gait=motion.tracks.gait;
 function add(name,count,fn){const bytes=new Uint8Array((count+1)*24),d=new DataView(bytes.buffer);for(let i=0;i<=count;i++){const [x,y,z,ry,rx,rz]=fn(i);const cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx),cz=Math.cos(rz),sz=Math.sin(rz);const row=[cy*cz+sy*sx*sz,cx*sz,-sy*cz+cy*sx*sz,-cy*sz+sy*sx*cz,cx*cz,sy*sz+cy*sx*cz,sy*cx,-sx,cy*cx,x,y,z];row.forEach((v,k)=>d.setInt16((i*12+k)*2,Math.round(v*4096),true));}tracks[name]={count,data:Buffer.from(bytes).toString('base64')};}
 for(const side of [-1,1]){const suffix=side===-1?'L':'R',n=gait.count,at=(i,k)=>gait.values[i*gait.stride+k];
  if(kind==='hero'){add('hip'+suffix,n,i=>[side*.15,.82,0,0,at(i,0)*1.15,0]);add('knee'+suffix,n,i=>[0,-.39,0,0,at(i,1)*1.08,0]);add('foot'+suffix,n,i=>[0,-.34,.06,0,at(i,4),0]);}
  if(kind==='guardian'){add('arm'+suffix,n,i=>[side*1.08,2.82,0,0,at(i,3),side*.20]);add('hip'+suffix,n,i=>[side*.48,1.6,0,0,at(i,0)*.72,0]);add('knee'+suffix,n,i=>[0,-.69,0,0,at(i,1)*.65,0]);}
  if(kind==='crystal'||kind==='stone'){add('arm'+suffix,n,i=>[side*(kind==='stone'?.45:.36),.91,0,0,at(i,3),side*.2]);add('hip'+suffix,n,i=>[side*.14,.46,0,0,at(i,0)*1.15,0]);add('foot'+suffix,n,i=>[0,-.22,0,0,at(i,1)*1.08,0]);}
  if(['hero','astral','solar'].includes(kind)){const wing=motion.tracks.wing;add('wing'+suffix,wing.count,i=>kind==='hero'?[side*.39,1.46,-.26,side*.26,0,-side*(.28+wing.values[i])]:[side*.23,.47,0,0,0,side*(.36+wing.values[i])]);}
 }return {version:1,tracks};
}
export function buildEffectCurves(){const linear=(stride,values)=>({count:1,stride,values});return {phase:linear(3,[1.75,.45,0,1.2,1.10,.8]),warning:linear(3,[.60,.65,0,.95,1,.8]),flare:linear(3,[1.88,.42,0,1.7,1.32,.65]),release:linear(2,[1.75,3.4,1.1,3.7]),life:linear(5,[1.8,0,0,.12,0,1.15,.8,.75,.21,.9]),victory:linear(1,[.45,1.30])};}
