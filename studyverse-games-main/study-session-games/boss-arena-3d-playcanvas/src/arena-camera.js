// Session-local camera settings. No storage or host mutations.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
const wrap=value=>((value+180)%360+360)%360-180;
const RAD=Math.PI/180;
const modes=['crystal','follow','free','frame','auto','guardian'];
const defaults=Object.freeze({mode:'crystal',yaw:0,angle:45,distance:100,sensitivity:100});
export function createArenaCamera(){
  let state={...defaults};
  function set(patch={}){
    const mode=modes.includes(patch.mode)?patch.mode:state.mode;
    const switching=(mode==='crystal')!==(state.mode==='crystal');
    const angle=switching?(mode==='crystal'?defaults.angle:26):state.angle;
    state={mode,yaw:wrap(finite(patch.yaw,state.yaw)),angle:clamp(finite(patch.angle,angle),15,65),distance:clamp(finite(patch.distance,state.distance),75,180),sensitivity:clamp(finite(patch.sensitivity,state.sensitivity),25,175)};
    return view();
  }
  function view(){return {...state,orbit:state.yaw*RAD,tilt:state.angle*RAD};}
  return {view,orbit:()=>state.yaw*RAD,set,reset:()=>set(defaults),rotate(degrees,elevation=0){const scale=state.sensitivity/100;return set({yaw:state.yaw+finite(degrees,0)*scale,angle:state.angle+finite(elevation,0)*scale});}};
}
export function cameraRelativeMovement(x,z,orbit,out={}){
  const n=Math.max(1,Math.hypot(x,z));x/=n;z/=n;
  const c=Math.cos(orbit),s=Math.sin(orbit);out.x=x*c+z*s;out.z=-x*s+z*c;return out;
}
// Keep the hero inside the central part of the 60 degree vertical field of
// view, even on portrait screens or immediately after a player teleport.
function constrainCrystal(target,player,settings,distance,aspect){
  const sin=Math.sin(settings.orbit),cos=Math.cos(settings.orbit);
  const dx=player.x-target.x,dz=player.z-target.z;
  const up=Math.sin(settings.tilt),flat=Math.cos(settings.tilt);
  const depth=distance/flat,halfHeight=1.55;
  const slope=.76*Math.tan(Math.PI/6);
  const forwardLimit=Math.max(0,(slope*(depth-halfHeight*up)-halfHeight*flat)/(up+slope*flat));
  const forward=clamp(dx*sin+dz*cos,-forwardLimit,forwardLimit);
  const sideLimit=Math.max(0,(depth-forward*flat-halfHeight*up)*aspect*slope-.45);
  const side=clamp(dx*cos-dz*sin,-sideLimit,sideLimit);
  target.x=player.x-forward*sin-side*cos;
  target.z=player.z-forward*cos+side*sin;
}
export function cameraPlacement(settings,anchor,boss,portrait,framing=null,aspect=portrait ? .56 : 1.78){
  const mode=settings.mode,target={x:anchor.x,z:anchor.z};
  let distance=(portrait?8.8:7.3)*settings.distance/100;
  if(mode==='crystal'){
    distance=(portrait?9.4:7.6)*settings.distance/100;
    target.x*=.65;target.z*=.65;
    if(framing)framing.track(target);
    constrainCrystal(target,anchor,settings,distance,aspect);
  }
  if(mode==='auto'||mode==='guardian'||mode==='frame'){
    const focus=framing?framing.focus(boss):boss;
    const dx=focus.x-anchor.x,dz=focus.z-anchor.z,separation=Math.hypot(dx,dz);
    const desired=mode==='auto'
      ?{blend:clamp(.18+separation*.045,.18,.50),extra:clamp((separation-2)*.38,0,5)}
      :mode==='guardian'?{blend:.64,extra:clamp(separation*.43,0,6)}
      :{blend:.5,extra:Math.min(5,separation*.3)};
    const framed=framing?framing.update(desired):desired;
    target.x+=dx*framed.blend;
    target.z+=dz*framed.blend;
    distance+=framed.extra;
  }
  return {eye:[target.x+Math.sin(settings.orbit)*distance,1.55+Math.tan(settings.tilt)*distance,target.z+Math.cos(settings.orbit)*distance],target};
}
export function createCameraFraming(){
  let dt=0,snap=true,previousMode=null;
  const point={x:0,z:0},value={blend:0,extra:0};
  function prepare(seconds,reduced,mode){
    dt=clamp(seconds||0,0,.1);
    snap=reduced||previousMode!==mode||(dt===0&&mode!=='crystal');
    previousMode=mode;
  }
  function track(target){
    // Match Crystal Arena's time-based follow. Settle exactly so stationary
    // scenes can reuse visibility results even while the guardian is moving.
    const dx=target.x-point.x,dz=target.z-point.z;
    if(snap||Math.abs(dx)+Math.abs(dz)<.0001){
      point.x=target.x;point.z=target.z;
    }else{
      const a=1-Math.exp(-8*dt);
      point.x+=dx*a;point.z+=dz*a;
    }
    target.x=point.x;target.z=point.z;
  }
  function focus(boss){
    // Limit how fast a teleport can move the camera. Only this target
    // is filtered, so the actual landing and attack cues stay in sync.
    const dx=boss.x-point.x,dz=boss.z-point.z;
    const gap=Math.hypot(dx,dz);
    const amount=snap||gap<.001?1:Math.min(1-Math.exp(-12*dt),12*dt/gap);
    point.x+=dx*amount;
    point.z+=dz*amount;
    return point;
  }
  function update(target){
    const a=snap?1:1-Math.exp(-6*dt);
    value.blend+=(target.blend-value.blend)*a;
    value.extra+=(target.extra-value.extra)*a;
    return value;
  }
  return {prepare,track,focus,update};
}
export function createCameraPanel(camera,onClose){
  const root=document.createElement('section');root.className='ba-camera-panel';root.hidden=true;root.setAttribute('aria-label','Camera configuration');root.setAttribute('role','region');root.tabIndex=-1;
  const header=document.createElement('header'),heading=document.createElement('strong'),close=document.createElement('button');
  heading.textContent='Camera';close.type='button';close.textContent='Done';close.onclick=onClose;header.append(heading,close);root.append(header);
  const mode=document.createElement('select');mode.setAttribute('aria-label','Camera mode');
  for(const [value,label] of [['crystal','Crystal follow'],['follow','Classic · Follow player'],['free','Free orbit'],['frame','Frame player and guardian'],['auto','Automatic framing'],['guardian','Guardian focus']]){const option=document.createElement('option');option.value=value;option.textContent=label;mode.append(option);}
  const modeField=document.createElement('label');modeField.textContent='View';modeField.append(mode);root.append(modeField);mode.onchange=()=>{camera.set({mode:mode.value});sync();};
  const fields=[];
  for(const [key,name,min,max,step,unit] of [['yaw','Rotation',-180,179,1,'°'],['angle','Elevation',15,65,1,'°'],['distance','Distance',75,180,5,'%'],['sensitivity','Sensitivity',25,175,5,'%']]){
    const field=document.createElement('label'),caption=document.createElement('span'),value=document.createElement('output'),slider=document.createElement('input');
    caption.textContent=name;slider.type='range';slider.min=String(min);slider.max=String(max);slider.step=String(step);slider.setAttribute('aria-label','Camera '+name.toLowerCase());slider.oninput=()=>{camera.set({[key]:Number(slider.value)});sync();};
    field.append(caption,value,slider);root.append(field);fields.push({key,value,slider,unit});
  }
  const reset=document.createElement('button');reset.type='button';reset.textContent='Reset camera';reset.onclick=()=>{camera.reset();sync();};root.append(reset);
  const hint=document.createElement('p');hint.textContent='Arena paused while adjusting. The study timer may continue. Crystal follow gives a higher, smoother view. Classic keeps your hero centered. Neither zooms during guardian attacks. Rotate with Q or E, or drag during play.';root.append(hint);
  function sync(){const v=camera.view();mode.value=v.mode;for(const {key,value,slider,unit} of fields){slider.value=String(Math.round(v[key]));value.textContent=Math.round(v[key])+unit;slider.setAttribute('aria-valuetext',value.textContent);slider.style.setProperty('--slider-progress',((Number(slider.value)-Number(slider.min))/(Number(slider.max)-Number(slider.min))*100)+'%');}}
  return {root,open(){sync();root.hidden=false;root.scrollTop=0;mode.focus({preventScroll:true});},close(){root.hidden=true;},sync};
}
