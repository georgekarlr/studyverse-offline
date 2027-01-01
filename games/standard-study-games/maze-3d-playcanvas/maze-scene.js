import {TILES,GATE_PARTS,STEP,BOB,PULSE} from './scenery-data.js';
import {sampleMotion} from './study-assets.js';
import {createWorldView} from './world-view.js';
import {blend,reducedMotion} from './visual-motion.js';

export function createMazeScene(canvas,onAvailability){
  const view=createWorldView(canvas,onAvailability,{
    slab:160,'study-detail':80,'wall-cap':96,'floor-inlay':24,'portal-column':16
  });
  const gates=[];
  let gateCount=0;
  let pose=null,clock=0,pulsing=false,arrow=false,lastReduced;
  function draw({world,position,cell,tileView,hazard,dt=0,instant=false}){
    const reduced=instant||reducedMotion();clock+=reduced?0:dt;
    // A zero-delta call is an explicit map, tracking, resize or reset request.
    const visible=!!hazard&&view.visible(hazard.x,hazard.y);
    if(dt>0&&pose?.t===1&&pose.toX===position.x&&pose.toY===position.y&&lastReduced===reduced&&
      !pulsing&&!arrow&&!visible&&!view.invalidated())return;
    lastReduced=reduced;arrow=visible;pulsing=false;
    if(!pose||reduced)pose={x:position.x,y:position.y,fromX:position.x,fromY:position.y,toX:position.x,toY:position.y,t:1,dx:0,dy:-1};
    if(pose.toX!==position.x||pose.toY!==position.y){const dx=position.x-pose.toX,dy=position.y-pose.toY;pose={x:pose.toX,y:pose.toY,fromX:pose.toX,fromY:pose.toY,toX:position.x,toY:position.y,t:Math.abs(dx)+Math.abs(dy)===1?0:1,dx,dy};}
    pose.t=Math.min(1,pose.t+dt/.12);const k=view.motion(pose.t);pose.x=blend(pose.fromX,pose.toX,k);pose.y=blend(pose.fromY,pose.toY,k);
    present(world,cell,tileView,hazard,reduced,dt>0);
  }
  function present(world,cell,tileView,hazard,reduced,canReuse){
    if(!view.begin({x:pose.x,y:pose.y,cell,background:'#091b25'}))return true;
    // Explicit zero-delta draws rebuild the gate set after a page,
    // target, level or layout change. A moving arrow can reuse all tiles.
    if(!canReuse||!view.retainScenery()){
      gateCount=0;
      // The live grid selects prebuilt pieces. Gates and answer labels remain dynamic.
      const range=view.range(world.size,world.size);for(let y=range.y0;y<range.y1;y++)for(let x=range.x0;x<range.x1;x++){
        if(!view.visible(x,y))continue;
        const [kind,label]=tileView(x,y,false);
        view.ground(x,y,1,1,kind==='start'?'#235d58':kind==='target'?'#734597':kind==='gate'?'#40366c':'#243f49','#152d37');
        if(kind==='stone'||kind==='wall'){
          view.model(x,y,0,.98,.98,.48,(x+y)%3===0?TILES.stone:TILES.wall,'study-detail',3);
          view.model(x,y,.48,.99,.99,.11,TILES.cap,'wall-cap',3);
        }else if(kind==='gate'||kind==='target'){
          const colors=kind==='target'?TILES.target:TILES.gate;
          for(const [dx,dy,z,w,d,h,mesh] of GATE_PARTS)view.model(x+dx,y+dy,z,w,d,h,colors,mesh,3);
          const gate=gates[gateCount++]??={};
          gate.x=x;gate.y=y;
          view.label(x,y+.13,.32,label,kind==='target'?'#f5d0fe':'#e8e3ff');
        }else if(kind==='start'){
          view.model(x,y,.002,.72,.72,.025,TILES.start,'floor-inlay',3);
          view.label(x,y,.08,'START','#a7f3d0');
        }else if((x*13+y*7)%9===0)view.model(x,y,.002,.60,.60,.012,TILES.inlay,'floor-inlay',3);
      }
      view.markScenery();
    }
    pulsing=!reduced&&gateCount>0;
    for(let i=0;i<gateCount;i++){
      const {x,y}=gates[i];
      const pulse=reduced?0:sampleMotion(PULSE,((clock*2.5+x+y)/(2*Math.PI))%1);
      view.model(x,y-.28,.07,.42,.035,.66,TILES.panel,'portal-panel',1);
      view.model(x,y-.22,.08,.14+pulse*.07,.035,.57,TILES.rune,'portal-panel',1);
    }
    const {x:px,y:py}=pose,walk=!reduced&&pose.t<1;
    const step=walk?sampleMotion(STEP,pose.t):0,bob=walk?sampleMotion(BOB,pose.t):0;
    const forwardX=pose.dx||0,forwardY=pose.dy||0,sideX=forwardY,sideY=-forwardX;
    view.shadow(px,py,.72,.68);
    const {cloth,boots,skin}=TILES;
    for(const side of [-1,1]){view.model(px+sideX*side*.11+forwardX*side*step,py+sideY*side*.11+forwardY*side*step,0,.15,.19,.21,boots,'explorer-boot',2);view.model(px+sideX*side*.26-forwardX*side*step,py+sideY*side*.26-forwardY*side*step,.23+bob,.12,.14,.27,cloth,'explorer-arm',0);}
    view.model(px,py,.19+bob,.38,.32,.30,cloth,'explorer-torso',0);view.model(px-forwardX*.16,py-forwardY*.16,.23+bob,.27,.19,.23,boots,'explorer-pack',2);view.model(px,py,.49+bob,.30,.29,.22,skin,'explorer-head',1);view.model(px,py,.70+bob,.36,.36,.05,boots,'explorer-hat',0);view.label(px,py,.98,'YOU','#a7f3d0');
    if(hazard&&view.visible(hazard.x,hazard.y)){
      arrow=true;
      view.model(hazard.x,hazard.y,.28,.34,.34,.13,TILES.hazard,'hazard',0,hazard.rotation*Math.PI/180);
      view.shadow(hazard.x,hazard.y,.33,.33);
    }
    return view.end();
  }
  draw.warm=()=>view.warm([
    ['study-detail',TILES.stone,3],['study-detail',TILES.wall,3],['wall-cap',TILES.cap,3],
    ['floor-inlay',TILES.start,3],
    ...['#235d58','#734597','#40366c','#243f49'].map(color=>['slab',[color,'#152d37'],3,4]),
    ['hazard',TILES.hazard,0],['floor-inlay',TILES.inlay,3],
    ['portal-panel',TILES.panel,1],['portal-panel',TILES.rune,1],
    ...GATE_PARTS.flatMap(part=>[[part[6],TILES.gate,3],[part[6],TILES.target,3]])
  ]);
  draw.clock=view.clock;draw.prepare=view.prepare;draw.resetMotion=()=>{pose=null;clock=0;};draw.dispose=()=>view.dispose();return draw;
}
