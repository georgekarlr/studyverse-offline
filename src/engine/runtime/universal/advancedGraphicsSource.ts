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
  // Only throttle registered real-time shadow maps on rendered frames.
  // Leave baked maps and per-cascade policies entirely under project control.
  function scheduleShadows(light, interval, subscriptions, release) {
    const app=light.system?.app, pc=appBindings.get(app)?.library;
    if (pc?.SHADOWUPDATE_REALTIME==null || light.shadowUpdateMode!==pc.SHADOWUPDATE_REALTIME ||
        light.shadowUpdateOverrides?.length || interval===1) return;
    let remaining=0;
    function update(){
      if (!light.castShadows || light.enabled===false) {remaining=0;return;}
      const level=effectiveEffect('shadows');
      const stride=interval || (level==='low' ? 3 : level==='medium' ? 2 : level ? 1 : getPerformanceProfile().shadowInterval);
      if (stride===1 || !automaticGraphics || app.xr?.active) {
        remaining=0;
        if (light.shadowUpdateMode!==pc.SHADOWUPDATE_REALTIME) light.shadowUpdateMode=pc.SHADOWUPDATE_REALTIME;
      } else if (remaining<=0 || remaining>=stride) {
        light.shadowUpdateMode=pc.SHADOWUPDATE_THISFRAME;
        remaining=stride-1;
      } else {
        remaining--;
        if (light.shadowUpdateMode!==pc.SHADOWUPDATE_NONE) light.shadowUpdateMode=pc.SHADOWUPDATE_NONE;
      }
    }
    app.on('prerender',update);
    app.once('destroy',release);
    light.once?.('beforeremove',release);
    subscriptions.push(function(){
      app.off('prerender',update);
      app.off('destroy',release);
      light.off?.('beforeremove',release);
      light.shadowUpdateMode=pc.SHADOWUPDATE_REALTIME;
    });
  }
  function effectChange(key,handler) {
    try {handler(effectiveEffect(key));}
    catch (_e) {effectHandlers[key].delete(handler);}
  }
  // A registered CameraFrame already upscales the 3D scene before the UI.
  // Keep the backing store at its authored resolution, using one scale only.
  function useCameraScale(frame,subscriptions,release){
    const app=frame?.app, binding=appBindings.get(app);
    if (!binding || binding.camera || !Number.isFinite(frame.rendering?.renderTargetScale) ||
        typeof frame.update!=='function') return;
    const value=managedNumber(()=>frame.rendering.renderTargetScale, next=>{
      frame.rendering.renderTargetScale=next;
      if (frame.enabled!==false && app.graphicsDevice) frame.update();
    },(base,scale)=>scale===1 ? base : Math.max(.1,base*scale));
    binding.camera={frame,active:false,scale(scale){
      this.active=binding.sceneScale();
      value(scale);
    }};
    function destroyed(){release(true);}
    app.once('destroy',destroyed);
    subscriptions.push(function(destroying){
      app.off('destroy',destroyed);
      binding.camera=null;
      if (!destroying && app.graphicsDevice) {
        value(1);
        binding.apply();
        binding.reset();
      }
    });
    binding.apply();
    binding.reset();
  }
  function registerGraphicsEffects(options) {
    var subscriptions=[], restore=[];
    // Reuse authored passes and lights. Never introduce a second camera
    // pipeline or allocate a render target for an unrequested effect.
    var frame=options?.cameraFrame;
    if (options?.sceneScale!==false) useCameraScale(frame,subscriptions,release);
    if (frame?.rendering && typeof frame.update==='function' && !options.antiAliasing) {
      var base=frame.rendering.samples, device=frame.app.graphicsDevice;
      options=Object.assign({},options,{antiAliasing:function(level){
        var requested=level==='off' ? 1 : level==='low' && device.deviceType!=='webgpu' ? 2 : 4;
        var samples=level===null ? base : Math.min(device.maxSamples || 1,requested);
        if (samples!==frame.rendering.samples) {
          frame.rendering.samples=samples;
          frame.update();
        }
      }});
      restore.push(options.antiAliasing);
    }
    if (options?.shadowLights?.length && !options.shadows) {
      const interval=Number.isInteger(options.shadowInterval) ? Math.min(12,Math.max(1,options.shadowInterval)) : 0;
      var lights=options.shadowLights.map(function(light){
        scheduleShadows(light,interval,subscriptions,release);
        return {light:light,cast:light.castShadows,resolution:light.shadowResolution};
      });
      options=Object.assign({},options,{shadows:function(level){
        var limit=level==='low' ? 512 : level==='medium' ? 1024 : 2048;
        lights.forEach(function(saved){
          const relief=gameRelief && !graphicsOverrides.shadows;
          // Automatic relief is a cap, never permission to create a shadow
          // map or increase its size. Explicit menu choices remain in charge.
          saved.light.castShadows=level===null || relief ? saved.cast : level!=='off';
          if (level!=='off') saved.light.shadowResolution=level===null ? saved.resolution :
            relief ? Math.min(saved.resolution,limit) : limit;
        });
      }});
      restore.push(options.shadows);
    }
    Object.keys(effectHandlers).forEach(function(key){
      if (typeof options?.[key]!=='function') return;
      var handler=options[key].bind(options);
      effectHandlers[key].add(handler);
      subscriptions.push(function(){effectHandlers[key].delete(handler);});
      if (effectiveEffect(key)) effectChange(key,handler);
    });
    if (!subscriptions.length) throw Error('Provide a shadows or antiAliasing callback.');
    return release;
    function release(destroying){
      if (!subscriptions.length) return;
      while(subscriptions.length) subscriptions.pop()(destroying===true);
      if (destroying===true) {restore.length=0;return;}
      while(restore.length) {try {restore.pop()(null);} catch (_e) {}}
    };
  }
  function publishEffects(previous) {
    Object.keys(effectHandlers).forEach(function(key){
      if (previous[key]===graphicsOverrides[key]) return;
      for (var handler of Array.from(effectHandlers[key])) {
        if (effectHandlers[key].has(handler)) effectChange(key,handler);
      }
    });
  }
  function advancedCapabilities(support) {
    var timed=adaptiveLoops>0;
    if (automaticGraphics) engineBindings.forEach(function(binding){
      if ((binding.resolution || binding.sceneScale()) && binding.hasFrameSamples && binding.sampleAllowed()) timed=true;
    });
    return {
      fps:support.fps, scale:support.resolution, dynamic:support.resolution && timed,
      texture:automaticGraphics && window.StudyVerseAssets?.supportsTextureQuality===true,
      shadows:effectHandlers.shadows.size>0, antiAliasing:effectHandlers.antiAliasing.size>0
    };
  }
`;
