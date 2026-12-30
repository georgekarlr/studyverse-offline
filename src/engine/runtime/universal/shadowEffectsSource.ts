// Native realtime scheduling and atlas ownership for registered shadow casters.
export const SHADOW_EFFECTS_SOURCE=String.raw`
  const maxShadowInterval=12;
  // Only throttle registered real-time maps on rendered frames.
  function shadowScheduler(binding) {
    const {app,library:pc}=binding, lights=new Set(), active=new Set(), local=new Set();
    let localPaused=false;
    const nextPhase=new Uint32Array(maxShadowInterval+1);
    let renderHook, offEffect, offLimit, cadence, limit, frame=0;
    function restore(entry){
      const light=entry.light;
      if (entry.owned) {
        // PlayCanvas consumes THISFRAME after rendering the map and leaves
        // NONE in its place. An invisible light may still be armed.
        light.shadowUpdateMode=pc.SHADOWUPDATE_REALTIME;
        entry.owned=false;
      }
      if (entry.mask && light.shadowUpdateOverrides===entry.mask)
        light.shadowUpdateOverrides=entry.original;
      entry.mask=null;
    }
    // Resolve presets on transitions. Only lights that actually need a
    // reduced update rate belong in the render callbacks.
    function rate(){
      const level=effectiveEffect('shadows');
      if (!automaticGraphics || level==='off') return 0;
      return level==='low' ? 3 : level==='medium' ? 2 : level ? 1 : getPerformanceProfile().shadowInterval;
    }
    function select(entry){
      const stride=cadence && (entry.interval || cadence);
      const {light,cascades}=entry;
      const cap=cascades && limit && !app.xr?.active && !light.shadowBounds &&
        (entry.owned || light.shadowUpdateMode===pc.SHADOWUPDATE_REALTIME) &&
        (light.shadowUpdateOverrides===entry.mask || !light.shadowUpdateOverrides?.length) ? limit : null;
      if (entry.stride===stride && entry.cap===cap) return;
      // Detach the old mask before PlayCanvas replaces the native shadow map.
      restore(entry);
      if (cascades && entry.cap!==cap) {
        entry.cap=cap;
        if (cascades(cap) && light.castShadows && light.enabled!==false) binding.redraw();
      }
      entry.stride=stride;
      if (stride>1) {
        entry.phase=nextPhase[stride]++ % stride;
        entry.group.add(entry);
      } else entry.group.delete(entry);
    }
    function syncHooks(){
      if (active.size || local.size) renderHook ??= app.on('prerender',update);
      else if (renderHook) {
        renderHook.off();
        renderHook=null;
      }
    }
    function refresh(){
      const next=rate(), nextLimit=effectiveEffect('cascadeLimit');
      if (cadence===next && limit===nextLimit) return;
      cadence=next;
      limit=nextLimit;
      for (const entry of lights) select(entry);
      syncHooks();
    }
    function update(){
      const index=frame++, xr=app.xr?.active;
      if (active.size) updateLights(active,index,xr,false);
      // PlayCanvas can turn off clustered shadows independently of the
      // directional maps. Check the scene once, even with many local lights.
      if (local.size) {
        const paused=app.scene.clusteredLightingEnabled && app.scene.lighting?.shadowsEnabled===false;
        if (!paused) updateLights(local,index,xr,localPaused);
        localPaused=paused;
      }
    }
    function updateLights(group,index,xr,warm){
      for (const entry of group) {
        const {light,stride,phase}=entry;
        if (xr || !light.castShadows ||
            (!entry.owned && light.shadowUpdateMode!==pc.SHADOWUPDATE_REALTIME) ||
            (light.shadowUpdateOverrides!==entry.mask && light.shadowUpdateOverrides?.length)) {
          if (entry.mask || entry.owned) restore(entry);
          continue;
        }
        const count=light.type==='directional' && !light.shadowBounds ? light.numCascades : 1;
        if (entry.mask && (count!==entry.mask.length || light.shadowUpdateOverrides!==entry.mask))
          restore(entry);
        if (count>1) {
          // Initialize all cascades, then rotate their native override mask.
          if (entry.owned) restore(entry);
          if (!entry.mask) {
            entry.mask=new Array(count).fill(pc.SHADOWUPDATE_REALTIME);
            entry.original=light.shadowUpdateOverrides;
            light.shadowUpdateOverrides=entry.mask;
            entry.remaining=phase;
          } else {
            for (let i=0;i<count;i++) entry.mask[i]=i%stride===entry.remaining ?
              pc.SHADOWUPDATE_REALTIME : pc.SHADOWUPDATE_NONE;
            entry.remaining=(entry.remaining+1)%stride;
          }
        } else if (warm || !entry.owned || index%stride===phase) {
          // Warm all maps once. Subsequent frames spread the lights across
          // the interval, with no postrender restore or skipped-light list.
          entry.owned=true;
          if (light.shadowUpdateMode!==pc.SHADOWUPDATE_THISFRAME)
            light.shadowUpdateMode=pc.SHADOWUPDATE_THISFRAME;
        }
      }
    }
    return function schedule(light,interval){
      const cascades=!interval && light.type==='directional' && !light.shadowBounds &&
        Number.isInteger(light.numCascades) && managedSetting(light,'numCascades',
          (base,cap)=>cap ? Math.min(base,cap) : base);
      const group=light.type==='omni' || light.type==='spot' ? local : active;
      const entry={light,group,interval,cascades,cap:null,remaining:0,phase:0,mask:null,owned:false};
      if (!lights.size) {
        cadence=rate();
        limit=effectiveEffect('cascadeLimit');
        binding.syncShadows=refresh;
        profileListeners.add(refresh);
        offEffect=listenEffect('shadows',refresh);
        offLimit=listenEffect('cascadeLimit',refresh);
      }
      lights.add(entry);
      select(entry);
      syncHooks();
      return function(destroying){
        lights.delete(entry);
        group.delete(entry);
        restore(entry);
        if (!destroying && entry.cap && cascades(null) && light.castShadows) binding.redraw();
        syncHooks();
        if (!lights.size) {
          binding.syncShadows=null;
          profileListeners.delete(refresh);
          offEffect();
          offLimit();
        }
      };
    };
  }
  // Automatic relief and an explicit Low choice share the same ceiling.
  function shadowSize(original,level){
    if (level==='low') return Math.min(512,original);
    return level==='medium' ? 1024 : level==='high' ? 2048 : original;
  }
  // Clustered omni and spot lights share one atlas. Apply the preset only
  // once per scene and restore the authored size after the last owner leaves.
  function useShadowAtlas(binding,light){
    const scene=binding?.app.scene;
    if (!scene?.clusteredLightingEnabled || (light.type!=='omni' && light.type!=='spot')) return;
    const lighting=scene.lighting;
    if (!Number.isFinite(lighting?.shadowAtlasResolution)) return;
    if (!binding.atlas) {
      const size=managedSetting(lighting,'shadowAtlasResolution',shadowSize);
      // Keep the requested size ready for reactivation. Changing it while
      // clustered shadows are off need not wake an on-demand scene.
      const resize=level=>{if (size(level) && lighting.shadowsEnabled!==false) binding.redraw();};
      binding.atlas={owners:0,resize,off:listenEffect('shadows',resize)};
    }
    const atlas=binding.atlas;
    atlas.owners++;
    return function(destroying){
      if (--atlas.owners) return;
      binding.atlas=null;
      atlas.off();
      if (!destroying) atlas.resize(null);
    };
  }
  function installLight(binding,light,interval){
    let release;
    function sync(){
      if (light.enabled!==false && light.entity?.enabled!==false)
        release ??= activateLight(binding,light,interval);
      else stop(false);
    }
    function stop(destroying){
      const end=release;
      release=null;
      end?.(destroying);
    }
    const releaseObserver=light.entity && binding &&
      observeHierarchy(binding,light.entity,sync);
    const enabled=light.on?.('set_enabled',sync);
    sync();
    return function(destroying){
      enabled?.off();
      releaseObserver?.();
      stop(destroying);
    };
  }
  function activateLight(binding,light,interval){
    // A quality override may suppress authored casters. It must never
    // turn a fill light into another shadow pass.
    const cast=managedSetting(light,'castShadows',(base,level)=>level==='off' ? false : base);
    const releaseAtlas=useShadowAtlas(binding,light);
    const resize=!releaseAtlas && managedSetting(light,'shadowResolution',shadowSize);
    const realtime=binding?.library.SHADOWUPDATE_REALTIME;
    let unschedule;
    if (interval!==1 && realtime!=null && light.shadowUpdateMode===realtime && !light.shadowUpdateOverrides?.length) {
      if (!binding.scheduleShadow) binding.scheduleShadow=shadowScheduler(binding);
      unschedule=binding.scheduleShadow(light,interval);
    }
    function apply(level){
      const changed=cast(level);
      const resized=resize && level!=='off' && resize(level);
      if ((changed || (resized && light.castShadows)) && light.enabled!==false &&
          light.entity?.enabled!==false && (!releaseAtlas || binding.app.scene.lighting.shadowsEnabled!==false))
        binding?.redraw();
    }
    const off=listenEffect('shadows',apply);
    return function(destroying){
      off();
      unschedule?.(destroying);
      releaseAtlas?.(destroying);
      if (!destroying) apply(null);
    };
  }
  function registerLights(group,lights,options){
    const interval=Number.isInteger(options.shadowInterval) ? Math.min(maxShadowInterval,Math.max(1,options.shadowInterval)) : 0;
    for (const light of lights) {
      // Off may have temporarily suppressed a caster that another
      // group owns. Unmanaged fill lights need no atlas or schedule.
      if (light.castShadows===false && !managedEffects.has(light)) continue;
      const binding=bindingFor(light.system?.app);
      manageEffect(group,light,interval,binding,light,()=>installLight(binding,light,interval));
    }
  }
`;
