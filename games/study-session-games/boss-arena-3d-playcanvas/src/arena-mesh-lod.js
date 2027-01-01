// Pixel coverage, not a device identity or gameplay distance. A band prevents rapid level switching.
export function createActorLod(){
 const history=new Map();
 return {choose(key,actor,eye,height,quality,worldHeight){
  if(quality==='Low')return 'low';
  const distance=Math.max(1,Math.hypot(actor.x-eye[0],worldHeight*.5-eye[1],actor.z-eye[2]));
  const pixels=height*worldHeight*.866/distance,previous=history.get(key)||'base';
  const next=pixels<(previous==='low'?100:78)?'low':'base';
  history.set(key,next);return next;
 },begin(keys){for(const k of history.keys())if(!keys.has(k))history.delete(k);}};
}
