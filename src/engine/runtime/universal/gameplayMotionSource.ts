// Suspend registered PlayCanvas components only on pause transitions. The app
// can keep ticking for UI, input, shader compilation and explicit draws.
export const GAMEPLAY_MOTION_SOURCE = String.raw`
  function gameplayMotion(binding) {
    const entries=new Map();
    let suspended=shouldPause();
    function shouldPause(){return !!(binding.idle || hostPaused || document.hidden);}
    function holdClip(state,clip){
      if (!clip?.isPlaying || clip.isPaused) return;
      state.held=clip;
      clip.pause();
    }
    function setPaused(component,state,paused){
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
      for (const [component,state] of entries) setPaused(component,state,next);
    }
    function detach(state,restore){
      const component=state.component;
      if (!component) return;
      component.off('beforeremove',state.remove);
      state.play?.off();
      entries.delete(component);
      state.component=null;
      if (restore) setPaused(component,state,false);
      state.play=state.held=null;
    }
    function track(component,kind){
      let state=entries.get(component);
      if (!state) {
        state={component,kind,held:false,owners:0,remove:()=>detach(state,false)};
        entries.set(component,state);
        component.once('beforeremove',state.remove);
        if (kind==='SpriteComponent') state.play=component.on('play',clip=>{
          if (suspended) holdClip(state,clip);
        });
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
  function trackMotion(binding,component,kind){
    if (!binding.motion) binding.motion=gameplayMotion(binding);
    return binding.motion.track(component,kind);
  }
  function registerGameplayMotion({animations=[],particles=[],sprites=[]}={}) {
    if (!Array.isArray(animations) || !Array.isArray(particles) || !Array.isArray(sprites) ||
        !(animations.length || particles.length || sprites.length))
      throw Error('Provide gameplay animations, particle systems or sprites.');
    const releases=[];
    function add(component,kind){
      const binding=appBindings.get(component?.system?.app);
      const Type=binding?.library[kind];
      if (!Type || !(component instanceof Type)) throw Error('Provide an active PlayCanvas gameplay component.');
      releases.push(trackMotion(binding,component,kind));
    }
    function release(){while (releases.length) releases.pop()();}
    try {
      for (const anim of animations) add(anim,'AnimComponent');
      for (const particlesystem of particles) add(particlesystem,'ParticleSystemComponent');
      for (const sprite of sprites) add(sprite,'SpriteComponent');
      return release;
    } catch (error) {release();throw error;}
  }
`;
