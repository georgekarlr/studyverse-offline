// Orthographic scene with pooled labels projected in CSS pixels.
import {createGpuView,orthographicMatrix} from "./gpu-view.js";
export function projectPoint(x,y,z,cx,cy,w,h,scale){return [w/2+(x-cx)*scale,h/2+((y-cy)*.76-z*.65)*scale];}
export function createWorldView(canvas,onAvailability,capacity){
 const gpu=createGpuView(canvas,onAvailability,capacity),layer=document.createElement('div');layer.className='cc-world-labels';layer.setAttribute('aria-hidden','true');canvas.parentNode.append(layer);const nodes=[],projection=new Float32Array(16);let used=0,shown=0,landmarks=0,width=0,height=0,scale=48,cx=0,cy=0;
 const paints=new Map(),shade=['#08141b'],contact={contact:true};
 function begin({x,y,cell,background='#51636c'}){
  const rect=gpu.clientRect;width=Math.round(rect?.width??0);height=Math.round(rect?.height??0);
  cx=x;cy=y;scale=Math.max(1,cell);used=0;
  const ready=!!width&&!!height&&gpu.begin(orthographicMatrix(cx,cy,width,height,scale,projection),background);
  if(layer.hidden===ready)layer.hidden=!ready;
  return ready;
 }
 const paint={surface:1},concrete={surface:3};
 function slab(x,y,w,d,color,z){
  if(!paints.has(color))paints.set(color,[color]);
  gpu.model(x,y,z,w,d,.001,paints.get(color),0,'slab',3,z>.002?paint:concrete);
 }
 function ground(x,y,w,d,color,stroke,z=0){
  if(stroke){
   slab(x,y,w,d,stroke,z);
   slab(x,y,Math.max(.001,w-.018),Math.max(.001,d-.018),color,z+.002);
  }else slab(x,y,w,d,color,z);
 }
 function box(x,y,z,w,d,h,palette){gpu.model(x,y,z,w,d,h,palette,0,'block',2);}
 function model(x,y,z,w,d,h,palette,name='block',material=0,angle=0){gpu.model(x,y,z,w,d,h,palette,angle,name,material);}
 function shadow(x,y,w,d){gpu.model(x,y,.025,w*1.22,d*1.22,.001,shade,0,'slab',3,contact);}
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
 // Landmarks occupy the first label slots. Preserve them only when the
 // projection and the corresponding static geometry are both unchanged.
 function retainScenery(){
  if(!gpu.retainScenery())return false;
  used=landmarks;
  return true;
 }
 function end(){
  for(let i=used;i<shown;i++)nodes[i].node.hidden=true;
  shown=used;
  if(!gpu.end()){if(!layer.hidden)layer.hidden=true;return false;}
  return true;
 }
 function visible(x,y,margin=2){return Math.abs(x-cx)<=width/(2*scale)+margin&&Math.abs(y-cy)<=height/(1.52*scale)+margin;}
 return {retainScenery,markScenery(){landmarks=used;},invalidated:gpu.invalidated,warm:gpu.warm,clock:gpu.clock,prepare:gpu.prepare,ready:gpu.ready,begin,end,ground,box,model,shadow,label,visible,range(w,h,margin=2){return {x0:Math.max(0,Math.floor(cx-width/(2*scale)-margin)),x1:Math.min(w,Math.ceil(cx+width/(2*scale)+margin+1)),y0:Math.max(0,Math.floor(cy-height/(1.52*scale)-margin)),y1:Math.min(h,Math.ceil(cy+height/(1.52*scale)+margin+1))};},motion:gpu.motion,dispose(){layer.remove();gpu.dispose();}};
}
