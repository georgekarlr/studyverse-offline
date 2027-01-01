import {createPackedPoseClip} from './arena-pose-clip.js';
import {ANIMATION_DATA} from './arena-animation-data.js';
const keys=ANIMATION_DATA.comboKeys,zero=Object.freeze(Object.fromEntries(keys.map(k=>[k,0])));
export const PLAYER_COMBO=Object.freeze(ANIMATION_DATA.combo.map(s=>Object.freeze({...s.rule})));
// Retain the legacy clip library for offline asset reproducibility; gameplay uses only the first clip.
export const PLAYER_ATTACK=PLAYER_COMBO[0];
const clips=ANIMATION_DATA.combo.map(s=>createPackedPoseClip(keys,s.times,s.values));
export function playerCastPose(index,progress,{reducedMotion=false}={},out={}){
 const clip=clips[index],result=clip?clip.sample(progress,out):Object.assign(out,zero);
 if(reducedMotion){result.lift=0;result.roll*=.5;}return result;
}
