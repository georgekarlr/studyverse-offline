// Serialized into the sandbox. Keep PlayCanvas in charge of update order,
// iteration, statistics, cloning and the actual simulation.
interface Layered { layers?: readonly number[] }
interface Actor {
  guid:string;
  tags:{has(tag:string):boolean};
  render?:Layered;
  sprite?:Layered;
  element?:Layered;
  model?:Layered;
  particlesystem?:Layered;
  script?:ScriptComponent;
  anim?:{animatesEntity(entity:Actor):boolean;rebind():void};
}
interface Handle {off():void}
interface ScriptComponent {
  enabled:boolean;
  on(event:'set_enabled',callback:(name:string,old:boolean,value:boolean)=>void):Handle;
}
interface MotionSystem {
  store:Record<string,{entity:Actor}>;
  on(event:string,callback:(entity:Actor)=>void):Handle;
}
interface Systems {
  anim?:MotionSystem;
  particlesystem?:MotionSystem;
  script?:MotionSystem;
  rigidbody?:{timeScale:number};
  on(event:'meshInstancesChange',callback:(component:{entity:Actor})=>void):Handle;
}

type Clone=(copy:Actor)=>void;
type Release=()=>void;
type Key='studyversePause'|'studyverseShadow';
interface Observer {
  changed?:(()=>void)|null;
  cloned?:Clone;
}
interface Entity extends Actor {
  studyversePause?:Observer;
  studyverseShadow?:Observer;
  addComponent(key:Key):Observer;
  removeComponent(key:Key):void;
}
interface LifecycleSystem {id:string;users:number;destroy():void}
interface Binding {
  library:{
    Component:new (...args:unknown[])=>Observer;
    ComponentSystem:new (app:unknown)=>{destroy():void};
  };
  app:{systems:{add(system:LifecycleSystem):void;remove(system:LifecycleSystem):void}};
  studyversePause?:LifecycleSystem;
  studyverseShadow?:LifecycleSystem;
}

// PlayCanvas delivers hierarchy and clone events directly to components.
// These observers have no update phase. The last owner removes the entire
// system. An authored clone never inherits its source's registrations.
export function observeLifecycle(binding:Binding,key:Key,actor:Entity,changed:(()=>void)|null,cloned?:Clone) {
  let system=binding[key];
  if (!system) {
    const {Component,ComponentSystem}=binding.library;
    class ObserverComponent extends Component {
      onEnable(){this.changed?.();}
      onDisable(){this.changed?.();}
    }
    class ObserverSystem extends ComponentSystem {
      id=key;
      ComponentType=ObserverComponent;
      users=0;
      cloneComponent(source:Entity,copy:Entity){source[key]?.cloned?.(copy);}
    }
    system=new ObserverSystem(binding.app);
    binding.app.systems.add(system);
    binding[key]=system;
  }
  const observer=actor.addComponent(key);
  system.users++;
  observer.changed=changed;
  observer.cloned=cloned;
  return ()=>{
    observer.changed=null;
    observer.cloned=undefined;
    if (actor[key]===observer) actor.removeComponent(key);
    if (!--system.users) {
      binding.app.systems.remove(system);
      system.destroy();
      delete binding[key];
    }
  };
}

export function bindNativeMotion(systems:Systems|undefined,ui:number,onClone:(actor:Actor,copy:Clone)=>Release) {
  if (!systems || !(systems.anim || systems.particlesystem || systems.script || systems.rigidbody)) return;
  const {anim,particlesystem,script,rigidbody}=systems;
  const holds=new Map<Actor, {component:ScriptComponent;enabled:boolean;listener:Handle;release:Release}>();
  const handles:Handle[]=[];
  const restores:(()=>void)[]=[];
  let paused=false,scale=1;

  function isMenu(actor:Actor,particle:boolean) {
    const layers=(particle ? actor.particlesystem :
      actor.render ?? actor.sprite ?? actor.element ?? actor.model ?? actor.particlesystem)?.layers;
    return actor.tags.has('studyverse-ui') || (layers?.length===1 && layers[0]===ui);
  }
  function holdScripts(actor:Actor) {
    const component=actor.script;
    if (!component || holds.has(actor) || isMenu(actor,false)) return;
    // A disabled ScriptComponent keeps the authored switches of its scripts.
    // PlayCanvas removes it from both update lists, including late creations.
    const state={component,enabled:component.enabled,listener:component.on('set_enabled',changed),
      release:onClone(actor,copy=>{
        // The native script component is cloned first. Carry its intended
        // enabled state forward, never the temporary pause.
        const clone=holds.get(copy);
        if (clone) clone.enabled=state.enabled;
      })};
    holds.set(actor,state);
    let changing=false;
    function changed(_key:string,_old:boolean,enabled:boolean) {
      if (changing) return;
      state.enabled=enabled;
      freeze();
    }
    function freeze(){
      if (!component?.enabled) return;
      changing=true;
      try {component.enabled=false;} finally {changing=false;}
    }
    freeze();
  }
  function forget(actor:Actor) {
    const state=holds.get(actor);
    state?.listener.off();
    state?.release();
    holds.delete(actor);
  }
  function watch(system:MotionSystem,add:(actor:Actor)=>void,remove:(actor:Actor)=>void){
    handles.push(system.on('add',add),system.on('beforeremove',remove));
    for (const key in system.store) add(system.store[key].entity);
  }
  let heldAnimations:Set<string>|undefined;
  // A mesh can be replaced during staging. Keep rebinds working for records
  // omitted from native animation ticks, without restarting the update phase.
  const meshChanges=anim && systems.on('meshInstancesChange',component=>{
    if (!heldAnimations) return;
    for (const id of heldAnimations) {
      const clip=anim.store[id]?.entity.anim;
      if (clip?.animatesEntity(component.entity)) clip.rebind();
    }
  });
  function suspendPlayback(system:MotionSystem) {
    // PlayCanvas 2.25 enumerates its records for animation and particle ticks.
    // Temporarily omit only gameplay records from enumeration. Keyed lookups
    // keep working, and play/stop/clone still see the actual authored state.
    const {store}=system;
    const hidden=new Set<string>();
    if (system===anim) heldAnimations=hidden;
    watch(system,actor=>{
      if (isMenu(actor,system===particlesystem)) return;
      const key=actor.guid;
      Object.defineProperty(store,key,{enumerable:false});
      hidden.add(key);
    },actor=>hidden.delete(actor.guid));
    restores.push(()=>{
      for(const key of hidden) if (Object.hasOwn(store,key))
        Object.defineProperty(store,key,{enumerable:true});
    });
  }
  function sync(hold:boolean,destroying=false) {
    if (paused===hold) return;
    paused=hold;
    if (rigidbody) {
      if (hold) {scale=rigidbody.timeScale;rigidbody.timeScale=0;}
      else if (rigidbody.timeScale===0) rigidbody.timeScale=scale;
    }
    if (hold) {
      if (anim) suspendPlayback(anim);
      if (particlesystem) suspendPlayback(particlesystem);
      if (script) watch(script,holdScripts,forget);
      return;
    }
    for (const handle of handles) handle.off();
    handles.length=0;
    heldAnimations=undefined;
    for (const restore of restores) restore();
    restores.length=0;
    for (const state of holds.values()) {
      state.listener.off();
      state.release();
    }
    const scripts=[...holds];
    holds.clear();
    if (!destroying) for (const [actor,{component,enabled}] of scripts)
      if (enabled && actor.script===component && !holds.has(actor)) component.enabled=true;
  }
  return {sync,dispose(destroying=false){meshChanges?.off();sync(false,destroying);}};
}
