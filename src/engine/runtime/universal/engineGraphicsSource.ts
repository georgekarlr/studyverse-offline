// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.

export const ENGINE_GRAPHICS_SOURCE = String.raw`
  var engineBindings = new Set(), automaticGraphics = true;
  const appBindings = new WeakMap();
  // Optional work follows changes in gameplay activity, never the frame tick.
  const backgroundObservers=new Set();
  let gameplayPaused=false;
  function syncBackground(){
    let idle=engineBindings.size>0;
    for (const binding of engineBindings) {
      if (!binding.idle) {idle=false;break;}
    }
    gameplayPaused=hostPaused || idle;
    if (typeof __syncAssetTurns==='function') __syncAssetTurns(gameplayPaused);
    if (!gameplayPaused) for (const resume of backgroundObservers) resume();
  }
  function soleApp() {
    return engineBindings.size === 1 ? engineBindings.values().next().value.app : null;
  }
  function setAutomaticGraphics(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Expected a graphics preference.');
    const changed=automaticGraphics!==enabled;
    automaticGraphics = enabled;
    if (changed) {
      resetAdaptation();
      for (const binding of engineBindings) {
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
    if (automaticGraphics) engineBindings.forEach(function(binding) {
      fps = fps || binding.usesLoop();
      resolution = resolution || binding.canResize() && (binding.sceneScale() || binding.resolution);
    });
    return {fps:!!fps, resolution:!!resolution};
  }

  // Track the game's own baseline, including changes made after initialization.
  // Repeated presets always scale that baseline, never the result of a preset.
  function managedNumber(read,write,transform) {
    var base = read(), last = base;
    return function(value) {
      var current = read();
      if (!Object.is(current,last)) base = current;
      var next = transform(base,value);
      if (!Object.is(next,current)) write(next);
      last = read();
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
  const devices=new Map();
  let graphicsClosed=false;
  function trackDevice(device,unattached=false) {
    if (device && typeof device.once==='function') {
      if (!devices.has(device)) device.once('destroy',()=>devices.delete(device));
      devices.set(device,unattached);
    }
    return device;
  }
  function factoryDevice(device) {
    if (graphicsClosed) {
      device.destroy();
      throw Error('The session has ended.');
    }
    if (!devices.has(device)) trackDevice(device,true);
    return device;
  }
  function playCanvasDevice(target) {
    var explicit=target?.graphicsDevice || target;
    if (explicit?.deviceType==='webgpu' || explicit?.deviceType==='webgl2') return explicit;
    var canvas=target?.canvas || target;
    for (const device of devices.keys()) if (!canvas || device.canvas===canvas) return device;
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
    const binding=appBindings.get(app);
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
    let history=null, profile=false, sampleLoops=false, reportLoops=false;
    var teardown = [];
    const loops=new Set();
    // Recompute demand on loop and host changes, never on a native tick.
    // Manual loops can still request statistics after they start.
    function syncSampling() {
      const needed=!hostPaused && !binding.idle && (automaticGraphics || showGpuTimings || sampleLoops);
      binding.profilePreparation(needed && (profile || showGpuTimings));
      if (!!binding.frames===needed) return;
      // Reuse the interval buffers across question pauses.
      if (needed) (history ??= frameIntervals()).reset();
      binding.frames=needed ? history : null;
      binding.ticked=false;
      binding.due=true;
      binding.sampleEvents(needed);
      previous=binding.renderTime=null;
      binding.drawCalls=undefined;
      binding.missed=binding.longFrames=0;
      binding.resetDeadline?.();
    }
    function syncLoop(clock,active) {
      if (stopped) return;
      if (active===null) loops.delete(clock);
      else {clock.active=active;loops.add(clock);}
      let awake=0,requests=0;
      profile=sampleLoops=reportLoops=false;
      for (const item of loops) {
        if (!item.active) continue;
        awake++;
        if (item.requestRender) requests++;
        if (item.profile) profile=true;
        if (item.sample) sampleLoops=true;
        if (item.telemetry) reportLoops=true;
      }
      binding.onDemand=awake>0 && requests===awake;
      const idle=loops.size>0 && !awake;
      if (binding.idle!==idle) {
        binding.idle=idle;
        syncBackground();
        binding.reset();
        if (idle) yieldResolution(binding);
      } else {syncSampling();binding.syncPresentation();}
    }
    // One report per application. Include custom profiling marks from active
    // clocks without sorting the same presentation history for each of them.
    function report(now) {
      if (now-lastReport<1000) return;
      lastReport=now;
      if (!reportLoops && !showGpuTimings && (loops.size || !automaticGraphics)) return;
      const metrics={...frameResources(engine),droppedFrames:binding.missed,
        longFrameCount:binding.longFrames,cpuSubmissionMs:binding.native.prep,
        gpuElapsedMs:gpuFrameTime(engine),...binding.frames.read()};
      for (const item of loops) if (item.active && item.telemetry) item.contribute(metrics);
      emitSdkDiagnostic({stage:'render',severity:'info',code:'unknown_error',
        rendererKind:binding.renderer,rendererSupport:'supported',metrics});
    }
    var binding = {
      app:engine, renderer:engine.graphicsDevice.deviceType,
      syncLoop, syncSampling, idle:false, onDemand:false, time:0, due:true, missed:0, longFrames:0, frames:null,
      reset:function(){
        syncSampling();
        binding.frames?.reset();previous=null;
        binding.syncPresentation();
        binding.missed=binding.longFrames=0;
        binding.motion?.sync();
        binding.native?.reset();
        binding.resetDeadline?.();
        for (const clock of loops) clock.reset();
      },
      scale:function(){return automaticGraphics ? graphicsScale : 1;},
      cleanup:function(fn){teardown.push(fn);},
      dispose:function(destroying=false){
        if (stopped) return;
        stopped = true;
        yieldResolution(binding);
        pendingSizes.delete(binding);
        engineBindings.delete(binding);
        appBindings.delete(engine);
        syncBackground();
        loops.clear();
        while (teardown.length) {try {teardown.pop()(destroying);} catch (_e) {}}
      },
      interruptPresentation(){previous=null;},
      frame:function(intentional,now){
        if (stopped || document.hidden || hostPaused) {previous=null;return;}
        const dt=now-previous;
        // Suspension and device recovery reset the clock explicitly.
        // Keep the entire active interval, including stalls over a second.
        if (previous===null) {
          binding.frames.reset();
          previous=lastReport=now;
          return;
        }
        if (dt<2) return;
        previous=now;
        // FPS describes actual presentations. Deliberately skipped engine
        // ticks are not missed deadlines or evidence of a GPU bottleneck.
        binding.frames.add(dt);
        if (!intentional) {
          const budget=frameBudget();
          if (dt>Math.max(34,budget*1.5)) binding.longFrames++;
          if (dt>budget*1.5+1) binding.missed+=Math.max(1,Math.round(dt/budget)-1);
          if (automaticGraphics && dynamicResolution() && binding.sampleAllowed())
            samplePresentation(binding,dt,now);
        }
        report(now);
      }
    };
    function destroyed(){binding.dispose(true);}
    engine.once('destroy',destroyed);
    binding.cleanup(function(){engine.off('destroy',destroyed);});
    engineBindings.add(binding);
    appBindings.set(engine,binding);
    if (gameplayPaused) syncBackground();
    return binding;
  }

  // The engine owns its scheduler. Preserve fractional frame deadlines.
  function frameGate() {
    var nextDue = 0, previousRate = 0;
    return function(timestamp,fps) {
      if (previousRate!==fps) {previousRate=fps;nextDue=0;}
      if (!fps || !Number.isFinite(timestamp)) {nextDue=0;return true;}
      var step = 1000/fps;
      if (nextDue && timestamp+0.65 < nextDue) return false;
      nextDue=(!nextDue || timestamp-nextDue>=step || nextDue-timestamp>step ? timestamp : nextDue)+step;
      return true;
    };
  }

  function attachPlayCanvas(app,library) {
    var device=app.graphicsDevice, canvas=device?.canvas;
    if (!canvas || typeof app.render!=='function' || !['webgpu','webgl2'].includes(device.deviceType)) return;
    var binding=engineBinding(app), due=frameGate();
    var autoSize=false, resizable=false, presented=false, intentional=false;
    // Take ownership only of automatic drawing. Native requests, including
    // one-off draws from the project, are consumed by PlayCanvas itself.
    // Give a newly constructed application time to choose manual rendering
    // before its first loop or framerender, even with a preset already set.
    let held=false, capped=automaticGraphics && graphicsRate()>0;
    let renderEvent,postEvent,endEvent;
    // In manual mode with no timing consumers, only a real PlayCanvas
    // draw needs the memory check. Idle ticks do no SDK work.
    function presentationEvents(active){
      if (active!==!!postEvent) {
        postEvent?.off();
        postEvent=active ? app.on('postrender',rendered) : null;
      }
      const timed=active && !!binding.frames;
      if (timed===!!renderEvent) return;
      presented=false;
      if (timed) {
        renderEvent=app.on('framerender',beforeRender);
        endEvent=app.on('frameend',endFrame);
      } else {
        renderEvent.off();
        endEvent.off();
        renderEvent=endEvent=null;
      }
    }
    binding.syncPresentation=function(){
      presentationEvents(!hostPaused && !binding.idle);
      capped=automaticGraphics && graphicsRate()>0;
      const hold=!app.xr?.active && (hostPaused || binding.idle || binding.onDemand ||
        capped || (automaticGraphics && document.hidden));
      if (hold && app.autoRender) {
        app.autoRender=false;
        held=true;
      } else if (!hold && held) {
        held=false;
        app.autoRender=true;
      }
    };
    let tickTime=null;
    binding.resetDeadline=function(){due=frameGate();intentional=false;tickTime=null;};
    binding.library=library;
    binding.native=nativePerformance(binding);
    // PlayCanvas supplies real milliseconds before simulation. Resolve the
    // shared presentation deadline here, with no extra update subscription.
    function frameUpdate(ms){
      binding.ticked=true;
      tickTime=tickTime===null || !Number.isFinite(ms) || ms<0 ? performance.now() : tickTime+ms;
      binding.time=tickTime;
      binding.due=due(tickTime,app.xr?.active ? 0 : graphicsRate());
      // A skipped tick must not erase the last rendered draw count.
      if (presented) binding.drawCalls=app.stats?.drawCallCount;
      presented=false;
    }
    let frameEvent,prepEvent;
    binding.sampleEvents=function(active){
      presented=false;
      if (active) frameEvent=app.on('frameupdate',frameUpdate);
      else {frameEvent?.off();frameEvent=null;}
      presentationEvents(!hostPaused && !binding.idle);
    };
    binding.profilePreparation=function(active){
      if (active===!!prepEvent) return;
      if (active) prepEvent=app.on('prerender',binding.native.prepared);
      else {
        prepEvent.off();
        prepEvent=binding.renderTime=null;
        binding.native.clearPreparation();
      }
    };
    binding.syncSampling();
    binding.usesLoop=function(){return !!(app.autoRender || held || binding.onDemand) && !app.xr?.active;};
    binding.sceneScale=function(){
      return !!(binding.camera && binding.camera.frame.enabled!==false && !app.xr?.active &&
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
    var ratio=binding.resolution && managedNumber(function(){return device.maxPixelRatio;},
      function(value){device.maxPixelRatio=value;},function(base,scale){
        return scale===1 ? base : scaledRatio(Math.min(base,window.devicePixelRatio || 1),scale);
      });
    function applyScale() {
      const scene=binding.sceneScale();
      if (binding.camera) binding.camera.scale(scene && automaticGraphics ? graphicsScale : 1);
      if (binding.viewport) return binding.viewport.resize(scene);
      if (!ratio) return;
      try {ratio(!scene && resizable && binding.usesLoop() ? binding.scale() : 1);}
      catch (_e) {binding.resolution=false;ratio=null;}
    }
    binding.apply=function(){
      binding.canResize();
      applyScale();
    };
    // A managed cap requests due frames only. Keep every native update,
    // honor explicit draws between deadlines and let XR own presentation.
    function beforeRender(){
      if (app.xr?.active) {
        if (held) binding.syncPresentation();
        return;
      }
      if (app.autoRender && (capped || binding.onDemand ||
          (automaticGraphics && document.hidden))) binding.syncPresentation();
      if (binding.camera && binding.camera.active!==binding.sceneScale()) binding.apply();
      if (ratio && autoSize!==(app.resolutionMode===library.RESOLUTION_AUTO)) {
        binding.canResize();
        applyScale();
      }
      if (capped && held && binding.due && !binding.onDemand &&
          !document.hidden && !app.renderNextFrame) app.renderNextFrame=true;
      if (prepEvent) binding.renderTime=(app.autoRender || app.renderNextFrame) ? performance.now() : null;
    }
    function endFrame(){
      const drew=presented;
      const now=drew ? performance.now() : null;
      binding.native.expire(now);
      // The WebGPU command buffer still references the current canvas at
      // postrender. Wait for device.frameEnd to submit before changing scale.
      if (app.xr?.active || document.hidden || device.contextLost) {
        binding.interruptPresentation();
        intentional=false;
        yieldResolution(binding);
        return;
      }
      if (drew) {
        binding.native.checkMemory(now);
        if (binding.frames) binding.frame(intentional,now);
        intentional=false;
      } else if (binding.frames && binding.due && !intentional) {
        intentional=true;
        yieldResolution(binding);
      }
    }
    function rendered(){
      if (binding.frames) presented=true;
      // PlayCanvas records this timestamp before every render, even when
      // the project renders manually between native update ticks.
      else if (!document.hidden && !app.xr?.active)
        binding.native.checkMemory(app.stats?.frame?.renderStart ?? performance.now());
    }
    function resetSamples(){
      binding.reset();
      yieldResolution(binding);
    }
    document.addEventListener('visibilitychange',resetSamples);
    device.on?.('devicerestored',resetSamples);
    if (hostPaused) binding.syncPresentation();
    else presentationEvents(true);
    // Include the caller's synchronous CameraFrame and viewport setup.
    if (pendingGraphicsPort) queueMicrotask(reportAttachedGraphics);
    binding.cleanup(function(){
      document.removeEventListener('visibilitychange',resetSamples);
      device.off?.('devicerestored',resetSamples);
      app.off('start',applicationStarted);
      binding.sampleEvents(false);
      binding.profilePreparation(false);
      presentationEvents(false);
      if (held) app.autoRender=true;
    });
  }

  // Copy descriptors rather than mutating frozen exports or enumerating
  // getters from unrelated engine features. Preserve class/subclass identity.
  function bindGraphicsEngine(id,library) {
    if (id!=='playcanvas') return library;
    var descriptors = Object.getOwnPropertyDescriptors(library);
    // A native AppBase is initialized by its caller after construction.
    // Register offline access up front, then attach to the initialized
    // application on its start event. Do not replace init, tick or render.
    if (typeof library.AppBase==='function') {
      descriptors.AppBase={enumerable:true,value:new Proxy(library.AppBase,{construct(Target,args,Derived){
        return prepareApplication(Reflect.construct(Target,args,Derived),library);
      }})};
    }
    if (typeof library.Application==='function') {
      var wrapped=new Proxy(library.Application,{construct:function(Target,args,Derived){
        if (!args[1]?.graphicsDevice) {
          var original=args[1]?.graphicsDeviceOptions, options=graphicsOptions(original);
          if (options!==original) args[1]=Object.assign({},args[1],{graphicsDeviceOptions:options});
        }
        return registerApplication(Reflect.construct(Target,args,Derived),library);
      }});
      descriptors.Application={enumerable:true,value:wrapped};
    }
    if (typeof library.createGraphicsDevice==='function') {
      descriptors.createGraphicsDevice={enumerable:true,value:function(canvas,options){
        if (graphicsClosed) return Promise.reject(Error('The session has ended.'));
        var selected=Object.assign({},graphicsOptions(options));
        if (Array.isArray(selected.deviceTypes)) selected.deviceTypes=selected.deviceTypes.slice();
        return library.createGraphicsDevice(canvas,selected).then(factoryDevice);
      }};
    }
    return Object.freeze(Object.create(Object.getPrototypeOf(library),descriptors));
  }
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    graphicsClosed=true;
    // Guest cleanup runs after the project's own disposer. An app that has
    // already fired destroy has removed itself from this set.
    for (const binding of Array.from(engineBindings)) {
      try {binding.app.destroy?.();} catch (_e) {}
      finally {binding.dispose(true);}
    }
    // A loading screen can close after AppBase.init but before app.start.
    for (const app of pendingApps.keys()) {
      try {
        if (app.graphicsDevice) {
          devices.delete(app.graphicsDevice);
          app.destroy();
        }
      } catch (_e) {}
    }
    pendingApps.clear();
    for (const [device,unattached] of devices) {
      if (unattached) try {device.destroy();} catch (_e) {}
    }
    devices.clear();
  });
`;
