// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/private-layout-throttle.mjs
/** Coalesce layout reads without losing the last one-off DOM change.
 * Native isolated-frame timing only. No guest timers, data, or DOM access.
 */
export function createTrailingLayoutThrottle(
 measure,
 {now=()=>performance.now(),schedule=(callback,delay)=>setTimeout(callback,delay),
  cancel=handle=>clearTimeout(handle),intervalMs=250}={}
) {
 if(typeof measure!=='function'||typeof now!=='function'||
    typeof schedule!=='function'||typeof cancel!=='function'||
    !Number.isFinite(intervalMs)||intervalMs<1)
  throw new TypeError('Invalid layout measurement scheduler');
 let lastMeasure=-Infinity;
 let timer=null;
 let closed=false;

 function request(force=false) {
  if(closed)return false;
  const at=now();
  if(!Number.isFinite(at))return false;
  const remaining=intervalMs-(at-lastMeasure);
  if(!force&&remaining>0) {
   if(timer===null){
    timer=schedule(()=>{
     timer=null;
     // Delayed browser timers cannot grant untrusted code a new clock.
     request(true);
    },Math.max(1,Math.ceil(remaining)));
   }
   return false;
  }
  if(timer!==null){
   cancel(timer);
   timer=null;
  }
  lastMeasure=at;
  measure();
  return true;
 }

 return Object.freeze({
  request,
  dispose(){
   if(closed)return;
   closed=true;
   if(timer!==null)cancel(timer);
   timer=null;
  }
 });
}
