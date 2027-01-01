import {Vec3} from 'playcanvas';

// Project in CSS pixels. Reuse visible slots across camera moves and questions,
// so a new host choice ID never retains a previous target or creates a new node.
export function createWorldLabels(container){
 const point=new Vec3(),screen=new Vec3(),slots=[],distant=[];
 let camera,width,height,focus,count=0,visible=0,queued=0;
 function begin(view,w,h,player,total=0){
  camera=view;width=w;height=h;count=queued=0;
  focus=total>12?player:null;
 }
 function label(text,x,y,z,tone,kind,id){
  const p=camera.worldToScreen(point.set(x,y,z),screen,width,height);
  if(!(p.z>0 && p.x>=-.025*width && p.x<=1.025*width && p.y>=-.025*height && p.y<=1.025*height))return;
  const left=Math.round(p.x),top=Math.round(p.y);
  // Reserve space for landmarks and every usable target. Four world units
  // covers the longest interaction (a 3.4-unit attack) plus a small margin.
  if(focus&&tone!=='target'&&(kind==='attack'||kind==='holder')&&
    (x-focus.x)**2+(z-focus.z)**2>16){
   if(top<Math.min(92,height*.16)||Math.min(left,width-left)<10+5*text.length)return;
   const item=distant[queued]??(distant[queued]={});
   queued++;
   item.x=left;item.y=top;item.text=text;item.tone=tone;item.kind=kind;item.id=id;
   return;
  }
  show(text,left,top,tone,kind,id);
 }
 function show(text,left,top,tone,kind,id){
  let slot=slots[count++];
  if(!slot){
   const node=document.createElement('span');
   node.className='ca-world-label';
   container.append(node);
   slot={node};
   slots.push(slot);
  }
  const {node}=slot;
  slot.kind=kind;slot.id=id;
  if(slot.text!==text){slot.text=text;node.textContent=text;}
  if(slot.tone!==tone){slot.tone=tone;node.dataset.tone=tone;}
  if(slot.x!==left||slot.y!==top){
   slot.x=left;slot.y=top;
   node.style.transform='translate('+left+'px,'+top+'px) translate(-50%,-50%)';
  }
  if(node.hidden)node.hidden=false;
 }
 function golem(crystal,ground,aimed){
  // Keep the remaining hit count visible on short screens without a wide badge.
  const compact=(height<=420||focus)&&!aimed;
  const text=compact?crystal.letter+'·'+ground.hitsLeft:crystal.letter+' · '+ground.hitsLeft+'/5';
  label(text,ground.x,1.96,ground.z,aimed?'target':'neutral','attack',crystal.id);
 }
 function finish(){
  // Estimate badge bounds in CSS pixels without forcing a layout read.
  outer:for(let i=0;i<queued;i++){
   const item=distant[i];
   for(let j=0;j<count;j++){
    const slot=slots[j];
    if(Math.abs(slot.y-item.y)<28&&Math.abs(slot.x-item.x)<18+5*(slot.text.length+item.text.length))continue outer;
   }
   show(item.text,item.x,item.y,item.tone,item.kind,item.id);
  }
  for(let i=count;i<visible;i++)slots[i].node.hidden=true;
  visible=count;
 }
 function pick(x,y){
  if(!visible)return null;
  const bounds=container.getBoundingClientRect();
  const sx=bounds.width/width,sy=bounds.height/height;
  let best=null,distance=36*36;
  for(let i=0;i<visible;i++){
   const slot=slots[i];
   if(!slot.kind)continue;
   const dx=x-bounds.left-slot.x*sx,dy=y-bounds.top-slot.y*sy,d=dx*dx+dy*dy;
   if(d<distance){distance=d;best=slot;}
  }
  return best?{kind:best.kind,id:best.id}:null;
 }
 function hide(){count=queued=0;finish();}
 function clear(){focus=null;queued=count=visible=slots.length=distant.length=0;container.replaceChildren();}
 return {begin,label,golem,finish,pick,hide,clear};
}
