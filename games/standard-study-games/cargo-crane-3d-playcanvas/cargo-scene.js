import {BACK_EDGE,SIDE_EDGE,CARGO_PAD,START_PAD} from './scenery-data.js';
import {createWorldView} from './world-view.js';
import {blend, reducedMotion} from './visual-motion.js';
import {drawYardSurface, drawYardEdges, BAY_COLORS} from './yard-surface.js';

export function createCargoScene(canvas,onAvailability){
  const view=createWorldView(canvas,onAvailability,{
    slab:48,barrier:24,'bay-marker':24,container:16
  });
  const barrier=['#9aaab0','#56696f','#798c96'];
  const forkParts=[
    ['fork-chassis',['#59616a','#232e38','#414a51'],2,0,.9,.64,.19],
    ['fork-body',['#ffd083','#bd812b','#e5a843'],0,.19,.63,.51,.31],
    ['fork-cab',['#a0d8ed','#496879','#7aa4b9'],2,.5,.39,.42,.35]
  ];
  const containerColors=[['#e3a35e','#9b603b','#c88349'],['#83b8e5','#3e6f9b','#649bc6'],['#a4cdb0','#497862','#76aa86']];
  const steel=['#f4c75a','#a47525','#d6a23d'],wheel=['#66727a','#243038','#41515b'];
  const cableColors=['#a9b6b8','#52626a','#79868e'],lock=['#b7c0bd','#52626a','#819095'];
  let displayedPairs,displayedTarget;
  let camera=null,moving=false,fork=false,lastReduced;const lifts=new Map();
  function draw({yard,run,target,pairs,cell,dt=0}){
    const reduced=reducedMotion(),a=1-Math.exp(-14*dt);
    const visible=view.visible(run.forkX,yard.lane);
    const same=dt>0&&pairs===displayedPairs&&target===displayedTarget;
    // Tick traffic even while the camera is resting and the forklift is offscreen.
    if(same&&camera&&camera.x===run.crane.x&&camera.y===run.crane.y&&lastReduced===reduced&&
      !moving&&!visible&&!fork&&!view.invalidated())return true;
    lastReduced=reduced;moving=false;
    camera=!camera||reduced?{...run.crane}:{x:blend(camera.x,run.crane.x,a),y:blend(camera.y,run.crane.y,a)};
    if(Math.abs(camera.x-run.crane.x)<.00001)camera.x=run.crane.x;
    if(Math.abs(camera.y-run.crane.y)<.00001)camera.y=run.crane.y;
    if(!view.begin({x:camera.x,y:camera.y,cell,background:'#26383f'}))return false;
    let hookHeight=.54;
    if(!same||!view.retainScenery()){
      drawYardSurface(view,yard,target,pairs);drawYardEdges(view,yard);
      for(const b of yard.blocks)if(view.visible(b.x,b.y))view.model(b.x,b.y,0,.93,.93,.64,barrier,'barrier',3);
      view.markScenery();displayedPairs=pairs;displayedTarget=target;
    }
    for(const [i,c] of yard.cargo.entries()){
      const p=run.positions.get(c.id);
      if(!p||!view.visible(p.x,p.y))continue;
      const goal=run.holding===c.id?.66:0;let lift=lifts.get(c.id);if(!lift){lift={z:goal,from:goal,to:goal,t:1};lifts.set(c.id,lift);}if(lift.to!==goal){lift.from=lift.z;lift.to=goal;lift.t=0;}lift.t=reduced?1:Math.min(1,lift.t+dt/.32);lift.z=blend(lift.from,lift.to,view.motion(lift.t));const z=lift.z;if(run.holding===c.id)hookHeight=z+.43;
      if(lift.t<1)moving=true;
      view.shadow(p.x,p.y,.74,.74);
      const colors=containerColors[i%containerColors.length];
      view.model(p.x,p.y,z,.69,.71,.455,colors,'container',1);
      for(const side of [-1,1])view.model(p.x+side*.22,p.y+.35,z+.04,.045,.026,.35,lock,'lock-bar',2);
      view.label(p.x,p.y,z+.47,'C'+c.number);
    }
    fork=view.visible(run.forkX,yard.lane);
    if(fork){
      view.shadow(run.forkX,yard.lane,.95,.74);
      for(const [mesh,paint,layer,z,w,d,h] of forkParts)view.model(run.forkX,yard.lane,z,w,d,h,paint,mesh,layer);
      view.label(run.forkX,yard.lane,.97,'F','#ffdb9b');
    }
    const {x,y}=run.crane;
    // Four legs and overhead lifting beam, not a change to the yard collision model.
    for(const dx of [-.47,.47])for(const dy of [-.43,.43]){
      view.model(x+dx,y+dy,0,.12,.13,1.22,steel,'crane-leg',0);view.model(x+dx,y+dy,0,.22,.24,.12,wheel,'wheel-base',2);
    }
    view.model(x,y-.43,1.22,1.1,.15,.15,steel,'gantry-beam',0);
    view.model(x,y+.43,1.22,1.1,.15,.15,steel,'gantry-beam',0);
    view.model(x,y,1.22,.19,.94,.14,steel,'gantry-beam',0);
    const top=1.22,lower=Math.min(1.16,hookHeight);view.model(x,y,1.34,.36,.29,.13,steel,'trolley',0);for(const dx of [-.16,.16])view.model(x+dx,y,lower,.025,.025,top-lower,cableColors,'cable',2);
    view.model(x,y,lower,.48,.42,.07,steel,'spreader',0);
    return view.end();
  }
  draw.warm=()=>view.warm([
    ...forkParts.map(([name,colors,layer])=>[name,colors,layer]),
    ...containerColors.map(colors=>['container',colors,1]),
    ...[...BACK_EDGE,...SIDE_EDGE].map(part=>[part[5],part[4],part[6]]),
    ...[...CARGO_PAD,...START_PAD].map(part=>['slab',[part[1]],3,1]),
    ...[...BAY_COLORS,'#333f46','#d2b36a','#8da0a1'].map(color=>['slab',[color],3,1]),
    ['barrier',barrier,3],['lock-bar',lock,2]
  ]);
  draw.resetMotion=()=>{camera=null;lifts.clear();};draw.clock=view.clock;draw.prepare=view.prepare;draw.ready=view.ready;draw.dispose=()=>{lifts.clear();view.dispose();};return draw;
}
