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
  function canSampleRate(limit) {
    return !(limit>0 && limit<Math.min(50,graphicsRate() || 60));
  }
  function effectChange(key,handler) {
    try {handler(effectiveEffect(key));}
    catch (_e) {effectHandlers[key].delete(handler);}
  }
  function registerGraphicsEffects(options) {
    var subscriptions=[], restore=[];
    // Reuse authored passes and lights. Never introduce a second camera
    // pipeline or allocate a render target for an unrequested effect.
    var frame=options?.cameraFrame;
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
      var lights=options.shadowLights.map(function(light){
        return {light:light,cast:light.castShadows,resolution:light.shadowResolution};
      });
      options=Object.assign({},options,{shadows:function(level){
        var limit=level==='low' ? 512 : level==='medium' ? 1024 : 2048;
        lights.forEach(function(saved){
          saved.light.castShadows=level===null ? saved.cast : level!=='off';
          if (level!=='off') saved.light.shadowResolution=level===null ? saved.resolution : limit;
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
    return function(){
      if (!subscriptions.length) return;
      while(subscriptions.length) subscriptions.pop()();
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
      if (binding.resolution && binding.hasFrameSamples && binding.sampleAllowed()) timed=true;
    });
    return {
      fps:support.fps, scale:support.resolution, dynamic:support.resolution && timed,
      texture:automaticGraphics && window.StudyVerseAssets?.supportsTextureQuality===true,
      shadows:effectHandlers.shadows.size>0, antiAliasing:effectHandlers.antiAliasing.size>0
    };
  }
`;
