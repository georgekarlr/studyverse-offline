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
