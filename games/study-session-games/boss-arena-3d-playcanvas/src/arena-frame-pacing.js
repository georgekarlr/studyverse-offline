// One active draw per available browser presentation callback, as in
// Crystal Arena. No independent FPS deadline or display divisor.
export function createFramePacing(){
 let lastIdle=-Infinity,liveBefore=false,last=null,mean=1/60;
 return {reset(){lastIdle=-Infinity;liveBefore=false;last=null;mean=1/60;},targetSeconds:()=>mean,shouldRender(now,{active,cameraOpen,victory}){
  if(!Number.isFinite(now))return false;
  const live=Boolean(active||cameraOpen||victory);
  if(live){if(liveBefore&&last!==null){const dt=(now-last)/1000;if(dt>=.004&&dt<=.018)mean=mean*.9+dt*.1;}else mean=1/60;liveBefore=true;last=now;return true;}
  if(liveBefore){lastIdle=-Infinity;liveBefore=false;last=null;}
  if(now-lastIdle<125)return false;lastIdle=now;return true;
 }};
}
