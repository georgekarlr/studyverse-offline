export const PLAYER_ATTACK=Object.freeze({name:'Spark',duration:.42,mark:.19,color:'cyan'});

// Gameplay owns the hit time. The hand effect peaks on that same tick.
const mark=PLAYER_ATTACK.mark/PLAYER_ATTACK.duration;
const times=[0,mark*.4,mark,mark+.23,1],values=[0,.4,1,.34,0];
export function castEnergy(progress){
  const p=Math.min(1,Math.max(0,progress));
  let i=0;
  while(i<times.length-2&&p>times[i+1])i++;
  const a=(p-times[i])/(times[i+1]-times[i]);
  return values[i]+(values[i+1]-values[i])*a*a*(3-2*a);
}
