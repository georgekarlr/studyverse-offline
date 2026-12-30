// Serialized into the sandbox. All references are local to this function.
// PlayCanvas 2.25 uses its event receiver's store for the native update.
// Scope the subscription once, immediately after init, before game observers.
// This leaves the owning registry intact for cloning, loading and rebinds.
interface Actor {
  guid:string;
  tags:{has(tag:string):boolean};
  render?: Layered;
  sprite?: Layered;
  element?: Layered;
  model?: Layered;
  particlesystem?: Layered;
}
interface Layered { layers?: readonly number[] }
interface Records { [id:string]: {entity:Actor} }
interface MotionSystem {
  store: Records;
  updateIndex:number;
  onAnimationUpdate?(dt:number):void;
  onUpdate?(dt:number):void;
  on(event:string,callback:(entity:Actor)=>void):{off():void};
}
interface Systems {
  anim?:MotionSystem;
  particlesystem?:MotionSystem;
  rigidbody?:{timeScale:number};
  on(event:string,update:(dt:number)=>void,scope:MotionSystem):{off():void};
  off(event:string,update:(dt:number)=>void,scope:MotionSystem):void;
}

export function bindNativeMotion(systems:Systems|undefined, ui:number) {
  if (!systems || !(systems.anim || systems.particlesystem || systems.rigidbody)) return;
  const {anim,particlesystem,rigidbody}=systems;
  const tasks:{suspend():void;resume():void;dispose():void}[]=[];
  for (const system of [anim,particlesystem]) {
    if (!system) continue;
    const animation=system===anim;
    const event=animation ? 'animationUpdate' : 'update';
    const update=animation ? system.onAnimationUpdate : system.onUpdate;
    if (!update || !system.store) continue;
    const scope:MotionSystem=Object.create(system);
    if (animation) Object.defineProperty(scope,'updateIndex',{
      get(){return system.updateIndex;},
      set(index:number){system.updateIndex=index;}
    });
    systems.off(event,update,system);
    const handle=systems.on(event,update,scope);
    let add:{off():void},remove:{off():void};
    const observer={
      track(entity:Actor){
        const layers=(animation ? entity.render ?? entity.sprite ?? entity.element ?? entity.model
          : entity.particlesystem)?.layers;
        if (entity.tags.has('studyverse-ui') || (layers?.length===1 && layers[0]===ui))
          scope.store[entity.guid]=system.store[entity.guid];
      }
    };
    tasks.push({
      suspend(){
        scope.store={};
        for(const id in system.store) observer.track(system.store[id].entity);
        add=system.on('add',observer.track);
        remove=system.on('beforeremove',entity=>{delete scope.store[entity.guid];});
      },
      resume(){
        add.off();
        remove.off();
        scope.store=system.store;
      },
      dispose(){handle.off();}
    });
  }
  let paused=false,scale=1;
  return {
    sync(hold:boolean){
      if (paused===hold) return;
      paused=hold;
      if (rigidbody) {
        if (hold) {
          scale=rigidbody.timeScale;
          rigidbody.timeScale=0;
        } else if (rigidbody.timeScale===0) rigidbody.timeScale=scale;
      }
      for (const task of tasks) hold ? task.suspend() : task.resume();
    },
    dispose(){
      this.sync(false);
      for (const task of tasks) task.dispose();
    }
  };
}
