// Steering and parking rules run locally. Traffic and impacts use the same simulation clock.
// Rendering is separate from the simulation and StudyVerse answer contract.
import {buildTrack,startingCar,stepDriving,parkingStatus,assistedRoute,driveAssisted} from './driving-physics.js';
import {createTraffic,moveTraffic} from './traffic-obstacles.js';
import {createScene3D} from './scene-3d.js';

export function createParkingLot({bays,canvas,scroller,onChange,onAssist,onCollision,onGraphics}){
  let graphicsReady=false;
  const scene=createScene3D(canvas,(ready,message)=>{graphicsReady=ready;clearInput();if(!ready)stopFrame();else if(!paused&&!locked){render();startFrame();}if(graphicsReady===ready)onGraphics?.(ready,message);});
  let track=null,vehicle=null,options=[],buttons=[],movingCars=[],locked=true,paused=false,cameraMode='chase',visualDt=0,resetView=true,wheelPhase=0;
  let waypoints=[],assistedIndex=-1,previousFrame=0,previousReport=0,lastGuide='',lastReady=false;
  const input={forward:false,reverse:false,left:false,right:false,brake:false};
  const commands=Object.keys(input);
  const clearInput=()=>{for(const key of commands)input[key]=false;};
  function snapshot(){
    const parking=track&&vehicle?parkingStatus(vehicle,track):{index:-1,ready:false,reason:'Start a drive to begin.'};
    return {car:vehicle,parking,assistedIndex,assisted:waypoints.length>0,locked,paused};
  }
  function render(now=0){
    if(!track||!vehicle)return;
    const parking=parkingStatus(vehicle,track);
    const anchors=scene.draw(track,vehicle,movingCars,parking,{dt:visualDt,reset:resetView,mode:cameraMode,braking:input.brake,steer:Number(input.right)-Number(input.left),wheelPhase});visualDt=0;resetView=false;
    const visible=[];
    buttons.forEach((button,index)=>{
      const point=anchors[index];
      const show=point&&!visible.some(p=>Math.abs(p.x-point.x)<45&&Math.abs(p.y-point.y)<45);
      if(button.hidden!==!show)button.hidden=!show;
      if(show){
        visible.push(point);
        const left=point.x+'px',top=point.y+'px';
        if(button.style.left!==left)button.style.left=left;
        if(button.style.top!==top)button.style.top=top;
      }
      button.classList.toggle('is-ready',parking.index===index&&parking.ready);
      button.classList.toggle('is-near',parking.index===index&&!parking.ready);
      const disabled=locked||paused||!graphicsReady;
      if(button.disabled!==disabled)button.disabled=disabled;
    });
    const guide=waypoints.length?'Driving to Bay '+(assistedIndex+1)+'. Move the joystick to take control.':parking.reason;
    if(guide!==lastGuide||parking.ready!==lastReady||now-previousReport>125){
      lastGuide=guide;lastReady=parking.ready;previousReport=now;
      onChange({...snapshot(),guide});
    }
  }
  function frame(now,present){
    if(locked||paused||!graphicsReady||!track||!vehicle)return;
    const dt=Math.min((now-(previousFrame||now))/1000,.05);
    previousFrame=now;visualDt=Math.min(.1,visualDt+Math.max(0,dt));
    if(waypoints.length){
      const next=driveAssisted(vehicle,waypoints,dt);
      vehicle=next.car;waypoints=next.waypoints;if(!waypoints.length)assistedIndex=-1;
    }else vehicle=stepDriving(vehicle,input,dt,track);
    wheelPhase=(wheelPhase+vehicle.speed*dt/8)%(Math.PI*2);
    if(moveTraffic(movingCars,dt,track,vehicle)){
      vehicle=startingCar(track);resetView=true;wheelPhase=0;clearInput();waypoints=[];assistedIndex=-1;onCollision?.();
    }
    if(present)render(now);
  }
  function stopFrame(){scene?.clock()?.stop();previousFrame=0;visualDt=0;}
  function startFrame(){if(!locked&&!paused&&graphicsReady)scene.clock().start(frame);}
  async function mount(offeredOptions,signal){
    lock();options=[...offeredOptions];track=buildTrack(options.length);vehicle=startingCar(track);resetView=true;wheelPhase=0;
    movingCars=createTraffic(track);
    buttons=options.map((option,index)=>{
      const button=document.createElement('button');button.type='button';button.className='bay-target';
      button.textContent=String(index+1);
      button.setAttribute('aria-label','Bay '+(index+1)+': '+option.text+'. Activate for assisted driving.');
      button.addEventListener('click',()=>assistTo(index));return button;
    });
    bays.replaceChildren(...buttons);
    lastGuide='';previousReport=0;lastReady=false;assistedIndex=-1;clearInput();waypoints=[];
    scene.resize();render();
    if(!graphicsReady||signal.aborted)return;
    await scene.warm();
    if(signal.aborted)return;
    locked=false;lastGuide='';render();startFrame();
  }
  function assistTo(index){
    if(locked||paused||!graphicsReady||!track||!vehicle||!Number.isInteger(index)||index<0||!options[index])return false;
    clearInput();waypoints=assistedRoute(vehicle,track,index);assistedIndex=index;
    onAssist(index+1);render();startFrame();return true;
  }
  function setDrive(key,held){
    if(!Object.hasOwn(input,key))return;
    if(locked||paused||!graphicsReady){input[key]=false;return;}
    input[key]=Boolean(held);
    if(held&&waypoints.length){waypoints=[];assistedIndex=-1;}
    // The single animation loop renders the complete merged input state.
  }
  function setPaused(next){
    paused=Boolean(next);
    if(paused){clearInput();stopFrame();}else startFrame();
    render();
  }
  function reset(){
    if(locked||paused||!track)return;
    vehicle=startingCar(track);resetView=true;wheelPhase=0;waypoints=[];assistedIndex=-1;clearInput();render();startFrame();
  }
  function parkingChoice(){
    if(locked||paused||!graphicsReady||!track||!vehicle)return null;
    const status=parkingStatus(vehicle,track);return status.ready?options[status.index].id:null;
  }
  function lock(){
    locked=true;clearInput();waypoints=[];assistedIndex=-1;stopFrame();
    for(const button of buttons)button.disabled=true;
  }
  function park(){const id=parkingChoice();if(id===null)return null;lock();render();return id;}
  const onResize=()=>{scene.resize();render();};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(onResize):null;
  if(observer)observer.observe(scroller);else window.addEventListener('resize',onResize);
  return {prepare:scene.prepare,mount,dispose(){lock();observer?.disconnect();window.removeEventListener('resize',onResize);scene.dispose();},setCamera(mode){cameraMode=mode==='overhead'?'overhead':'chase';resetView=true;render();},setDrive,releaseControls:clearInput,setPaused,reset,parkingChoice,park,lock,assistTo,
    canPark:()=>parkingChoice()!==null,canDrive:()=>graphicsReady&&!locked&&!paused&&Boolean(track&&vehicle),state:snapshot};
}
