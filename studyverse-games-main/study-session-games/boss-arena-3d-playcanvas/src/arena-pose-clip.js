// Immutable render-only scalar tracks. Keep the authored interpolation curve,
// without frame quantization or any dependency on simulation/host timers.
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
export function createPoseClip(keys,frames,{loop=false}={}){
 const channels=Object.freeze([...keys]);
 if(!channels.length||new Set(channels).size!==channels.length||frames.length<2||frames[0].at!==0||frames.at(-1).at!==1)throw Error('Invalid pose clip.');
 const times=Object.freeze(frames.map((f,i)=>{
   if(!Number.isFinite(f.at)||f.at<0||f.at>1||(i&&f.at<=frames[i-1].at))throw Error('Invalid pose key time.');
   return f.at;
 }));
 const values=Object.freeze(frames.map(f=>Object.freeze(channels.map(k=>{
   const value=f.value[k];if(!Number.isFinite(value))throw Error('Invalid pose key value.');return value;
 }))));
 function sample(progress,out={}){
   const n=Number.isFinite(progress)?progress:0,p=loop?((n%1)+1)%1:clamp(n);
   let i=0;while(i<times.length-2&&p>times[i+1])i++;
   const q=clamp((p-times[i])/(times[i+1]-times[i])),u=q*q*(3-2*q),a=values[i],b=values[i+1];
   for(let k=0;k<channels.length;k++)out[channels[k]]=a[k]+(b[k]-a[k])*u;
   return out;
 }
 return Object.freeze({channels,times,values,loop,sample});
}

// Packed authored tracks; exact original smoothstep interpolation, no per-frame track allocation.
export function createPackedPoseClip(keys,times,values,{loop=false}={}){
 const channels=keys.length;if(channels<1||times.length<2||values.length!==times.length*channels||times[0]!==0||times.at(-1)!==1||!times.every((v,i)=>Number.isFinite(v)&&(!i||v>times[i-1]))||!values.every(Number.isFinite))throw Error('Invalid packed pose clip.');
 return {sample(progress,out={}){const n=Number.isFinite(progress)?progress:0,p=loop?((n%1)+1)%1:clamp(n);let i=0;while(i<times.length-2&&p>times[i+1])i++;const q=clamp((p-times[i])/(times[i+1]-times[i])),u=q*q*(3-2*q);for(let k=0;k<channels;k++){const a=values[i*channels+k],b=values[(i+1)*channels+k];out[keys[k]]=a+(b-a)*u;}return out;}};
}
