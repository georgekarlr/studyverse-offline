// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.

export const ENGINE_GRAPHICS_SOURCE = String.raw`
  var engineBindings = new Set(), automaticGraphics = true, explicitSizing = 0, playCanvasLoaded = false;
  const appBindings = new WeakMap(), waitingLoops = new Set();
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
        binding.syncShadows?.();
        binding.native?.reset();
      }
    }
    publishGraphics({resize:true,texture:true,relief:enabled && gameRelief});
  }
  function graphicsCapabilities() {
    var fps = adaptiveLoops > 0, resolution = graphicsListeners.size > 0;
    if (automaticGraphics) engineBindings.forEach(function(binding) {
      fps = fps || binding.usesLoop();
      resolution = resolution || binding.canResize() && (binding.sceneScale() || (!explicitSizing || binding.viewport) && binding.resolution);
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
    var teardown = [];
    const loops=new Set();
    // An explicit loop can call getStats even with telemetry disabled.
    // A manually driven app with no consumers needs only the memory check.
    function syncSampling() {
      const needed=automaticGraphics || showGpuTimings || loops.size>0;
      if (!!binding.frames===needed) return;
      binding.frames=needed ? frameIntervals() : null;
      previous=binding.renderTime=null;
      binding.drawCalls=undefined;
      binding.missed=binding.longFrames=0;
      binding.resetDeadline?.();
    }
    function syncLoop(clock,active) {
      if (stopped) return;
      if (active===null) loops.delete(clock);
      else {clock.active=active;loops.add(clock);}
      syncSampling();
      let awake=0,requests=0;
      for (const item of loops) {
        if (item.active) {awake++;if(item.requestRender)requests++;}
      }
      binding.onDemand=awake>0 && requests===awake;
      const idle=loops.size>0 && !awake;
      if (binding.idle!==idle) {
        binding.idle=idle;
        binding.reset();
        clearWindow();
      } else binding.syncPresentation();
    }
    // One report per application. Include custom profiling marks from active
    // clocks without sorting the same presentation history for each of them.
    function report(now) {
      if (now-lastReport<1000) return;
      lastReport=now;
      let emit=loops.size===0 && (automaticGraphics || showGpuTimings);
      for (const item of loops) if (item.active && item.telemetry) {emit=true;break;}
      if (!emit) return;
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
        binding.frames?.reset();previous=null;
        binding.syncPresentation();
        binding.missed=binding.longFrames=0;
        binding.motion?.sync();
        binding.native?.reset();
        binding.resetDeadline?.();
        for (const clock of loops) clock.reset();
      },
      scale:function(){return automaticGraphics && !explicitSizing ? graphicsScale : 1;},
      cleanup:function(fn){teardown.push(fn);},
      dispose:function(destroying=false){
        if (stopped) return;
        stopped = true;
        pendingSizes.delete(binding);
        engineBindings.delete(binding);
        appBindings.delete(engine);
        loops.clear();
        while (teardown.length) {try {teardown.pop()(destroying);} catch (_e) {}}
      },
      frame:function(intentional,now){
        if (stopped || document.hidden || hostPaused) {previous=null;return;}
        const dt=now-previous;
        if (previous===null || dt>1000) {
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
          if (automaticGraphics && dynamicResolution() && (binding.sampleAllowed() || graphicsListeners.size) &&
              (engineBindings.size===1 || engineBindings.values().next().value===binding)) {
            binding.native.sampleLoad(now);
            sampleResolution(null,dt,now,binding.native);
          }
        }
        report(now);
      }
    };
    syncSampling();
    function destroyed(){binding.dispose(true);}
    engine.once('destroy',destroyed);
    binding.cleanup(function(){engine.off('destroy',destroyed);});
    engineBindings.add(binding);
    appBindings.set(engine,binding);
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
    var autoSize=false, resizable=false, skipped=false, presented=false, intentional=false;
    let held=false;
    // Native renderNextFrame still works in manual mode. Only restore
    // autoRender if we disabled it. Preserve manually driven applications.
    binding.syncPresentation=function(){
      const hold=(hostPaused || binding.idle || binding.onDemand) && !app.xr?.active;
      if (hold && (app.autoRender || skipped)) {
        if (!skipped) app.autoRender=false;
        held=true;
        skipped=false;
      } else if (!hold && held) {
        held=false;
        app.autoRender=true;
      }
    };
    binding.syncPresentation();
    let tickTime=null, nativeTick=false;
    binding.resetDeadline=function(){due=frameGate();intentional=nativeTick=false;tickTime=null;};
    binding.library=library;
    binding.native=nativePerformance(binding);
    // PlayCanvas publishes counters for the preceding tick. A capped tick
    // with no presentation must not erase the last rendered draw count.
    function frameUpdate(ms){
      if (!binding.frames || binding.idle || hostPaused) {presented=false;return;}
      binding.ticked=true;
      // PlayCanvas supplies the unscaled interval before component work.
      // Anchor once per active period. Simulation still receives scaled dt.
      nativeTick=Number.isFinite(ms) && ms>=0;
      tickTime=nativeTick && tickTime!==null ? tickTime+ms : null;
      if (nativeTick && tickTime===null) tickTime=performance.now();
      if (presented) binding.drawCalls=app.stats?.drawCallCount;
      presented=false;
    }
    binding.usesLoop=function(){return !!(app.autoRender || held || skipped || binding.onDemand) && !app.xr?.active;};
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
    // All clocks use one real-time presentation deadline. PlayCanvas supplies
    // scaled game time separately to update listeners before input snapshots.
    function beginUpdate(){
      if (!binding.frames || binding.idle || hostPaused) return;
      binding.time=nativeTick ? tickTime : performance.now();
      nativeTick=false;
      binding.due=due(binding.time,app.xr?.active ? 0 : graphicsRate());
    }
    // PlayCanvas checks autoRender after framerender. Only a transient FPS
    // gate needs a one-tick override. XR and explicit draws bypass the gate.
    function beforeRender(){
      if (app.xr?.active) {
        if (held) binding.syncPresentation();
        return;
      }
      if (app.autoRender && (hostPaused || binding.idle || binding.onDemand)) binding.syncPresentation();
      if (binding.camera && binding.camera.active!==binding.sceneScale()) binding.apply();
      if (ratio && autoSize!==(app.resolutionMode===library.RESOLUTION_AUTO)) {
        binding.canResize();
        applyScale();
      }
      if (app.autoRender && !app.renderNextFrame && automaticGraphics && (document.hidden || !binding.due)) {
        skipped=true;
        app.autoRender=false;
      }
      binding.renderTime=binding.frames && (app.autoRender || app.renderNextFrame) ? performance.now() : null;
    }
    function endFrame(){
      if (skipped) {app.autoRender=true;skipped=false;}
      if (hostPaused || binding.idle) return;
      const now=presented ? performance.now() : null;
      binding.native.expire(now);
      // The WebGPU command buffer still references the current canvas at
      // postrender. Wait for device.frameEnd to submit before changing scale.
      if (app.xr?.active || document.hidden) return;
      if (presented) {
        binding.native.checkMemory(now);
        if (binding.frames) binding.frame(intentional,now);
        intentional=false;
      } else if (binding.frames && binding.due && !intentional) {
        intentional=true;
        clearWindow();
      }
    }
    function rendered(){presented=true;}
    function resetSamples(){
      binding.reset();
      resetAdaptation();
    }
    document.addEventListener('visibilitychange',resetSamples);
    device.on?.('devicerestored',resetSamples);
    app.on('frameupdate',frameUpdate);
    app.on('update',beginUpdate);
    app.on('framerender',beforeRender);
    app.on('frameend',endFrame);
    app.on('postrender',rendered);
    binding.cleanup(function(){
      document.removeEventListener('visibilitychange',resetSamples);
      device.off?.('devicerestored',resetSamples);
      app.off('start',applicationStarted);
      app.off('frameupdate',frameUpdate);
      app.off('update',beginUpdate);
      app.off('framerender',beforeRender);
      app.off('frameend',endFrame);
      app.off('postrender',rendered);
      if (skipped || held) app.autoRender=true;
    });
  }

  // Copy descriptors rather than mutating frozen exports or enumerating
  // getters from unrelated engine features. Preserve class/subclass identity.
  function bindGraphicsEngine(id,library) {
    if (id!=='playcanvas') return library;
    playCanvasLoaded=true;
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
    waitingLoops.clear();
  });
`;
