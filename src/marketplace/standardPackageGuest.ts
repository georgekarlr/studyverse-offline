import {buildSandboxCspPolicy} from '../engine/runtime/sandboxPolicy';

export const STANDARD_PACKAGE_TOKEN='__SV_STANDARD_PACKAGE_TOKEN__';
export const STANDARD_PACKAGE_ITEM='__SV_STANDARD_PACKAGE_ITEM__';
const HEAD='<!doctype html>\n<html>\n<head>\n';
const TOKEN='var __token = '+JSON.stringify(STANDARD_PACKAGE_TOKEN)+';';
const ITEM='var __item = '+JSON.stringify(STANDARD_PACKAGE_ITEM)+';';
function once(text:string,slot:string):number{
 const i=text.indexOf(slot);
 if(i<0||text.indexOf(slot,i+slot.length)!==-1)throw new Error('Missing or duplicate Standard Study runtime slot.');
 return i;
}
function json(value:unknown):string{return JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
function csp(options:{allowWasm:boolean;allowWorkerBlob:boolean}){return '<meta http-equiv="Content-Security-Policy" content="'+buildSandboxCspPolicy(options)+'" />\n';}
/** Preserve the generated document exactly, except for the first-head CSP
 * and the two builder-owned runtime slots. Never rebuild the user's source. */
export function sealStandardGuest(html:string,options:{allowWasm:boolean;allowWorkerBlob:boolean}):string{
 if(!html.startsWith(HEAD))throw new Error('Invalid Standard Study document.');
 const result=HEAD+csp(options)+html.slice(HEAD.length);
 validateStandardGuest(result);
 return result;
}
export function validateStandardGuest(guest:string,requiresWasm=false):void{
 const allowed=(requiresWasm?[true]:[false,true]).flatMap(allowWasm=>[false,true].map(allowWorkerBlob=>HEAD+csp({allowWasm,allowWorkerBlob})));
 if(!allowed.some(prefix=>guest.startsWith(prefix))||!guest.endsWith('</script>\n</body>\n</html>'))
  throw new Error('Invalid isolated Standard Study guest document.');
 once(guest,TOKEN);once(guest,ITEM);
}
export function instantiateStandardGuest(guest:string,token:string,publicItem:unknown):string{
 validateStandardGuest(guest);
 const slots=[{slot:TOKEN,replacement:'var __token = '+json(token)+';'},{slot:ITEM,replacement:'var __item = '+json(publicItem)+';'}]
  .map(s=>({...s,index:once(guest,s.slot)})).sort((a,b)=>b.index-a.index);
 let output=guest;
 for(const s of slots)output=output.slice(0,s.index)+s.replacement+output.slice(s.index+s.slot.length);
 return output;
}
