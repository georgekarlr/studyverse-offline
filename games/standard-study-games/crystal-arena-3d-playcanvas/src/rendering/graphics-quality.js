import {createReport} from './graphics-report.js';
// Render-only configuration. Simulation does not import this module.
const PRESETS=Object.freeze({
 Low:Object.freeze({pixels:700000,shadow:0,lod:48}),
 Medium:Object.freeze({pixels:1200000,shadow:512,lod:30}),
 High:Object.freeze({pixels:2000000,shadow:1024,lod:16}),
 Ultra:Object.freeze({pixels:3200000,shadow:1536,lod:8})
});
export const QUALITY_NAMES=Object.freeze(['Auto',...Object.keys(PRESETS)]);
export function createGraphicsQuality(){
 let mode='Auto';
 function preset(){
  const name=mode==='Auto'?'High':mode;
  return {...PRESETS[name],name};
 }
 let selected=preset();
 function set(value){
  if(QUALITY_NAMES.includes(value)&&mode!==value){mode=value;selected=preset();}
 }
 return {set,config:()=>selected,...createReport(()=>mode,()=>selected)};
}
