const white=[1,1,1];

// The crowd pass compacts the visible list in place. Keep its backing pool
// separate so that two different commands can never share the same slot.
export function createCommands(){
  const commands=[],slots=[];
  function add(mesh,x,y,z,angle=0,sx=1,sy=1,sz=1,extra){
    const item=slots[commands.length]??={};
    item.mesh=mesh;item.x=x;item.y=y;item.z=z;item.angle=angle;
    item.sx=sx;item.sy=sy;item.sz=sz;item.color=extra?.color||white;
    item.glow=extra?.glow||0;item.time=extra?.time;item.clip=extra?.clip;
    item.actor=extra?.actor;item.hero=extra?.hero;item.warden=extra?.warden;
    item.loop=extra?.loop;item.pose=null;item.golem=null;
    commands.push(item);
    return item;
  }
  function golem(g,aimed,reduced,scale=1){
    add('shadow',g.x,.008,g.z,0,.55,1,.48);
    const item=add('golem',g.x,0,g.z,g.heading||0,scale,scale,scale);
    const walk=item.walk??={};
    walk.aimed=aimed;walk.id=g.id;walk.slot=g.slot;walk.gait=g.gait||0;
    walk.reduced=reduced;walk.flash=g.flash;
    item.golem=walk;
  }
  return {commands,add,golem};
}
