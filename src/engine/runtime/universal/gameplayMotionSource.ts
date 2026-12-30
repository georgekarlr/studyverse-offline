// One pause flag per application. Only physics needs automatic clock
// management. Native scripts read the flag without lifecycle transitions.
export function motionSource(physics:boolean,registered:boolean,guard:boolean) {
  if (!physics && !registered && !guard) return '';
  return `
  function syncMotion(binding) {
    const paused=!!(binding.idle || binding.staging || hostPaused || pageHidden);
    if (binding.paused===paused) return;
    binding.paused=paused;
    ${physics ? `const bodies=binding.app.systems?.rigidbody;
    if (bodies) {
      if (paused) {
        binding.physicsScale=bodies.timeScale;
        bodies.timeScale=0;
      } else if (bodies.timeScale===0 && binding.physicsScale!==undefined) {
        bodies.timeScale=binding.physicsScale;
      }
    }` : ''}
    ${registered ? 'binding.motion?.sync(paused);' : ''}
  }
  `;
}

// PlayCanvas creates the emitter on first enable. Wait only for that
// transition, then capture the real playback state, including manual
// pauses and autoPlay:false. Dormant components need no hierarchy listener
// until the component itself is enabled under a disabled parent.
const PARTICLE_HOLD_SOURCE=String.raw`
    function stopWaiting(state){
      state.enabledEvent?.off();
      state.releaseHierarchy?.();
      state.enabledEvent=state.releaseHierarchy=null;
    }
    function holdParticle(){
      const component=this.component;
      if (!this.watching || !component) return;
      if (!component.emitter) {
        if (!component.enabled)
          this.enabledEvent ??= component.on('set_enabled',holdParticle,this);
        else if (!component.entity.enabled)
          this.releaseHierarchy ??= observeHierarchy(binding,component.entity,holdParticle,this);
        return;
      }
      stopWaiting(this);
      this.held=component.isPlaying();
      if (this.held) component.pause();
    }
`;

// Registration explicitly separates gameplay effects from menu effects.
// No per-frame polling, component registry edits or replacement update loop.
export function gameplayMotionSource(particles:boolean) {
  return String.raw`
  function gameplayMotion(binding) {
    const entries=new Map(), systems=new Map(), soundSlots=new Map();
    let suspended=binding.paused;
    ${particles ? PARTICLE_HOLD_SOURCE : ''}
    // PlayCanvas passes our state as the event scope. These shared callbacks
    // are attached only while suspended, including for late registrations.
    function hold(item){
      if (!this.watching || !item?.isPlaying) return;
      if (this.kind==='sound') {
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
      if (state.kind==='anim') {
        state.held=component.playing;
        if (state.held) component.playing=false;
        return;
      }
      ${particles ? "if (state.kind==='particlesystem') return holdParticle.call(state);" : ''}
      component.on('play',hold,state);
      component.on('resume',hold,state);
      if (state.kind==='sound') {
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
      if (state.kind==='anim') {
        if (restore && held) component.playing=true;
        return;
      }
      ${particles ? `if (state.kind==='particlesystem') {
        stopWaiting(state);
        if (restore && held) component.resume();
        return;
      }` : ''}
      component.off('play',hold,state);
      component.off('resume',hold,state);
      if (state.kind==='sound') {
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
      if (state.kind==='sound') {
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
      if (state.kind==='sound') {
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
        state={component,owner,kind:owner.system.id,watching:false,held:null,owners:0};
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
    const {animations=[],particles=[],sprites=[],sounds=[]}=options;
    const groups=[animations,particles,sprites,sounds];
    if (!groups.every(Array.isArray) || !groups.some(group=>group.length))
      throw Error('Provide gameplay animations, particle systems, sprites or sounds.');
    const releases=[];
    function add(component,kind,names){
      const binding=bindingFor(component?.system?.app);
      if (!binding || component.system!==binding.app.systems[kind] || component.entity?.[kind]!==component)
        throw Error('Provide an active PlayCanvas gameplay component.');
      const motion=(binding.motion ??= gameplayMotion(binding));
      if (kind==='sound') {
        const keys=names ?? Object.keys(component.slots);
        if (!Array.isArray(keys) || !keys.length) throw Error('Provide gameplay sound slots.');
        for (const name of keys) {
          const slot=component.slot(name);
          if (!slot || !Object.hasOwn(component.slots,name)) throw Error('Choose an existing PlayCanvas sound slot.');
          releases.push(motion.track(slot,component));
        }
      } else releases.push(motion.track(component));
    }
    function release(){while (releases.length) releases.pop()();}
    try {
      for (const animation of animations) add(animation,'anim');
      ${particles ? "for (const particle of particles) add(particle,'particlesystem');" :
        "if (particles.length) throw Error('Import ParticleSystemComponentSystem to register particles.');"}
      for (const sprite of sprites) add(sprite,'sprite');
      for (const sound of sounds) add(sound?.component ?? sound,'sound',sound?.component ? sound.slots : undefined);
      return release;
    } catch (error) {release();throw error;}
  }
`;
}
