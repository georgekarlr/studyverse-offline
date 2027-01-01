// Shared hero/guardian mobility presentation. No changes to positions or rules.
import {sampleMotionTrack} from './arena-motion-assets.js';
import {transform} from './math3d.js';
const unit=n=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
const mobilityScratch=new Float32Array(4),echoScratch=new Float32Array(6);
export function mobilityPose(kind,progress,reducedMotion=false,library=null){
 const track=library?.tracks[kind];if(track&&!reducedMotion){sampleMotionTrack(track,progress,mobilityScratch);return {lean:mobilityScratch[0],arm:mobilityScratch[1],knee:mobilityScratch[2],lift:mobilityScratch[3]};}
 const p=unit(progress),weight=reducedMotion?0:Math.sin(Math.PI*p);
 if(kind==='dash')return {lean:.24*weight,arm:.30*weight,knee:.22*weight,lift:.035*weight};
 if(kind==='blink')return {lean:-.06*weight,arm:-.36*weight,knee:.14*weight,lift:.045*weight};
 return {lean:0,arm:0,knee:0,lift:0};
}
export function heroMobilityPose(world){
 const effects=world.effects||[];let dash,blink;for(const e of effects){if(e.kind==='dash'&&!dash)dash=e;else if(e.kind==='blink')blink=e;}
 if(world.dashing&&dash)return mobilityPose('dash',(dash.duration-dash.remaining)/.22,world.reducedMotion,world.heroMotion);
 if(blink)return mobilityPose('blink',1-blink.remaining/blink.duration,world.reducedMotion,world.heroMotion);
 return mobilityPose(null,0);
}
export function guardianMobilityPose(world){
 const action=world.guardianAction;
 return mobilityPose(action?.kind==='dash_travel'?'dash':action?.kind==='blink_travel'?'blink':null,action?.progress,world.reducedMotion);
}
export function renderMobilityEcho(draw,kind,point,life,scale,reducedMotion,detail,library,drawArc){
 life=unit(life);if(life<=0)return;
 const progress=1-life,row=sampleMotionTrack(library.tracks.echo,progress,echoScratch),y=scale*(1.15+(reducedMotion?0:row[0]));
 const width=scale*row[1],rotation=reducedMotion?0:row[2];
 if(drawArc)drawArc(point.x,y,point.z,width,scale*.62,scale*.38,0,rotation,'cyan',row[3],.15);
 else draw('energyArc',transform(point.x,y,point.z,width,scale*.62,scale*.38,0,0,rotation),'cyan',row[3],.15);
 if(detail>1&&!reducedMotion)draw('facet',transform(point.x+.14*scale,y+.25*scale,point.z-.10*scale,.045*scale,.09*scale,.045*scale),'cyan',row[4],.2);
}
