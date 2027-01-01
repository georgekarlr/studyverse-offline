import {BUFFER_DYNAMIC,VertexFormat,VertexBuffer} from 'playcanvas';

// Each visible copy costs one matrix. Keep capacity across frames, and only
// send the changed span, including copies that were previously outside it.
export function createInstances(device,instance,minimum=8){
  const format=VertexFormat.getDefaultInstancingFormat(device);
  let buffer,data,count=0,previous=0,first=Infinity,end=0,capacity=0;
  function next(){
    if(count===capacity){
      // Eight matrices fit in 512 bytes. A small reserve handles another
      // traffic lane or a group of newly visible tiles without reallocating.
      capacity=Math.max(minimum,capacity*2);
      const nextBuffer=new VertexBuffer(device,format,capacity,{usage:BUFFER_DYNAMIC});
      const nextData=new Float32Array(nextBuffer.lock());
      if(data)nextData.set(data);
      instance.setInstancing(nextBuffer);
      buffer?.destroy();
      buffer=nextBuffer;data=nextData;first=0;end=count+1;
    }
    return count++*16;
  }
  function set(i,value){
    const f=Math.fround(value);
    if(data[i]===f)return;
    data[i]=f;
    const index=i>>4;
    first=Math.min(first,index);end=Math.max(end,index+1);
  }
  function addY(x,y,z,w,h,d,angle){
    const i=next(),c=Math.cos(angle),s=Math.sin(angle);
    set(i,c*w);set(i+2,-s*w);set(i+5,h);
    set(i+8,s*d);set(i+10,c*d);
    set(i+12,x);set(i+13,y);set(i+14,z);set(i+15,1);
  }
  // Wheel spin is about the middle of a unit model with its origin at the base.
  function addZ(x,y,z,w,d,h,angle,spin){
    const i=next(),c=Math.cos(angle),s=Math.sin(angle),a=Math.cos(spin),b=Math.sin(spin);
    set(i,c*w);set(i+1,s*w);
    set(i+4,-s*a*d);set(i+5,c*a*d);set(i+6,b*d);
    set(i+8,s*b*h);set(i+9,-c*b*h);set(i+10,a*h);
    set(i+12,x-s*b*h*.5);set(i+13,y+c*b*h*.5);set(i+14,z+(1-a)*h*.5);set(i+15,1);
  }
  function flush(){
    const changed=end>0||previous!==count;
    if(end)buffer.unlock(first*64,(end-first)*64);
    instance.visible=count>0;
    instance.instancingCount=count;
    previous=count;count=end=0;first=Infinity;
    return changed;
  }
  function dispose(){instance.setInstancing(null);buffer?.destroy();}
  return {addY,addZ,flush,dispose,get count(){return count;}};
}
