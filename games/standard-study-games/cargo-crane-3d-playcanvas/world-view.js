// Orthographic scene with pooled labels projected in CSS pixels.
import {createGpuView,orthographicMatrix} from "./gpu-view.js";
export function projectPoint(x,y,z,cx,cy,w,h,scale){return [w/2+(x-cx)*scale,h/2+((y-cy)*.76-z*.65)*scale];}
export function createWorldView(canvas,onAvailability,capacity){
 const gpu=createGpuView(canvas,onAvailability,capacity),layer=document.createElement('div');layer.className='cc-world-labels';layer.setAttribute('aria-hidden','true');canvas.parentNode.append(layer);const nodes=[];let used=0,shown=0,width=0,height=0,scale=48,cx=0,cy=0;
 function begin({x,y,cell,background='#51636c'}){
  const rect=gpu.clientRect;width=Math.round(rect?.width??0);height=Math.round(rect?.height??0);
  cx=x;cy=y;scale=Math.max(1,cell);used=0;
  const ready=!!width&&!!height&&gpu.begin(orthographicMatrix(cx,cy,width,height,scale),background,[cx,cy+15,20]);
  if(layer.hidden===ready)layer.hidden=!ready;
  return ready;
 }
 function ground(x,y,w,d,color,stroke,z=0){const rect=(ww,dd,zz,c)=>gpu.model(x,y,zz,ww,dd,.001,[c],0,'slab',3,{surface:zz>.002?1:3});if(stroke){rect(w,d,z,stroke);rect(Math.max(.001,w-.018),Math.max(.001,d-.018),z+.002,color)}else rect(w,d,z,color);}
 function box(x,y,z,w,d,h,palette){gpu.model(x,y,z,w,d,h,palette,0,'block',2);}
 function model(x,y,z,w,d,h,palette,name='block',material=0,angle=0){gpu.model(x,y,z,w,d,h,palette,angle,name,material);}
 function shadow(x,y,w,d){gpu.model(x,y,.025,w*1.22,d*1.22,.001,['#08141b'],0,'slab',3,{contact:true});}
 function label(x,y,z,text,accent='#eaf9ff'){
  if(!text)return;
  const [sx,sy]=projectPoint(x,y,z,cx,cy,width,height,scale);
  if(sx<12||sx>width-12||sy<12||sy>height-12||used>=160)return;
  let slot=nodes[used++];
  if(!slot){
   const node=document.createElement('span');
   node.className='cc-world-label';
   slot={node};nodes.push(slot);layer.append(node);
  }
  const n=slot.node,px=Math.round(sx),py=Math.round(sy);
  if(n.textContent!==text)n.textContent=text;
  if(slot.x!==px||slot.y!==py){
   n.style.transform='translate('+px+'px,'+py+'px) translate(-50%,-50%)';
   slot.x=px;slot.y=py;
  }
  if(slot.color!==accent){n.style.color=accent;slot.color=accent;}
  if(n.hidden)n.hidden=false;
 }
 function end(){
  for(let i=used;i<shown;i++)nodes[i].node.hidden=true;
  shown=used;
  if(!gpu.end()){if(!layer.hidden)layer.hidden=true;return false;}
  return true;
 }
 function visible(x,y,margin=2){return Math.abs(x-cx)<=width/(2*scale)+margin&&Math.abs(y-cy)<=height/(1.52*scale)+margin;}
 return {invalidated:gpu.invalidated,warm:gpu.warm,clock:gpu.clock,prepare:gpu.prepare,ready:gpu.ready,begin,end,ground,box,model,shadow,label,visible,range(w,h,margin=2){return {x0:Math.max(0,Math.floor(cx-width/(2*scale)-margin)),x1:Math.min(w,Math.ceil(cx+width/(2*scale)+margin+1)),y0:Math.max(0,Math.floor(cy-height/(1.52*scale)-margin)),y1:Math.min(h,Math.ceil(cy+height/(1.52*scale)+margin+1))};},motion:gpu.motion,dispose(){layer.remove();gpu.dispose();}};
}
