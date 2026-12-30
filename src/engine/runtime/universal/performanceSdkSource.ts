import { ADVANCED_GRAPHICS_SOURCE } from './advancedGraphicsSource';

// Emitted inside the isolated game SDK. No renderer or engine dependency.
export const PERFORMANCE_SDK_SOURCE = String.raw`
  ${ADVANCED_GRAPHICS_SOURCE}
  var graphicsModes = {
    auto: {fps:0,scale:1,tier:null},
    battery: {fps:30,scale:0.6,tier:'low'},
    performance: {fps:30,scale:0.75,tier:'low'},
    balanced: {fps:60,scale:0.9,tier:'medium'},
    high: {fps:60,scale:1,tier:'high'},
    ultra: {fps:120,scale:1,tier:'high'}
  };
  var graphicsMode = 'auto', graphicsScale = 1, graphicsInitialized = false;
  var adaptiveLoops=0, hostPaused=false;
  // Live Test has a diagnostic sink and no player preset. Players specify
  // whether the overlay is visible or a session menu needs a snapshot.
  let frameReports=hostTelemetry, menuHistory=false;
  var slowTime=0, fastTime=0, lastScaleAt=0, windowMs=0, windowFrames=0;
  // Presets and automatic load relief share the same commit. Callbacks may
  // install a camera, so choose the sizing target after notifying effects.
  function publishGraphics({relief=gameRelief,resize,texture,modeChanged}) {
    const reliefChanged=relief!==gameRelief;
    gameRelief=relief;
    batchGraphics(function(){
      publishEffects();
      if (modeChanged || reliefChanged) refreshProfile();
      if (texture || reliefChanged) {
        try {window.StudyVerseAssets?.setTextureQuality?.(textureQuality());} catch (_e) {}
      }
      if (resize) engineBindings.forEach(sizeEngine);
    });
  }
  // Device creation can outlive iframe load. Keep only the most recent
  // request until native sizing and scene effects can report real support.
  let pendingGraphicsPort=null;
  function reportGraphics(port,menuStats) {
    const support=graphicsCapabilities(), controls=advancedCapabilities(support);
    const reply=Object.values(controls).some(Boolean) ?
      {status:'applied',fps:support.fps,resolution:support.resolution,advanced:controls} : {status:'unsupported'};
    if (menuStats) reply.menuStats=menuStats;
    port.postMessage(reply);
    port.close();
  }
  function reportAttachedGraphics() {
    if (!pendingGraphicsPort || !engineBindings.size) return;
    const port=pendingGraphicsPort;
    pendingGraphicsPort=null;
    if (graphicsScale!==1) engineBindings.forEach(sizeEngine);
    reportGraphics(port);
  }
  function receiveGraphics(event) {
    if (window.parent === window || event.source !== window.parent ||
        !event.data || event.data.type !== 'STUDYVERSE_GRAPHICS_PRESET' ||
        !event.ports || !event.ports[0]) return;
    var port=event.ports[0], mode=event.data.mode;
    if (typeof mode!=='string' || !Object.prototype.hasOwnProperty.call(graphicsModes,mode)) {
      port.postMessage({status:'unsupported'});port.close();return;
    }
    var previous=graphicsOverrides, next=parseOverrides(event.data.advanced);
    const pauseChanged=hostPaused!==(event.data.suspended===true);
    const menu=hostTelemetry && event.data.menuStats===true;
    let menuStats;
    if (menu && pauseChanged && !hostPaused) {
      // Read the last presentation before pause resets timing. Use the
      // one-use settings reply, independent of the diagnostic rate limit.
      let latest;
      for (const binding of engineBindings) {
        if (binding.lastDraw!=null && (!latest || binding.lastDraw>latest.lastDraw)) latest=binding;
      }
      if (latest) menuStats=latest.metrics();
    }
    hostPaused=event.data.suspended===true;
    if (pauseChanged) syncBackground();
    var modeChanged=graphicsMode!==mode;
    var resize=!graphicsInitialized || modeChanged || previous.scale!==next.scale || previous.dynamic!==next.dynamic;
    var retime=modeChanged || previous.fps!==next.fps;
    gameModeEnabled=event.data.gameMode===true;
    const profiling=event.data.profileGpu===true;
    const profileChanged=profiling!==showGpuTimings;
    const reports=hostTelemetry && profiling && !hostPaused;
    const demandChanged=profileChanged || frameReports!==reports || menuHistory!==menu;
    if (reports!==frameReports) {
      frameReports=reports;
      if (!reports) cancelMemoryReport();
      if (typeof __setAssetReports==='function') __setAssetReports(reports);
    }
    menuHistory=menu;
    showGpuTimings=profiling;
    graphicsMode=mode;
    graphicsOverrides=next;
    if (resize) {
      var initial=event.data.autoScale;
      graphicsScale=mode==='auto' && !next.scale && dynamicResolution() && (initial===0.8 || initial===0.9)
        ? initial : scaleCeiling();
    }
    if (resize || retime || pauseChanged) {
      resetAdaptation();
      engineBindings.forEach(function(binding){binding.reset();});
    } else if (demandChanged) {
      engineBindings.forEach(function(binding){
        binding.syncSampling();
        if (profileChanged) binding.native?.sync(performance.now());
      });
    }
    // A late renderer will read the latest settings when it attaches.
    publishGraphics({modeChanged,resize,
      texture:!graphicsInitialized || modeChanged || previous.texture!==next.texture,
      relief:gameRelief && gameModeEnabled && mode==='auto' && dynamicResolution()});
    graphicsInitialized=true;
    pendingGraphicsPort?.close();
    pendingGraphicsPort=null;
    if (!engineBindings.size && automaticGraphics) pendingGraphicsPort=port;
    else reportGraphics(port,menuStats);
  }
  if (typeof window!=='undefined' && typeof window.addEventListener==='function') {
    window.addEventListener('message',receiveGraphics);
    if (registerGlobalCleanup) registerGlobalCleanup(function(){
      window.removeEventListener('message',receiveGraphics);
      pendingGraphicsPort?.close();
      pendingGraphicsPort=null;
      profileListeners.clear();
      effectHandlers.shadows.clear();effectHandlers.antiAliasing.clear();
    });
  }
  function frameBudget(){return 1000/(graphicsRate() || 60);}
  let spareCadence=0, resolutionDriver=null, lastDriverDraw=0;
  // Only an application actually presenting eligible frames can steer the
  // shared resolution. Inactive canvases cannot reset another app's sample.
  function yieldResolution(binding){
    if (binding===resolutionDriver) resolutionDriver=null;
  }
  function clearWindow(){
    slowTime=fastTime=windowMs=windowFrames=spareCadence=0;
  }
  function resetAdaptation(){
    resolutionDriver=null;
    clearWindow();
    lastScaleAt=0;
  }
  function samplePresentation(binding,ms,now){
    if (resolutionDriver!==binding) {
      if (resolutionDriver && now-lastDriverDraw<1000 &&
          !resolutionDriver.app.xr?.active && resolutionDriver.sampleAllowed()) return;
      resolutionDriver=binding;
      clearWindow();
    }
    lastDriverDraw=now;
    // Limit one frame's influence on quality. Sustained overload must
    // still advance the window. Presentation statistics keep the raw time.
    ms=Math.min(ms,250);
    const native=binding.native;
    native.sampleLoad(now);
    // Average uneven display intervals. A 45 FPS cap on a 60 Hz display
    // alternates short and long frames even at steady performance.
    windowMs+=ms;windowFrames++;
    // One delayed draw alone cannot establish sustained pressure.
    if (windowMs<250 || windowFrames<2) return;
    var mean=windowMs/windowFrames, elapsed=windowMs;
    windowMs=windowFrames=0;
    const budget=frameBudget(), gpu=native.gpu(now);
    const late=mean>budget*1.16;
    if(late && gpu==null) native.probe(now);
    const cpuLimited=native.cpu>=budget*.9 && (gpu==null || gpu<native.cpu*.85);
    const gpuLimited=gpu!=null && gpu>budget*1.05;
    // A display or project can impose a slower cadence than the requested
    // rate. Fewer pixels cannot help when measured GPU work is already cheap.
    // Keep a display-limited cadence stable between short probes, but
    // abandon that classification immediately if the cadence deteriorates.
    if (gpu!=null) spareCadence=late && gpu<budget*.82 ? mean : 0;
    if (mean>spareCadence*1.12 || !late) spareCadence=0;
    const headroom=gpu!=null ? gpu<budget*.82 : spareCadence>0;
    const overloaded=memoryPressure || (!cpuLimited && (gpuLimited || (late && !headroom)));
    if (overloaded) {slowTime+=elapsed;fastTime=0;}
    else {
      slowTime=Math.max(0,slowTime-elapsed*2);
      fastTime=!late && mean<budget*1.08 && (gpu==null || headroom)
        ? fastTime+elapsed : Math.max(0,fastTime-elapsed*2);
    }
    // Only reduce creator-registered effects after a sustained slowdown at
    // low resolution. Explicit overrides always win. Recover one step at a
    // time and require a longer stable interval to avoid quality oscillation.
    let relief=gameRelief;
    if (gameModeEnabled && automaticGraphics && graphicsMode==='auto') {
      if (!gameRelief && (memoryPressure || (slowTime>=1100 && graphicsScale<=0.7))) {
        relief=true;
        fastTime=0;
      } else if (gameRelief && !memoryPressure && fastTime>=6500 && graphicsScale>=scaleCeiling()) {
        relief=false;
        fastTime=0;
        lastScaleAt=now;
      }
    }
    let next=graphicsScale;
    if (now-lastScaleAt>=1800) {
      if (slowTime>=550) next=Math.max(graphicsOverrides.dynamic ? 0.5 : 0.6,graphicsScale-0.1);
      else if (fastTime>=4500) next=Math.min(scaleCeiling(),graphicsScale+0.1);
      next=Math.min(scaleCeiling(),Math.round(next*100)/100);
    }
    const resize=next!==graphicsScale;
    if (resize) {
      graphicsScale=next;
      clearWindow();
      native.invalidate();
      lastScaleAt=now;
    }
    if (resize || relief!==gameRelief) publishGraphics({resize,relief});
  }
`;

export const WASM_SIMD_SOURCE = String.raw`
  function supportsWasmSimd() {
    try {
      // An empty function returning a v128 constant.
      return typeof WebAssembly==='object' && WebAssembly.validate(new Uint8Array([
        0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,
        10,22,1,20,0,253,12,...new Uint8Array(16),11
      ]));
    } catch(_e){return false;}
  }
`;
