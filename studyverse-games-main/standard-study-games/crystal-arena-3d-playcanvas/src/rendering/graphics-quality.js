import {createReport} from './graphics-report.js';
// Render-only configuration. Simulation does not import this module.
const PRESETS=Object.freeze({
 Low:Object.freeze({scale:.55,pixels:700000,shadow:0,shadowEvery:1,lod:48,staticLow:true}),
 Medium:Object.freeze({scale:.75,pixels:1200000,shadow:512,shadowEvery:2,lod:30,staticLow:true}),
 High:Object.freeze({scale:1,pixels:2000000,shadow:1024,shadowEvery:1,lod:16,staticLow:false}),
 Ultra:Object.freeze({scale:1,pixels:3200000,shadow:1536,shadowEvery:1,lod:8,staticLow:false})
});
export const QUALITY_NAMES=Object.freeze(['Auto',...Object.keys(PRESETS)]);
export function createGraphicsQuality(){
 let mode='Auto';
 function preset(){
  const name=mode==='Auto'?'High':mode;
  return {...PRESETS[name],name,scale:mode==='Auto'?.9:PRESETS[name].scale};
 }
 let selected=preset();
 function set(value){
  if(QUALITY_NAMES.includes(value)&&mode!==value){mode=value;selected=preset();}
 }
 return {set,config:()=>selected,...createReport(()=>mode,()=>selected)};
}
