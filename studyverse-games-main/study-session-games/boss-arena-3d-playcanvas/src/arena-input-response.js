// Render-independent joystick transfer curve. Reuse a caller-owned output if supplied.
export function joystickResponse(dx,dz,width,height,sensitivity=100,out={}){
 const radius=Math.max(1,Math.min(width,height)*.34),gain=Math.max(.7,Math.min(1.4,sensitivity/100));
 let x=dx/radius*gain,z=dz/radius*gain;const len=Math.hypot(x,z);
 if(len>1){x/=len;z/=len;}
 const magnitude=Math.min(1,len),response=magnitude<=.09?0:(magnitude-.09)/.91;
 out.x=magnitude?x/magnitude*response:0;out.z=magnitude?z/magnitude*response:0;
 out.thumbX=x*radius;out.thumbZ=z*radius;return out;
}
