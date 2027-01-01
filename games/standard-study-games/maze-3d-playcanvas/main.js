import {bindKeyboard} from './game-keyboard.js';
import {createMazeScene} from './maze-scene.js';
import {gameplayKey,nativeActivation,restoreGameFocus} from './keyboard-controls.js';
import {setText,setMeter,setPressed,setTone} from './hud-view.js';
import {mountInterface} from './interface.js';

export function renderGame(ctx){
 const mount=mountInterface(ctx.container);
// Maze Quest: renderer-only Multiple Choice module. Host owns checking and feedback.
function buildWorld(seed){
 const size=21,start={x:11,y:11},gates=[{x:1,y:1},{x:19,y:1},{x:1,y:19},{x:19,y:19}];
 let state=seed>>>0;
 const random=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n;};
 const shuffle=items=>{for(let i=items.length-1;i>0;i--){const j=random(i+1);const t=items[i];items[i]=items[j];items[j]=t;}return items;};
 const grid=Array.from({length:size},()=>Array(size).fill('#'));
 const steps=[[1,0],[-1,0],[0,1],[0,-1]],key=(x,y)=>x+','+y,stack=[start];
 grid[start.y][start.x]='.';
 while(stack.length){
  const c=stack[stack.length-1];
  const choices=shuffle(steps.slice()).map(([dx,dy])=>({x:c.x+2*dx,y:c.y+2*dy,dx,dy})).filter(n=>n.x>0&&n.x<size-1&&n.y>0&&n.y<size-1&&grid[n.y][n.x]==='#');
  if(!choices.length){stack.pop();continue;}
  const n=choices[0];grid[c.y+n.dy][c.x+n.dx]='.';grid[n.y][n.x]='.';stack.push({x:n.x,y:n.y});
 }
 const loops=[];
 for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
  if(grid[y][x]!=='#')continue;
  if((x%2===0&&y%2===1&&grid[y][x-1]==='.'&&grid[y][x+1]==='.')||(y%2===0&&x%2===1&&grid[y-1][x]==='.'&&grid[y+1][x]==='.'))loops.push({x,y});
 }
 for(const c of shuffle(loops).slice(0,6))grid[c.y][c.x]='.';
 grid[start.y][start.x]='S';for(const c of gates)grid[c.y][c.x]='G';
 // Every gate remains reachable through the generated corridors.
 return {size,grid,start,gates};
}
const pageSize=4;
let cameraCols=9,cameraRows=9;
const compass=["NW","NE","SW","SE"];
const get=id=>document.querySelector('#'+id);
const ui={game:get('game-screen'),probe:get('viewport-probe'),field:get('maze-field'),canvas:get('maze-world'),options:get('options'),question:get('question'),progress:get('progress'),status:get('status'),play:get('play-area'),page:get('page-info'),modal:get('question-modal'),info:get('info'),close:get('close-question'),resume:get('resume'),confirm:get('confirm'),previous:get('previous'),next:get('next'),reset:get('reset'),exit:get('exit'),map:get('map'),mapModal:get('map-modal'),mapView:get('map-view'),mapClose:get('close-map'),mapResume:get('map-resume'),newMaze:get('new-maze')};
const directions=[
 {button:get('up'),dx:0,dy:-1,keys:['arrowup','w']},
 {button:get('down'),dx:0,dy:1,keys:['arrowdown','s']},
 {button:get('left'),dx:-1,dy:0,keys:['arrowleft','a']},
 {button:get('right'),dx:1,dy:0,keys:['arrowright','d']}
];
const optionRows=[];
let boardReady=false;
let renderScene=null;
let graphicsReady=false,item=null,options=[],world=null,page=0,position=null,moves=0;
let explored=new Set(),phase='loading',overlay='',overlayFocus=null;
let targetId=null,targetDistances=new Map();
let held=null;
const keyOf=(x,y)=>x+','+y;
const activeOptions=()=>options.slice(page*pageSize,(page+1)*pageSize);
const activeCount=()=>Math.max(0,Math.min(pageSize,options.length-page*pageSize));
function atGate(x,y){
 for(let i=0;i<world.gates.length;i++){
  const gate=world.gates[i];
  if(gate.x===x&&gate.y===y)return i;
 }
 return -1;
}
function currentOption(){
 const index=atGate(position.x,position.y);
 return index>=0&&index<activeCount()?options[page*pageSize+index]:null;
}
function gateNumber(i){return page*pageSize+i+1;}
function targetIndex(){
 const count=activeCount(),start=page*pageSize;
 for(let i=0;i<count;i++)if(options[start+i].id===targetId)return i;
 return -1;
}
function targetGate(){return world.gates[targetIndex()]||null;}
// Navigation distance only; never read an answer key or judge correctness.
function distanceField(grid,goal){
 const key=(x,y)=>x+','+y,distances=new Map([[key(goal.x,goal.y),0]]),queue=[goal];
 for(let i=0;i<queue.length;i++){
  const c=queue[i],distance=distances.get(key(c.x,c.y));
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const x=c.x+dx,y=c.y+dy,k=key(x,y);
   if(!grid[y]?.[x]||grid[y][x]==='#'||distances.has(k))continue;
   distances.set(k,distance+1);queue.push({x,y});
  }
 }
 return distances;
}
function refreshTarget(){
 targetDistances=new Map();const gate=targetGate();if(!gate)return;
 targetDistances=distanceField(world.grid,gate);
}
function bearing(gate){
 const dy=gate.y-position.y,dx=gate.x-position.x;
 return (dy<0?'N':dy>0?'S':'')+(dx<0?'W':dx>0?'E':'')||'HERE';
}
function shortChoice(text){return text.length>32?text.slice(0,29)+'...':text;}
function navigationMessage(){
 const choice=currentOption();if(choice)return 'Portal '+gateNumber(atGate(position.x,position.y))+': '+shortChoice(choice.text);
 const gate=targetGate();if(!gate)return 'Open Q&A to choose a gate. Dodge flying arrows.';
 const n=targetDistances.get(keyOf(position.x,position.y));
 return 'Target '+gateNumber(targetIndex())+' '+bearing(gate)+(n===undefined?' | Check map':' | '+n+' steps');
}
function trackOption(index){
 if(phase!=='playing'||overlay!=='question')return;
 const option=activeOptions()[index];if(!option)return;
 targetId=option.id;refreshTarget();closeOverlay();
}
function available(x,y){const c=world.grid[y]?.[x];return !!c&&c!=='#';}
function canMove(){return graphicsReady&&phase==='playing'&&!overlay&&!document.hidden;}
function announce(message){if(ui.status.textContent!==message)ui.status.textContent=message;}
function updateText(el,value){if(el.textContent!==value)el.textContent=value;}
function updateClass(el,value){if(el.className!==value)el.className=value;}
function setHidden(el,value){if(el.hidden!==value)el.hidden=value;}
function setDisabled(el,value){if(el.disabled!==value)el.disabled=value;}
// Fictional arcade sprite layer. All coordinates are in maze game units.
// Independent animation never modifies the terrain or the StudyVerse SDK.
const ARROW_PERIOD_MS=2000,ARROW_FLIGHT_MS=1750;
function createArrowFlight(center,view,rng=Math.random){
 const side=Math.floor(rng()*4),halfW=view.width/2,halfH=view.height/2;
 // Random screen lane; no tracking or steering toward the player.
 const lane=(rng()*0.88-0.44);
 const horizontal=side<2;
 const reverse=side===1||side===3;
 const span=(horizontal?halfW:halfH)+1;
 const offset=lane*(horizontal?view.height:view.width);
 const start=horizontal?{x:center.x+(reverse?span:-span),y:center.y+offset}:{x:center.x+offset,y:center.y+(reverse?span:-span)};
 const end=horizontal?{x:center.x+(reverse?-span:span),y:start.y}:{x:start.x,y:center.y+(reverse?-span:span)};
 return {start,end,rotation:[0,180,90,270][side],age:0,x:start.x,y:start.y,previousX:start.x,previousY:start.y};
}
function createArrowHazard(){
 let elapsed=0,arrow=null;
 return {
  reset(){elapsed=0;arrow=null;},
  current(){return arrow;},
  step(dt,center,view,rng=Math.random){
   if(!(dt>0))return arrow;
   if(arrow){
    arrow.previousX=arrow.x;arrow.previousY=arrow.y;
    arrow.age+=dt;
    const fraction=Math.min(1,arrow.age/ARROW_FLIGHT_MS);
    arrow.x=arrow.start.x+(arrow.end.x-arrow.start.x)*fraction;
    arrow.y=arrow.start.y+(arrow.end.y-arrow.start.y)*fraction;
    if(fraction===1)arrow=null;
   }
   elapsed+=dt;
   if(elapsed>=ARROW_PERIOD_MS){
    elapsed%=ARROW_PERIOD_MS;
    arrow=createArrowFlight(center,view,rng);
   }
   return arrow;
  },
  hit(p,swept=false){
   if(!arrow)return false;
   // Generous arcade overlap check, including positions between game frames.
   const px=swept?arrow.previousX:arrow.x,py=swept?arrow.previousY:arrow.y;
   const dx=arrow.x-px,dy=arrow.y-py,length=dx*dx+dy*dy;
   const u=length?Math.max(0,Math.min(1,((p.x-px)*dx+(p.y-py)*dy)/length)):0;
   return Math.abs(p.x-(px+dx*u))<.42&&Math.abs(p.y-(py+dy*u))<.42;
  }
 };
}
const arrows=createArrowHazard();
let hazardLast=null;

function arrowViewport(){
 const cell=boardWidth/cameraCols;
 if(!(cell>0)||lastWidth<=0||lastHeight<=0)return null;
 const h=nativeFull?lastHeight:gameHeight;
 return {cell,width:lastWidth/cell,height:h/(cell*.76),pixelWidth:lastWidth,pixelHeight:h};
}
function renderProjectiles(dt=0){
 const v=arrowViewport();
 if(!world||!position||!v)return;
 renderScene({world,position,cell:v.cell,tileView,hazard:arrows.current(),dt:dt/1000,instant:Boolean(overlay)||phase!=='playing'});
}
function projectileHit(swept=false){
 // Retain the protected START and answer gates from the previous version.
 return world.grid[position.y]?.[position.x]==='.'&&arrows.hit(position,swept);
}
let pendingVisualMs=0;
function tickHazards(dt,present){
 const v=arrowViewport();
 if(!v||!canMove()||document.hidden)return;
 arrows.step(dt,position,v);
 if(projectileHit(true)){resetPlayer('Arrow hit — back to START. Moves reset to 0.');return;}
 pendingVisualMs=Math.min(100,pendingVisualMs+dt);
 if(present){renderProjectiles(pendingVisualMs);pendingVisualMs=0;}
}
function hazardAnimation(stamp,present){
 if(!canMove()||document.hidden)return;
 if(held)holdFrame(stamp);
 if(hazardLast!==null)tickHazards(Math.max(0,Math.min(100,stamp-hazardLast)),present);
 hazardLast=stamp;
}
function startHazards(){
 if(canMove()&&!document.hidden)renderScene.clock().start(hazardAnimation);
}
function stopHazards(){
 renderScene?.clock()?.stop();
 pendingVisualMs=0;
 hazardLast=null;
}
function makeBoard(cols,rows){
 cameraCols=cols;cameraRows=rows;boardReady=true;
}
function makeOptions(){
 for(let i=0;i<pageSize;i++){const el=document.createElement('button');el.className='option';el.setAttribute('type','button');el.addEventListener('click',()=>trackOption(i));optionRows.push(el);ui.options.append(el);}
}
// Observe only the independent viewport probe, not the board or a field whose
// height we may change. Defer all layout writes outside ResizeObserver delivery.
// Native hosts use CSS viewport height; the scoped player keeps its bounded fallback.
let nativeFull=null,gameHeight=0,boardWidth=0,boardHeight=0;
let resizeFrame=null,resizeObserver=null,lastWidth=0,lastHeight=0;
let watching=false;
function cameraShape(ratio){
 // Odd grids keep the hero centered and respect the 81-tile mirror budget.
 const shapes=[[3,19],[5,13],[7,11],[9,9],[11,7],[13,5],[19,3]];
 let best=shapes[0],error=Infinity;
 for(const shape of shapes){
  const difference=Math.abs(Math.log((shape[0]/shape[1])/ratio));
  if(difference<error){best=shape;error=difference;}
 }
 return best;
}
function viewportSize(){
 const w=ui.probe.clientWidth||ui.field.clientWidth;
 const h=ui.probe.clientHeight||ui.field.clientHeight;
 return {w,h};
}
function fitBoard(){
 const {w,h:viewport}=viewportSize();
 if(w<=0||viewport<=0)return;
 if(nativeFull===null){
  if(ui.game.clientHeight<=0)return;
  nativeFull=ui.game.clientHeight>=viewport*0.95;
 }
 // Avoid any explicit height write in the native browser. In the isolated
 // player only, preserve the existing reserved height for trusted host chrome.
 const h=nativeFull?viewport:Math.max(100,viewport-(w<=320?90:70));
 if(w===lastWidth&&viewport===lastHeight&&boardReady)return;
 lastWidth=w;lastHeight=viewport;
 if(!nativeFull&&gameHeight!==h){gameHeight=h;ui.game.style.height=h+'px';}
 const [cols,rows]=cameraShape(w/h);
 const changed=!boardReady||cameraCols!==cols||cameraRows!==rows;
 if(changed)makeBoard(cols,rows);
 const cell=Math.max(32,Math.ceil(Math.max(w/cols,h/(rows*.76))));
 const width=cell*cols,height=cell*rows;
 boardWidth=width;boardHeight=height;
 if(world&&changed){reveal();paintMaze();}
 else if(world)renderProjectiles();
}
function scheduleFit(){
 if(!watching||resizeFrame!==null)return;
 const {w,h}=viewportSize();
 if(w===lastWidth&&h===lastHeight&&boardReady)return;
 // Apply layout changes outside the ResizeObserver notification.
 resizeFrame=renderScene.clock().app.once('update',()=>{resizeFrame=null;if(watching)fitBoard();});
}
function watchField(){
 if(watching)return;
 watching=true;
 fitBoard();
 if(typeof ResizeObserver==='function'){
  resizeObserver=new ResizeObserver(scheduleFit);
  resizeObserver.observe(ui.probe);
 }
 mount.listen(window,'resize',scheduleFit);
}
function stopWatching(){
 watching=false;
 if(resizeObserver){resizeObserver.disconnect();resizeObserver=null;}
 if(resizeFrame!==null){
  resizeFrame.off();
  resizeFrame=null;
 }
 window.removeEventListener('resize',scheduleFit);
}
function reveal(){
 const hx=Math.floor(cameraCols/2),hy=Math.floor(cameraRows/2);
 for(let y=position.y-hy;y<=position.y+hy;y++)for(let x=position.x-hx;x<=position.x+hx;x++)
  if(x>=0&&y>=0&&x<world.size&&y<world.size)explored.add(keyOf(x,y));
}
// Read-only descriptors for the repeated cells. Gate labels remain live.
const tiles={empty:['void',''],player:['player','P'],stone:['stone',''],wall:['wall',''],start:['start','S'],floor:['floor','']};
function tileView(x,y,includePlayer=true){
 const kind=world.grid[y]?.[x];
 if(!kind)return tiles.empty;
 if(includePlayer&&x===position.x&&y===position.y)return tiles.player;
 if(kind==='#')return world.grid[y+1]?.[x]==='#'?tiles.stone:tiles.wall;
 const index=atGate(x,y);
 if(index>=0&&index<activeCount())return [index===targetIndex()?'target':'gate',String(gateNumber(index))];
 if(kind==='S')return tiles.start;
 return tiles.floor;
}
function paintMaze(){renderProjectiles();}
function paintOptions(){
 const active=activeOptions();
 for(let i=0;i<optionRows.length;i++){
  const row=optionRows[i],option=active[i],tracked=option&&option.id===targetId;
  setHidden(row,!option);setDisabled(row,!option||phase!=='playing'||overlay!=='question');
  updateClass(row,tracked?'option selected':'option');setPressed(row,tracked);
  updateText(row,option?(tracked?'Tracking ':'Gate ')+gateNumber(i)+' ['+compass[i]+'] '+option.text:'');
 }
 updateText(ui.page,'Track a destination | Gates '+(page*pageSize+1)+'-'+(page*pageSize+active.length)+' of '+options.length);
 setHidden(ui.previous,options.length<=pageSize);setHidden(ui.next,options.length<=pageSize);
 setDisabled(ui.previous,phase!=='playing'||overlay!=='question'||page===0);
 setDisabled(ui.next,phase!=='playing'||overlay!=='question'||(page+1)*pageSize>=options.length);
}
function paintMap(){
 if(overlay!=='map')return;
 const lines=[];
 for(let y=0;y<world.size;y++){
  const line=[];
  for(let x=0;x<world.size;x++){
   const gate=atGate(x,y);
   if(!explored.has(keyOf(x,y))){line.push(gate>=0&&gate<activeCount()?String(gateNumber(gate)).padEnd(2,' '):'? ');continue;}
   const [name,label]=tileView(x,y);line.push(label?label.padEnd(2,' '):name==='wall'||name==='stone'?'# ':'. ');
  }
  lines.push(line.join(''));
 }
 updateText(ui.mapView,lines.join('\n'));
}
function paintControls(){
 const ready=canMove(),choice=currentOption();
 for(const d of directions)setDisabled(d.button,!ready);
 setDisabled(ui.reset,!ready);setDisabled(ui.confirm,!ready||!choice);
 updateClass(ui.confirm,ready&&choice?'enter gate-ready':'enter');
 updateText(ui.confirm,choice?'Enter gate '+gateNumber(atGate(position.x,position.y)):'Reach a gate');
 setDisabled(ui.info,phase!=='playing'||!!overlay);setDisabled(ui.map,phase!=='playing'||!!overlay);
 setDisabled(ui.exit,phase==='submitting'||phase==='exiting'||phase==='exited'||!!overlay);
 updateText(ui.progress,'Moves '+moves+' · '+(targetIndex()>=0?'Gate '+gateNumber(targetIndex()):'Gates '+(page*pageSize+1)+'–'+(page*pageSize+activeCount())));
 const gate=targetGate(),at=atGate(position.x,position.y),direction=gate?bearing(gate):'',remaining=gate?targetDistances.get(keyOf(position.x,position.y)):null;
 const degrees={N:0,NE:45,E:90,SE:135,S:180,SW:225,W:270,NW:315};
 const needle=get('compass-needle');needle.style.transform='rotate('+(degrees[direction]??0)+'deg)';needle.style.opacity=gate&&direction!=='HERE'?'1':'.4';
 setText(get('route-title'),choice?'Gate '+gateNumber(at)+' · Ready':gate?'Gate '+gateNumber(targetIndex())+' · '+direction:'Choose a gate');
 setText(get('route-detail'),choice?'Enter gate to submit your choice':gate?(remaining===undefined?'Check the explored map':remaining+' steps by corridor'):'Open Q&A to track a destination');
 setTone(get('route-title'),choice?'ready':'neutral');setMeter(get('exploration-meter'),explored.size,world.size*world.size);
}
function draw(){paintMaze();paintOptions();paintControls();paintMap();}
function stopHold(){

 if(held){updateClass(held.direction.button,'direction');held=null;}
}
function resetPlayer(message,clearMap=false){
 stopHold();arrows.reset();position={...world.start};renderScene.resetMotion();moves=0;
 if(clearMap)explored=new Set();
 reveal();draw();announce(message);
}
function nextWorld(){
 world=buildWorld(Math.floor(Math.random()*4294967296));refreshTarget();resetPlayer('Open Q&A to choose a gate. Dodge the flying arrows.',true);
}
function move(dx,dy){
 if(!canMove())return;
 const x=position.x+dx,y=position.y+dy;
 if(!available(x,y)){stopHold();announce('Wall ahead. Try another direction.');return;}
 position={x,y};moves++;reveal();
 if(projectileHit()){resetPlayer('Arrow hit — back to START. Moves reset to 0.');return;}
 startHazards();
 if(currentOption())stopHold();
 draw();announce(navigationMessage());
}
function changePage(delta){
 if(phase!=='playing'||overlay!=='question')return;
 const target=page+delta;if(target<0||target*pageSize>=options.length)return;
 page=target;targetId=null;refreshTarget();draw();announce('New gates available. Your progress is preserved.');
}
function openOverlay(kind){
 if(!canMove())return;
 overlayFocus=document.activeElement;stopHold();stopHazards();overlay=kind;setHidden(ui.modal,kind!=='question');setHidden(ui.mapModal,kind!=='map');draw();
 (kind==='question'?ui.close:ui.mapClose).focus();
}
function closeOverlay(){
 if(!overlay)return;
 overlay='';setHidden(ui.modal,true);setHidden(ui.mapModal,true);draw();
 restoreGameFocus(overlayFocus,ui.field);overlayFocus=null;announce(navigationMessage());startHazards();
}
function newMaze(){if(phase==='playing'&&overlay==='map'){nextWorld();closeOverlay();}}
function holdFrame(stamp){
 if(!held||!canMove())return;
 if(held.last===null)held.last=stamp;
 if(stamp-held.last>=155){const d=held.direction;d.skipClick=true;held.last=stamp;move(d.dx,d.dy);}

}
function startHold(d,event){
 if(!canMove())return;
 stopHold();d.skipClick=false;
 if(!Number.isSafeInteger(event.pointerId)||event.pointerId<0)return;
 // The trusted mirror can replace the native button during pointerdown.
 // Move on the real pointer event itself; do not depend on a later click.
 d.skipClick=true;held={direction:d,pointerId:event.pointerId,last:null};
 updateClass(d.button,'direction held');
 try{d.button.setPointerCapture(event.pointerId);}catch{}
 move(d.dx,d.dy);
}
function releaseHold(event){if(held&&event.pointerId===held.pointerId)stopHold();}
function bindDirection(d){
 d.skipClick=false;
 d.button.addEventListener('pointerdown',event=>startHold(d,event));
 d.button.addEventListener('pointerup',releaseHold);
 d.button.addEventListener('pointercancel',releaseHold);
 d.button.addEventListener('lostpointercapture',releaseHold);
 d.button.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')d.skipClick=false;});
 d.button.addEventListener('click',()=>{if(d.skipClick){d.skipClick=false;return;}move(d.dx,d.dy);});
}
async function submit(){
 if(!canMove())return;
 const selected=currentOption();if(!selected||!options.some(option=>option.id===selected.id))return;
 stopHold();stopHazards();arrows.reset();phase='submitting';draw();announce('Sending your selected gate...');
 try{
  const receipt=await ctx.submit({kind:'single_choice',choiceId:selected.id});
  if(receipt&&receipt.ok===false)throw new Error('Response not accepted');
  phase='submitted';announce(receipt&&receipt.status==='preview_only'?'Preview complete. No study progress changed.':'Continue in StudyVerse.');
 }catch{phase='uncertain';announce('Submission unconfirmed. Check StudyVerse before trying again.');}
 finally{draw();}
}
async function leave(){
 if(typeof ctx.exitToStandard!=='function'||phase==='submitting'||phase==='exiting'||phase==='exited'||overlay)return;
 const previous=phase;stopHold();stopHazards();arrows.reset();phase='exiting';ui.exit.disabled=true;
 if(world)draw();announce('Returning to Standard...');
 try{await ctx.exitToStandard();phase='exited';announce('Exited to Standard.');}
 catch{phase=previous;ui.exit.disabled=false;if(world)draw();announce('Use the StudyVerse host controls to exit.');startHazards();}
}
function normalizeItem(raw){
 if(!raw||raw.item_type!=='multiple_choice'||!raw.content||typeof raw.content.question!=='string'||!raw.content.question.trim())return null;
 const choices=raw.content.options;if(!Array.isArray(choices)||choices.length<2||choices.length>30)return null;
 const ids=new Set();for(const choice of choices){if(!choice||typeof choice.id!=='string'||!choice.id.trim()||choice.id.length>80||typeof choice.text!=='string'||!choice.text.trim()||ids.has(choice.id))return null;ids.add(choice.id);}
 return {question:raw.content.question,options:choices.map(choice=>({id:choice.id,text:choice.text}))};
}
function bindControls(){
 ui.exit.addEventListener('click',leave);ui.info.addEventListener('click',()=>openOverlay('question'));ui.map.addEventListener('click',()=>openOverlay('map'));
 for(const b of [ui.close,ui.resume,ui.mapClose,ui.mapResume])b.addEventListener('click',closeOverlay);
 ui.newMaze.addEventListener('click',newMaze);ui.confirm.addEventListener('click',submit);
 ui.reset.addEventListener('click',()=>{if(canMove())resetPlayer('Back to START. Explored map preserved.');});
 ui.previous.addEventListener('click',()=>changePage(-1));ui.next.addEventListener('click',()=>changePage(1));
 for(const d of directions)bindDirection(d);
 bindKeyboard(mount.signal,event=>{
  if(overlay){
   if(event.key==='Escape'){event.preventDefault();closeOverlay();return;}
   if(event.key==='Tab'){
    const controls=(overlay==='question'?[ui.close,...optionRows,ui.previous,ui.next,ui.modal.querySelector('[data-graphics-quality]'),ui.resume]:[ui.mapClose,ui.newMaze,ui.mapResume]).filter(node=>!node.hidden&&!node.disabled);
    if(controls.length){
     const first=controls[0],last=controls[controls.length-1],active=document.activeElement;
     if(event.shiftKey&&active===first){event.preventDefault();last.focus();}
     else if(!event.shiftKey&&active===last){event.preventDefault();first.focus();}
    }
   }
   return;
  }
  if(!canMove())return;
  const key=gameplayKey(event);if(key===null)return;
  const d=directions.find(d=>d.keys.includes(key));if(d){event.preventDefault();stopHold();move(d.dx,d.dy);return;}
  if(event.repeat||nativeActivation(event,key))return;
  if(key==='i'){event.preventDefault();openOverlay('question');return;}
  if(key==='m'){event.preventDefault();openOverlay('map');return;}
  if(key==='r'){event.preventDefault();resetPlayer('Back to START. Explored map preserved.');return;}
  if(key==='enter'){event.preventDefault();if(!ui.confirm.disabled)void submit();}
 },null,document);
 mount.listen(window,'blur',()=>{stopHold();stopHazards();});
 mount.listen(window,'focus',startHazards);
 mount.listen(window,'pagehide',event=>{stopHold();stopHazards();stopWatching();if(!event.persisted){renderScene?.dispose();}});
 mount.listen(window,'pageshow',event=>{if(event.persisted&&world){watchField();draw();startHazards();}});
 mount.listen(document,'visibilitychange',()=>{if(document.hidden){stopHold();stopHazards();}else startHazards();});
}
async function init(){
 bindControls();
 ui.exit.hidden=typeof ctx.exitToStandard!=='function';
 try{
  announce('Preparing offline maze…');
  if(mount.signal.aborted||!ui.canvas.isConnected)return;
  renderScene=createMazeScene(ui.canvas,(ready,message)=>{
    graphicsReady=ready;
    if(!ready){stopHold();stopHazards();if(world)paintControls();announce(message);}
    else if(world){draw();announce(navigationMessage());startHazards();}
  });
  if(!await renderScene.prepare()){phase="unavailable";ui.exit.disabled=false;return;}
 }catch{
  phase='unavailable';ui.exit.disabled=false;
  announce('Could not prepare the maze. Check graphics acceleration and import the complete game.');return;
 }
 try{
  item=normalizeItem(ctx.item);ui.exit.disabled=false;
  if(!item){phase='unavailable';announce('Incompatible Study Item. Use the StudyVerse menu to exit.');return;}
  options=item.options;ui.question.textContent=item.question;makeOptions();ui.play.hidden=false;nextWorld();watchField();
  if(!renderScene.clock())return;
  announce('Preparing the maze…');
  await renderScene.warm();
  if(mount.signal.aborted)return;
  phase='playing';draw();announce(navigationMessage());startHazards();ui.field.focus({preventScroll:true});
 }catch{phase='unavailable';ui.exit.disabled=false;announce('Could not load the Study Item. Use the StudyVerse menu to exit.');}
}
void init();
return ()=>{stopHold();stopHazards();stopWatching();renderScene?.dispose();mount.dispose();};
}
