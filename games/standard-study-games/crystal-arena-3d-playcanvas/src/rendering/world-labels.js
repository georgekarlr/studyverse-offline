import {Vec3} from 'playcanvas';

// Project in CSS pixels. Reuse visible slots across camera moves and questions,
// so a new host choice ID never retains a previous target or creates a new node.
export function createWorldLabels(container){
 const point=new Vec3(),screen=new Vec3(),slots=[];
 let camera,width,height,count=0,visible=0;
 function begin(view,w,h){
  camera=view;width=w;height=h;count=0;
 }
 function label(text,x,y,z,tone,kind,id){
  const p=camera.worldToScreen(point.set(x,y,z),screen,width,height);
  if(!(p.z>0 && p.x>=-.025*width && p.x<=1.025*width && p.y>=-.025*height && p.y<=1.025*height))return;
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
  const left=Math.round(p.x),top=Math.round(p.y);
  if(slot.x!==left||slot.y!==top){
   slot.x=left;slot.y=top;
   node.style.transform='translate('+left+'px,'+top+'px) translate(-50%,-50%)';
  }
  if(node.hidden)node.hidden=false;
 }
 function golem(crystal,ground,aimed){
  // Keep the remaining hit count visible on short screens without a wide badge.
  const compact=height<=420&&!aimed;
  const text=compact?crystal.letter+'·'+ground.hitsLeft:crystal.letter+' · '+ground.hitsLeft+'/5';
  label(text,ground.x,1.96,ground.z,aimed?'target':'neutral','attack',crystal.id);
 }
 function finish(){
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
 function hide(){count=0;finish();}
 function clear(){count=visible=slots.length=0;container.replaceChildren();}
 return {begin,label,golem,finish,pick,hide,clear};
}
