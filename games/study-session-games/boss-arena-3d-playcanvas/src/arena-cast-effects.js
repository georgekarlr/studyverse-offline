import {multiply,transform} from './math3d.js';
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
const style=Object.freeze({axis:[.18,.35,-.42],radius:.43,spin:1,accent:'ice'});
export function renderCastFocus(parent,swing,cast,color,{part,detail=0,reducedMotion=false}){
 if(!swing)return;
 const p=clamp(swing.progress),energy=clamp(cast.energy);
 if(energy<.025)return;
 const focus=multiply(parent,transform(0,-.40,.10));
 const size=.13+.10*energy,accent=color==='gold'?'ivory':style.accent;
 part(focus,'crystal',color,0,0,0,size,size*1.55,size,0,0,0,.45+energy*.8,.5);
 part(focus,'facet',accent,0,0,.025,size*.6,size*.7,size*.65,0,0,0,.65+energy*.6,.3);
 if(reducedMotion)return;
 const radius=style.radius*(.78+.22*energy),angle=style.spin*(p-.5)*2.7;
 part(focus,'energyArc',color,0,0,0,radius,radius,radius,style.axis[0],style.axis[1],style.axis[2]+angle,.35+energy*.6,.15);
 if(detail>0)part(focus,'energyArc',accent,0,.025,0,radius*.82,radius*.82,radius*.82,-style.axis[0],style.axis[1]+.4,style.axis[2]-angle*.6,.35+energy*.55,.15);
 if(detail>1)for(let i=0;i<3;i++){
  const a=i*2.094+angle;
  part(focus,'facet',accent,Math.cos(a)*radius*.78,Math.sin(a)*radius*.78,.06*Math.sin(a*2),.035,.07,.035,0,0,a,.45+energy*.45,.3);
 }
}
