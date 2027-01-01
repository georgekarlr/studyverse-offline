// Preserve the movement weight while the guardian winds up or releases.
export function guardianStride(action){
 const p=Math.min(1,Math.max(0,action?.progress||0)),s=p*p*(3-2*p);
 switch(action?.kind){
  case 'smash_warning':case 'orb_warning':case 'dash_warning':case 'blink_warning':return 1-s;
  case 'smash_effect':case 'orb_release':return s;
  case 'dash_travel':case 'blink_travel':return 0;
  default:return 1;
 }
}
// Medium geometry budget. The platform may lower the render scale.
export const FIXED_GRAPHICS=Object.freeze({detail:1,particles:8,pixels:1200000});
export function getVisualBudget(){return FIXED_GRAPHICS;}
