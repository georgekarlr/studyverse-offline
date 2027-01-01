import {TRAFFIC_CAR_COUNT} from './traffic-obstacles.js';
import {STREET,LANES} from './scenery-data.js';
import {blend,reducedMotion} from './visual-motion.js';
import {createGpuView,perspectiveMatrix} from './gpu-view.js';
function makeCamera(x,y,heading,width,height,mode){
 const overhead=mode==='overhead',angle=overhead?0:heading,offset=overhead?80:420,elevation=overhead?820:560,cs=Math.cos(angle),sn=Math.sin(angle);
 const cam={x:x-sn*offset,y:y+cs*offset,z:elevation},length=Math.hypot(offset,elevation),cos=offset/length,sin=elevation/length;
 const right=[cs,sn,0],up=[sn*sin,-cs*sin,cos],forward=[sn*cos,-cs*cos,-sin],focal=Math.max(390,height*(overhead?1.03:.96));
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 function view(p){const delta=[p[0]-cam.x,p[1]-cam.y,p[2]-cam.z];return [dot(delta,right),dot(delta,up),dot(delta,forward)];}
 function project(p){return [width/2+p[0]*focal/p[2],height*.46-p[1]*focal/p[2]];}
 return {cam,view,project,matrix:perspectiveMatrix(cam,right,up,forward,focal,width,height)};
}
const palette={
  player:['#36a8d5','#1b668b','#237ca7','#175574','#268cba'],
  traffic:[
    ['#f6bd6e','#946036','#b68142','#84552e','#d99a51'],
    ['#d8e3ee','#677d95','#8c9eb4','#53697d','#a8bbca'],
    ['#d58d9e','#814556','#ab6174','#683c4d','#c17484'],
    ['#a9d3a2','#527a52','#72a373','#446446','#8cb98a'],
    ['#aaa6e7','#5d5b92','#7773b8','#4b4b7d','#918dce']
  ],
  glass:['#b4dbed','#2c506a','#426e8a','#243f59','#507d99'],
  rubber:['#283240','#111924','#1d2631','#10151e','#202b37'],
  light:['#fff4b4','#d9b95c','#e0c46d','#ba9b4f','#e6cb79']
};


export function createScene3D(canvas,onAvailability){
 // Reserve moving parts for every lane, including cars outside the
 // opening camera. Wheel and lamp batches can gain four copies at once.
 const cars=1+TRAFFIC_CAR_COUNT;
 const stop=['#a1a7a9','#5d656b'];
 const bayPaint={top:'#77858b',bottom:'#7d8a8d',edge:'#dfb45e',ready:'#28755e',selected:'#536750',idle:'#414c51',stripe:'#f6d38b',exit:'#7ecbd8'};
 const gpu=createGpuView(canvas,onAvailability,{
   tyre:4*cars,rim:4*cars,'lamp-lens':4*cars,trim:2*cars,bumper:2*cars,slab:72,'wheel-stop':24
 });
 let width=0,height=0,camera=null,follow=null,cachedTrack=null,cachedLanes=[];
 function resize(){const rect=gpu.clientRect;width=Math.round(rect?.width??0);height=Math.round(rect?.height??0);}
 function plane(x1,y1,x2,y2,color,z=0){gpu.model((x1+x2)/2,(y1+y2)/2,z,x2-x1,y2-y1,.01,[color],0,'slab',3,{surface:z>.3?1:2});}
 function box(car,cx,cy,z,w,l,h,colors,asset='block',material=0){const a=car.heading*Math.PI/180,c=Math.cos(a),s=Math.sin(a);gpu.model(car.x+cx*c-cy*s,car.y+cx*s+cy*c,z,w,l,h,colors,a,asset||'block',material);}
 function shadow(car,w,l){gpu.model(car.x,car.y,.8,w*1.23,l*1.25,.01,['#071218'],car.heading*Math.PI/180,'slab',3,{contact:true});}
 const rear=['#ef8175','#952f38','#c7464b','#7b2931','#af353d'],bright=['#fff0cb','#df5c4d','#ff9281','#ba403b','#f36d59'],rimColor=['#b9c9d1','#627a87','#91a7b2','#4b626f','#8297a3'];
 function wheel(car,x,y,sx,sy,phase,steer){const a=car.heading*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=car.x+x*c-y*s,cy=car.y+x*s+y*c,heading=a+steer;gpu.model(cx,cy,10-9*sy,10*sx,18*sy,18*sy,palette.rubber,heading,'tyre',2,{spin:phase});const sign=x<0?-1:1;gpu.model(cx+sign*5.1*sx*Math.cos(heading),cy+sign*5.1*sx*Math.sin(heading),10-6*sy,1.2*sx,12*sy,12*sy,rimColor,heading,'rim',2,{spin:phase});}
  function model(car,colors,w=50,l=82,visual=null){
    const sx=w/50,sy=l/82;
    const part=(x,y,z,a,b,h,color,asset=false,material=0)=>box(car,x*sx,y*sy,z,a*sx,b*sy,h,color,asset,material);
    for(const x of [-19,19])for(const y of [-25,25]){wheel(car,x*sx,y*sy,sx,sy,visual?.wheelPhase||0,y<0?(visual?.steer||0)*.32:0);}
    part(0,0,7,46,82,39,colors,'shell',0);
    part(0,4,24,33,38,20,palette.glass,'cabin',1);
    for(const side of [-1,1])part(side*19,5,19,2,10,2,palette.rubber,'trim',2);
    part(0,-40,13,21,2,6,palette.rubber,'grille',2);
    for(const x of [-13,13]){part(x,-38,23,9,4,2,palette.light,'lamp-lens',1);part(x,38,20,9,4,3,visual?.braking?bright:visual&&car.speed< -2?palette.light:rear,'lamp-lens',1);}
    part(0,-36,7,32,5,5,palette.rubber,'bumper',2);part(0,36,7,32,5,5,palette.rubber,'bumper',2);
  }
  function anchor(x,y,z){
    const p=camera.view([x,y,z]);
    if(p[2]<30)return null;
    const [sx,sy]=camera.project(p);
    if(sx<23||sx>width-23||sy<58||sy>height-25)return null;
    return {x:sx,y:sy};
  }

 function draw(track,vehicle,movingCars,parking,visual={}){
  resize();if(!width||!height||!gpu.ready())return [];
  const instant=visual.reset||reducedMotion()||!follow,alpha=1-Math.exp(-12*(visual.dt||0)),heading=vehicle.heading*Math.PI/180;
  const delta=follow?Math.atan2(Math.sin(heading-follow.heading),Math.cos(heading-follow.heading)):0;
  follow=instant?{x:vehicle.x,y:vehicle.y,heading}:{x:blend(follow.x,vehicle.x,alpha),y:blend(follow.y,vehicle.y,alpha),heading:follow.heading+delta*(1-Math.exp(-8*(visual.dt||0)))};
  camera=makeCamera(follow.x,follow.y,follow.heading,width,height,visual.mode);if(!gpu.begin(camera.matrix,'#6c8895',[camera.cam.x,camera.cam.y,camera.cam.z]))return [];
    plane(18,20,track.width-18,48,bayPaint.top,.4);
    plane(18,track.height-18,track.width-18,track.height-5,bayPaint.bottom,.4);
    plane(8,10,18,track.height-10,bayPaint.edge,.5);
    plane(track.width-18,10,track.width-8,track.height-10,bayPaint.edge,.5);
    for(const bay of track.bays){
      plane(bay.x+3,bay.minY+3,bay.x+bay.width-3,bay.maxY-2,parking.index===bay.index?(parking.ready?bayPaint.ready:bayPaint.selected):bayPaint.idle,.4);
      plane(bay.x,bay.minY,bay.x+bay.width,bay.minY+5,bayPaint.stripe,.6);
      plane(bay.x,bay.minY,bay.x+5,bay.maxY,bayPaint.stripe,.6);
      plane(bay.x+bay.width-5,bay.minY,bay.x+bay.width,bay.maxY,bayPaint.stripe,.6);
      box({x:bay.centerX,y:bay.minY+15,heading:0},0,0,.1,bay.width-16,7,5,stop,'wheel-stop',3);
    }
    if(cachedTrack!==track){cachedTrack=track;cachedLanes=[];for(const lane of LANES)for(let x=35;x<track.width-30;x+=95)cachedLanes.push([x,lane,Math.min(x+52,track.width-30),lane+3,'#a3acaf',.35]);}
    for(const lane of cachedLanes)plane(...lane);
    plane(track.width/2-70,track.height-32,track.width/2+70,track.height-27,bayPaint.exit,.5);
    // Submit the painted surfaces first so depth rejection can skip
    // covered asphalt and the grass beneath the road.
    plane(0,0,track.width,track.height,'#4b5053',.1);
    plane(-55,-50,track.width+55,track.height+50,'#344b41');
    // Decorative geometry stays outside the playable track or within the existing curb margins.
    for(const [x,y,z,w,d,h,paint,name,material,margin] of STREET){
      if(x>=track.width-margin||Math.abs(x-follow.x)>1100)continue;
      gpu.model(x,y,z,w,d,h,paint,0,name,material);
    }
    const player={...vehicle};
    const npcs=movingCars.map(npc=>({...npc,heading:npc.direction>0?90:-90}));
    for(const npc of npcs)shadow(npc,42,74);
    shadow(player,50,82);
    for(const npc of npcs)model(npc,palette.traffic[npc.id%palette.traffic.length],42,74);
    model(player,palette.player,50,82,visual);

  if(!gpu.end())return [];return track.bays.map(bay=>anchor(bay.centerX,bay.minY+28,28));
 }
 function warm(){
   return gpu.warm([
     ['lamp-lens',bright,1],['lamp-lens',rear,1],['lamp-lens',palette.light,1],
     ['wheel-stop',stop,3],...Object.values(bayPaint).map(color=>['slab',[color],3,1]),
     ...palette.traffic.map(colors=>['shell',colors,0]),
     ...STREET.map(part=>[part[7],part[6],part[8]])
   ]);
 }
 return {warm,clock:gpu.clock,prepare:gpu.prepare,ready:gpu.ready,resize,draw,dispose:gpu.dispose};
}
