// Rendering-only interpolation and detail budgets. No gameplay mutations.
import {guardianMobilityPose} from './arena-mobility-visuals.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Continuous presentation targets for the articulated guardian rig.
export function guardianPoseTarget(world){
 const action=world.guardianAction||{kind:'idle',progress:0};
 const p=clamp(Number.isFinite(action.progress)?action.progress:0,0,1),s=p*p*(3-2*p),rest=1-s;
 const pose=guardianMobilityPose(world);
 let arm=0,lean=0,stride=1,elbow=1;
 switch(action.kind){
  case 'smash_warning':arm=-2.2*s;lean=-.10*s;stride=1-s;elbow=1-s;break;
  case 'smash_effect':arm=-2.2*rest;lean=.20*rest;stride=s;elbow=s;break;
  case 'orb_warning':arm=-1.2*s;lean=-.12*s;stride=1-s;elbow=1-s;break;
  case 'orb_release':arm=-1.2*rest;lean=.14*rest;stride=s;elbow=s;break;
  case 'dash_warning':case 'blink_warning':arm=-.65*s;lean=-.12*s;stride=1-s;elbow=1-s;break;
  case 'dash_travel':case 'blink_travel':stride=0;elbow=0;break;
 }
 return {arm:arm+pose.arm,lean:lean+pose.lean,knee:pose.knee,lift:pose.lift*2,stride,elbow};
}
// Medium geometry budget. The platform may lower the render scale.
export const FIXED_GRAPHICS=Object.freeze({detail:1,particles:8,scale:.75,pixels:1200000,materialStrength:0,lighting:1});
export function getVisualBudget(){return FIXED_GRAPHICS;}
export function renderSize(width,height,dpr,_quality,resolutionScale=FIXED_GRAPHICS.scale,limits=null){
 const w=Math.max(1,Math.round(width*Math.min(1.6,Math.max(1,dpr||1))*resolutionScale)),h=Math.max(1,Math.round(height*Math.min(1.6,Math.max(1,dpr||1))*resolutionScale));
 const cap=Math.min(1,Math.sqrt(FIXED_GRAPHICS.pixels/(w*h)),(limits?.width||Infinity)/w,(limits?.height||Infinity)/h);
 return {w:Math.max(1,Math.floor(w*cap)),h:Math.max(1,Math.floor(h*cap))};
}
