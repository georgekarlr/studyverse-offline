import {sampleTransfer} from './animation-playback.js';
// Read-only presentation. A crystal has one rendered instance while ownership changes.
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>Math.max(0,Math.min(1,t));
function destination(c,view,reduced,meshes){
 if(c.owner==='carried'){const p=view.player;return {x:p.x+.45,y:1.48,z:p.z+.25,sx:.23,sy:.36,sz:.23,angle:p.heading||0};}
 if(c.owner==='holder'){const h=view.holders.find(h=>h.id===c.holderId);return {x:h.x,y:.72,z:h.z,sx:.23,sy:.36,sz:.23,angle:0};}
 if(c.owner==='core'){
  const ring=Math.floor(c.slot/20),n=Math.min(20,view.crystals.length-ring*20),a=(c.slot%20)*Math.PI*2/Math.max(1,n),r=.87+ring*.105;
  return {x:Math.cos(a)*r,y:.41+ring*.14,z:Math.sin(a)*r,sx:.085,sy:.16,sz:.085,angle:a};
 }
 const a=c.heading||0,bob=reduced?0:.035*Math.abs(Math.sin(c.gait||0));
 return {x:c.x+Math.sin(a)*.35,y:1.08+bob,z:c.z+Math.cos(a)*.35,sx:.18,sy:.29,sz:.18,angle:a};
}
export function createCrystalPresentation(meshes){
 const cache=new Map();
 function frame(view,reduced){
  return view.crystals.map(c=>{
   const target=destination(c,view,reduced,meshes);let record=cache.get(c.id);
   if(!record){record={owner:c.owner,holderId:c.holderId,position:target,from:null,start:view.elapsed};cache.set(c.id,record);}
   else if(record.owner!==c.owner||record.holderId!==c.holderId){record.from={...record.position};record.start=view.elapsed;record.owner=c.owner;record.holderId=c.holderId;}
   let position=target,transition=0;
   if(record.from&&!reduced){
    const t=clamp((view.elapsed-record.start)/.23);
    if(t<1){transition=t;const [blend,lift]=sampleTransfer(meshes.answerCrystal,t);position={};for(const k of ['x','y','z','sx','sy','sz','angle'])position[k]=mix(record.from[k],target[k],blend);position.y+=lift;}
    else record.from=null;
   }else record.from=null;
   record.position=position;return {...c,...position,transition};
  });
 }
 return {frame,clear(){cache.clear();}};
}
