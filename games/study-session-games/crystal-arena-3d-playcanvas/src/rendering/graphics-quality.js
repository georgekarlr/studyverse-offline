import {createReport} from './graphics-report.js';
// Fixed render-only configuration. Performance samples never change rendering settings.
export const FIXED_GRAPHICS=Object.freeze({name:'Medium',pixels:1200000,shadow:512,lod:30});
export function createGraphicsQuality(){
 const config=()=>FIXED_GRAPHICS;
 return {config,...createReport(()=>FIXED_GRAPHICS.name,config)};
}
