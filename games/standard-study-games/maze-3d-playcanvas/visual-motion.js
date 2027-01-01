// Presentation clock: use supplied frame delta, never advance gameplay.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const blend=(a,b,t)=>a+(b-a)*clamp(t,0,1);
export function reducedMotion(){try{return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);}catch{return false;}}
export function ease(t){t=clamp(t,0,1);return t*t*(3-2*t);}
