import {createFireballs,clearTower,RELEASE_TIME} from './fireballs.js';
import {createPlayerMobility} from './player-mobility.js';
import {CAST_COMBO,CAST_BUFFER,CAST_RESET} from './attack-combo.js';

const reach=6.4;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function createDuel(encounter,sound){
  const layout={radius:11,start:{x:0,z:3.5},towers:[
    {name:'North',x:3.42,z:-6.45},
    {name:'West',x:-7.15,z:.8},
    {name:'East',x:6.85,z:2.5}
  ]};
  const hero=createPlayerMobility(layout.start,9.6),player=hero.player;
  const boss={x:0,z:-1.5,heading:0,gait:0};
  const fire=createFireballs(layout,sound,damage);
  let elapsed=0,recovery=0,flash=0,next=1.4,warning=null,recoil=0;
  let cast=null,queued=false,lastCast=-10,combo=0,guard=0,guardWait=0;
  const rage=()=>encounter.guardianRatio()<=.5;
  const inRange=()=>distance(player,boss)<=reach;

  function strike(){
    if(encounter.phase()!=='arena')return;
    if(cast){
      if(cast.duration-cast.age<=CAST_BUFFER)queued=true;
      return;
    }
    if(!inRange())return;
    if(elapsed-lastCast>CAST_RESET)combo=0;
    if(!player.skill)player.heading=Math.atan2(boss.x-player.x,boss.z-player.z);
    cast={from:{x:player.x,z:player.z},age:0,
      combo,duration:CAST_COMBO[combo].duration};
    lastCast=elapsed;
    combo=(combo+1)%CAST_COMBO.length;
    sound('pickup');
  }
  function skill(kind){
    if(kind==='guard'){
      if(guardWait>0)return;
      guard=1.25;guardWait=6;sound('deposit');
    }else if(hero.use(kind))sound(kind);
  }
  function damage(amount){
    if(guard>0||player.protected||recovery>0)return;
    recovery=1;
    encounter.drain(0,amount);
    sound('impact');
  }
  function windUp(){
    const hot=rage(),duration=hot ? .94 : 1.25;
    warning={left:duration,duration,angle:boss.heading,spread:hot?2:1,speed:hot?6.5:5.4};
    sound('orb');
  }
  function unleash(){
    fire.volley(boss,warning);
    warning=null;recoil=RELEASE_TIME;
    next=rage()?2.2:3.25;
  }
  function step(dt,capture){
    capture(player,boss);
    elapsed+=dt;hero.step(dt);
    for(const tower of layout.towers)clearTower(player,tower,1.25);
    guard=Math.max(0,guard-dt);guardWait=Math.max(0,guardWait-dt);
    recovery=Math.max(0,recovery-dt);flash=Math.max(0,flash-dt);
    recoil=Math.max(0,recoil-dt);
    if(cast){
      cast.age+=dt;
      if(cast.age>=cast.duration){
        const heavy=cast.combo===4;
        cast=null;flash=.14;sound('impact');
        encounter.hit(heavy?1.65:1);
        const repeat=queued;queued=false;
        if(encounter.phase()!=='arena')return;
        if(repeat)strike();
      }
    }
    if(warning){
      warning.left-=dt;
      if(warning.left<=0)unleash();
    }else{
      boss.heading=Math.atan2(player.x-boss.x,player.z-boss.z);
      const d=distance(player,boss);
      const speed=(rage()?2.25:1.55)*dt;
      if(d>3.45&&!recoil){
        boss.x+=Math.sin(boss.heading)*speed;
        boss.z+=Math.cos(boss.heading)*speed;
        boss.gait+=speed*3;
      }
      if((next-=dt)<=0)windUp();
    }
    // Resolve overlap by nudging the guardian inward, never trapping the hero at the rim.
    const gap=distance(player,boss);
    if(gap<1.45&&!warning&&!player.skill){
      const a=gap>.001?Math.atan2(player.x-boss.x,player.z-boss.z):boss.heading;
      boss.x=player.x-Math.sin(a)*1.45;boss.z=player.z-Math.cos(a)*1.45;
    }
    const r=Math.hypot(boss.x,boss.z);
    if(r>8.1){boss.x*=8.1/r;boss.z*=8.1/r;}
    for(const tower of layout.towers)clearTower(boss,tower,1.85);
    fire.step(dt,player);
  }
  function resumeRound(){
    fire.reset();warning=null;next=1.4;recoil=0;recovery=.85;
    queued=false;cast=null;combo=0;lastCast=-10;
  }
  function view(){
    return {layout,elapsed,player:hero.view(),boss,bolts:fire.bolts,towers:fire.towers,nextTower:fire.nextTower(),warning,recovery,guard,
      release:recoil?1-recoil/RELEASE_TIME:null,queued,
      attack:CAST_COMBO[cast?cast.combo:elapsed-lastCast>CAST_RESET?0:combo].name,
      flash:flash>0,rage:rage(),inRange:inRange(),phase:encounter.phase(),
      pulse:cast?{...cast,progress:cast.age/cast.duration}:null};
  }
  return {layout,view,step,strike,skill,resumeRound,move:hero.setMovement,
    halt(){hero.halt();queued=false;},cooldowns:()=>({...hero.cooldowns(),guard:guardWait})};
}
