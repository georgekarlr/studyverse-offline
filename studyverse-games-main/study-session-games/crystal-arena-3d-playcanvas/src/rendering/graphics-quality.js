import {createReport} from './graphics-report.js';
// Fixed render-only configuration. Performance samples never change rendering settings.
export const FIXED_GRAPHICS=Object.freeze({name:'Medium',scale:.75,pixels:1200000,shadow:512,shadowEvery:2,lod:30,staticLow:true});
export function createGraphicsQuality(){
 const config=()=>FIXED_GRAPHICS;
 return {config,...createReport(()=>FIXED_GRAPHICS.name,config)};
}
