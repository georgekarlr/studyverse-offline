// Observe warning edges even between presentations without copying the arena.
export function createSceneCues(audio){
 let initialized=false,wave=false,orb=false;
 function frame(state){
  const live=state.phase()!=='complete';
  const nextWave=live&&state.hazardStatus().phase==='warning';
  const nextOrb=live&&state.towerStatus().phase==='warning';
  if(initialized&&nextWave&&!wave)audio.play('wave');
  if(initialized&&nextOrb&&!orb)audio.play('orb');
  initialized=true;wave=nextWave;orb=nextOrb;
 }
 return {frame,event(e){if(e.kind==='wave'||e.kind==='orb')audio.play('impact');}};
}
