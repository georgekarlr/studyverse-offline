// Keep compact batches for scenery and allow a full session of answer actors.
export function capacity(name){
 if(/^(golem|answerCrystal|shadow|transfer|sessionHolder|sessionCollectible)/.test(name))return 128;
 if(/^(floor|pillar|fireball|hazardImpact|blinkEffect|dashEffect|respawnEffect|target)/.test(name))return 32;
 return 2;
}

export function writeInstance(c,dst,o){
 dst[o]=c.x;dst[o+1]=c.y;dst[o+2]=c.z;
 dst[o+3]=c.sx;dst[o+4]=c.sy;dst[o+5]=c.sz;
 dst[o+6]=Math.cos(c.angle);dst[o+7]=Math.sin(c.angle);
 dst[o+8]=c.color[0];dst[o+9]=c.color[1];dst[o+10]=c.color[2];dst[o+11]=c.glow;
}

export function frustumPlanes(vp,out){
 for(let i=0;i<6;i++)for(let j=0;j<4;j++){
  out[i*4+j]=vp[j*4+3]+(i%2?-1:1)*vp[j*4+(i>>1)];
 }
 return out;
}
