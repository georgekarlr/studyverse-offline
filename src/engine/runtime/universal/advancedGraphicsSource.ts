import { advancedOptions } from '../../advancedGraphics';

// Inside the isolated SDK. Keep requested values separate from frame-by-frame
// resolution changes. Only explicitly registered effects touch creator state.
export const ADVANCED_GRAPHICS_SOURCE = String.raw`
  var allowedOverrides = ${JSON.stringify(advancedOptions)};
  var graphicsOverrides = {};
  var effectHandlers = {shadows:new Set(),antiAliasing:new Set()};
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
  function updateCamera(frame){
    if (frame.enabled===false || !frame.app.graphicsDevice) return;
    if (graphicsDepth) pendingFrames.add(frame);
    else frame.update();
  }
  function commitCamera(frame){
    if (pendingFrames.delete(frame) && frame.enabled!==false && frame.app.graphicsDevice) {
      try {frame.update();} catch (_e) { /* Isolate a failed optional pass. */ }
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
  function publishEffects(previous,reliefChanged) {
    Object.keys(effectHandlers).forEach(function(key){
      if (previous[key]===graphicsOverrides[key] && (!reliefChanged || graphicsOverrides[key])) return;
      for (var handler of Array.from(effectHandlers[key])) {
        if (effectHandlers[key].has(handler)) effectChange(key,handler);
      }
    });
  }
  function advancedCapabilities(support) {
    var timed=adaptiveLoops>0;
    if (automaticGraphics) engineBindings.forEach(function(binding){
      if (binding.sampleAllowed()) timed=true;
    });
    return {
      fps:support.fps, scale:support.resolution, dynamic:support.resolution && timed,
      texture:automaticGraphics && window.StudyVerseAssets?.supportsTextureQuality===true,
      shadows:effectHandlers.shadows.size>0, antiAliasing:effectHandlers.antiAliasing.size>0
    };
  }
`;

// Only projects importing the SDK can register scene effects.
export const MANAGED_EFFECTS_SOURCE = String.raw`
  // Only throttle registered real-time maps on rendered frames.
  function shadowScheduler(binding) {
    const {app,library:pc}=binding, lights=new Set(), active=new Set(), skipped=[];
    let listening=false, offEffect, cadence;
    // A skipped map is disabled only for this render. Between renders the
    // native mode belongs to the game, including a consumed one-shot (NONE).
    function resume(entry){
      if (entry.skipped && entry.light.shadowUpdateMode===pc.SHADOWUPDATE_NONE)
        entry.light.shadowUpdateMode=pc.SHADOWUPDATE_REALTIME;
      entry.skipped=false;
    }
    function afterRender(){
      for (let i=0;i<skipped.length;i++) resume(skipped[i]);
      skipped.length=0;
    }
    function restore(entry){
      if (entry.skipped) resume(entry);
      if (entry.mask && entry.light.shadowUpdateOverrides===entry.mask)
        entry.light.shadowUpdateOverrides=entry.original;
      entry.mask=null;
      entry.remaining=0;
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
      if (entry.stride===stride) return;
      restore(entry);
      entry.stride=stride;
      if (stride>1) active.add(entry);
      else active.delete(entry);
    }
    function syncHooks(){
      if (listening===!!active.size) return;
      listening=!!active.size;
      if (listening) {
        app.on('prerender',update);
        app.on('postrender',afterRender);
      } else {
        app.off('prerender',update);
        app.off('postrender',afterRender);
        skipped.length=0;
      }
    }
    function refresh(){
      const next=rate();
      if (cadence===next) return;
      cadence=next;
      for (const entry of lights) select(entry);
      syncHooks();
    }
    function update(){
      const xr=app.xr?.active;
      for (const entry of active) {
        const light=entry.light;
        const stride=entry.stride;
        if (xr || !light.castShadows || light.enabled===false ||
            light.shadowUpdateMode!==pc.SHADOWUPDATE_REALTIME ||
            (light.shadowUpdateOverrides!==entry.mask && light.shadowUpdateOverrides?.length)) {
          if (entry.mask || entry.remaining || entry.skipped) restore(entry);
          continue;
        }
        const count=light.type==='directional' && !light.shadowBounds ? light.numCascades : 1;
        if (entry.mask && (count!==entry.mask.length ||
            light.shadowUpdateOverrides!==entry.mask)) restore(entry);
        if (count>1) {
          // Populate every split first. Then let the native directional
          // pass cull and update one phase at a time using a retained array.
          if (!entry.mask) {
            entry.mask=new Array(count).fill(pc.SHADOWUPDATE_REALTIME);
            entry.original=light.shadowUpdateOverrides;
            light.shadowUpdateOverrides=entry.mask;
            entry.remaining=0;
          } else {
            for (let i=0;i<count;i++) entry.mask[i]=i%stride===entry.remaining ?
              pc.SHADOWUPDATE_REALTIME : pc.SHADOWUPDATE_NONE;
            entry.remaining=(entry.remaining+1)%stride;
          }
        } else if (entry.remaining<=0 || entry.remaining>=stride) {
          entry.remaining=stride-1;
        } else {
          entry.remaining--;
          entry.skipped=true;
          skipped.push(entry);
          light.shadowUpdateMode=pc.SHADOWUPDATE_NONE;
        }
      }
    }
    return function schedule(light,interval){
      const entry={light,interval,remaining:0,mask:null,skipped:false};
      if (!lights.size) {
        cadence=rate();
        binding.syncShadows=refresh;
        profileListeners.add(refresh);
        offEffect=listenEffect('shadows',refresh);
      }
      lights.add(entry);
      select(entry);
      syncHooks();
      return function(){
        lights.delete(entry);
        active.delete(entry);
        restore(entry);
        syncHooks();
        if (!lights.size) {
          binding.syncShadows=null;
          profileListeners.delete(refresh);
          offEffect();
        }
      };
    };
  }
  function listenEffect(key,handler){
    effectHandlers[key].add(handler);
    if (effectiveEffect(key)) effectChange(key,handler);
    return ()=>effectHandlers[key].delete(handler);
  }

  // The caller owns the group, each PlayCanvas component owns just its entry.
  // One shared app cleanup also covers guest disposal without an app.destroy().
  function manageEffect(group,binding,component,cleanup){
    if (binding && !binding.effects) {
      const effects=binding.effects=new Set();
      binding.cleanup(function(){for (const release of effects) release(true);});
    }
    function removed(){batchGraphics(()=>release(false,true));}
    function release(destroying=false,removing=false){
      if (!group.delete(release)) return;
      binding?.effects.delete(release);
      component?.off?.('beforeremove',removed);
      cleanup(destroying,removing);
    }
    group.add(release);
    binding?.effects.add(release);
    component?.once?.('beforeremove',removed);
  }
  function shadowSize(level,original){
    if (level===null || level==='off') return original;
    const size=level==='low' ? 512 : level==='medium' ? 1024 : 2048;
    return gameRelief && !graphicsOverrides.shadows ? Math.min(original,size) : size;
  }
  // Clustered omni and spot lights share one atlas. Apply the preset only
  // once per scene and restore the authored size after the last owner leaves.
  function useShadowAtlas(binding,light){
    const scene=binding?.app.scene;
    if (!scene?.clusteredLightingEnabled || (light.type!=='omni' && light.type!=='spot')) return;
    const lighting=scene.lighting;
    if (!Number.isFinite(lighting?.shadowAtlasResolution)) return;
    if (!binding.atlas) {
      const resize=managedNumber(()=>lighting.shadowAtlasResolution,
        size=>{lighting.shadowAtlasResolution=size;},(start,level)=>shadowSize(level,start));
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
  function manageLight(group,light,interval){
    const binding=bindingFor(light.system?.app);
    const cast=light.castShadows, resolution=light.shadowResolution;
    const releaseAtlas=useShadowAtlas(binding,light);
    const realtime=binding?.library.SHADOWUPDATE_REALTIME;
    let unschedule;
    if (interval!==1 && realtime!=null && light.shadowUpdateMode===realtime && !light.shadowUpdateOverrides?.length) {
      if (!binding.scheduleShadow) binding.scheduleShadow=shadowScheduler(binding);
      unschedule=binding.scheduleShadow(light,interval);
    }
    function apply(level){
      const relief=gameRelief && !graphicsOverrides.shadows;
      // Relief only caps authored shadows. Explicit choices stay in charge.
      const enabled=level===null || relief ? cast : level!=='off';
      if (light.castShadows!==enabled) light.castShadows=enabled;
      if (!releaseAtlas && level!=='off') {
        const size=shadowSize(level,resolution);
        if (light.shadowResolution!==size) light.shadowResolution=size;
      }
    }
    const off=listenEffect('shadows',apply);
    manageEffect(group,binding,light,function(destroying){
      off();
      unschedule?.();
      releaseAtlas?.(destroying);
      if (!destroying) apply(null);
    });
  }
  // One AA method per override. The project retains ownership of its own
  // effects. Only construct an extra pass for an explicit Low request.
  function cameraAA(frame,pc,device) {
    const {rendering,taa}=frame;
    let low, original;
    return function apply(level,dispose=false) {
      const restore=level===null;
      if (restore && !original) return;
      if (!original) {
        const smaa=frame.getEffect?.('smaa');
        original={samples:rendering.samples,smaa,spatial:smaa?.enabled,temporal:taa?.enabled};
      }
      const {samples,smaa,temporal,spatial}=original;
      const useTaa=restore ? temporal : level==='high' && temporal;
      const useSmaa=restore ? spatial : level==='low' || (level==='high' && !useTaa && spatial);
      const createLow=level==='low' && !smaa && device.maxSamples>2 && pc?.SmaaEffect && frame.addEffect;
      let changed=false;
      if (createLow && !low) {
        low=new pc.SmaaEffect(device);
        Object.assign(low,{threshold:.15,maxSearchSteps:4,maxSearchStepsDiag:0,cornerRounding:100});
        frame.addEffect(low);
        changed=true;
      } else if (!createLow && low) {
        low.destroy();
        low=null;
        changed=true;
      }
      let target=1;
      if (restore) target=samples;
      else if (level!=='off' && !useTaa && !(smaa && useSmaa) && !low)
        target=Math.min(device.maxSamples || 1,level==='low' && device.deviceType!=='webgpu' ? 2 : 4);
      if (taa && taa.enabled!==useTaa) {taa.enabled=useTaa;changed=true;}
      if (smaa && smaa.enabled!==useSmaa) {smaa.enabled=useSmaa;changed=true;}
      if (target!==rendering.samples) {rendering.samples=target;changed=true;}
      if (restore) original=null;
      if (changed && !dispose) updateCamera(frame);
    };
  }
  function manageCamera(group,frame,options){
    const binding=bindingFor(frame.app), device=frame.app.graphicsDevice;
    const rendering=frame.rendering;
    const scales=options.sceneScale!==false && binding && !binding.camera &&
      Number.isFinite(rendering.renderTargetScale);
    const aa=!options.antiAliasing && cameraAA(frame,binding?.library,device);
    const off=aa && listenEffect('antiAliasing',aa);
    if (scales) {
      const value=managedNumber(()=>rendering.renderTargetScale,next=>{
        rendering.renderTargetScale=next;
        updateCamera(frame);
      },(start,scale)=>scale===1 ? start : Math.max(.1,start*scale));
      binding.camera={frame,active:false,scale(scale){
        this.active=binding.sceneScale();
        value(scale);
      }};
      sizeEngine(binding);
      binding.reset();
    }
    if (!off && !scales) return;
    manageEffect(group,binding,frame.cameraComponent,function(destroying,removing){
      off?.();
      const camera=scales && binding.camera;
      if (camera) binding.camera=null;
      if (aa) aa(null,destroying || removing || !device);
      if (destroying || !device) {pendingFrames.delete(frame);return;}
      if (camera) {
        camera.scale(1);
        sizeEngine(binding);
        binding.reset();
      }
      // Explicit unregister can be immediately followed by frame.destroy().
      if (removing) pendingFrames.delete(frame);
      else commitCamera(frame);
    });
  }
  function registerGraphicsEffects(options) {
    const group=new Set();
    function release(){batchGraphics(()=>{for (const off of group) off();});}
    return batchGraphics(function(){
      try {
        const frame=options?.cameraFrame;
        if (frame?.rendering && typeof frame.update==='function') manageCamera(group,frame,options);
        if (options?.shadowLights?.length && !options.shadows) {
          const interval=Number.isInteger(options.shadowInterval) ? Math.min(12,Math.max(1,options.shadowInterval)) : 0;
          for (const light of new Set(options.shadowLights)) manageLight(group,light,interval);
        }
        for (const key of Object.keys(effectHandlers)) {
          if (typeof options?.[key]==='function') {
            const off=listenEffect(key,options[key].bind(options));
            manageEffect(group,null,null,off);
          }
        }
        if (!group.size) throw Error('Provide a shadows or antiAliasing callback.');
        return release;
      } catch (error) {release();throw error;}
    });
  }
`;
