const cycle=t=>t-Math.floor(t);
const tau=2*Math.PI;

function player({play,apply},h){
  const cast=h.cast;
  if(h.reduced){
    play(cast?'reducedCast'+cast.combo:'reduced',0);
  }else{
    play('gait',cycle(h.gait/tau),h.run);
    play('breath',cycle(h.elapsed*2.3/tau));
    play('dash',0,h.dash);
    play('recovery',0,h.hit);
    if(cast)play('cast'+cast.combo,cast.progress);
  }
  apply();
}

function warden({play,apply},w){
  if(w.reduced){
    if(w.warning)play('charge',1);
  }else{
    play('gait',cycle(w.gait/tau));
    if(w.warning)play('charge',1-w.warning.left/w.warning.duration);
    else if(w.release!==null)play('release',w.release);
    else play('idle',cycle(w.elapsed/2.4));
  }
  apply();
}

export function presentCharacter(actors,item,eye,height,lod,low,tick,interval){
  const golem=item.golem;
  let distant=false;
  if(eye&&golem){
    const distance=Math.hypot(item.x-eye[0],item.y-eye[1],item.z-eye[2]);
    distant=height*1.5*item.sy<distance*Math.max(48,lod);
  }
  const actor=actors.acquire(item.mesh,low||distant);
  if(golem){
    // Only the distant walk cycle is decorative. Position, targeting, hit
    // feedback and the first frame for a recycled actor always update.
    if(!distant||golem.aimed||golem.flash||actor.id!==golem.id||actor.reduced!==golem.reduced||
      (tick+golem.slot)%interval===0){
      actor.animation.gait(golem.reduced?0:cycle(golem.gait/tau));
      actor.id=golem.id;actor.reduced=golem.reduced;
    }
    const gain=golem.flash?2.1:1;
    actor.tint(gain,gain,gain);
  }else if(item.hero){
    player(actor.animation,item.hero);
    const glow=item.hero.blink*.36;
    actor.tint(1,1+glow,1+glow*2);
  }else{
    warden(actor.animation,item.warden);
    const gain=1+item.glow;
    actor.tint(item.color[0]*gain,item.color[1]*gain,item.color[2]*gain);
  }
  return actor;
}
