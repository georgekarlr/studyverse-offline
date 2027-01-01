// Pure, composable world-space NPC traffic: no DOM, SDK or answer access.
export const TRAFFIC_CAR_COUNT = 5;
const ROAD_BANDS = [335,430,525,620,715];
const SIDE_MARGIN = 67;
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const randomBetween = (rng,min,max) => min+(max-min)*clamp(Number(rng())||0,0,1);

// All five cars stay in separate driving-road bands below the parking bays (y <= 269).
export function createTraffic(track,rng=Math.random) {
  const offsets=[0.18,0.49,0.82,0.32,0.67];
  return ROAD_BANDS.map((laneY,id)=>({
    id,
    laneY,
    x:clamp(track.width*offsets.at(id)+randomBetween(rng,-28,28),SIDE_MARGIN,track.width-SIDE_MARGIN),
    y:laneY,
    targetY:laneY,
    direction:rng()<0.5?-1:1,
    speed:randomBetween(rng,48,100),
    turnIn:randomBetween(rng,1.4,3.6)
  }));
}

// Reflect the excess distance at each edge and test the rotated car's
// padded footprint. Keep updating the remaining lanes after an impact.
export function moveTraffic(cars,seconds,track,player,rng=Math.random){
  const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.05);
  const angle=player.heading*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  const halfX=25*c+41*s+37,halfY=25*s+41*c+21,right=track.width-SIDE_MARGIN;
  let hit=false;
  for(const car of cars){
    car.turnIn-=dt;
    if(dt>0&&car.turnIn<=0){
      if(rng()<.23)car.direction=-car.direction;
      car.speed=randomBetween(rng,48,105);
      car.targetY=car.laneY+randomBetween(rng,-8,8);
      car.turnIn=randomBetween(rng,1.4,3.6);
    }
    car.x+=car.direction*car.speed*dt;
    car.y=clamp(car.y+clamp(car.targetY-car.y,-18*dt,18*dt),car.laneY-8,car.laneY+8);
    if(car.x<SIDE_MARGIN){car.x=2*SIDE_MARGIN-car.x;car.direction=1;}
    if(car.x>right){car.x=2*right-car.x;car.direction=-1;}
    if(Math.abs(player.x-car.x)<halfX&&Math.abs(player.y-car.y)<halfY)hit=true;
  }
  return hit;
}
