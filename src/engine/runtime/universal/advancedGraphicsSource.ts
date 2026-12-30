import { advancedOptions } from '../../advancedGraphics';

// Inside the isolated SDK. Keep requested values separate from frame-by-frame
// resolution changes. Only explicitly registered effects touch creator state.
export const ADVANCED_GRAPHICS_SOURCE = String.raw`
  var allowedOverrides = ${JSON.stringify(advancedOptions)};
  var graphicsOverrides = {};
  var effectHandlers = {cascadeLimit:new Set(),shadows:new Set(),antiAliasing:new Set(),postProcessing:new Set()};
  function parseOverrides(raw) {
    var result={};
    if (raw && typeof raw==='object') {
      Object.keys(allowedOverrides).forEach(function(key){
        if (allowedOverrides[key].includes(raw[key])) result[key]=raw[key];
      });
    }
    return result;
  }
  function graphicsRate() {
    var rate=graphicsOverrides.fps;
    return rate==='unlimited' ? 0 : rate ? Number(rate) : graphicsModes[graphicsMode].fps;
  }
  function dynamicResolution() {
    if (graphicsOverrides.dynamic) return graphicsOverrides.dynamic==='on';
    return graphicsMode==='auto' && !graphicsOverrides.scale;
  }
  function scaleCeiling() {
    return graphicsOverrides.scale ? Number(graphicsOverrides.scale)/100 : graphicsModes[graphicsMode].scale;
  }
  function textureQuality() {
    if (!automaticGraphics) return 'original';
    var quality=graphicsOverrides.texture;
    if (quality==='low') return 'performance';
    if (quality==='medium') return 'balanced';
    return quality || (graphicsMode==='battery' || gameRelief ? 'performance' : graphicsMode);
  }
  // Effects can create or release a CameraFrame inside a preset callback.
  // Resolve the final sizing owner before committing each changed pass once.
  const pendingSizes=new Set(), pendingFrames=new Set();
  let graphicsDepth=0;
  function sizeEngine(binding){
    if (graphicsDepth) pendingSizes.add(binding);
    else applyEngine(binding);
  }
  function applyEngine(binding){
    try {binding.apply();} catch (_e) {binding.dispose();}
  }
  function updateCamera(frame,commit=false){
    if (!frame.app.graphicsDevice) return;
    if (frame.enabled===false) {
      // A direct camera still needs a draw to pick up new effects or scaling.
      bindingFor(frame.app)?.redraw();
      return;
    }
    if (graphicsDepth && !commit) {pendingFrames.add(frame);return;}
    frame.update();
    bindingFor(frame.app)?.redraw();
  }
  function commitCamera(frame){
    if (pendingFrames.delete(frame)) {
      try {updateCamera(frame,true);} catch (_e) { /* Isolate a failed optional pass. */ }
    }
  }
  function batchGraphics(apply){
    graphicsDepth++;
    try {return apply();}
    finally {
      if (graphicsDepth===1) {
        for (const binding of pendingSizes) applyEngine(binding);
        pendingSizes.clear();
      }
      if (--graphicsDepth===0) {
        for (const frame of pendingFrames) commitCamera(frame);
      }
    }
  }

  function effectChange(key,handler) {
    try {handler(effectiveEffect(key));}
    catch (_e) {effectHandlers[key].delete(handler);}
  }
  // Compare resolved levels so a preset change can restore authored
  // settings, and identical defaults never rebuild a camera or shadow map.
  const appliedEffects={cascadeLimit:null,shadows:null,antiAliasing:null,postProcessing:null};
  function publishEffects() {
    Object.keys(effectHandlers).forEach(function(key){
      const next=effectiveEffect(key);
      if (appliedEffects[key]===next) return;
      appliedEffects[key]=next;
      for (var handler of Array.from(effectHandlers[key])) {
        if (effectHandlers[key].has(handler)) effectChange(key,handler);
      }
    });
  }
  function advancedCapabilities(support) {
    const timed=adaptiveLoops>0 || !!(automaticGraphics && activeBinding?.sampleAllowed());
    return {
      fps:support.fps, scale:support.resolution, dynamic:support.resolution && timed,
      texture:automaticGraphics && window.StudyVerseAssets?.supportsTextureQuality===true,
      shadows:effectHandlers.shadows.size>0, antiAliasing:effectHandlers.antiAliasing.size>0
    };
  }
`;

// Only projects importing the SDK can register scene effects.
export const MANAGED_EFFECTS_SOURCE = String.raw`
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
  function listenEffect(key,handler){
    effectHandlers[key].add(handler);
    if (effectiveEffect(key)) effectChange(key,handler);
    return ()=>effectHandlers[key].delete(handler);
  }
  // Low MSAA is one sample. A lazy AA-only camera would allocate a color
  // target and resolve it without smoothing any edges. Custom filters can
  // opt in to a distinct Low level. Existing native frames keep their SMAA.
  function listenAntiAliasing(options){
    const apply=options.antiAliasing.bind(options);
    if (options.lowAntiAliasing===true) return listenEffect('antiAliasing',apply);
    let previous;
    return listenEffect('antiAliasing',level=>{
      const next=level==='low' ? 'off' : level;
      if (next===previous) return;
      previous=next;
      apply(next);
    });
  }

  // A native object has one authored baseline, regardless of how many
  // groups reference it. Never snapshot an already applied override.
  const managedEffects=new WeakMap();
  function manageEffect(group,key,policy,binding,component,install){
    const existing=managedEffects.get(key);
    if (existing) {
      if (existing.policy!==policy) throw Error('Use the same graphics settings for a shared camera frame or light.');
      existing.owners.add(group);
      group.add(existing.release);
      return;
    }
    const cleanup=install();
    if (!cleanup) return;
    const owners=new Set([group]);
    if (binding && !binding.effects) {
      const effects=binding.effects=new Set();
      binding.cleanup(function(){for (const stop of effects) stop(true);});
    }
    function release(owner){
      if (owners.delete(owner) && !owners.size) stop();
    }
    function removed(){batchGraphics(()=>stop(false,true));}
    function stop(destroying=false,removing=false){
      managedEffects.delete(key);
      binding?.effects.delete(stop);
      component?.off?.('beforeremove',removed);
      for (const owner of owners) owner.delete(release);
      owners.clear();
      cleanup(destroying,removing);
    }
    managedEffects.set(key,{owners,release,policy});
    group.add(release);
    binding?.effects.add(stop);
    component?.once?.('beforeremove',removed);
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
  // Only managed lights need hierarchy notifications. This component has
  // no update phase and its registration belongs to the original light.
  function observeLight(binding,entity,changed){
    let system=binding.shadowObserver;
    if (!system) {
      const {Component,ComponentSystem}=binding.library;
      class Observer extends Component {
        onEnable(){this.changed?.();}
        onDisable(){this.changed?.();}
      }
      class LightObserverSystem extends ComponentSystem {
        id='studyverseShadow';
        ComponentType=Observer;
        users=0;
        cloneComponent(){}
      }
      system=new LightObserverSystem(binding.app);
      binding.app.systems.add(system);
      binding.shadowObserver=system;
    }
    const observer=entity.addComponent(system.id);
    system.users++;
    observer.changed=changed;
    return ()=>{
      observer.changed=null;
      if (entity[system.id]===observer) entity.removeComponent(system.id);
      if (!--system.users) {
        binding.app.systems.remove(system);
        system.destroy();
        binding.shadowObserver=null;
      }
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
      observeLight(binding,light.entity,sync);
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
  // Keep Low single-sampled. Some WebGL2 devices round 2x MSAA up
  // to 4x. Reuse an enabled spatial effect without adding a new pass.
  function cameraAA(frame,device) {
    const {rendering,taa}=frame;
    let original;
    return function apply(level,dispose=false) {
      const restore=level===null;
      if (restore && !original) return;
      if (!original) {
        const smaa=frame.getEffect?.('smaa');
        original={samples:rendering.samples,smaa,spatial:smaa?.enabled,temporal:taa?.enabled};
      }
      const {samples,smaa,temporal,spatial}=original;
      const useTaa=restore ? temporal : level==='high' && temporal;
      const useSmaa=restore ? spatial : !!spatial && (level==='low' || (level==='high' && !useTaa));
      let target=1;
      if (restore) target=samples;
      else if (level==='high' && !useTaa && !useSmaa) target=Math.min(device.maxSamples || 1,4);
      let changed=false;
      if (taa && taa.enabled!==useTaa) {taa.enabled=useTaa;changed=true;}
      if (smaa && smaa.enabled!==useSmaa) {smaa.enabled=useSmaa;changed=true;}
      if (target!==rendering.samples) {rendering.samples=target;changed=true;}
      if (restore) original=null;
      if (changed && !dispose) updateCamera(frame);
    };
  }
  // CameraFrame rebuilds its own passes on update. Change only built-in
  // optional effects and commit once together with sampling and scene scale.
  function cameraPostProcessing(frame){
    const settings=[];
    function toggle(effect,disabled){
      if (typeof effect?.enabled==='boolean')
        settings.push(managedSetting(effect,'enabled',(base,level)=>disabled(level) ? false : base));
    }
    function cap(effect,key,limit){
      if (Number.isFinite(effect?.[key]))
        settings.push(managedSetting(effect,key,(base,level)=>
          level==='low' && effect.enabled ? Math.min(base,limit) : base));
    }
    toggle(frame.dof,Boolean);
    toggle(frame.ssao,Boolean);
    // Restore enabled first when moving from Battery Saver to Performance.
    // Let CameraFrame manage depth dependencies and release unused passes.
    const fog=frame.volumetricFog;
    toggle(fog,level=>level==='off');
    cap(fog,'scale',.25);
    cap(fog,'steps',12);
    cap(fog,'localSteps',6);
    const bloom=frame.bloom;
    toggle(bloom,level=>level==='off');
    cap(bloom,'blurLevel',2);
    if (typeof bloom?.highQuality==='boolean')
      settings.push(managedSetting(bloom,'highQuality',(base,level)=>level==='low' ? false : base));
    if (!settings.length) return;
    return function apply(level,dispose=false){
      let changed=false;
      for (const set of settings) if (set(level)) changed=true;
      if (changed && !dispose) updateCamera(frame);
    };
  }
  // An inactive effect stack alone does not mean a frame is redundant.
  // Only an explicitly approved LDR camera may draw to the back buffer.
  function directCamera(binding,frame){
    const {app,library:pc}=binding, camera=frame.cameraComponent;
    if (!camera || !frame.enabled || !Array.isArray(frame.effects)) return;
    const rendering=frame.rendering;
    let bypassed=false;
    function eligible(){
      const device=app.graphicsDevice, clear=camera.clearColor;
      if (!automaticGraphics || app.xr?.active || !device || device.contextLost ||
          device.samples!==1 || rendering.samples!==1 || rendering.renderTargetScale!==1 ||
          rendering.renderFormats?.length!==0 || rendering.sceneColorMap || rendering.sceneDepthMap ||
          rendering.stencil || rendering.sharpness || frame.debug || camera.renderTarget ||
          camera.renderSceneColorMap || camera.renderSceneDepthMap || camera.postEffectsEnabled ||
          camera.toneMapping!==pc.TONEMAP_LINEAR || rendering.toneMapping!==pc.TONEMAP_LINEAR ||
          camera.gammaCorrection!==pc.GAMMA_SRGB || !camera.clearColorBuffer ||
          !clear || clear.r!==0 || clear.g!==0 || clear.b!==0 || clear.a!==1 ||
          camera.framePasses?.length!==(bypassed ? 0 : 1) ||
          (!bypassed && camera.framePasses[0]!==frame.renderPassCamera)) return false;
      const effects=frame.effects;
      for (let i=0;i<effects.length;i++) if (effects[i].active!==false) return false;
      return true;
    }
    function restore(){
      bypassed=false;
      frame.enabled=true;
      frame.update();
    }
    // Recheck dynamic native effects on real draws only, including explicit
    // on-demand draws. Never replace the creator's CameraFrame.update method.
    function sync(){
      if (frame.enabled) bypassed=false;
      else if (!bypassed) return;
      if (eligible()) {
        if (!bypassed) {
          frame.enabled=false;
          bypassed=true;
        }
      } else if (bypassed) restore();
    }
    // Precompilation builds the frame graph without firing prerender.
    // Use the same eligibility check for every opted-in camera on both paths.
    const cameras=binding.directCameras ??= new Set();
    cameras.add(sync);
    const draw=app.on('prerender',sync);
    return {
      get active(){return bypassed;},
      release(destroying){
        cameras.delete(sync);
        draw.off();
        if (bypassed && !destroying && app.graphicsDevice) restore();
      }
    };
  }
  function installCamera(binding,frame,options){
    const device=frame.app.graphicsDevice;
    const rendering=frame.rendering;
    const scales=options.sceneScale!==false && binding && !binding.camera &&
      Number.isFinite(rendering.renderTargetScale);
    const aa=options.antiAliasing ? null : cameraAA(frame,device);
    const off=aa && listenEffect('antiAliasing',aa);
    const post=options.postProcessing===false ? null : cameraPostProcessing(frame);
    const offPost=post && listenEffect('postProcessing',post);
    const direct=binding && options.bypassEmptyFrame===true ? directCamera(binding,frame) : null;
    if (scales) {
      const value=managedSetting(rendering,'renderTargetScale',
        (start,scale)=>scale===1 ? start : Math.max(.1,start*scale));
      binding.camera={frame,direct,active:false,scale(scale){
        this.active=binding.sceneScale();
        if (value(scale)) updateCamera(frame);
      }};
      sizeEngine(binding);
      binding.reset();
    }
    if (direct) binding.redraw();
    if (!off && !offPost && !scales && !direct) return;
    return function(destroying,removing){
      off?.();
      offPost?.();
      const camera=scales && binding.camera;
      if (camera) binding.camera=null;
      if (aa) aa(null,destroying || removing || !device);
      if (post) post(null,destroying || removing || !device);
      direct?.release(destroying || removing);
      if (destroying || !device) {pendingFrames.delete(frame);return;}
      if (camera) {
        camera.scale(1);
        sizeEngine(binding);
        binding.reset();
      }
      // Explicit unregister can be immediately followed by frame.destroy().
      if (removing) pendingFrames.delete(frame);
      else commitCamera(frame);
    };
  }
  function registerGraphicsEffects(options) {
    const group=new Set();
    function release(){batchGraphics(()=>{for (const off of group) off(group);group.clear();});}
    return batchGraphics(function(){
      try {
        const frame=options?.cameraFrame;
        if (frame?.rendering && typeof frame.update==='function') {
          const binding=bindingFor(frame.app);
          // Compare requested ownership before reading the already managed frame.
          const policy=(options.sceneScale===false ? '' : 'scale') + (options.antiAliasing ? '' : 'aa') +
            (options.postProcessing===false ? '' : 'post') + (options.bypassEmptyFrame===true ? 'direct' : '');
          manageEffect(group,frame,policy,binding,frame.cameraComponent,()=>installCamera(binding,frame,options));
        }
        const lights=!options?.shadows && options?.shadowLights;
        if (lights?.length) {
          const interval=Number.isInteger(options.shadowInterval) ? Math.min(maxShadowInterval,Math.max(1,options.shadowInterval)) : 0;
          for (const light of lights) {
            // Off may have temporarily suppressed a caster that another
            // group owns. Unmanaged fill lights need no atlas or schedule.
            if (light.castShadows===false && !managedEffects.has(light)) continue;
            const binding=bindingFor(light.system?.app);
            manageEffect(group,light,interval,binding,light,()=>installLight(binding,light,interval));
          }
        }
        if (typeof options?.shadows==='function') group.add(listenEffect('shadows',options.shadows.bind(options)));
        if (typeof options?.antiAliasing==='function') group.add(listenAntiAliasing(options));
        if (!group.size && !lights?.length) throw Error('Provide a shadows or antiAliasing callback.');
        return release;
      } catch (error) {release();throw error;}
    });
  }
`;
