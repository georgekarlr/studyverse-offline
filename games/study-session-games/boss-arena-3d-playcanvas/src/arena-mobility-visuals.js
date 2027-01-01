// Spell trails are independent of the animated characters.
import {sampleMotionTrack} from './arena-motion-assets.js';
import {transform} from './math3d.js';
const unit=n=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
const echoScratch=new Float32Array(6);
export function renderMobilityEcho(draw,kind,point,life,scale,reducedMotion,detail,library,drawArc){
 life=unit(life);if(life<=0)return;
 const progress=1-life,row=sampleMotionTrack(library.tracks.echo,progress,echoScratch),y=scale*(1.15+(reducedMotion?0:row[0]));
 const width=scale*row[1],rotation=reducedMotion?0:row[2];
 if(drawArc)drawArc(point.x,y,point.z,width,scale*.62,scale*.38,0,rotation,'cyan',row[3],.15);
 else draw('energyArc',transform(point.x,y,point.z,width,scale*.62,scale*.38,0,0,rotation),'cyan',row[3],.15);
 if(detail>1&&!reducedMotion)draw('facet',transform(point.x+.14*scale,y+.25*scale,point.z-.10*scale,.045*scale,.09*scale,.045*scale),'cyan',row[4],.2);
}
