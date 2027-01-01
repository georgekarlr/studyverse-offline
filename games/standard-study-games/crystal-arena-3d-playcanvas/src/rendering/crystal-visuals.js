import {sampleTransfer} from './animation-playback.js';

const components=['x','y','z','sx','sy','sz','angle'];
function place(out,x,y,z,sx,sy,angle){
 out.x=x;out.y=y;out.z=z;out.sx=out.sz=sx;out.sy=sy;out.angle=angle;
}
function destination(out,c,view,reduced){
 if(c.owner==='carried'){
  const p=view.player;
  return place(out,p.x+.45,1.48,p.z+.25,.23,.36,p.heading||0);
 }
 if(c.owner==='holder'){
  const h=view.holders[c.holderSlot];
  return place(out,h.x,.72,h.z,.23,.36,0);
 }
 if(c.owner==='core'){
  const ring=Math.floor(c.slot/20),n=Math.min(20,view.crystals.length-ring*20);
  const a=(c.slot%20)*Math.PI*2/Math.max(1,n),r=.87+ring*.105;
  return place(out,Math.cos(a)*r,.41+ring*.14,Math.sin(a)*r,.085,.16,a);
 }
 const a=c.heading||0,bob=reduced?0:.035*Math.abs(Math.sin(c.gait||0));
 place(out,c.x+Math.sin(a)*.35,1.08+bob,c.z+Math.cos(a)*.35,.18,.29,a);
}

// Reuse presentation slots within a question. Simulation snapshots remain
// read-only, including while a transfer is redirected by recovery.
export function createCrystalPresentation(meshes){
 const slots=[],visuals=[];
 function frame(view,reduced){
  visuals.length=view.crystals.length;
  for(let i=0;i<visuals.length;i++){
   const c=view.crystals[i],slot=slots[i]??={position:{},from:{},moving:false};
   const out=slot.position;
   if(out.id!==c.id||reduced)slot.moving=false;
   else if(out.owner!==c.owner||out.holderId!==c.holderId){
    for(const k of components)slot.from[k]=out[k];
    slot.start=view.elapsed;slot.moving=true;
   }
   out.id=c.id;out.slot=c.slot;out.letter=c.letter;out.owner=c.owner;out.holderId=c.holderId;
   destination(out,c,view,reduced);
   out.transition=0;
   if(slot.moving){
    const t=Math.max(0,(view.elapsed-slot.start)/.23);
    if(t<1){
     const [blend,lift]=sampleTransfer(meshes.answerCrystal,t);
     for(const k of components)out[k]=slot.from[k]+(out[k]-slot.from[k])*blend;
     out.y+=lift;out.transition=t;
    }else slot.moving=false;
   }
   out.transferring=slot.moving;
   visuals[i]=out;
  }
  return visuals;
 }
 return {frame,clear(){slots.length=visuals.length=0;}};
}
