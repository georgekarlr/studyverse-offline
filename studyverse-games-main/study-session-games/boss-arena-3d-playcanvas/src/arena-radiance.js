import {sampleMotionTrack} from './arena-motion-assets.js';
const curveScratch=new Float32Array(5);
// Bounded, presentation-only magic and phase accents. No simulation mutations.
import {transform} from './math3d.js';
import {renderMobilityEcho} from './arena-mobility-visuals.js';
const unit=x=>Math.max(0,Math.min(1,x||0));
const tint=kind=>kind==='heal'||kind==='barrier'||kind==='dash'||kind==='blink'?'cyan':kind==='awakening'||kind==='convergence'?'gold':kind==='shieldImpact'?'violet':'ice';
export function renderRadiance({world,effectMotion=world.effectMotion,draw,drawArc,detail,compose}){
 const {player,boss,t,reducedMotion}=world;
 const curve=(name,p)=>sampleMotionTrack(effectMotion.curves[name],p,curveScratch);
 const phase=world.phase||1,transition=unit((world.phaseTransition||0)/1.2);
 const color=phase>=3?'gold':'violet';
 const spark=detail>1&&!reducedMotion;let echoCount=world.guardianAction?.kind==='blink_travel'?2:world.guardianAction?.kind==='dash_travel'?1:0;
 if(spark)for(const e of world.effects||[])if(e.remaining>0&&(e.kind==='dash'||e.kind==='blink'||e.kind==='step'))echoCount++;
 function echo(kind,point,life,scale){if(spark&&echoCount===1&&life>0)compose('arc-spark',emit=>renderMobilityEcho(emit,kind,point,life,scale,reducedMotion,detail,effectMotion));else renderMobilityEcho(draw,kind,point,life,scale,reducedMotion,detail,effectMotion,drawArc);}
 if(transition>0&&!world.victory){
  const row=curve('phase',transition),r=row[0],glow=row[1],sparkGlow=row[2];
  const decorated=detail>0&&!reducedMotion,run=emit=>{emit('energyArc',transform(boss.x,3.25,boss.z,r,r,r,0,Math.PI/2,reducedMotion?0:t*.8),color,glow,.2);
   if(decorated)for(let i=0;i<4;i++){const a=i*Math.PI/2+t*.75;emit('crystal',transform(boss.x+Math.cos(a)*r,3.15+Math.sin(a)*.3,boss.z+Math.sin(a)*r,.08,.22,.08,a),color,sparkGlow,.5);}
  };if(decorated)compose('phase-transition',run);else run(draw);
 }
 const ga=world.guardianAction;
 if(ga&&!world.victory){
  const preparing=ga.kind==='dash_warning'||ga.kind==='blink_warning',travelling=ga.kind==='dash_travel'||ga.kind==='blink_travel';
  if(preparing){
   const c=ga.kind==='blink_warning'?'violet':'gold',q=unit(ga.progress),row=curve('warning',q),r=row[0];
   if(drawArc)drawArc(boss.x,2.65,boss.z,r,r,r,Math.PI/2,reducedMotion?0:row[2],c,row[1],.25);
   else draw('energyArc',transform(boss.x,2.65,boss.z,r,r,r,0,Math.PI/2,reducedMotion?0:row[2]),c,row[1],.25);
  }else if(travelling&&ga.origin){
   const kind=ga.kind==='blink_travel'?'blink':'dash',q=unit(ga.progress);
   echo(kind,ga.origin,1-q,2);
   if(kind==='blink')echo(kind,boss,1-q*.78,2);
  }
 }
 const shield=world.guardianAegis;
 if(shield&&!world.victory){
  const flare=unit(shield.transition/.45),impact=unit(shield.flash/.24);
  if(shield.active&&(impact>0||flare>0)){
   const strength=Math.max(flare,impact),row=curve('flare',strength),r=row[0];
   draw('energyArc',transform(boss.x,2.55,boss.z,r,r,r,reducedMotion?0:t*.7,.30,0),'violet',row[1],.25);
   if(detail>0)draw('energyArc',transform(boss.x,2.25,boss.z,r*.95,r*.95,r*.95,Math.PI/2,.65,0),'ice',row[2],.25);
  }
  if(!shield.active&&flare>0&&detail>0){
   const row=curve('release',flare),r=row[0],height=row[1];
   for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3;
    draw('facet',transform(boss.x+Math.cos(a)*r,height,boss.z+Math.sin(a)*r,.075,.12,.075,a),'ivory',flare,.35);
   }
  }
 }
 for(const e of world.effects||[]){
  const life=unit(e.remaining/e.duration);
  if(life<=0)continue;
  if(e.kind==='dash'||e.kind==='blink'||e.kind==='step'){
   echo(e.kind==='step'?'blink':e.kind,e,life,e.kind==='step'?2:1);continue;
  }
  const c=tint(e.kind);
  const row=curve('life',life),y=reducedMotion?1.15:row[0],arcGlow=row[1],sparkGlow=row[2],size=row[3],impactGlow=row[4];
  if(e.kind==='heal'||e.kind==='barrier'||e.kind==='awakening'){
   const r=e.kind==='awakening'?.95:.65;
   const run=emit=>{emit('energyArc',transform(e.x,y,e.z,r,r,r,0,Math.PI/2,reducedMotion?0:t),c,arcGlow,.2);if(spark)emit('facet',transform(e.x+.14,y+.25,e.z-.10,.045,.09,.045),c,sparkGlow,.2);};if(spark)compose('arc-spark',run);else run(draw);continue;
  }else{
   draw('facet',transform(e.x,e.kind==='impact'||e.kind==='shieldImpact'?2.6:y,e.z,size,.22,size),c,impactGlow,.3);
  }
  if(detail>1&&!reducedMotion&&e.kind!=='shieldImpact')draw('facet',transform(e.x+.14,y+.25,e.z-.10,.045,.09,.045),c,sparkGlow,.2);
 }
 if(world.victory>0){
  const v=unit(world.victory),row=curve('victory',v),r=row[0];
  draw('energyArc',transform(player.x,2.0,player.z,r,r,r,0,Math.PI/2,reducedMotion?0:t*.5),'gold',.7,.2);
 }
}
