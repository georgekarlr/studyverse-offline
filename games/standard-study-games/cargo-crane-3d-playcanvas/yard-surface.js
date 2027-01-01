import {BACK_EDGE,SIDE_EDGE,START_PAD,CARGO_PAD} from './scenery-data.js';
// World-space concrete and painted markings. Heights never depend on visibility,
// iteration order, camera position or graphics quality. No overlapping tile seams.
export const BAY_COLORS=['#b8c8ca','#f6ce71','#8bdabb','#30464e'];
const LEVEL=Object.freeze({concrete:0,lane:.006,paint:.010,bay:.014,bayInset:.018,detail:.021});
export function drawYardSurface(view,yard,target,pairs){
 const {width:w,height:h,lane}=yard,cx=(w-1)/2,cy=(h-1)/2;
 const ground=(x,y,width,depth,color,z)=>view.ground(x,y,width,depth,color,undefined,z);
 const ranges=view.range(w,h);
 ground(cx,lane,w,1.28,'#333f46',LEVEL.lane);
 for(const side of [-1,1])ground(cx,lane+side*.60,w,.035,'#d2b36a',LEVEL.paint);
 for(let x=Math.max(0,Math.floor(ranges.x0/2)*2);x<ranges.x1;x+=2)ground(x,lane,.64,.055,'#d2b36a',LEVEL.paint);
 // Perimeter markings do not extend into movement cells or block the crane.
 for(const side of [-1,1]){
  ground(cx,cy+side*(h/2-.10),w-.20,.045,'#8da0a1',LEVEL.paint);
  ground(cx+side*(w/2-.10),cy,.045,h-.27,'#8da0a1',LEVEL.paint);
 }
 const occupied=new Set(pairs.map(p=>p.right));
 for(const bay of yard.bays){
  if(!view.visible(bay.x,bay.y))continue;
  const color=BAY_COLORS[bay.id===target?1:occupied.has(bay.id)?2:0];
  ground(bay.x,bay.y,1.02,1.02,color,LEVEL.bay);
  ground(bay.x,bay.y,.90,.90,BAY_COLORS[3],LEVEL.bayInset);
  ground(bay.x,bay.y+.39,.63,.055,color,LEVEL.detail);
  view.label(bay.x,bay.y-.36,.055,'B'+bay.number,color);
 }
 for(const c of yard.cargo){
  if(!view.visible(c.x,c.y))continue;
  pad(c,CARGO_PAD);
 }
 function pad(point,layers){
  for(let i=0;i<layers.length;i++){
   const [size,paint]=layers[i];
   ground(point.x,point.y,size,size,paint,i?LEVEL.bayInset:LEVEL.bay);
  }
 }
 const s=yard.start;
 pad(s,START_PAD);
 // The slab shader filters the four-cell expansion joints. Keep the
 // markings in front and avoid one extra surface per visible joint.
 ground(cx,cy,w,h,'#52636a',LEVEL.concrete);
 view.label(s.x,s.y+.35,.06,'START','#b8ded5');
}
// Decorative dockside curbs and short bollards outside the playable yard.
// Keep the front edge open so it cannot hide cargo or the operator.
export function drawYardEdges(view,yard){
 function edge(x,y,parts){
  if(!view.visible(x,y,3))return;
  for(const [z,w,d,h,paint,mesh,material] of parts)view.model(x,y,z,w,d,h,paint,mesh,material);
 }
 for(let x=0;x<yard.width;x+=2)edge(x,-.76,BACK_EDGE);
 for(const x of [-.76,yard.width-.24])for(let y=0;y<yard.height;y+=3)edge(x,y,SIDE_EDGE);
}
