const mix=(a,b,t)=>a+(b-a)*t,angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
function actor(a,b,t){if(!a||Math.hypot(b.x-a.x,b.z-a.z)>1.2)return b;return {...b,x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),heading:angle(a.heading||0,b.heading||0,t),gait:angle(a.gait||0,b.gait||0,t)};}
export function interpolateView(previous,current,alpha){
 if(!previous||current.paused||previous.paused||current.phase!==previous.phase||current.player.respawnSerial!==previous.player.respawnSerial||current.player.skill==='blink'&&previous.player.skill!=='blink')return current;
 // Slots are stable throughout a question. Snap replacements to their
 // current position instead of building an ID map on each rendered frame.
 if(previous.layout!==current.layout)return current;
 const a=Math.max(0,Math.min(1,alpha));
 return {...current,player:actor(previous.player,current.player,a),crystals:current.crystals.map((c,i)=>{
  const p=previous.crystals[i];
  return c.owner==='world'&&p?.id===c.id&&p?.owner===c.owner?actor(p,c,a):c;
 })};
}
