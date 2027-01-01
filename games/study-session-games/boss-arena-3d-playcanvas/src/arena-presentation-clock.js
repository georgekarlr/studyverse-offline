// Render-only interpolation of actors and distance-driven gait. The fixed
// simulation remains authoritative; periodic phases interpolate across wrap.
const copy=(out,p)=>{out.x=p.x;out.z=p.z;out.heading=p.heading;};
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const cycle=(a,b,t)=>((a+((b-a+1.5)%1-.5)*t)%1+1)%1;
const gaitCopy=(out,g)=>{out.moving=g?.moving||0;out.bossMoving=g?.bossMoving||0;out.gaitPhase=g?.gaitPhase||0;out.heroGaitPhase=g?.heroGaitPhase||0;};
export function createArenaPresentationClock(player,boss){
 const beforeP={},beforeB={},afterP={},afterB={},drawP={},drawB={},beforeG={},afterG={},view={player:drawP,boss:drawB,t:0,moving:0,bossMoving:0,gaitPhase:0,heroGaitPhase:0};let beforeT=0,afterT=0;
 function snap(t,g){copy(beforeP,player);copy(afterP,player);copy(beforeB,boss);copy(afterB,boss);gaitCopy(beforeG,g||afterG);gaitCopy(afterG,beforeG);beforeT=afterT=t;}
 function begin(g){copy(beforeP,player);copy(beforeB,boss);gaitCopy(beforeG,g||afterG);beforeT=afterT;}
 function end(t,g){copy(afterP,player);copy(afterB,boss);gaitCopy(afterG,g||beforeG);afterT=t;
  if(Math.hypot(afterP.x-beforeP.x,afterP.z-beforeP.z)>1){copy(beforeP,afterP);beforeG.heroGaitPhase=afterG.heroGaitPhase;}
  if(Math.hypot(afterB.x-beforeB.x,afterB.z-beforeB.z)>1){copy(beforeB,afterB);beforeG.gaitPhase=afterG.gaitPhase;}
 }
 function interpolate(out,p,q,a){out.x=mix(p.x,q.x,a);out.z=mix(p.z,q.z,a);out.heading=angle(p.heading,q.heading,a);}
 function sample(alpha){const a=Math.max(0,Math.min(1,alpha));interpolate(drawP,beforeP,afterP,a);interpolate(drawB,beforeB,afterB,a);view.t=mix(beforeT,afterT,a);view.moving=mix(beforeG.moving,afterG.moving,a);view.bossMoving=mix(beforeG.bossMoving,afterG.bossMoving,a);view.gaitPhase=cycle(beforeG.gaitPhase,afterG.gaitPhase,a);view.heroGaitPhase=cycle(beforeG.heroGaitPhase,afterG.heroGaitPhase,a);return view;}
 snap(0);return {snap,begin,end,sample};
}
