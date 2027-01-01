// Bounded effect intensity curves for the shield, echoes and spell trails.
function curve(data,stride){
 if(!data||data.stride!==stride||!Number.isInteger(data.count)||data.count<1||data.count>256||
    !Array.isArray(data.values)||data.values.length!==(data.count+1)*stride||
    !data.values.every(v=>Number.isFinite(v)&&Math.abs(v)<=16))throw Error('Invalid effect track.');
 return {stride,count:data.count,values:Float32Array.from(data.values)};
}
export function decodeMotionLibrary(raw,kind){
 if(kind!=='effects'||raw?.version!==1||raw.kind!==kind)throw Error('Invalid effect library.');
 const tracks={echo:curve(raw.tracks?.echo,6)},curves={};
 for(const [key,stride] of Object.entries({phase:3,warning:3,flare:3,release:2,life:5,victory:1}))
  curves[key]=curve(raw.curves?.[key],stride);
 return {tracks,curves};
}
export function sampleMotionTrack(track,progress,out){
 const p=Math.max(0,Math.min(1,progress||0)),f=p*track.count;
 const i=Math.min(track.count-1,Math.floor(f)),a=f-i,j=i*track.stride;
 for(let k=0;k<track.stride;k++)out[k]=track.values[j+k]+(track.values[j+track.stride+k]-track.values[j+k])*a;
 return out;
}

// Authored curves are independent of the meshes used to draw the spell.
export const effectMotion=decodeMotionLibrary({"version":1,"kind":"effects","tracks":{"echo":{"count":1,"stride":6,"values":[0,0.35,0,0.7,0.75,0,0.65,0.7,1.1,0,0,0]}},"curves":{"phase":{"count":1,"stride":3,"values":[1.75,0.45,0,1.2,1.1,0.8]},"warning":{"count":1,"stride":3,"values":[0.6,0.65,0,0.95,1,0.8]},"flare":{"count":1,"stride":3,"values":[1.88,0.42,0,1.7,1.32,0.65]},"release":{"count":1,"stride":2,"values":[1.75,3.4,1.1,3.7]},"life":{"count":1,"stride":5,"values":[1.8,0,0,0.12,0,1.15,0.8,0.75,0.21,0.9]},"victory":{"count":1,"stride":1,"values":[0.45,1.3]}}},'effects');
