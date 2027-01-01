export function shuffleEntries(entries,rng=Math.random){
  const copy=entries.map(e=>({id:e.id,label:e.label}));
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}

export function makeYard(content,rng=Math.random){
  const left=content?.left,right=content?.right;
  const valid=a=>Array.isArray(a)&&a.length>0&&a.every(e=>e&&typeof e.id==="string"&&typeof e.label==="string")&&new Set(a.map(e=>e.id)).size===a.length;
  if(!valid(left)||!valid(right)||right.length<left.length)throw new Error("Cargo Crane needs a valid matching item with enough delivery bays.");
  const columns=Math.min(6,Math.max(2,Math.ceil(Math.sqrt(Math.max(left.length,right.length)))));
  const bayRows=Math.ceil(right.length/columns),cargoRows=Math.ceil(left.length/columns);
  const width=columns*2+2,lane=bayRows*2+1,height=lane+2*cargoRows+3;
  const bays=shuffleEntries(right,rng).map((e,i)=>({...e,number:i+1,x:2+2*(i%columns),y:1+2*Math.floor(i/columns)}));
  const cargo=shuffleEntries(left,rng).map((e,i)=>({...e,number:i+1,x:2+2*(i%columns),y:lane+2+2*Math.floor(i/columns)}));
  const blocks=[{x:0,y:lane-1},{x:width-1,y:lane+1}];
  const bayByCell=new Map(bays.map(b=>[b.y*width+b.x,b]));
  return {width,height,lane,bays,bayByCell,cargo,blocks,start:{x:1,y:height-1},forkStart:width-1};
}

export function newRun(yard){
  return {yard,crane:{...yard.start},positions:new Map(yard.cargo.map(c=>[c.id,{x:c.x,y:c.y}])),holding:null,vx:0,vy:0,forkX:yard.forkStart,forkDirection:-1,moves:0,submitted:false};
}

export function sameCell(a,b){return !!a&&!!b&&a.x===b.x&&a.y===b.y;}

export function currentPairs(run){
  const {cargo,width,bayByCell}=run.yard,pairs=[];
  for(const c of cargo){
    if(run.holding===c.id)continue;
    const p=run.positions.get(c.id);
    if(!p)continue;
    const bay=bayByCell.get(p.y*width+p.x);
    if(sameCell(bay,p))pairs.push({left:c.id,right:bay.id});
  }
  return pairs;
}

export function hitForklift(run){
  if(run.holding===null||Math.abs(run.crane.y-run.yard.lane)>.62||Math.abs(run.crane.x-run.forkX)>.62)return false;
  const home=run.yard.cargo.find(c=>c.id===run.holding);
  run.positions.set(home.id,{x:home.x,y:home.y});run.holding=null;
  run.crane={...run.yard.start};brakeCrane(run);
  return true;
}

export function stepCrane(run,dx,dy){
  if(run.submitted||Math.abs(dx)+Math.abs(dy)!==1||!Number.isInteger(dx)||!Number.isInteger(dy))return "Move one tile at a time.";
  const next={x:run.crane.x+dx,y:run.crane.y+dy};
  if(next.x<0||next.y<0||next.x>=run.yard.width||next.y>=run.yard.height||run.yard.blocks.some(b=>sameCell(b,next)))return "Yard boundary or obstacle.";
  run.crane=next;run.moves++;
  if(run.holding!==null)run.positions.set(run.holding,{...next});
  return hitForklift(run)?"Forklift crossing! Cargo returned to its pickup point.":"";
}

export function tickForklift(run){
  if(run.submitted)return false;
  const next=run.forkX+run.forkDirection;
  if(next<0||next>=run.yard.width){run.forkDirection*=-1;}
  run.forkX+=run.forkDirection;
  return hitForklift(run);
}

export function cargoAlignment(run){
  if(run.submitted)return {ready:false,message:"Shipment submitted."};
  if(run.holding===null){const cargo=run.yard.cargo.find(c=>withinBay(run.positions.get(c.id),run.crane));return cargo?{ready:true,cargo}:{ready:false,message:"Move directly over a cargo container to grab it."};}
  const id=run.holding,home=run.yard.cargo.find(c=>c.id===id),bay=run.yard.bays.find(b=>withinBay(b,run.crane));
  if(!bay&&!withinBay(home,run.crane))return {ready:false,message:"Align the cargo inside a bay or return it to its own pickup point."};
  const destination=bay||home;if(run.yard.cargo.some(c=>c.id!==id&&sameCell(run.positions.get(c.id),destination)))return {ready:false,occupied:true,message:"This bay is occupied. Move its cargo first."};
  return {ready:true,bay,destination};
}

export function cargoAction(run){
  const alignment=cargoAlignment(run);if(!alignment.ready)return alignment.message;
  if(run.holding===null){
    const cargo=alignment.cargo;
    run.holding=cargo.id;brakeCrane(run);run.positions.set(cargo.id,{...run.crane});return "Cargo lifted. Choose a delivery bay.";
  }
  const id=run.holding,{bay,destination}=alignment;run.positions.set(id,{x:destination.x,y:destination.y});run.holding=null;brakeCrane(run);
  return bay?"Cargo delivered to bay "+bay.number+".":"Cargo returned to pickup point.";
}

export function shipment(run){
  const pairs=currentPairs(run);
  if(run.submitted||run.holding!==null||pairs.length!==run.yard.cargo.length)return null;
  run.submitted=true;return {kind:"matching_pairs",pairs};
}

export function brakeCrane(run){run.vx=0;run.vy=0;}

export function withinBay(a,b){return !!a&&!!b&&Math.abs(a.x-b.x)<=.14&&Math.abs(a.y-b.y)<=.14;}

export function advanceCrane(run,dx,dy,dt){
  if(run.submitted)return "";
  const {yard,crane}=run,oldX=crane.x,oldY=crane.y;
  const seconds=Math.max(0,Math.min(.05,dt)),gain=Math.min(1,seconds*10);
  const speed=(run.holding===null?3.7:2.7)/(Math.hypot(dx,dy)||1);
  const velocity=(v,d)=>{const next=v+(d*speed-v)*gain;return Math.abs(next)<.012?0:next;};
  const blocked=(x,y)=>yard.blocks.some(p=>Math.abs(x-p.x)<.78&&Math.abs(y-p.y)<.78);
  run.vx=velocity(run.vx,dx);run.vy=velocity(run.vy,dy);
  // Resolve X first so a diagonal approach slides along the barrier.
  const x=Math.max(0,Math.min(yard.width-1,oldX+run.vx*seconds));
  const y=Math.max(0,Math.min(yard.height-1,oldY+run.vy*seconds));
  if(blocked(x,oldY))run.vx=0;else crane.x=x;
  if(blocked(crane.x,y))run.vy=0;else crane.y=y;
  run.moves+=Math.hypot(crane.x-oldX,crane.y-oldY);
  if(run.holding!==null){
    const cargo=run.positions.get(run.holding);
    cargo.x=run.crane.x;cargo.y=run.crane.y;
  }
  return hitForklift(run)?"Forklift crossing! Cargo returned to its pickup point.":"";
}

export function tickTraffic(run,dt){
  if(run.submitted)return false;
  run.forkX+=run.forkDirection*1.65*Math.max(0,Math.min(.05,dt));
  if(run.forkX<=0||run.forkX>=run.yard.width-1){run.forkX=Math.max(0,Math.min(run.yard.width-1,run.forkX));run.forkDirection*=-1;}
  return hitForklift(run);
}

export function coverTile(width,height,yard){return Math.max(52,Math.ceil(width/yard.width),Math.ceil(height/yard.height));}
