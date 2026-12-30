// Direct PlayCanvas imports and SDK applications share the native systems.
// Visit each store only on suspension. Changes while paused arrive as events.
export const AUTOMATIC_MOTION_SOURCE = String.raw`
  // PlayCanvas subscribes the system's update method in its constructor.
  // Keep that exact subscription for the lifetime of the system. Removing
  // and re-adding it moves gameplay observers ahead of the native update.
  const motionScope=Symbol();
  function bindMotionSystem(descriptors,library,name,method) {
    const System=library[name];
    if (!System) return;
    const update=System.prototype[method];
    descriptors[name]={enumerable:true,value:class extends System {
      [motionScope]=null;
      [method](dt){return update.call(this[motionScope] ?? this,dt);}
    }};
  }
  function motionPaused(binding) {
    return !!(binding.idle || binding.staging || hostPaused || pageHidden);
  }
  // Run the original PlayCanvas update against just the UI records while
  // suspended. Keep the real registry and authored component state intact
  // for cloning, async asset loads and play/stop requests during the hold.
  function suspendSystem(system,ui) {
    const anim=system.id==='anim';
    const scope=Object.create(system);
    scope.store={};
    // AnimComponent reads the owning system's clock for evaluationInterval.
    if (anim) Object.defineProperty(scope,'updateIndex',{
      get(){return system.updateIndex;},
      set(index){system.updateIndex=index;}
    });
    function include(entity,component) {
      const layers=anim ? (entity.render ?? entity.sprite ?? entity.element ?? entity.model)?.layers : component.layers;
      if (entity.tags.has('studyverse-ui') || (layers?.length===1 && layers[0]===ui))
        scope.store[entity.guid]=system.store[entity.guid];
    }
    for (const id in system.store) {
      const entity=system.store[id].entity;
      include(entity,entity[system.id]);
    }
    const added=system.on('add',include);
    const removed=system.on('beforeremove',entity=>{delete scope.store[entity.guid];});
    system[motionScope]=scope;
    return function release() {
      added.off();
      removed.off();
      system[motionScope]=null;
    };
  }
  function syncMotion(binding) {
    const paused=motionPaused(binding);
    if (paused && !binding.releaseMotion) {
      const systems=binding.app.systems,ui=binding.library.LAYERID_UI;
      const animations=systems?.anim && suspendSystem(systems.anim,ui);
      const particles=systems?.particlesystem && suspendSystem(systems.particlesystem,ui);
      if (animations || particles) binding.releaseMotion=function(){
        binding.releaseMotion=null;
        animations?.();
        particles?.();
      };
    } else if (!paused) binding.releaseMotion?.();
    binding.motion?.sync(paused);
  }
`;

// Only sprite clips and individual sound slots require explicit ownership.
export const GAMEPLAY_MOTION_SOURCE = String.raw`
  function gameplayMotion(binding) {
    const entries=new Map(), systems=new Map(), soundSlots=new Map();
    let suspended=motionPaused(binding);
    // PlayCanvas passes our state as the event scope. These shared callbacks
    // are attached only while suspended, including for late registrations.
    function hold(item){
      if (!this.watching || !item?.isPlaying) return;
      if (this.sound) {
        if (item.isSuspended) return;
        (this.held ??= new Set()).add(item);
        // pause can synchronously trigger stop or removal.
        if (!item.pause()) this.held?.delete(item);
      } else if (!item.isPaused) {
        this.held=item;
        item.pause();
      }
    }
    function forget(instance){this.held?.delete(instance);}
    function suspend(state){
      // A synchronous pause callback can register another entry in this pass.
      if (state.watching) return;
      const component=state.component;
      state.watching=true;
      component.on('play',hold,state);
      component.on('resume',hold,state);
      if (state.sound) {
        component.on('stop',forget,state);
        component.on('end',forget,state);
        for (const instance of component.instances) hold.call(state,instance);
      } else hold.call(state,component.currentClip);
    }
    function unwatch(state,restore){
      if (!state.watching) return;
      const {component,held}=state;
      state.watching=false;
      state.held=null;
      component.off('play',hold,state);
      component.off('resume',hold,state);
      if (state.sound) {
        component.off('stop',forget,state);
        component.off('end',forget,state);
        if (restore && held) for (const instance of held) {
          if (instance.isPaused) instance.resume();
        }
      } else if (restore && held && held===component.currentClip && held.isPlaying && held.isPaused)
        held.resume();
    }
    function sync(paused){
      if (suspended===paused) return;
      suspended=paused;
      for (const state of entries.values()) {
        if (suspended!==paused) break;
        if (paused) suspend(state);
        else unwatch(state,true);
      }
    }
    // PlayCanvas supplies the actual component being removed. Sound slots
    // share a component and can be replaced, so index their original owner.
    function removed(entity,owner){
      const state=entries.get(owner);
      if (state) detach(state,false);
      const slots=soundSlots.get(owner);
      if (slots) for (const slot of slots) detach(slot,false);
    }
    function watch(state){
      const system=state.owner.system;
      let group=systems.get(system);
      if (!group) {
        group={count:0,handle:system.on('beforeremove',removed)};
        systems.set(system,group);
      }
      group.count++;
      if (state.sound) {
        let slots=soundSlots.get(state.owner);
        if (!slots) soundSlots.set(state.owner,slots=new Set());
        slots.add(state);
      }
    }
    function detach(state,restore){
      const component=state.component;
      if (!component) return;
      const system=state.owner.system,group=systems.get(system);
      if (!--group.count) {
        group.handle.off();
        systems.delete(system);
      }
      if (state.sound) {
        const slots=soundSlots.get(state.owner);
        slots.delete(state);
        if (!slots.size) soundSlots.delete(state.owner);
      }
      entries.delete(component);
      unwatch(state,restore);
      state.owner=state.component=null;
    }
    function track(component,owner=component){
      let state=entries.get(component);
      if (!state) {
        state={component,owner,sound:owner!==component,watching:false,held:null,owners:0};
        entries.set(component,state);
        watch(state);
      }
      if (++state.owners===1 && suspended) suspend(state);
      let active=true;
      return function release(){
        if (!active) return;
        active=false;
        if (state.component && --state.owners===0) detach(state,true);
      };
    }
    binding.cleanup(function(destroying){
      for (const state of entries.values()) detach(state,!destroying);
    });
    return {sync,track};
  }
  function registerGameplayMotion(options={}) {
    if ('animations' in options || 'particles' in options)
      throw Error('Animations and particles pause automatically. Register only gameplay sprites and sounds.');
    const {sprites=[],sounds=[]}=options;
    if (!Array.isArray(sprites) || !Array.isArray(sounds) ||
        !(sprites.length || sounds.length))
      throw Error('Provide gameplay sprites or sounds.');
    const releases=[];
    function add(component,kind,names){
      const binding=bindingFor(component?.system?.app);
      const Type=binding?.library[kind];
      if (!Type || !(component instanceof Type)) throw Error('Provide an active PlayCanvas gameplay component.');
      const motion=(binding.motion ??= gameplayMotion(binding));
      if (kind==='SoundComponent') {
        const keys=names ?? Object.keys(component.slots);
        if (!Array.isArray(keys) || !keys.length) throw Error('Provide gameplay sound slots.');
        for (const name of keys) {
          const slot=component.slot(name);
          if (!(slot instanceof binding.library.SoundSlot)) throw Error('Choose an existing PlayCanvas sound slot.');
          releases.push(motion.track(slot,component));
        }
      } else releases.push(motion.track(component));
    }
    function release(){while (releases.length) releases.pop()();}
    try {
      for (const sprite of sprites) add(sprite,'SpriteComponent');
      for (const sound of sounds) add(sound?.component ?? sound,'SoundComponent',sound?.component ? sound.slots : undefined);
      return release;
    } catch (error) {release();throw error;}
  }
`;
