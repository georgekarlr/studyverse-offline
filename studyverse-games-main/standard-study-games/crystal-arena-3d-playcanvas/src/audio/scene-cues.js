// Observe hazard edges once; presentation does not modify gameplay.
export function createSceneCues(audio){
 let prior=null;
 return {frame(view){const state={wave:view.hazards.wave?.warning===true,orb:!!view.hazards.orbWarning};
 if(prior){if(state.wave&&!prior.wave)audio.play('wave');if(state.orb&&!prior.orb)audio.play('orb');}prior=state;},event(e){if(e.kind==='wave'||e.kind==='orb')audio.play('impact');}};
}
