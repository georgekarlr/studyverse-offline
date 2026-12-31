// Fictional game-space movement, animations and abstract vitality effects.
// The trusted study controller continues to own answers and victory eligibility.
import {guardianPacing} from './arena-difficulty.js';
import {PLAYER_ATTACK} from './arena-combo.js';
import {GUARDIAN_MOBILITY,guardianLanding,guardianTravel,ACTOR_SPACING,limitGuardianMove} from './arena-guardian-mobility.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const heading=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const bound=(a,r)=>{const d=Math.hypot(a.x,a.z);if(d>r){a.x*=r/d;a.z*=r/d;}};
const unit=n=>Math.max(0,Math.min(1,n));
export function sceneryObstructsView(point,eye,target,radius=1.25){
  const dx=target.x-eye.x,dz=target.z-eye.z,length=dx*dx+dz*dz;
  if(!length)return distance(point,eye)<radius;
  const t=unit(((point.x-eye.x)*dx+(point.z-eye.z)*dz)/length);
  return Math.hypot(point.x-eye.x-t*dx,point.z-eye.z-t*dz)<radius;
}
export function createArenaMotion({player,boss,onHit,onDamage,guardianReady=()=>true,guardianUsed=()=>{},getPacing=()=>guardianPacing(),getFamiliarTarget=()=>null,onFamiliar=()=>false,getPlayerPacing=()=>({move:1,tempo:1})}){
  const nextBoss={x:0,z:0};
  let swing=null,moving=0,bossMoving=0,projectiles=[],pattern=0,actionCount=0,mobilityTurn=0,velocity={x:0,z:0};
  let guardian={kind:'idle',elapsed:0,duration:getPacing().rest,target:null},gaitPhase=0,heroGaitPhase=0;
  function idle(){guardian={kind:'idle',elapsed:0,duration:getPacing().rest,target:null};}
  function attack(){if(swing)return false;swing={index:0,elapsed:0,registered:false,...PLAYER_ATTACK};return true;}
  function stopMovement(){velocity.x=velocity.z=0;moving=0;}
  function resetActions(){swing=null;projectiles=[];stopMovement();bossMoving=0;idle();}
  function startGuardian(key,index=1,total=getPacing().chain,pacing=getPacing(),linked=null){
    guardian={kind:key+'_warning',key,index,total,pacing,duration:pacing.windup,elapsed:0,target:{x:player.x,z:player.z},linked};
    boss.heading=heading(boss,player);
  }
  function startMobility(key){
    const pacing=getPacing();startGuardian(key,1,1,pacing);guardian.origin={x:boss.x,z:boss.z};
  }
  function selectMobility(range){
    if(range<2.65||actionCount%3!==0)return null;
    const first=mobilityTurn%2===0?'dash':'blink',second=first==='dash'?'blink':'dash';
    const key=guardianReady(first)?first:guardianReady(second)?second:null;
    if(key)mobilityTurn=key==='dash'?1:0;
    return key;
  }
  function follow(dt){
    const range=distance(player,boss);
    boss.heading=heading(boss,player);
    if(range<=2.8)return;
    const pace=getPacing().pace,amount=Math.min(range-2.8,dt*pace),beforeX=boss.x,beforeZ=boss.z;
    boss.x+=Math.sin(boss.heading)*amount;
    boss.z+=Math.cos(boss.heading)*amount;
    bound(boss,8.8);const travelled=Math.hypot(beforeX-boss.x,beforeZ-boss.z);bossMoving=dt>0?unit(travelled/(dt*pace)):0;gaitPhase=(gaitPhase+travelled*.42)%1;
  }
  // Ordinary view() callers get a detached snapshot. The frame loop owns
  // its output and can reuse positions without retaining simulation objects.
  function position(point,out){
    if(!point)return null;
    if(!out)out={};
    out.x=point.x;out.z=point.z;
    return out;
  }
  function view(out={}){
    out.moving=moving;out.bossMoving=bossMoving;
    out.gaitPhase=gaitPhase;out.heroGaitPhase=heroGaitPhase;
    if(swing){
      const cast=out.swing||(out.swing={});
      cast.index=swing.index;cast.name=swing.name;cast.progress=unit(swing.elapsed/swing.duration);
    }else out.swing=null;
    const action=out.guardianAction||(out.guardianAction={});
    action.kind=guardian.kind;action.progress=unit(guardian.elapsed/guardian.duration);
    action.target=position(guardian.target,action.target);
    action.origin=position(guardian.origin,action.origin);
    action.linked=guardian.linked||null;action.locked=guardian.locked===true;
    action.index=guardian.index||0;action.total=guardian.total||0;
    const orbs=out.projectiles||(out.projectiles=[]);
    for(let i=0;i<projectiles.length;i++)orbs[i]=position(projectiles[i],orbs[i]);
    orbs.length=projectiles.length;
    return out;
  }
  function step(dt,input){
    dt=Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0));
    const dx=Number.isFinite(input.x)?input.x:0,dz=Number.isFinite(input.z)?input.z:0;
    const pacing=getPlayerPacing(),moveScale=Number.isFinite(pacing.move)?Math.max(1,Math.min(1.2,pacing.move)):1;
    const length=Math.hypot(dx,dz),divisor=Math.max(1,length);
    const ax=dx/divisor-velocity.x,az=dz/divisor-velocity.z,delta=Math.hypot(ax,az);
    const gain=delta?Math.min(1,(length>.06?29:38)*dt/(5*delta)):0;
    velocity.x+=ax*gain;velocity.z+=az*gain;
    if(Math.hypot(velocity.x,velocity.z)<.012)velocity.x=velocity.z=0;
    const beforeX=player.x,beforeZ=player.z;
    player.x+=velocity.x*dt*5*moveScale;player.z+=velocity.z*dt*5*moveScale;
    bound(player,10.3);
    const travelled=Math.hypot(player.x-beforeX,player.z-beforeZ);
    moving=dt>0?Math.min(1,travelled/(dt*5*moveScale)):0;heroGaitPhase=(heroGaitPhase+travelled*.58)%1;
    if(Math.hypot(dx,dz)>.04&&!swing){const desired=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(desired-player.heading),Math.cos(desired-player.heading));player.heading+=Math.max(-14*dt,Math.min(14*dt,delta));}
    if(swing){
      const target=distance(player,boss)<=3.25?null:getFamiliarTarget();
      player.heading=heading(player,target||boss);swing.elapsed+=dt;
      if(!swing.registered&&swing.elapsed>=swing.mark){swing.registered=true;if(distance(player,boss)<=3.25){if(onHit()===false){resetActions();return;}}else if(target)onFamiliar(target.id);}
      if(swing.elapsed+1e-9>=swing.duration)swing=null;
    }
    bossMoving=0;guardian.elapsed+=dt;
    if(guardian.kind==='idle'){
      follow(dt);
      const range=distance(player,boss);
      if(guardian.elapsed>=guardian.duration){
        const mobility=selectMobility(range);
        if(mobility){actionCount++;guardianUsed(mobility);startMobility(mobility);}
        else{
          const preferred=range<3.65&&pattern%2===0?'smash':'orb',alternate=preferred==='orb'?'smash':'orb';
          const key=guardianReady(preferred)?preferred:range<3.65&&guardianReady(alternate)?alternate:null;
          if(key){pattern++;actionCount++;guardianUsed(key);startGuardian(key);}
        }
      }
    }else if(guardian.kind==='dash_warning'||guardian.kind==='blink_warning'){
      if(!guardian.locked){guardian.target.x=player.x;guardian.target.z=player.z;boss.heading=heading(boss,guardian.target);if(guardian.elapsed>=guardian.duration*.55)guardian.locked=true;}
      if(guardian.elapsed>=guardian.duration){
        const {key,pacing,target}=guardian,origin={x:boss.x,z:boss.z},end=guardianLanding(origin,target,key);
        guardian={kind:key+'_travel',key,pacing,origin,target:end,elapsed:0,duration:GUARDIAN_MOBILITY[key].travel,index:1,total:1,locked:true,stopped:false};
        if(key==='blink'){
          limitGuardianMove(origin,end,player,true);
          boss.x=end.x;boss.z=end.z;
        }
      }
    }else if(guardian.kind==='dash_travel'||guardian.kind==='blink_travel'){
      const {key,pacing,origin,target}=guardian;
      // Blink lands once. Dash stops translating on contact but keeps its
      // animation and the full wind-up time before the linked pulse.
      if(key==='dash'&&!guardian.stopped){
        guardianTravel(origin,target,key,guardian.elapsed/guardian.duration,nextBoss);
        guardian.stopped=limitGuardianMove(boss,nextBoss,player);
        const amount=distance(boss,nextBoss);
        boss.x=nextBoss.x;boss.z=nextBoss.z;
        bossMoving=dt>0?unit(amount/(dt*pacing.pace)):0;
        gaitPhase=(gaitPhase+amount*.42)%1;
      }
      if(guardian.elapsed>=guardian.duration){
        // A linked single pulse uses the ordinary visible preparation and recovery.
        // Its separate mobility cooldown covers the full sequence; it is not a new chain.
        startGuardian('smash',1,1,pacing,key);
      }
    }else if(guardian.kind==='orb_warning'||guardian.kind==='smash_warning'){
      // Each magical action has a visible preparation and a fixed cue.
      if(!guardian.locked){
        guardian.target.x=player.x;guardian.target.z=player.z;boss.heading=heading(boss,guardian.target);
        if(guardian.elapsed>=guardian.duration*.55)guardian.locked=true;
      }
      if(guardian.elapsed>=guardian.duration){
        const {key,index,total,pacing,target,linked}=guardian;
        if(key==='orb'){
          const a=heading(boss,target);
          projectiles.push({x:boss.x+Math.sin(a)*1.45,z:boss.z+Math.cos(a)*1.45,dx:Math.sin(a),dz:Math.cos(a),speed:pacing.orbSpeed,age:0});
        }else if(distance(player,boss)<3.15&&onDamage(10)===false){resetActions();return;}
        guardian={kind:key==='orb'?'orb_release':'smash_effect',key,index,total,pacing,linked,elapsed:0,duration:pacing.recovery,target:null};
      }
    }else if(guardian.kind==='orb_release'||guardian.kind==='smash_effect'){
      if(guardian.elapsed>=guardian.duration){
        const {key,index,total,pacing}=guardian;
        if(index<total)startGuardian(key,index+1,total,pacing);
        else idle();
      }
    }
    const separation=distance(player,boss);
    if(separation<ACTOR_SPACING){const a=separation>.0001?heading(boss,player):0;player.x=boss.x+Math.sin(a)*ACTOR_SPACING;player.z=boss.z+Math.cos(a)*ACTOR_SPACING;bound(player,10.3);}
    // Six retained projectiles plus at most one new orb. Apply hits in order.
    for(const p of projectiles){
      p.x+=p.dx*p.speed*dt;p.z+=p.dz*p.speed*dt;p.age+=dt;
      if(p.age>8||Math.hypot(p.x,p.z)>12)p.remove=true;
      else if(distance(p,player)<.7){
        p.remove=true;
        if(onDamage(7)===false){resetActions();return;}
      }
    }
    let kept=0;for(const p of projectiles)if(!p.remove)projectiles[kept++]=p;const excess=Math.max(0,kept-6);if(excess)projectiles.copyWithin(0,excess,kept);projectiles.length=kept-excess;
  }
  const gait={};function gaitView(){gait.moving=moving;gait.bossMoving=bossMoving;gait.gaitPhase=gaitPhase;gait.heroGaitPhase=heroGaitPhase;return gait;}
  return {attack,step,view,gaitView,actionKind:()=>guardian.kind,resetActions,stopMovement};
}
