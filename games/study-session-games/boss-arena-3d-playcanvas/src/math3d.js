// Frame-local scratch buffers: every result stays valid until endMatrixFrame.
const pool=[];let cursor=0,active=false,growth=0;
// Reserve the ordinary six-actor/effect scratch working set before gameplay.
export function warmMatrixPool(count=2048){while(pool.length<Math.min(2048,count))pool.push(new Float32Array(16));}
export function matrixFrameGrowth(){return growth;}
export function beginMatrixFrame(){cursor=0;growth=0;active=true;}
export function endMatrixFrame(){active=false;cursor=0;}
function matrix(){if(!active)return new Float32Array(16);if(!pool[cursor]){pool[cursor]=new Float32Array(16);growth++;}return pool[cursor];}
function take(){const out=matrix();if(active)cursor++;return out;}
// Fast path for offline fixed local matrices containing scale and translation only.
export function multiplyFixed(a,b,diagonal){
 if(!diagonal)return multiply(a,b);
 const o=take(),x=b[0],y=b[5],z=b[10],tx=b[12],ty=b[13],tz=b[14];
 o[0]=a[0]*x;o[1]=a[1]*x;o[2]=a[2]*x;o[3]=0;o[4]=a[4]*y;o[5]=a[5]*y;o[6]=a[6]*y;o[7]=0;o[8]=a[8]*z;o[9]=a[9]*z;o[10]=a[10]*z;o[11]=0;
 o[12]=a[0]*tx+a[4]*ty+a[8]*tz+a[12];o[13]=a[1]*tx+a[5]*ty+a[9]*tz+a[13];o[14]=a[2]*tx+a[6]*ty+a[10]*tz+a[14];o[15]=1;return o;
}
export function multiply(a,b){
  const out=take();
  if(a[3]===0&&a[7]===0&&a[11]===0&&a[15]===1&&b[3]===0&&b[7]===0&&b[11]===0&&b[15]===1){
    for(let k=0;k<12;k+=4){const x=b[k],y=b[k+1],z=b[k+2];out[k]=a[0]*x+a[4]*y+a[8]*z;out[k+1]=a[1]*x+a[5]*y+a[9]*z;out[k+2]=a[2]*x+a[6]*y+a[10]*z;out[k+3]=0;}const x=b[12],y=b[13],z=b[14];out[12]=a[0]*x+a[4]*y+a[8]*z+a[12];out[13]=a[1]*x+a[5]*y+a[9]*z+a[13];out[14]=a[2]*x+a[6]*y+a[10]*z+a[14];out[15]=1;return out;
  }
  for(let c=0;c<4;c++)for(let r=0;r<4;r++){let sum=0;for(let k=0;k<4;k++)sum+=a[k*4+r]*b[c*4+k];out[c*4+r]=sum;}
  return out;
}
export function transform(x,y,z,sx=1,sy=1,sz=1,ry=0,rx=0,rz=0){
  if(!ry&&!rx&&!rz){const out=take();out.fill(0);out[0]=sx;out[5]=sy;out[10]=sz;out[12]=x;out[13]=y;out[14]=z;out[15]=1;return out;}
  const cy=ry?Math.cos(ry):1,s=ry?Math.sin(ry):0,cx=rx?Math.cos(rx):1,t=rx?Math.sin(rx):0,cz=rz?Math.cos(rz):1,u=rz?Math.sin(rz):0;
  // T * Ry * Rx * Rz * S, expanded to avoid four matrices and three products.
  const out=take();
  out[0]=(cy*cz+s*t*u)*sx;out[1]=cx*u*sx;out[2]=(-s*cz+cy*t*u)*sx;out[3]=0;
  out[4]=(-cy*u+s*t*cz)*sy;out[5]=cx*cz*sy;out[6]=(s*u+cy*t*cz)*sy;out[7]=0;
  out[8]=s*cx*sz;out[9]=-t*sz;out[10]=cy*cx*sz;out[11]=0;out[12]=x;out[13]=y;out[14]=z;out[15]=1;return out;
}
