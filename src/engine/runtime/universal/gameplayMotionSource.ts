// Suspend registered PlayCanvas components only on pause transitions. The app
// can keep ticking for UI, input, shader compilation and explicit draws.
export const GAMEPLAY_MOTION_SOURCE = String.raw`
  function gameplayMotion(binding) {
    const entries=new Map();
    let suspended=shouldPause();
    function shouldPause(){return !!(binding.idle || hostPaused || document.hidden);}
    function setPaused(component,state,paused){
      if (paused) {
        if (state.particle) {
          if (!component.isPlaying()) return;
          component.pause();
        } else {
          if (!component.playing) return;
          component.playing=false;
        }
        state.held=true;
      } else if (state.held) {
        state.held=false;
        if (state.particle) component.resume();
        else component.playing=true;
      }
    }
    function sync(){
      const next=shouldPause();
      if (suspended===next) return;
      suspended=next;
      for (const [component,state] of entries) setPaused(component,state,next);
    }
    function detach(state,restore){
      const component=state.component;
      component.off('beforeremove',state.remove);
      entries.delete(component);
      state.component=null;
      if (restore) setPaused(component,state,false);
    }
    function track(component,particle){
      let state=entries.get(component);
      if (!state) {
        state={component,particle,held:false,owners:0,remove:()=>detach(state,false)};
        entries.set(component,state);
        component.once('beforeremove',state.remove);
        if (suspended) setPaused(component,state,true);
      }
      state.owners++;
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
  function trackMotion(binding,component,particle){
    if (!binding.motion) binding.motion=gameplayMotion(binding);
    return binding.motion.track(component,particle);
  }
  function registerGameplayMotion({animations=[],particles=[]}={}) {
    if (!Array.isArray(animations) || !Array.isArray(particles) || !(animations.length || particles.length))
      throw Error('Provide gameplay animations or particle systems.');
    const releases=[];
    function add(component,particle){
      const binding=appBindings.get(component?.system?.app);
      const Type=particle ? binding?.library.ParticleSystemComponent : binding?.library.AnimComponent;
      if (!Type || !(component instanceof Type)) throw Error('Provide an active PlayCanvas gameplay component.');
      releases.push(trackMotion(binding,component,particle));
    }
    function release(){while (releases.length) releases.pop()();}
    try {
      for (const anim of animations) add(anim,false);
      for (const particlesystem of particles) add(particlesystem,true);
      return release;
    } catch (error) {release();throw error;}
  }
`;
