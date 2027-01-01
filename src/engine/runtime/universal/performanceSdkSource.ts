import {GRAPHICS_MODES} from './profileSource';

// Emitted inside the isolated game SDK. No renderer or engine dependency.
export const performanceSdkSource = (effects:boolean) => String.raw`
  ${GRAPHICS_MODES}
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
    ${effects ? 'batchGraphics(function(){publishEffects();' : ''}
      if (modeChanged || reliefChanged) refreshProfile();
      if (texture || reliefChanged) {
        try {window.StudyVerseAssets?.setTextureQuality?.(textureQuality());} catch (_e) {}
      }
      if (resize && activeBinding) sizeEngine(activeBinding);
    ${effects ? '});' : ''}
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
    if (!pendingGraphicsPort || !activeBinding) return;
    const port=pendingGraphicsPort;
    pendingGraphicsPort=null;
    if (graphicsScale!==1) sizeEngine(activeBinding);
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
      if (activeBinding?.lastDraw!=null) menuStats=activeBinding.metrics();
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
      activeBinding?.reset();
    } else if (demandChanged) {
      activeBinding?.syncSampling();
      if (profileChanged) activeBinding?.native?.sync(performance.now());
    }
    // A late renderer will read the latest settings when it attaches.
    publishGraphics({modeChanged,resize,
      texture:!graphicsInitialized || modeChanged || previous.texture!==next.texture,
      relief:gameRelief && gameModeEnabled && mode==='auto' && dynamicResolution()});
    graphicsInitialized=true;
    pendingGraphicsPort?.close();
    pendingGraphicsPort=null;
    if (!activeBinding && automaticGraphics) pendingGraphicsPort=port;
    else reportGraphics(port,menuStats);
  }
  if (typeof window!=='undefined' && typeof window.addEventListener==='function') {
    window.addEventListener('message',receiveGraphics);
    if (registerGlobalCleanup) registerGlobalCleanup(function(){
      window.removeEventListener('message',receiveGraphics);
      pendingGraphicsPort?.close();
      pendingGraphicsPort=null;
      profileListeners.clear();
      ${effects ? 'for (const handlers of Object.values(effectHandlers)) handlers.clear();' : ''}
    });
  }
  function frameBudget(){return 1000/(graphicsRate() || 60);}
  let spareCadence=0, windowSquares=0, priorSteady=0, fastestMean=Infinity, hasGpuSamples=false;
  function yieldResolution(){
    clearWindow();
    fastestMean=Infinity;
    hasGpuSamples=false;
  }
  function clearWindow(){
    slowTime=fastTime=windowMs=windowFrames=windowSquares=spareCadence=priorSteady=0;
  }
  function resetAdaptation(){
    yieldResolution();
    lastScaleAt=0;
  }
  function samplePresentation(binding,ms,now){
    // Limit one frame's influence on quality. Sustained overload must
    // still advance the window. Presentation statistics keep the raw time.
    ms=Math.min(ms,250);
    const native=binding.native;
    native.sampleLoad(now);
    // Average uneven display intervals. A 45 FPS cap on a 60 Hz display
    // alternates short and long frames even at steady performance.
    windowMs+=ms;windowSquares+=ms*ms;windowFrames++;
    // One delayed draw alone cannot establish sustained pressure.
    if (windowMs<250 || windowFrames<2) return;
    var mean=windowMs/windowFrames, elapsed=windowMs;
    const variance=windowSquares/windowFrames-mean*mean;
    windowMs=windowFrames=windowSquares=0;
    const budget=frameBudget(), gpu=native.gpu(now);
    const late=mean>budget*1.16, belowTarget=mean>=budget*1.08;
    // A previous overload may clear at a cadence just below the cap.
    // Refresh that measurement even inside the gap between thresholds.
    if (gpu==null && (late || (belowTarget && hasGpuSamples && !spareCadence))) native.probe(now);
    const cpuLimited=native.cpu>=budget*.9 && (gpu==null || gpu<native.cpu*.85);
    const gpuLimited=gpu!=null && gpu>budget*1.05;
    // A display or project can impose a slower cadence than the requested
    // rate. Fewer pixels cannot help when measured GPU work is already cheap.
    // Keep a display-limited cadence stable between short probes, but
    // abandon that classification immediately if the cadence deteriorates.
    if (gpu!=null) {
      hasGpuSamples=true;
      spareCadence=belowTarget && gpu<budget*.82 ? mean : 0;
    }
    if (mean>spareCadence*1.12 || !belowTarget) spareCadence=0;
    // Without GPU timestamps, require two consistent windows at roughly
    // 30 Hz or better with under 8% interval jitter. Remember the best
    // cadence across scale changes so a slower plateau still counts as load.
    // A gap between successful probes should keep the measured policy.
    fastestMean=Math.min(fastestMean,mean);
    const steady=belowTarget && mean<=34 && mean<=fastestMean*1.12 &&
      variance<=(mean*.08)**2;
    const headroom=gpu!=null ? gpu<budget*.82 : spareCadence>0;
    const displayLimited=steady && Math.abs(mean-priorSteady)<=mean*.05 && (!hasGpuSamples || headroom);
    priorSteady=steady ? mean : 0;
    const overloaded=memoryPressure || (!cpuLimited && (gpuLimited || (late && !headroom && !displayLimited)));
    if (overloaded) {slowTime+=elapsed;fastTime=0;}
    else {
      slowTime=Math.max(0,slowTime-elapsed*2);
      // A confirmed display limit is healthy even if the requested FPS
      // cannot be reached. Leave the GPU and CPU budgets at the target.
      fastTime=!cpuLimited && (displayLimited || (!belowTarget && (gpu==null || headroom)))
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
      // Recheck the higher resolution on its own merits. A cheap sample
      // before recovery must not block native cadence detection between probes.
      if (headroom) hasGpuSamples=false;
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
