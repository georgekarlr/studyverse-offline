// Capacity includes the twelve concurrent skill effects, four familiars,
// projectile pairs, casting accents and ambient motes. No growth mid-fight.
export const EFFECT_CAPACITY=Object.freeze({
  plinth:8,crystal:16,ball:32,low_ball:32,facet:40,energyArc:24
});
export const BASE_NAMES=Object.freeze(Object.keys(EFFECT_CAPACITY));
export const sceneryName=id=>'Arena '+id;
