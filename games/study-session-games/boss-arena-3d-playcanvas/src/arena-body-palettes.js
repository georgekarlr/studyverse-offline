// Mandatory complete actor-local rigid body palettes authored offline.
import {sampleMotionTrack} from './arena-motion-assets.js';
const CHANNELS=[0,1,2,3,4,5,6,7,8,9,10,11,15],TAU=Math.PI*2;
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
const period=v=>((v%1)+1)%1;
const check=ok=>{if(!ok)throw Error('Invalid required body animation data.');};
export function bodyPalettePageName(kind,index){return 'assets/celestial-'+kind+'-pose-'+index+'.bin';}
function expectedTracks(kind,state,reduced){
 if(kind==='hero'){const clips=['gait','cast0','cast1','cast2','cast3','cast4'];if(!reduced)clips.push('dash','blink','breath','nod',...(state?['wing']:[]));return clips;}
 if(kind==='guardian'){const clips=['gait','dash_warning','dash_travel','blink_warning','blink_travel','orb_warning','orb_release','smash_warning','smash_effect','victory'];if(!reduced)clips.push('breath','pulse','core',...(state>=2?['orbit','unfold']:[]));return clips;}
 if(kind==='crystal'||kind==='stone')return ['appear','disperse','gait','charge','rest',...(reduced?[]:['breath'])];
 if(kind==='astral'||kind==='solar')return ['appear','disperse','charge','rest',...(reduced?[]:['hover','wing',...(kind==='solar'?['spin']:[])])];
 throw Error('Unknown character animation data.');
}
export function validateBodyPalette(raw,kind,variants){
 check(raw&&raw.version===1&&Number.isSafeInteger(raw.bytes)&&raw.bytes>0&&raw.bytes<=64*1024*1024&&Array.isArray(raw.pageBytes)&&raw.pageBytes.length>0&&raw.pageBytes.length<=64&&raw.pageBytes.every((n,i)=>Number.isSafeInteger(n)&&n>0&&n<=1024*1024&&(i===raw.pageBytes.length-1||n===1024*1024))&&raw.pageBytes.reduce((n,b)=>n+b,0)===raw.bytes&&raw.variants&&typeof raw.variants==='object');
 const groups=Object.create(null),ranges=[];
 function range(offset,size){check(Number.isSafeInteger(offset)&&offset>=0&&offset%2===0&&Number.isSafeInteger(size)&&size>0&&offset+size<=raw.bytes);ranges.push([offset,offset+size]);}
 const expectedGroups=new Set(Object.keys(variants).map(k=>k.split(':').slice(1).join(':')));
 check(Object.keys(raw.variants).length===expectedGroups.size);
 for(const key of expectedGroups){const group=raw.variants[key],state=Number(key.split(':')[1]),members=Object.entries(variants).filter(([k])=>k.split(':').slice(1).join(':')===key).map(([,v])=>v),shape=members[0];
  check(group&&Number.isInteger(group.parts)&&group.parts===shape.shapes.length&&members.every(v=>v.shapes.length===group.parts&&v.shapes.every((s,i)=>s===shape.shapes[i]&&v.locals[i]===shape.locals[i]))&&group.modes&&Object.keys(group.modes).length===2);
  const modes=Object.create(null),n=group.parts;
  for(const mode of ['normal','reduced']){const m=group.modes[mode],names=expectedTracks(kind,state,mode==='reduced');check(m&&m.tracks&&Object.keys(m.tracks).length===names.length);range(m.base,n*20*4);
   const tracks=Object.create(null);for(const name of names){const tr=m.tracks[name],count=name==='rest'||name==='charge'?1:24;check(tr&&tr.count===count);range(tr.offset,(count+1)*n*13*2);tracks[name]={offset:tr.offset,count};}modes[mode]={base:m.base,tracks};
  }groups[key]={parts:n,modes};
 }
 ranges.sort((a,b)=>a[0]-b[0]);let end=0;for(const [start,next] of ranges){check(start===end);end=next;}check(end===raw.bytes);
 return {bytes:raw.bytes,pageBytes:raw.pageBytes.slice(),groups};
}
// Clips store deltas. Channels that are zero across every keyframe never
// affect a pose. Resolve source and destination indices once at load time.
function decodeTrack(buffer,track,parts){
 const stride=parts*CHANNELS.length;
 const values=new Int16Array(buffer,track.offset,(track.count+1)*stride);
 const pairs=[];
 for(let source=0;source<stride;source++){
  for(let at=source;at<values.length;at+=stride){
   if(values[at]===0)continue;
   const row=Math.floor(source/CHANNELS.length);
   pairs.push(source,row*20+CHANNELS[source%CHANNELS.length]);
   break;
  }
 }
 return {values,count:track.count,stride,channels:new Uint16Array(pairs)};
}
export function decodeBodyPalette(descriptor,buffer){
 check(buffer instanceof ArrayBuffer&&buffer.byteLength===descriptor.bytes);const view=new DataView(buffer),groups=Object.create(null);
 for(const [key,g] of Object.entries(descriptor.groups)){const modes=Object.create(null);for(const [name,m] of Object.entries(g.modes)){
   const base=new Float32Array(g.parts*20);for(let i=0;i<base.length;i++){const n=view.getFloat32(m.base+i*4,true);check(Number.isFinite(n)&&Math.abs(n)<=32);base[i]=n;}
   const tracks=Object.create(null);for(const [k,t] of Object.entries(m.tracks))tracks[k]=decodeTrack(buffer,t,g.parts);
   modes[name]={base,tracks};
  }groups[key]={parts:g.parts,modes};
 }return {groups,byteLength:buffer.byteLength};
}
export function createBodyPlayback(){
 const castScratch=new Float32Array(12),guardianScratch=new Float32Array(6),rows=new Float32Array(128*20);
 const partRows=Array.from({length:rows.length/20},(_,i)=>rows.subarray(i*20,i*20+20));
 const groups=new WeakMap();
 function castPose(motion,swing){if(!swing)return null;const track=motion.tracks.cast0;if(!track)throw Error('Unknown required hero animation state.');return sampleMotionTrack(track,swing.progress,castScratch);}
 function sample(kind,asset,key,world,actor,out){
  const variant=asset.variants[key];
  let group=groups.get(variant);
  if(!group){
   group=asset.body.groups[key.slice(key.indexOf(':')+1)];
   groups.set(variant,group);
  }
  const reduced=Boolean(world.reducedMotion),mode=group.modes[reduced?'reduced':'normal'],n=group.parts;
  rows.set(mode.base,0);
  function layer(name,progress,weight=1,loop=false){
   if(weight===0)return;const track=mode.tracks[name];if(!track)throw Error('Required body animation clip unavailable.');
   const p=loop?period(Number.isFinite(progress)?progress:0):clamp(progress),f=p*track.count,i=Math.min(track.count-1,Math.floor(f)),a=f-i,stride=track.stride,offset=i*stride,data=track.values,channels=track.channels;
   for(let j=0;j<channels.length;j+=2){
    const at=offset+channels[j];
    rows[channels[j+1]]+=(data[at]+(data[at+stride]-data[at])*a)*weight/2048;
   }
  }
  const t=Number.isFinite(world.t)?world.t:0;let cast=null;
  if(kind==='hero'){
   cast=castPose(asset.motion,world.swing);const energy=cast?clamp(cast[11]):0;
   layer('gait',world.heroGaitPhase??t*1.4,clamp(world.moving)*(1-.5*energy),true);
   if(cast)layer('cast0',world.swing.progress);
   if(!reduced){let dash=null,blink=null;for(const e of world.effects||[]){if(e.kind==='dash'&&!dash)dash=e;else if(e.kind==='blink')blink=e;}
    if(world.dashing&&dash)layer('dash',(dash.duration-dash.remaining)/.22);else if(blink)layer('blink',1-blink.remaining/blink.duration);
    layer('breath',t/Math.PI,1,true);layer('nod',t*1.8/TAU,1,true);if(world.awaken>0)layer('wing',t*2.8/TAU,1,true);
   }
  }else if(kind==='guardian'){
   const action=world.guardianAction||{kind:'idle',progress:0},track=asset.motion.tracks[action.kind+(reduced&&(action.kind==='dash_travel'||action.kind==='blink_travel')?'_reduced':'')];if(!track)throw Error('Unknown required guardian animation state.');
   const p=sampleMotionTrack(track,action.progress,guardianScratch);layer('gait',world.gaitPhase??t*.85,clamp(world.bossMoving)*clamp(p[4]),true);
   if(action.kind!=='idle')layer(action.kind,action.progress);
   if(world.victory>0)layer('victory',world.victory);
   if(!reduced){layer('breath',t/Math.PI,1,true);layer('pulse',t*2.2/TAU,1,true);layer('core',t*.45/TAU,1,true);if((world.phase||1)>=2){layer('orbit',t*.48/TAU,1,true);if(world.phaseTransition>0)layer('unfold',world.phaseTransition/1.2);}}
  }else{
   const floating=kind==='astral'||kind==='solar',state=actor.state;
   if(state==='appear')layer('appear',1-actor.clock/.35);
   else if(state==='disperse')layer('disperse',actor.clock/.42);
   else if(state==='charge')layer('charge',0);
   else if(!floating&&state==='roam')layer('gait',actor.gait??t*1.4,1,true);
   else if(state!=='roam')layer('rest',0);
   if(!reduced){if(floating){layer('hover',actor.age*4/TAU,1,true);layer('wing',actor.age*5/TAU,1,true);if(kind==='solar')layer('spin',t*.45/TAU,1,true);}else layer('breath',t/Math.PI,1,true);}
  }
  out.fill(0);for(let i=0;i<n;i++){const at=i*20;rows[at+15]=Math.max(0,rows[at+15]);out.set(partRows[i],variant.slots[i]*20);}
  return cast?clamp(cast[11]):0;
 }
 return {sample};
}
export function bodyPartMatrix(data,slot,out){
 const o=slot*20;out[0]=data[o];out[1]=data[o+1];out[2]=data[o+2];out[3]=0;out[4]=data[o+4];out[5]=data[o+5];out[6]=data[o+6];out[7]=0;out[8]=data[o+8];out[9]=data[o+9];out[10]=data[o+10];out[11]=0;out[12]=data[o+3];out[13]=data[o+7];out[14]=data[o+11];out[15]=1;return out;
}
