// Suspend registered PlayCanvas components only on pause transitions. The app
// can keep ticking for UI, input, shader compilation and explicit draws.
export const GAMEPLAY_MOTION_SOURCE = String.raw`
  function gameplayMotion(binding) {
    const entries=new Map(), systems=new Map(), soundSlots=new Map();
    let suspended=shouldPause();
    function shouldPause(){return !!(binding.idle || hostPaused || document.hidden);}
    function holdClip(state,clip){
      if (!clip?.isPlaying || clip.isPaused) return;
      state.held=clip;
      clip.pause();
    }
    function holdSound(state,instance){
      if (!instance.isPlaying || instance.isSuspended) return;
      // pause() can synchronously fire stop or removal callbacks.
      state.audio.add(instance);
      if (!instance.pause()) state.audio?.delete(instance);
    }
    function setPaused(component,state,paused){
      if (state.audio) {
        // A slot may overlap sounds and may contain instances paused by the
        // creator. Only resume the instances that we actually stopped.
        if (paused) {
          for (const instance of component.instances) holdSound(state,instance);
        } else {
          const held=state.audio;
          for (const instance of held) {
            held.delete(instance);
            if (instance.isPaused) instance.resume();
          }
        }
        return;
      }
      if (paused) {
        if (state.kind==='SpriteComponent') {
          holdClip(state,component.currentClip);
          return;
        }
        if (state.kind==='ParticleSystemComponent') {
          if (!component.isPlaying()) return;
          component.pause();
        } else {
          if (!component.playing) return;
          component.playing=false;
        }
        state.held=true;
      } else if (state.held) {
        const held=state.held;
        state.held=false;
        if (state.kind==='SpriteComponent') {
          if (held===component.currentClip && held.isPlaying && held.isPaused) held.resume();
        } else if (state.kind==='ParticleSystemComponent') component.resume();
        else component.playing=true;
      }
    }
    function sync(){
      const next=shouldPause();
      if (suspended===next) return;
      suspended=next;
      for (const [component,state] of entries) if (state.owners) setPaused(component,state,next);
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
      if (state.kind==='SoundSlot') {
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
      if (state.audio) {
        const slots=soundSlots.get(state.owner);
        slots.delete(state);
        if (!slots.size) soundSlots.delete(state.owner);
      }
      if (state.listeners) for (const handle of state.listeners) handle.off();
      entries.delete(component);
      state.component=null;
      if (restore) setPaused(component,state,false);
      if (state.tracks) for (const release of state.tracks) release();
      state.tracks=null;
      state.owner=state.listeners=state.audio=state.held=null;
    }
    function track(component,kind,owner=component,releaseTrack,pause=true){
      let state=entries.get(component);
      if (!state) {
        state={component,kind,owner,held:false,owners:0};
        entries.set(component,state);
        watch(state);
        if (kind==='SpriteComponent') state.listeners=[component.on('play',clip=>{
          if (suspended) holdClip(state,clip);
        })];
        if (kind==='SoundSlot') {
          state.audio=new Set();
          const hold=instance=>{if (suspended) holdSound(state,instance);};
          const forget=instance=>state.audio.delete(instance);
          state.listeners=[component.on('play',hold),component.on('resume',hold),
            component.on('stop',forget),component.on('end',forget)];
        }
      }
      if (releaseTrack) (state.tracks ??= new Set()).add(releaseTrack);
      if (pause && ++state.owners===1 && suspended) setPaused(component,state,true);
      let active=true;
      return function release(){
        if (!active) return;
        active=false;
        if (!state.component) return;
        if (releaseTrack) state.tracks.delete(releaseTrack);
        if (pause) state.owners--;
        if (state.owners) return;
        if (!state.tracks?.size) detach(state,true);
        else if (pause) setPaused(component,state,false);
      };
    }
    binding.cleanup(function(destroying){
      for (const state of entries.values()) detach(state,!destroying);
    });
    return {sync,track};
  }
  function trackMotion(binding,component,kind,owner,releaseTrack,pause){
    if (!binding.motion) binding.motion=gameplayMotion(binding);
    return binding.motion.track(component,kind,owner,releaseTrack,pause);
  }
  function registerGameplayMotion({animations=[],particles=[],sprites=[],sounds=[]}={}) {
    if (!Array.isArray(animations) || !Array.isArray(particles) || !Array.isArray(sprites) || !Array.isArray(sounds) ||
        !(animations.length || particles.length || sprites.length || sounds.length))
      throw Error('Provide gameplay animations, particle systems, sprites or sounds.');
    const releases=[];
    function add(component,kind,names){
      const binding=bindingFor(component?.system?.app);
      const Type=binding?.library[kind];
      if (!Type || !(component instanceof Type)) throw Error('Provide an active PlayCanvas gameplay component.');
      if (kind==='SoundComponent') {
        const keys=names ?? Object.keys(component.slots);
        if (!Array.isArray(keys) || !keys.length) throw Error('Provide gameplay sound slots.');
        for (const name of keys) {
          const slot=component.slot(name);
          if (!(slot instanceof binding.library.SoundSlot)) throw Error('Choose an existing PlayCanvas sound slot.');
          releases.push(trackMotion(binding,slot,'SoundSlot',component));
        }
      } else releases.push(trackMotion(binding,component,kind));
    }
    function release(){while (releases.length) releases.pop()();}
    try {
      for (const anim of animations) add(anim,'AnimComponent');
      for (const particlesystem of particles) add(particlesystem,'ParticleSystemComponent');
      for (const sprite of sprites) add(sprite,'SpriteComponent');
      for (const sound of sounds) add(sound?.component ?? sound,'SoundComponent',sound?.component ? sound.slots : undefined);
      return release;
    } catch (error) {release();throw error;}
  }
`;
