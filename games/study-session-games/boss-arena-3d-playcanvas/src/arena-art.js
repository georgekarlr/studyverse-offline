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

const familiarModels=['crystal','astral','stone','solar'];
export const familiarAsset=f=>familiarModels[f.type];
export const PALETTE=Object.freeze({stone:[.28,.32,.36],slate:[.13,.18,.23],gold:[.72,.49,.22],silver:[.65,.71,.76],blue:[.085,.23,.43],cloth:[.07,.10,.24],cyan:[.15,.75,1],purple:[.60,.18,.92],dark:[.045,.065,.11],green:[.09,.28,.23],marble:[.35,.39,.48],ice:[.54,.86,1],violet:[.78,.48,.98],ivory:[1,.88,.58],deepGold:[.34,.23,.10],indigo:[.085,.15,.36]});
