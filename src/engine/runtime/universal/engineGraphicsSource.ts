// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.

export function engineGraphicsSource(motion:boolean,effects:boolean) {
  const sync=motion ? 'syncMotion(binding);' : '';
  return String.raw`
  let automaticGraphics=true;
  function setAutomaticGraphics(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Expected a graphics preference.');
    const changed=automaticGraphics!==enabled;
    automaticGraphics = enabled;
    if (changed) {
      resetAdaptation();
      if (activeBinding) {
      const binding=activeBinding;
        binding.syncSampling();
        binding.syncPresentation();
        binding.syncShadows?.();
        binding.native?.reset();
      }
    }
    publishGraphics({resize:true,texture:true,relief:enabled && gameRelief});
  }
  function graphicsCapabilities() {
    var fps = adaptiveLoops > 0, resolution = false;
    if (automaticGraphics && activeBinding) {
      const binding=activeBinding;
      fps = fps || binding.usesLoop();
      resolution = resolution || binding.canResize() && (binding.sceneScale() || binding.resolution);
    }
    return {fps:!!fps, resolution:!!resolution};
  }

  // Track the game's own baseline, including changes made after initialization.
  // Repeated presets always scale that baseline, never the result of a preset.
  function managedSetting(target,key,transform) {
    let base=target[key], last=base;
    return function(value) {
      const current=target[key];
      if (!Object.is(current,last)) base = current;
      const next=transform(base,value);
      if (Object.is(next,current)) {last=current;return false;}
      target[key]=next;
      last=target[key];
      return !Object.is(last,current);
    };
  }
  function scaledRatio(base,scale) {
    return base > 0 ? Math.min(base, Math.max(0.5, base * scale)) : base;
  }
  // Resizing the buffer of an intrinsically sized canvas also moves its
  // hit targets. Check CSS sizing only on a preset change or support query.
  function independentlySized(canvas) {
    if (!canvas || !canvas.style) return false;
    var w=canvas.style.width, h=canvas.style.height;
    if ((!w || !h) && typeof canvas.computedStyleMap==='function') {
      try {
        var styles=canvas.computedStyleMap();
        w=String(styles.get('width') || '');
        h=String(styles.get('height') || '');
      } catch (_e) {}
    }
    return !!(w && h && w!=='auto' && h!=='auto');
  }
  // Only a device still waiting for an application belongs to the factory.
  // PlayCanvas can defer application destruction until the end of its tick.
  const pendingDevices=new Set();
  let graphicsClosed=false;
  function trackDevice(device) {
    if (device && typeof device.once==='function') {
      const fresh=!pendingDevices.has(device);
      pendingDevices.add(device);
      if (fresh) {
        device.once('destroy',()=>pendingDevices.delete(device));
        if (hostTelemetry) emitSdkDiagnostic({code:'unknown_error',stage:'init',severity:'info',
          rendererKind:device.deviceType,rendererSupport:'supported'});
      }
    }
    return device;
  }
  function factoryDevice(device) {
    if (graphicsClosed) {
      device.destroy();
      throw Error('The session has ended.');
    }
    trackDevice(device);
    return device;
  }
  function playCanvasDevice(target) {
    var explicit=target?.graphicsDevice || target;
    if (explicit?.deviceType==='webgpu' || explicit?.deviceType==='webgl2') return explicit;
    var canvas=target?.canvas || target;
    const current=activeBinding?.app.graphicsDevice;
    if (current && (!canvas || current.canvas===canvas)) return current;
    for (const device of pendingDevices) if (!canvas || device.canvas===canvas) return device;
    return null;
  }
  function gpuFrameTime(app) {
    // An unavailable measurement is different from a zero-duration frame.
    var ms=app?.stats ? app.stats.gpuFrameTime : (app?.graphicsDevice || playCanvasDevice())?.gpuProfiler?.frameTime;
    return Number.isFinite(ms) && ms>=0 ? ms : null;
  }
  function engineStats(app) {
    const stats=app?.stats;
    if (!stats) return {};
    const binding=bindingFor(app);
    if (!binding?.ticked) return {textureBytes:stats.vramTextureBytes};
    return {
      engineFps:stats.fps || null, engineFrameMs:stats.frameTime,
      engineUpdateMs:stats.cpuUpdateTime, engineRenderMs:stats.cpuRenderTime,
      engineAnimationMs:stats.cpuAnimationTime, enginePhysicsMs:stats.cpuPhysicsTime,
      drawCalls:binding.drawCalls, textureBytes:stats.vramTextureBytes,
      vertexBufferBytes:stats.vramVertexBufferBytes, indexBufferBytes:stats.vramIndexBufferBytes
    };
  }
  function engineBinding(engine) {
    var stopped = false, previous = null, lastReport = 0;
    let previousTick=null, fastestTick=0, lastTick=0;
    let history=null, pausedSample=null, sampleLoops=false, reportLoops=false, gateLoops=false;
    var teardown = [];
    const loops=new Set();
    // Only consumers of displayed statistics need the interval ring. A
    // scalable scene can adjust quality using just the preceding draw.
    let reporting=false, stages=0, awake=0;
    function syncSampling() {
      binding.staging=stages>0 && !awake;
      const active=!hostPaused && !binding.idle && !binding.staging;
      const eligible=reportLoops || (!loops.size && automaticGraphics);
      let profile=false;
      for (const item of loops) if (item.syncProfile(active)) profile=true;
      reporting=active && frameReports && (showGpuTimings || eligible);
      const collect=active && (reporting || sampleLoops || showGpuTimings || (menuHistory && eligible));
      binding.profilePreparation(active && (profile || showGpuTimings));
      if (binding.collect!==collect) {
        binding.collect=collect;
        binding.frames=null;
        if (collect && previous!==null) lastReport=previous;
        binding.ticked=false;
        binding.renderTime=null;
        binding.drawCalls=undefined;
        binding.missed=binding.longFrames=0;
      }
      binding.sampleEvents(active,gateLoops);
      ${sync}
    }
    // A visibility transition refreshes the full set without adding a clock.
    function syncLoop(clock,remove=false) {
      if (stopped) return;
      if (remove) loops.delete(clock);
      else if (clock) loops.add(clock);
      let requests=0;
      awake=0;
      sampleLoops=reportLoops=gateLoops=false;
      for (const item of loops) {
        if (!item.active) continue;
        awake++;
        if (item.requestRender) requests++;
        if (item.adaptive) gateLoops=true;
        if (item.sample) sampleLoops=true;
        if (item.telemetry) reportLoops=true;
      }
      binding.onDemand=awake>0 && requests===awake;
      const idle=loops.size>0 && !awake;
      if (binding.idle!==idle) {
        // A game's own pause can arrive just before the player preset.
        // Keep the existing ring until resume, without sorting or sending it.
        pausedSample=idle && menuHistory && !hostPaused && binding.frames ?
          {at:previous,missed:binding.missed,long:binding.longFrames,draws:binding.drawCalls} : null;
        binding.idle=idle;
        syncBackground();
        binding.reset();
        if (idle) yieldResolution(binding);
      } else if (!clock) binding.reset();
      else {syncSampling();binding.syncPresentation();}
    }
    // One report per application. Include custom profiling marks from active
    // clocks without sorting the same presentation history for each of them.
    function metrics() {
      const values={...frameResources(engine),droppedFrames:pausedSample?.missed ?? binding.missed,
        longFrameCount:pausedSample?.long ?? binding.longFrames,cpuSubmissionMs:binding.native.prep,
        gpuElapsedMs:gpuFrameTime(engine),...history.read()};
      if (pausedSample) values.drawCalls=pausedSample.draws;
      for (const item of loops) if (item.active && item.telemetry) item.contribute(values);
      return values;
    }
    function report(now) {
      if (now-lastReport<1000) return;
      lastReport=now;
      emitSdkDiagnostic({stage:'render',severity:'info',code:'unknown_error',
        rendererKind:binding.renderer,rendererSupport:'supported',metrics:metrics()});
    }
    var binding = {
      app:engine, renderer:engine.graphicsDevice.deviceType, metrics,
      // Multiple stopped loops may prepare together. Keep PlayCanvas ticking
      // and let an active sibling or an explicit loading draw take priority.
      staging:false,
      stage(delta){
        if (stopped) return;
        stages+=delta;
        if (binding.staging===(stages>0 && !awake)) return;
        syncSampling();
        binding.syncPresentation();
      },
      get lastDraw(){return pausedSample?.at ?? (binding.frames ? previous : null);},
      tickMs:0, collect:false, adapting:false, syncLoop, syncSampling, idle:false, onDemand:false, time:0, due:true, missed:0, longFrames:0, frames:null,
      reset:function(){
        syncSampling();
        binding.frames?.reset();
        binding.interruptPresentation();
        binding.syncPresentation();
        binding.missed=binding.longFrames=0;
        binding.native?.reset();
        binding.resetDeadline();
        for (const clock of loops) clock.reset();
      },
      scale:function(){return automaticGraphics ? graphicsScale : 1;},
      cleanup:function(fn){teardown.push(fn);},
      dispose:function(destroying=false){
        if (stopped) return;
        stopped = true;
        yieldResolution(binding);
        ${effects ? 'pendingSizes.delete(binding);' : ''}
        if (activeBinding===binding) activeBinding=null;
        syncBackground();
        loops.clear();
        while (teardown.length) {try {teardown.pop()(destroying);} catch (_e) {}}
      },
      interruptPresentation(){
        previous=previousTick=null;
        fastestTick=0;
        lastTick=0;
      },
      frame:function(intentional,now,tickTime){
        if (stopped || pageHidden || hostPaused) {binding.interruptPresentation();return;}
        if (previous===null) {
          binding.frames?.reset();
          previous=lastReport=now;
          previousTick=tickTime;
          lastTick=binding.tickMs;
          return;
        }
        // Compare the native start times of drawn frames. This includes
        // capped ticks and excludes variation in the work before frameend.
        // Uncapped, quiet apps need no frameupdate listener.
        const elapsed=tickTime!==null && previousTick!==null ? tickTime-previousTick : engine.stats?.frameTime;
        // Distinct draws can finish very close together, even within one
        // timer quantum. Keep their actual spacing in the FPS history.
        const dt=now-previous;
        if (dt<0 || (dt===0 && !(elapsed>0))) return;
        const interval=elapsed>0 ? elapsed : dt;
        previous=now;
        previousTick=tickTime;
        if (binding.collect) {
          // Defer allocation until an interval is actually consumed. Reuse
          // the buffer after pauses without retaining old measurements.
          if (!binding.frames) {
            if (history) history.reset();
            else history=frameIntervals();
            binding.frames=history;
          }
          history.add(dt);
          if (!intentional) {
            // Require a pair of fast ticks to establish a faster display.
            // A single short tick after startup or a stall is unreliable.
            const step=binding.tickMs>0 ? binding.tickMs : interval;
            if (lastTick>0 && lastTick<34 && step<34)
              fastestTick=Math.min(fastestTick || Infinity,Math.max(lastTick,step));
            lastTick=step;
            const native=fastestTick || (step<34 ? step : 0);
            const budget=Math.max(frameBudget(),native);
            if (dt>Math.max(34,budget*1.5)) binding.longFrames++;
            // A fractional cap can legitimately span two regular ticks.
            if (interval>budget*1.5+1 && step>native*1.5+1)
              binding.missed+=Math.max(1,Math.round(interval/budget)-1);
          }
          if (reporting) report(now);
        }
        if (!intentional && binding.adapting) samplePresentation(binding,interval,now);
      }
    };
    function destroyed(){binding.dispose(true);}
    engine.once('destroy',destroyed);
    binding.cleanup(function(){engine.off('destroy',destroyed);});
    binding.visibilityChanged=()=>{
      binding.syncLoop();
      yieldResolution(binding);
    };
    activeBinding=binding;
    if (gameplayPaused) syncBackground();
    return binding;
  }

  function attachPlayCanvas(app,library) {
    var device=app.graphicsDevice, canvas=device?.canvas;
    if (!canvas || typeof app.render!=='function' || !['webgpu','webgl2'].includes(device.deviceType)) return;
    const binding=engineBinding(app);
    ${sync}
    var autoSize=false, resizable=false, presented=false, intentional=false;
    // Take ownership only of automatic drawing. Native requests, including
    // one-off draws from the project, are consumed by PlayCanvas itself.
    // Give a newly constructed application time to choose manual rendering
    // before its first loop or framerender, even with a preset already set.
    let held=false, capped=false, period=0, nextDue=0, tickTime=0;
    let watchScale=false, fixedViewport=false;
    function observedViewport(){
      return !!(binding.viewport && library.RESOLUTION_FIXED!=null && binding.viewport.mode===library.RESOLUTION_FIXED &&
        app.resolutionMode===binding.viewport.mode && !binding.camera && !app.xr);
    }
    let frameEvent,renderEvent,postEvent,endEvent,prepEvent;
    function listen(handle,wanted,name,fn){
      if (wanted===!!handle) return handle;
      if (wanted) return app.on(name,fn);
      handle.off();
      return null;
    }
    binding.sampleEvents=function(active,gateLoops){
      watchScale=active && automaticGraphics && dynamicResolution();
      const adapt=watchScale && binding.sampleAllowed();
      if (binding.adapting!==adapt) {
        binding.adapting=adapt;
        if (!adapt) {
          yieldResolution(binding);
          binding.native.stopProbe();
        }
      }
      const timed=binding.collect || adapt;
      const rate=active && (automaticGraphics || gateLoops) ? graphicsRate() : 0;
      const interval=rate ? 1000/rate : 0;
      // Changing a stats consumer must never pull the next draw forward.
      if (period!==interval) {
        period=interval;
        binding.resetDeadline();
      }
      capped=automaticGraphics && period>0;
      const control=capped || (active && automaticGraphics && (binding.onDemand || graphicsScale!==1));
      if (timed!==!!endEvent) {
        presented=intentional=false;
        binding.interruptPresentation();
      }
      frameEvent=listen(frameEvent,binding.collect || rate>0,'frameupdate',frameUpdate);
      // A managed fixed viewport already signals resize and presentation
      // changes. Only capped automatic draws and preparation need a pre-hook.
      fixedViewport=observedViewport();
      const before=!!prepEvent || binding.staging || (capped && !binding.onDemand) ||
        (!fixedViewport && (watchScale || timed || control));
      renderEvent=listen(renderEvent,before,'framerender',beforeRender);
      postEvent=listen(postEvent,active,'postrender',rendered);
      endEvent=listen(endEvent,timed,'frameend',endFrame);
    };
    // Loop changes, resizes and effects share one pending draw. Explicit
    // native requests can satisfy it before the next deadline.
    let resizeEvent, pendingRedraw=false;
    function requestDraw(immediate=false){
      pendingRedraw=held && !app.xr?.active && (binding.idle || hostPaused || pageHidden ||
        device.contextLost || (!immediate && capped && !binding.due));
      if (!pendingRedraw && !app.renderNextFrame) app.renderNextFrame=true;
    }
    function redraw(){
      // A resized or restored back buffer needs a fresh image immediately.
      if (held && !app.xr?.active && (binding.onDemand || binding.idle)) requestDraw(true);
    }
    binding.requestDraw=requestDraw;
    binding.redraw=redraw;
    binding.syncPresentation=function(){
      const hold=!app.xr?.active && (hostPaused || binding.idle || binding.staging || binding.onDemand ||
        capped || (automaticGraphics && pageHidden));
      if (hold && app.autoRender) {
        app.autoRender=false;
        held=true;
      } else if (!hold && held) {
        held=false;
        app.autoRender=true;
      }
      if (held && (binding.onDemand || (binding.idle && resizeEvent))) {
        resizeEvent ??= device.on?.('resizecanvas',redraw);
        if (pendingRedraw) requestDraw();
      } else if (resizeEvent) {
        resizeEvent.off();
        resizeEvent=null;
      }
      if (!held) pendingRedraw=false;
    };
    binding.resetDeadline=function(){
      binding.due=true;
      intentional=false;
      tickTime=nextDue=0;
    };
    binding.library=library;
    binding.native=nativePerformance(binding);
    // PlayCanvas supplies real milliseconds before simulation. Resolve the
    // shared presentation deadline here, with no extra update subscription.
    function frameUpdate(ms){
      tickTime=Number.isFinite(ms) && ms>=0 ? tickTime+ms : performance.now();
      if (period) {
        if (app.xr?.active) {
          nextDue=0;
          binding.due=true;
        } else {
          binding.due=!nextDue || tickTime+0.65>=nextDue;
          // Keep fractional deadlines, dropping catch-up draws after stalls.
          if (binding.due) nextDue=(!nextDue || tickTime-nextDue>=period ? tickTime : nextDue)+period;
        }
      }
      if (pendingRedraw && binding.due) requestDraw();
      if (!binding.collect) return;
      binding.ticked=true;
      binding.tickMs=ms;
      binding.time=tickTime;
      // A skipped tick must not erase the last rendered draw count.
      if (presented) binding.drawCalls=app.stats?.drawCallCount;
      presented=false;
    }
    binding.profilePreparation=function(active){
      if (active===!!prepEvent) return;
      if (active) prepEvent=app.on('prerender',binding.native.prepared);
      else {
        prepEvent.off();
        prepEvent=binding.renderTime=null;
        binding.native.clearPreparation();
      }
    };
    binding.usesLoop=function(){return !!(app.autoRender || held || binding.onDemand) && !app.xr?.active;};
    binding.sceneScale=function(){
      return !!(binding.camera && (binding.camera.frame.enabled!==false || binding.camera.direct?.active) && !app.xr?.active &&
        (!binding.viewport || binding.viewport.adaptive));
    };
    binding.resolution=device.maxPixelRatio>0 && library.RESOLUTION_AUTO!=null;
    binding.canResize=function(){
      autoSize=binding.resolution && app.resolutionMode===library.RESOLUTION_AUTO;
      resizable=binding.viewport ? binding.viewport.mode===app.resolutionMode : autoSize && independentlySized(canvas);
      return binding.sampleAllowed();
    };
    binding.sampleAllowed=function(){
      return binding.sceneScale() || resizable && (binding.viewport ? binding.viewport.adaptive : binding.usesLoop());
    };
    var ratio=binding.resolution && managedSetting(device,'maxPixelRatio',(base,scale)=>
      scale===1 ? base : scaledRatio(Math.min(base,window.devicePixelRatio || 1),scale));
    function applyScale() {
      const scene=binding.sceneScale();
      if (binding.camera) binding.camera.scale(scene && automaticGraphics ? graphicsScale : 1);
      if (binding.viewport) return binding.viewport.resize(scene);
      if (!ratio) return;
      try {ratio(!scene && resizable && binding.usesLoop() ? binding.scale() : 1);}
      catch (_e) {binding.resolution=false;ratio=null;}
    }
    // Changing the canvas dimensions clears the pixels the browser has yet to
    // present. Apply a sampled resolution change only on the next actual draw.
    let samplingFrame=false, resizeBeforeDraw=null;
    function resizeForDraw(){
      if (!pageHidden && (app.autoRender || app.renderNextFrame) && !app.xr?.active && !device.contextLost)
        sizeEngine(binding);
    }
    binding.apply=function(){
      if (samplingFrame && binding.viewport?.adaptive && !binding.sceneScale()) {
        resizeBeforeDraw??=app.on('framerender',resizeForDraw);
        return;
      }
      if (resizeBeforeDraw) {
        resizeBeforeDraw.off();
        resizeBeforeDraw=null;
      }
      if (binding.viewport?.defer()) return;
      binding.canResize();
      applyScale();
      if (fixedViewport!==observedViewport() || (watchScale && binding.adapting!==binding.sampleAllowed()))
        binding.syncSampling();
    };
    binding.canResize();
    binding.syncSampling();
    // A managed cap requests due frames only. Keep every native update,
    // honor explicit draws between deadlines and let XR own presentation.
    function beforeRender(){
      if (app.xr?.active) {
        if (held) binding.syncPresentation();
        return;
      }
      if (app.autoRender && (capped || binding.staging || binding.onDemand ||
          (automaticGraphics && pageHidden))) binding.syncPresentation();
      if ((binding.camera && binding.camera.active!==binding.sceneScale()) ||
          (ratio && autoSize!==(app.resolutionMode===library.RESOLUTION_AUTO))) binding.apply();
      // Native projects may change autoRender or enable their CameraFrame
      // without going through a host setting. Only rebind on a transition.
      else if (watchScale && binding.adapting!==binding.sampleAllowed()) binding.syncSampling();
      if (capped && held && binding.due && !binding.onDemand &&
          !pageHidden && !app.renderNextFrame) app.renderNextFrame=true;
      if (prepEvent) binding.renderTime=(app.autoRender || app.renderNextFrame) ? performance.now() : null;
    }
    function endFrame(){
      const drew=presented;
      // Only telemetry needs the draw marker until PlayCanvas publishes
      // drawCallCount at the next frameupdate. A quiet loop can skip that
      // event altogether, so consume its marker on this frame.
      if (!binding.collect) presented=false;
      const now=drew ? performance.now() : null;
      binding.native.expire(now);
      // The WebGPU command buffer still references the current canvas at
      // postrender. Wait for device.frameEnd to submit before changing scale.
      if (app.xr?.active || pageHidden || device.contextLost) {
        binding.interruptPresentation();
        intentional=false;
        yieldResolution(binding);
        return;
      }
      if (drew) {
        samplingFrame=true;
        try {
          binding.native.checkMemory(now);
          binding.frame(intentional,now,frameEvent ? tickTime : null);
        } finally {
          samplingFrame=false;
          intentional=false;
        }
      } else if (binding.due && !intentional) {
        intentional=true;
        yieldResolution(binding);
      }
    }
    function rendered(){
      pendingRedraw=false;
      if (endEvent) presented=true;
      // PlayCanvas records this timestamp before every render, even when
      // the project renders manually between native update ticks.
      else if (!pageHidden && !app.xr?.active)
        binding.native.checkMemory(app.stats?.frame?.renderStart ?? performance.now());
    }
    function restored(){
      binding.reset();
      yieldResolution(binding);
      redraw();
    }
    device.on?.('devicerestored',restored);
    if (hostPaused) binding.syncPresentation();
    // Include the caller's synchronous CameraFrame and viewport setup.
    if (pendingGraphicsPort) queueMicrotask(reportAttachedGraphics);
    binding.cleanup(function(){
      device.off?.('devicerestored',restored);
      resizeEvent?.off();
      resizeBeforeDraw?.off();
      binding.collect=binding.staging=false;
      binding.profilePreparation(false);
      binding.sampleEvents(false);
      if (held) app.autoRender=true;
    });
  }

  // Preserve the identity of every native constructor and component. Only
  // the asynchronous device factory needs power hints and orphan cleanup.
  let nativeLibrary, managedLibrary;
  function bindPlayCanvas(library) {
    if (library===managedLibrary || library===nativeLibrary) return managedLibrary;
    if (activeBinding) throw Error('A PlayCanvas application is already registered.');
    nativeLibrary=library;
    const create=library.createGraphicsDevice;
    if (typeof create!=='function') return managedLibrary=library;
    const descriptors=Object.getOwnPropertyDescriptors(library);
    delete descriptors.Application;
    descriptors.createGraphicsDevice={enumerable:true,value:function(canvas,options){
      if (graphicsClosed) return Promise.reject(Error('The session has ended.'));
      const selected={...graphicsOptions(options)};
      if (Array.isArray(selected.deviceTypes)) selected.deviceTypes=selected.deviceTypes.slice();
      return create.call(library,canvas,selected).then(factoryDevice);
    }};
    return managedLibrary=Object.freeze(Object.create(null,descriptors));
  }
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    graphicsClosed=true;
    const binding=activeBinding;
    if (binding) {
      try {binding.app.destroy?.();} catch (_e) {}
      finally {binding.dispose(true);}
    }
    for (const device of pendingDevices) {
      try {device.destroy();} catch (_e) {}
    }
    pendingDevices.clear();
    nativeLibrary=managedLibrary=null;
  });
`;
}
