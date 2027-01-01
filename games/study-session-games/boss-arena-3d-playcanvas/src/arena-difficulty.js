// Tuning for fictional arena avatars. Study grading and progression are separate.
const preset=(scale,cap,interval,pace,rest,chain,windup,recovery,orbSpeed)=>Object.freeze({scale,cap,interval,pace,rest,chain,windup,recovery,orbSpeed});
export const DEFAULT_ARENA_DIFFICULTY='Hard';
export const DIFFICULTIES=Object.freeze({
 Relaxed:preset(0,1,1.4,1.8,1.0,1,.95,.85,3.2),
 Normal:preset(1,2,1,3.8,.60,2,.72,.58,6),
 Hard:preset(1.4,3,.8,4.6,.48,3,.65,.48,7.2),
 Legendary:preset(1.65,4,.65,5.2,.38,4,.58,.42,8.4)
});
export const DIFFICULTY_DESCRIPTIONS=Object.freeze({Relaxed:'No vitality loss. Study Assist is available.',Normal:'Standard arena pacing and familiar activity.',Hard:'Higher challenge and more active familiars. Default for new sessions.',Legendary:'Highest challenge and familiar activity.'});
const pacingCache=new Map();
export function guardianPacing(difficulty=DEFAULT_ARENA_DIFFICULTY,phase=1){
 const p=DIFFICULTIES[difficulty]||DIFFICULTIES[DEFAULT_ARENA_DIFFICULTY];
 const stage=Number.isFinite(phase)?Math.max(0,Math.min(2,Math.floor(phase)-1)):0;
 const boost=difficulty==='Relaxed'?0:stage;
 const key=(Object.hasOwn(DIFFICULTIES,difficulty)?difficulty:DEFAULT_ARENA_DIFFICULTY)+':'+boost;if(!pacingCache.has(key))pacingCache.set(key,Object.freeze({...p,pace:p.pace+boost*.3,orbSpeed:p.orbSpeed+boost*.3,rest:Math.max(.30,p.rest-boost*.04)}));return pacingCache.get(key);
}
