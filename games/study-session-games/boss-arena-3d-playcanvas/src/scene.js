import {getPerformanceProfile} from 'studyverse/sdk';
import {multiply,multiplyFixed,transform,beginMatrixFrame,endMatrixFrame,warmMatrixPool,matrixFrameGrowth} from './math3d.js';
import {sceneryObstructsView} from './arena-motion.js';
import {createCameraAnchor} from './arena-ux.js';
import {cameraPlacement,createCameraFraming} from './arena-camera.js';
import {getVisualBudget} from './arena-art.js';
import {AnimComponentSystem,RenderHandler} from 'playcanvas';
import {animateCharacter} from './arena-characters.js';
import {createContacts} from './contacts.js';
import {GROUPS,RADII} from '../scenery-data.js';
import {renderCastFocus} from './arena-cast-effects.js';
import {PLAYER_ATTACK} from './arena-combo.js';
import {castVariant,familiarAsset} from './arena-composite-format.js';
import {renderRadiance} from './arena-radiance.js';
import {createActorLod} from './arena-mesh-lod.js';
import {createShieldPlan} from './arena-shield-visuals.js';
import {RIGID_LOCAL_ROWS} from './arena-rigid-local-data.js';
import {createRenderKey} from './arena-render-cache.js';
const RIGID_LOCAL=RIGID_LOCAL_ROWS.map(row=>new Float32Array(row));
const RIGID_DIAGONAL=RIGID_LOCAL.map(m=>m[1]===0&&m[2]===0&&m[4]===0&&m[6]===0&&m[8]===0&&m[9]===0);
import {prepareGameplay} from './surface.js';
import {openStage} from './platform-display.js';
import {createVisibility} from './arena-visibility.js';
import {createArenaMeshes,createShields} from './arena-playcanvas-mesh.js';

export function openArena(canvas,onLost,onContext,signal){
  return openStage(canvas,signal,(ok,message,recovering)=>{
    if(!ok&&!recovering)onLost(message);else onContext(!ok);
  },{systems:[AnimComponentSystem],handlers:[RenderHandler]});
}

export function createScene(stage,assets){
  const actors=assets.actors;
  let contacts,composite,shieldRenderer,closed=false,report=null;
  function dispose(){
    if(closed)return;
    closed=true;contacts?.dispose();actors.dispose();shieldRenderer?.dispose();composite?.dispose();stage.dispose();
  }
  try{
  const frustum=createVisibility(),shieldPlan=createShieldPlan(frustum.visibleSphere);
  warmMatrixPool();
  let culled=0,animationMs=0;
  const metrics={cull(n=1){culled+=n;}};
  const instances={
    resolve(shape,level){const name=level+'_'+shape;return assets.base[name]?name:shape;},
    add(...args){composite.draw(...args);}
  };
  const lod=createActorLod(),activeKeys=new Set();let actorLod='base',actorBudget=null;
  let eye=[0,4,9],lastTime=0,frame=0,interval=1,contactOnly=false;
  const effectMotion=assets.composites.effects.motion;
  const cameraAnchor=createCameraAnchor(),framing=createCameraFraming();
  const budget=getVisualBudget(),lowActorBudget={...budget,detail:0},displayBudget={...budget,shadow:512};
  function draw(shape,base,color,glow=0,metal=.2,ground=0){const level=actorLod,name=instances.resolve(shape,level);if(!frustum.visibleActor(base,RADII[name]||2)){metrics.cull();return;}instances.add(name,base,color,glow,metal,ground);}

  // The environment starts at detail 1. Only the actors and effects have a level 0.
  composite=createArenaMeshes(stage.app,assets,budget.detail);
  shieldRenderer=createShields(stage.app,assets.shield);
  contacts=createContacts(stage.app);
  // The echo and warning transforms are rotation plus scale. Test their
  // enclosing sphere before building a matrix or recording an instance.
  function drawArc(x,y,z,sx,sy,sz,rx,rz,color,glow,metal){
   const name=instances.resolve('energyArc',actorLod);
   const radius=(RADII[name]||2)*Math.max(Math.abs(sx),Math.abs(sy),Math.abs(sz));
   if(!frustum.visibleSphere(x,y,z,radius)){metrics.cull();return;}
   instances.add(name,transform(x,y,z,sx,sy,sz,0,rx,rz),color,glow,metal,0);
  }
  function visualDraw(shape,base,color,glow=0,metal=.2,ground=0){if(!composite.record(shape,base,color,-1,glow,metal,ground))draw(shape,base,color,glow,metal,ground);}
  // Standalone cues use their own required prebuilt mesh instances, not a body fallback.
  function effectPart(parent,shape,color,x,y,z,sx,sy,sz,ry=0,rx=0,rz=0,glow=0,metal=.2){draw(shape,multiply(parent,transform(x,y,z,sx,sy,sz,ry,rx,rz)),color,glow,metal);}
  effectPart.fixed=(parent,shape,color,index,glow=0,metal=.2)=>draw(shape,index===50?parent:multiplyFixed(parent,RIGID_LOCAL[index],RIGID_DIAGONAL[index]),color,glow,metal);
  function composedPart(parent,shape,color,x,y,z,sx,sy,sz,ry=0,rx=0,rz=0,glow=0,metal=.2){visualDraw(shape,multiply(parent,transform(x,y,z,sx,sy,sz,ry,rx,rz)),color,glow,metal);}
  function compose(kind,key,run,visible=true,identity=null){return composite.capture(kind,key,run,visible,identity);}
  function character(kind,state,actor,world,visible,protectedState=false){
   let focus=null,bodyRoot=null,energy=0;
   const needsAttachment=(kind==='hero'&&world.swing)||(kind==='guardian'&&protectedState);
   if(!visible&&!needsAttachment)metrics.cull();
   else{
    const start=performance.now();
    const rig=actors.acquire(kind+state,actorLod==='low');
    rig.node.setLocalPosition(actor.x,0,actor.z);
    rig.node.setLocalEulerAngles(0,(actor.heading||0)*180/Math.PI,0);
    rig.render.meshInstances[0].visible=visible;
    energy=animateCharacter(rig,kind,actor,world,actorLod==='low'?interval:1,frame);
    animationMs+=performance.now()-start;
    if(needsAttachment){
      const socket=rig.socket.getWorldTransform().data;
      if(kind==='hero'&&energy>=.025)focus=socket;
      if(kind==='guardian')bodyRoot=socket;
    }
    if(visible&&contactOnly&&actor.state!=='disperse'&&actor.state!=='appear'){
      const r=kind==='guardian'?1.32:kind==='hero'?.65:.46;
      contacts.add(actor.x,.072,actor.z,r,r*.72);
    }
   }
   if(kind==='hero'){
    if(focus){const detail=actorBudget?.detail??budget.detail,color=PLAYER_ATTACK.color;
     compose('effects','cast:'+castVariant(actorLod,detail,world.reducedMotion),()=>renderCastFocus(focus,world.swing,{energy},color,{part:composedPart,detail,reducedMotion:world.reducedMotion}));}
   }else if(kind==='guardian'){
    if(bodyRoot)for(const side of [-1,1])effectPart(bodyRoot,'crystal','ice',side*1.23,3.6,-.12,.10,.29,.10,world.reducedMotion?0:world.t*.35,0,side*.20,.55);
   }else if(actor.state!=='disperse'&&actor.state!=='appear'){
    const floating=kind==='astral'||kind==='solar',badge=transform(actor.x,floating?2.16:1.76,actor.z,1,1,1,world.camera.orbit),ratio=Math.max(0,Math.min(1,actor.health/actor.maximum));
    effectPart.fixed(badge,'plinth','dark',108);
    if(ratio>0)effectPart(badge,'plinth',kind==='stone'||kind==='solar'?'gold':'cyan',-.35*(1-ratio),.005,0,.35*ratio,.027,.055,0,0,0,.7);
    if(actor.state==='charge')effectPart.fixed(badge,'crystal','gold',109,1.1);
   }
  }
  const groups=GROUPS,occluded=new WeakMap(),visibilityKey=createRenderKey(11),visibleGroups=[];let hiddenProps=0;

  function captureOpaque(renderGroup,level='base'){
   actorLod=level;actorBudget=level==='low'?lowActorBudget:null;
   try{renderGroup();}finally{actorLod='base';actorBudget=null;}
  }
  // Only ambient motes use a deferred visual clock. Guardian telegraphs,
  // movement, summons, protection and damage always use the encounter clock.
  const motes=new Float32Array(budget.particles*3);
  let moteFrames=0,previousCount=0;
  function renderParticles(t,dt){
   const {particleScale,farAnimationInterval}=getPerformanceProfile();
   const count=Math.ceil(budget.particles*particleScale);
   if(dt<=0||count!==previousCount||++moteFrames>=farAnimationInterval){
    previousCount=count;moteFrames=0;
    for(let i=0;i<count;i++){
     const angle=i*2.399+t*.08,r=5+(i%5)*1.3;
     motes[i*3]=Math.sin(angle)*r;
     motes[i*3+1]=.7+(i%7)*.47+Math.sin(t+i)*.2;
     motes[i*3+2]=Math.cos(angle)*r;
    }
   }
   for(let i=0;i<count*3;i+=3)draw('facet',transform(motes[i],motes[i+1],motes[i+2],.035,.045,.035),'cyan',.8);
  }
  function render(world,settings){
    if(closed)return;
    const size=stage.prepare(displayBudget);
    if(!size)return;
    const {width:w,height:h}=size;
    const quality=size.lowPower?'Low':'Medium';
    animationMs=0;culled=0;
    let visibilityMs=0,assemblyMs=0;
    frame++;
    interval=getPerformanceProfile().farAnimationInterval;
    actors.begin(size.lowPower);
    contactOnly=size.contacts&&!size.shadow;
    composite.begin();beginMatrixFrame();
    try{
    const visualDt=Number.isFinite(world.presentationDt)?world.presentationDt:world.t-lastTime;
    const {player,boss,t,camera}=world;
    const follow=camera.mode==='follow',guardianFocus=camera.mode==='guardian';
    const direct=follow||camera.mode==='crystal';
    if(direct)cameraAnchor.reset();
    const anchor=direct?player:cameraAnchor.update(player,visualDt,world.reducedMotion);
    lastTime=t;
    framing.prepare(visualDt,world.reducedMotion,camera.mode);
    const placement=cameraPlacement(camera,anchor,boss,size.width<size.height,framing,w/h);eye=placement.eye;const target=placement.target;
    stage.cameraEntity.setPosition(...eye);
    stage.cameraEntity.lookAt(target.x,1.55,target.z);
    frustum.update(stage.cameraEntity);
    const visibilityStarted=performance.now();
    // Only Guardian focus checks scenery against the guardian directly.
    const sameVisibility=visibilityKey.matches(eye[0],eye[1],eye[2],target.x,target.z,
      player.x,player.z,guardianFocus?boss.x:0,guardianFocus?boss.z:0,w/h,guardianFocus?1:0);
    if(!sameVisibility){
      const viewEye={x:eye[0],z:eye[2]};
      visibleGroups.length=0;hiddenProps=0;
      for(const group of groups){
        if(!frustum.visibleBox(group.bounds)){hiddenProps+=group.count;continue;}
        const o=group.obstruction;
        if(o){
          const radius=(o.radius||1.25)*(occluded.get(o)?1.18:1);
          const hide=sceneryObstructsView(o,viewEye,player,radius)||
            (!follow&&sceneryObstructsView(o,viewEye,target,radius))||
            (guardianFocus&&sceneryObstructsView(o,viewEye,boss,radius));
          occluded.set(o,hide);
          if(hide){hiddenProps+=group.count;continue;}
        }
        visibleGroups.push(group);
      }
      composite.setEnvironment(visibleGroups,budget.detail);
    }
    metrics.cull(hiddenProps);
    visibilityMs=performance.now()-visibilityStarted;const assemblyStarted=performance.now();
    activeKeys.clear();activeKeys.add('hero');activeKeys.add('guardian');for(const f of world.summons||[])activeKeys.add(f.id??f);lod.begin(activeKeys);
    const guardianLod=lod.choose('guardian',boss,eye,h,quality,4.2),heroLod=lod.choose('hero',player,eye,h,quality,2.2);
    captureOpaque(()=>character('guardian',Math.max(1,Math.min(3,world.phase||1)),boss,world,frustum.visibleSphere(boss.x,2.2,boss.z,4.5),!settings.eligible),guardianLod);
    captureOpaque(()=>character('hero',world.awaken>0?1:0,player,world,frustum.visibleSphere(player.x,1.2,player.z,3.2)),heroLod);
    const ga=world.guardianAction,magicColor=world.phase===3?'gold':world.phase===2?'violet':[1,.38,.08],magicAccent=world.phase===3?'ivory':world.phase===2?'ice':[1,.85,.30];
    const aegis=world.guardianAegis,showAegis=Boolean(aegis)&&settings.phase!=='victory';
    captureOpaque(()=>{
    if(ga?.kind==='orb_warning'){const run=()=>{visualDraw('ball',transform(boss.x+Math.sin(boss.heading)*1.05,2.6,boss.z+Math.cos(boss.heading)*1.05,.22+ga.progress*.22,.32,.22+ga.progress*.22),magicColor,1.25);if(ga.target)visualDraw('facet',transform(ga.target.x,1.9,ga.target.z,.12,.22,.12),ga.locked?[1,.32,.08]:[1,.75,.24],1.1);};if(ga.target)compose('effects','orb-warning',run);else run();}
    const projectiles=world.projectiles||[];
    for(const projectile of projectiles){
     const {x,z}=projectile;
     if(!frustum.visibleSphere(x,1.15,z,1)){metrics.cull(2);continue;}
     const run=()=>{
      visualDraw('ball',transform(x,1.15,z,.38,.38,.38),magicColor,1.25);
      visualDraw('ball',transform(x,1.15,z,.19,.19,.19),magicAccent,1.4);
     };
     if(projectiles.length===1)compose('effects','orb',run);else run();
    }
    if(ga?.kind==='smash_warning'||ga?.kind==='smash_effect'){const brightness=ga.kind==='smash_warning'?.6+ga.progress:1.5*(1-ga.progress);for(const side of [-1,1])draw('facet',transform(boss.x+side*1.1*Math.cos(boss.heading),2.55,boss.z-side*1.1*Math.sin(boss.heading),.24,.32,.24),magicColor,brightness);}
    // Charging crystals remain above the guardian, never on the floor.
    if(showAegis&&!aegis.active){const count=world.reducedMotion?2:3;compose('effects','recharge:'+count,()=>{for(let i=0;i<count;i++){const a=i*2*Math.PI/count+(world.reducedMotion?0:t*.65),r=1.05-.32*aegis.progress;visualDraw('crystal',transform(boss.x+Math.cos(a)*r,4.25,boss.z+Math.sin(a)*r,.10,.17+.14*aegis.progress,.10,a),'ivory',.20+.45*aegis.progress);}},frustum.visibleSphere(boss.x,4.25,boss.z,1.5));}
    });
    for(const f of world.summons||[]){const level=lod.choose(f.id??f,f,eye,h,quality,1.8);captureOpaque(()=>character(familiarAsset(f),0,f,world,frustum.visibleSphere(f.x,1.2,f.z,2.6)),level);}
    captureOpaque(()=>{
    if(world.specialWarning){const w=world.specialWarning;draw('crystal',transform(w.x,4.6,w.z,.21,.33,.21),w.id==='convergence'?'gold':'purple',1.2);}
    renderRadiance({world,effectMotion,draw,drawArc,detail:size.lowPower?0:budget.detail,compose:(key,run)=>compose('effects',key,()=>run(visualDraw))});
    });
    if(!world.reducedMotion)renderParticles(t,visualDt);
    const shield=shieldPlan.select({player,boss,guardianAegis:aegis,barrier:world.barrier,blockedFlash:world.blockedFlash,showGuardian:showAegis,t,reducedMotion:world.reducedMotion,quality,resolutionScale:budget.scale,available:Boolean(shieldRenderer),eye,width:w,height:h});

    shieldRenderer.render(shield.shells);
    const counters=composite.finish();
    counters.draws+=actors.finish()+contacts.flush();
    assemblyMs=performance.now()-assemblyStarted;
    stage.render();
    report={...counters,kind:stage.kind,width:w,height:h,animationMs,visibilityMs,assemblyMs,
      submissionMs:stage.app.stats.cpuRenderTime??0,culled,shieldShells:shield.shells.length,
      actorModels:actors.count,actorBytes:actors.bytes,matrixGrowth:matrixFrameGrowth()};
    }finally{endMatrixFrame();}
  }
  async function prepare(opening,reduced,signal){
    opening();
    actors.prepareRoster();
    composite.prepareEffects(stage.size.lowPower,reduced);
    await prepareGameplay(stage.app,signal,opening);
  }
  return {prepare,render,dispose,kind:stage.kind,performance:()=>report};
  }catch(error){dispose();throw error;}
}
