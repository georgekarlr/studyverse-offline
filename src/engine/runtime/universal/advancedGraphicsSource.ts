import { advancedOptions } from '../../advancedGraphics';
import type { PlayCanvasFeatures } from '../playCanvasFeatures';
import { CAMERA_EFFECTS_SOURCE } from './cameraEffectsSource';
import { SHADOW_EFFECTS_SOURCE } from './shadowEffectsSource';

// Inside the isolated SDK. Keep requested values separate from frame-by-frame
// resolution changes. Only explicitly registered effects touch creator state.
export function advancedGraphicsSource({effects}:PlayCanvasFeatures) {
  const {fps,scale,dynamic,texture}=advancedOptions;
  return String.raw`
  var allowedOverrides = ${JSON.stringify(effects ? advancedOptions : {fps,scale,dynamic,texture})};
  var graphicsOverrides = {};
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
    if (rate) return rate==='unlimited' ? 0 : Number(rate);
    // Use the same native deadline for draws and the dynamic-resolution budget.
    // Transient GPU load must not move the target while the scaler is reacting.
    if (automaticGraphics && graphicsMode==='auto' &&
        (gamePower==='low-power' || defaultPerformanceTier()==='low')) return 30;
    return graphicsModes[graphicsMode].fps;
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
  function ${effects ? 'applyEngine' : 'sizeEngine'}(binding){
    // A failed resize must not release ownership of a live native app.
    // Registration owns its teardown until PlayCanvas or the guest closes.
    try {binding.apply();}
    catch (_e) {
      emitSdkDiagnostic({stage:'render',code:'unknown_error',severity:'warn',
        safeNote:'The game could not apply the graphics size.'});
    }
  }
  function advancedCapabilities(support) {
    const timed=adaptiveLoops>0 || !!(automaticGraphics && activeBinding?.sampleAllowed());
    return {
      fps:support.fps, scale:support.resolution, dynamic:support.resolution && timed,
      texture:automaticGraphics && window.StudyVerseAssets?.supportsTextureQuality===true,
      ${effects ? 'shadows:effectHandlers.shadows.size>0, antiAliasing:effectHandlers.antiAliasing.size>0' :
        'shadows:false, antiAliasing:false'}
    };
  }
`;
}

const EFFECT_OWNERSHIP_SOURCE=String.raw`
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
`;

// Custom quality callbacks remain available even with neither native system.
export function managedEffectsSource({camera,shadows}:PlayCanvasFeatures) {
  return String.raw`
  var effectHandlers = {
    shadows:new Set(),antiAliasing:new Set(),
    ${shadows ? 'cascadeLimit:new Set(),' : ''}
    ${camera ? 'postProcessing:new Set(),' : ''}
  };
  function effectiveEffect(key) {
    if (key==='cascadeLimit') {
      if (!automaticGraphics || graphicsOverrides.shadows) return null;
      if (gameRelief || graphicsMode==='battery') return 1;
      return graphicsMode==='performance' ? 2 : null;
    }
    if (key==='postProcessing') {
      if (!automaticGraphics) return null;
      if (gameRelief || graphicsMode==='battery') return 'off';
      return graphicsMode==='performance' ? 'low' : null;
    }
    if (graphicsOverrides[key]) return graphicsOverrides[key];
    if (gameRelief) return key==='shadows' ? 'low' : 'off';
    return automaticGraphics && graphicsModes[graphicsMode].tier==='low' ? 'low' : null;
  }
  // Effects can create or release a CameraFrame inside a preset callback.
  // Resolve the final sizing owner before committing each changed pass once.
  const pendingSizes=new Set();
  let graphicsDepth=0;
  function sizeEngine(binding){
    if (graphicsDepth) pendingSizes.add(binding);
    else applyEngine(binding);
  }
  function batchGraphics(apply){
    graphicsDepth++;
    try {return apply();}
    finally {
      if (graphicsDepth===1) {
        for (const binding of pendingSizes) applyEngine(binding);
        pendingSizes.clear();
      }
      graphicsDepth--;
      ${camera ? 'if (!graphicsDepth) for (const frame of pendingFrames) commitCamera(frame);' : ''}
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
  ${camera || shadows ? EFFECT_OWNERSHIP_SOURCE : ''}
  ${camera ? CAMERA_EFFECTS_SOURCE : ''}
  ${shadows ? SHADOW_EFFECTS_SOURCE : ''}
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

  function registerGraphicsEffects(options) {
    const group=new Set();
    function release(){batchGraphics(()=>{for (const off of group) off(group);group.clear();});}
    return batchGraphics(function(){
      try {
        const frame=options?.cameraFrame;
        if (frame?.rendering && typeof frame.update==='function') {
          ${camera ? 'registerCamera(group,frame,options);' :
            "throw Error('Import CameraFrame to register a camera.');"}
        }
        const lights=!options?.shadows && options?.shadowLights;
        if (lights?.length) {
          ${shadows ? 'registerLights(group,lights,options);' :
            "throw Error('Import LightComponentSystem to register shadow lights.');"}
        }
        if (typeof options?.shadows==='function') group.add(listenEffect('shadows',options.shadows.bind(options)));
        if (typeof options?.antiAliasing==='function') group.add(listenAntiAliasing(options));
        if (!group.size && !lights?.length) throw Error('Provide a shadows or antiAliasing callback.');
        return release;
      } catch (error) {release();throw error;}
    });
  }
`;
}
