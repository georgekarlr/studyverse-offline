// Animate at the display cadence. A static panel needs just one settled
// view and another only if the surface changes or graphics recover.
export function createFramePacing(){
 let dirty=true,revision,width,height;
 return {
  reset(){dirty=true;},
  shouldRender(now,{active,cameraOpen,victory,revision:next,rect}){
   if(!Number.isFinite(now))return false;
   const resized=width!==rect?.width||height!==rect?.height;
   width=rect?.width;height=rect?.height;
   if(active||cameraOpen||victory){dirty=true;return true;}
   // PlayCanvas reads the CSS rectangle before ResizeObserver queues the
   // backing resize. Keep the parked image until the next stable tick.
   if(resized){dirty=true;return false;}
   if(!dirty&&revision===next)return false;
   dirty=false;revision=next;return true;
  }
 };
}
