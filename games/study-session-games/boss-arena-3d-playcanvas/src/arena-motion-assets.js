// Compact presentation tracks embedded in the existing composed asset metadata.
// All tracks are bounded and validated before playback. No gameplay state here.
const BASE={gait:7,breath:1};
const ACTIONS=['idle','dash_warning','dash_travel','blink_warning','blink_travel','orb_warning','orb_release','smash_warning','smash_effect'];
const FAMILIARS=['crystal','astral','stone','solar'];
const HERO_CAST=['cast0','cast1','cast2','cast3','cast4'];
function schema(kind){
 if(kind==='hero')return {...BASE,nod:1,wing:1,dash:4,blink:4,...Object.fromEntries(HERO_CAST.map(k=>[k,12]))};
 if(kind==='guardian')return {...BASE,pulse:1,orbit:2,orbitLift:1,...Object.fromEntries(ACTIONS.map(k=>[k,6])),dash_travel_reduced:6,blink_travel_reduced:6};
 if(FAMILIARS.includes(kind))return {...BASE,hover:1,wing:1,appear:1,disperse:1};
 if(kind==='effects')return {echo:6};
 return null;
}
export function decodeMotionLibrary(raw,kind){
 const required=schema(kind);
 if(!required||!raw||raw.version!==1||raw.kind!==kind||!raw.tracks||Array.isArray(raw.tracks))throw Error('Invalid character animation data.');
 const keys=Object.keys(required);if(Object.keys(raw.tracks).length!==keys.length)throw Error('Invalid animation track set.');
 const tracks=Object.create(null);let scalarCount=0;
 for(const name of keys){const t=raw.tracks[name],stride=required[name];if(!t||t.stride!==stride||!Number.isInteger(t.count)||t.count<1||t.count>256||!Array.isArray(t.values)||t.values.length!==(t.count+1)*stride||!t.values.every(v=>Number.isFinite(v)&&Math.abs(v)<=16))throw Error('Invalid animation track values.');
  scalarCount+=t.values.length;if(scalarCount>24000)throw Error('Animation track budget exceeded.');
  let times=null;if(t.times!==undefined){if(!HERO_CAST.includes(name)||!Array.isArray(t.times)||t.times.length!==t.count+1||t.times[0]!==0||t.times.at(-1)!==1||!t.times.every((v,i)=>Number.isFinite(v)&&(!i||v>t.times[i-1])))throw Error('Invalid animation key times.');times=Float64Array.from(t.times);}
  if(HERO_CAST.includes(name)&&!times)throw Error('Missing cast key times.');
  tracks[name]=Object.freeze({stride,count:t.count,values:Float32Array.from(t.values),times});
 }
 let curves=null;if(kind==='effects'){const spec={phase:3,warning:3,flare:3,release:2,life:5,victory:1},result=Object.create(null);if(!raw.curves||Object.keys(raw.curves).length!==Object.keys(spec).length)throw Error('Required effect animation data is missing.');for(const [name,stride] of Object.entries(spec)){const t=raw.curves[name];if(t?.count!==1||t.stride!==stride||!Array.isArray(t.values)||t.values.length!==stride*2||!t.values.every(v=>Number.isFinite(v)&&Math.abs(v)<=16))throw Error('Invalid required effect curve.');result[name]=Object.freeze({count:1,stride,values:Float32Array.from(t.values),times:null});}curves=Object.freeze(result);}
 return Object.freeze({kind,tracks:Object.freeze(tracks),curves,byteLength:scalarCount*4+HERO_CAST.reduce((n,k)=>n+(tracks[k]?.times?.byteLength||0),0)+Object.values(curves||{}).reduce((n,t)=>n+t.values.byteLength,0)});
}
// Normalized phase; smoothstep for authored non-uniform cast keys, linear for sampled tracks.
export function sampleMotionTrack(track,progress,out,loop=false){
 const p=Number.isFinite(progress)?progress:0,q=loop?((p%1)+1)%1:Math.max(0,Math.min(1,p));let i,a;
 if(track.times){i=0;while(i<track.count-1&&q>track.times[i+1])i++;a=(q-track.times[i])/(track.times[i+1]-track.times[i]);a=a*a*(3-2*a);}
 else{const f=q*track.count;i=Math.min(track.count-1,Math.floor(f));a=f-i;}
 const j=i*track.stride;for(let k=0;k<track.stride;k++)out[k]=track.values[j+k]+(track.values[j+track.stride+k]-track.values[j+k])*a;return out;
}
export function motionScalar(track,progress,scratch,loop=true){return sampleMotionTrack(track,progress,scratch,loop)[0];}
