// Required transparent shield presentation; protection remains authoritative in simulation.
const HERO_TINT=Object.freeze([.16,.82,1]),GUARDIAN_TINT=Object.freeze([.69,.37,1]);
export function createShieldPlan(visibleSphere){const hero={},guardian={},shells=[],out={shells};return {select({player,boss,guardianAegis,barrier,blockedFlash,showGuardian,t,reducedMotion,eye}){
 shells.length=0;
 function add(s,actor,r,h,tint,flash){
  // Cover the entire dome including its base and the mesh tolerance.
  if(visibleSphere&&!visibleSphere(actor.x,.035+h*.5,actor.z,Math.hypot(r,h*.5)*1.005))return;
  const distance=Math.hypot(eye[0]-actor.x,eye[1]-h*.5,eye[2]-actor.z);Object.assign(s,{actor,r,h,tint,flash:Math.max(0,Math.min(1,Number(flash)||0)),t,reducedMotion,distance});shells.push(s);}
 if(showGuardian&&guardianAegis?.active)add(guardian,boss,2.35,4.65,GUARDIAN_TINT,guardianAegis.flash);
 if(barrier>0)add(hero,player,1.42,2.55,HERO_TINT,blockedFlash);
 if(shells.length===2&&shells[0].distance<shells[1].distance){const a=shells[0];shells[0]=shells[1];shells[1]=a;}
 return out;}};}
