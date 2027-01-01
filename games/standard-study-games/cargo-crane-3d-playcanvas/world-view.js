// Orthographic scene with pooled labels projected in CSS pixels.
import {createGpuView,orthographicMatrix} from "./gpu-view.js";
export function projectPoint(x,y,z,cx,cy,w,h,scale){return [w/2+(x-cx)*scale,h/2+((y-cy)*.76-z*.65)*scale];}
export function createWorldView(canvas,onAvailability,capacity){
 const gpu=createGpuView(canvas,onAvailability,capacity),layer=document.createElement('div');layer.className='cc-world-labels';layer.setAttribute('aria-hidden','true');canvas.parentNode.append(layer);const nodes=[];let used=0,width=0,height=0,scale=48,cx=0,cy=0;
 function begin({x,y,cell,background='#51636c'}){width=canvas.clientWidth;height=canvas.clientHeight;cx=x;cy=y;scale=Math.max(1,cell);used=0;if(!width||!height||!gpu.begin(orthographicMatrix(cx,cy,width,height,scale),background,[cx,cy+15,20])){layer.hidden=true;return false;}layer.hidden=false;return true;}
 function ground(x,y,w,d,color,stroke,z=0){const rect=(ww,dd,zz,c)=>gpu.model(x,y,zz,ww,dd,.001,[c],0,'slab',3,{surface:zz>.002?1:3});if(stroke){rect(w,d,z,stroke);rect(Math.max(.001,w-.018),Math.max(.001,d-.018),z+.002,color)}else rect(w,d,z,color);}
 function box(x,y,z,w,d,h,palette){gpu.model(x,y,z,w,d,h,palette,0,'block',2);}
 function model(x,y,z,w,d,h,palette,name='block',material=0,angle=0){gpu.model(x,y,z,w,d,h,palette,angle,name,material);}
 function shadow(x,y,w,d){gpu.model(x,y,.025,w*1.22,d*1.22,.001,['#08141b'],0,'slab',3,{contact:true});}
 function label(x,y,z,text,accent='#eaf9ff'){if(!text)return;const [sx,sy]=projectPoint(x,y,z,cx,cy,width,height,scale);if(sx<12||sx>width-12||sy<12||sy>height-12||used>=160)return;let n=nodes[used++];if(!n){n=document.createElement('span');n.className='cc-world-label';nodes.push(n);layer.append(n);}if(n.textContent!==text)n.textContent=text;n.style.transform='translate('+Math.round(sx)+'px,'+Math.round(sy)+'px) translate(-50%,-50%)';n.style.color=accent;n.hidden=false;}
 function end(){if(!gpu.end()){layer.hidden=true;return false}for(let i=used;i<nodes.length;i++)nodes[i].hidden=true;return true;}
 function visible(x,y,margin=2){return Math.abs(x-cx)<=width/(2*scale)+margin&&Math.abs(y-cy)<=height/(1.52*scale)+margin;}
 return {invalidated:gpu.invalidated,warm:gpu.warm,clock:gpu.clock,prepare:gpu.prepare,ready:gpu.ready,begin,end,ground,box,model,shadow,label,visible,range(w,h,margin=2){return {x0:Math.max(0,Math.floor(cx-width/(2*scale)-margin)),x1:Math.min(w,Math.ceil(cx+width/(2*scale)+margin+1)),y0:Math.max(0,Math.floor(cy-height/(1.52*scale)-margin)),y1:Math.min(h,Math.ceil(cy+height/(1.52*scale)+margin+1))};},motion:gpu.motion,dispose(){layer.remove();gpu.dispose();}};
}
