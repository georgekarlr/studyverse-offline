import {buildActionClips} from './boss-arena-action-clip-authoring.mjs';
import {buildSkeleton} from './boss-arena-skeleton-authoring.mjs';
import {buildBakedJoints,buildEffectCurves} from './boss-arena-baked-authoring.mjs';
// Offline-only factorized clips sampled from the exact existing presentation.
// Shared gait/cast keyframes retain their original timing; dynamic world state
// and independent rig channels must still be blended in the renderer.
import {ANIMATION_DATA} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-animation-data.js';
import {guardianPoseTarget} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-art.js';
import {mobilityPose} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-mobility-visuals.js';
const round=n=>Math.round(n*1e8)/1e8||0;
function sampled(count,stride,fn){const values=[];for(let i=0;i<=count;i++){const v=fn(i/count);for(const n of v)values.push(round(n));}return {count,stride,values};}
const period=(amplitude,offset=0)=>sampled(128,1,p=>[offset+amplitude*Math.sin(p*2*Math.PI)]);
const actions=['idle','dash_warning','dash_travel','blink_warning','blink_travel','orb_warning','orb_release','smash_warning','smash_effect'];
function buildScalarMotionLibrary(kind){
 const tracks={};if(kind==='environment')return undefined;
 if(kind==='effects'){tracks.echo=sampled(1,6,p=>[p*.65,.35+.35*p,p*1.1,(1-p)*.7,(1-p)*.75,0]);return {version:1,kind,tracks};}
 const gait=ANIMATION_DATA.gait;tracks.gait={count:gait.count,stride:gait.stride,values:gait.values};tracks.breath=period(.025);
 if(kind==='hero'){tracks.nod=period(.025);tracks.wing=period(.09);for(const id of ['dash','blink'])tracks[id]=sampled(128,4,p=>{const a=mobilityPose(id,p);return [a.lean,a.arm,a.knee,a.lift]});ANIMATION_DATA.combo.forEach((clip,i)=>{tracks['cast'+i]={count:clip.times.length-1,stride:ANIMATION_DATA.comboKeys.length,times:clip.times,values:clip.values};});}
 else if(kind==='guardian'){tracks.pulse=period(.25,.6);tracks.orbit=sampled(128,2,p=>[Math.cos(p*2*Math.PI),Math.sin(p*2*Math.PI)]);tracks.orbitLift=period(.16);
  function actionTrack(kind,reducedMotion){return sampled(128,6,p=>{const a=guardianPoseTarget({guardianAction:{kind,progress:p},reducedMotion});return [a.arm,a.lean,a.knee,a.lift,a.stride,a.elbow];});}
  for(const id of actions)tracks[id]=actionTrack(id,false);for(const id of ['dash_travel','blink_travel'])tracks[id+'_reduced']=actionTrack(id,true);
 }else{tracks.hover=period(.14);tracks.wing=period(.28);tracks.appear=sampled(128,1,p=>[Math.max(.05,1-p)]);tracks.disperse=sampled(128,1,p=>[Math.max(.01,p)]);}
 return {version:1,kind,tracks};
}

export function buildMotionLibrary(kind){const library=buildScalarMotionLibrary(kind);if(!library)return library;const joints=buildBakedJoints(kind,library);if(joints)library.joints=joints;const skeleton=buildSkeleton(kind);if(skeleton){skeleton.actions=buildActionClips(kind,library,skeleton.bind);library.skeleton=skeleton;}if(kind==='effects')library.curves=buildEffectCurves();return library;}
