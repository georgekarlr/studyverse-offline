// Local fictional avatar movement; no study-state or grading changes.
export const GUARDIAN_MOBILITY=Object.freeze({
 dash:Object.freeze({cooldown:10,travel:.36,reach:4.2}),
 blink:Object.freeze({cooldown:14,travel:.30,reach:5.2})
});
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function guardianLanding(origin,target,kind){
 const dx=target.x-origin.x,dz=target.z-origin.z,range=Math.hypot(dx,dz);
 const amount=Math.min(GUARDIAN_MOBILITY[kind].reach,Math.max(0,range-2.2));
 const end={x:origin.x+dx/(range||1)*amount,z:origin.z+dz/(range||1)*amount};
 const radius=Math.hypot(end.x,end.z);
 if(radius>8.8){end.x*=8.8/radius;end.z*=8.8/radius;}
 return end;
}
export function guardianTravel(origin,end,kind,progress,out={}){
 const q=clamp(progress,0,1),s=kind==='blink'?1:q*q*(3-2*q);
 out.x=origin.x+(end.x-origin.x)*s;out.z=origin.z+(end.z-origin.z)*s;
 return out;
}

// Only the guardian's displacement is clipped. The hero keeps normal
// input, velocity and collision response against a stationary guardian.
export const ACTOR_SPACING=1.65;
export function limitGuardianMove(from,to,hero,teleport=false){
 const r2=ACTOR_SPACING*ACTOR_SPACING;
 const ex=to.x-hero.x,ez=to.z-hero.z;
 // A teleport can cross the hero, but cannot land on top of them.
 if(teleport&&ex*ex+ez*ez>=r2)return false;
 const dx=to.x-from.x,dz=to.z-from.z,len2=dx*dx+dz*dz;
 const x=from.x-hero.x,z=from.z-hero.z,approach=-(x*dx+z*dz);
 if(approach<=0||len2===0)return false;
 // Solve for first contact on the movement segment, even on a glancing dash.
 const gap=x*x+z*z-r2;
 const discriminant=approach*approach-len2*gap;
 if(discriminant<=0)return false;
 const contact=Math.max(0,(approach-Math.sqrt(discriminant))/len2);
 if(contact>1)return false;
 to.x=from.x+dx*contact;to.z=from.z+dz*contact;
 return true;
}
