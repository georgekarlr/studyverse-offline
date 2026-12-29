// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.
export const GRAPHICS_PACKAGES: readonly string[] = ['playcanvas'];

export const ENGINE_GRAPHICS_SOURCE = String.raw`
  var engineBindings = new Set(), automaticGraphics = true, explicitSizing = 0, playCanvasLoaded = false;
  const appBindings = new WeakMap(), waitingLoops = new Set();
  function soleApp() {
    return engineBindings.size === 1 ? engineBindings.values().next().value.app : null;
  }
  function setAutomaticGraphics(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Expected a graphics preference.');
    automaticGraphics = enabled;
    if (!enabled) setGameRelief(false);
    publishGraphics();
  }
  function graphicsCapabilities() {
    var fps = adaptiveLoops > 0, resolution = graphicsListeners.size > 0;
    if (automaticGraphics) engineBindings.forEach(function(binding) {
      fps = fps || (binding.fps && binding.usesLoop());
      resolution = resolution || binding.canResize() && (binding.sceneScale() || (!explicitSizing || binding.viewport) && binding.resolution);
    });
    return {fps:!!fps, resolution:!!resolution};
  }
  function updateEngines() {
    engineBindings.forEach(function(binding) {
      try { binding.apply(); } catch (_e) { binding.dispose(); }
    });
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
  // Track a device even when graphics overrides are disabled. The device
  // factory and Application constructor can both see the same instance.
  var devices=new Set();
  function trackDevice(device) {
    if (device && !devices.has(device) && typeof device.once==='function') {
      devices.add(device);
      device.once('destroy',function(){devices.delete(device);});
    }
    return device;
  }
  function playCanvasDevice(target) {
    var explicit=target?.graphicsDevice || target;
    if (explicit?.deviceType==='webgpu' || explicit?.deviceType==='webgl2') return explicit;
    var canvas=target?.canvas || target;
    for (var device of devices) if (!canvas || device.canvas===canvas) return device;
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
    function syncLoop(clock,active) {
      if (stopped) return;
      if (active===null) loops.delete(clock);
      else {clock.active=active;loops.add(clock);}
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
      }
    }
    // One report per application. Include custom profiling marks from active
    // clocks without sorting the same presentation history for each of them.
    function report(now) {
      if (now-lastReport<1000) return;
      lastReport=now;
      let emit=loops.size===0 && automaticGraphics;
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
      app:engine, fps:false, resolution:false, hasFrameSamples:true, renderer:null, apply:function(){},
      usesLoop:function(){return true;}, canResize:function(){return true;},
      sampleAllowed:function(){return true;},
      syncLoop, idle:false, onDemand:false, time:0, due:true, missed:0, longFrames:0, frames:frameIntervals(),
      reset:function(){
        binding.frames.reset();previous=null;
        binding.missed=binding.longFrames=0;
        binding.native?.reset();
        binding.resetDeadline?.();
        for (const clock of loops) clock.reset();
      },
      scale:function(){return automaticGraphics && !explicitSizing ? graphicsScale : 1;},
      cleanup:function(fn){teardown.push(fn);},
      dispose:function(){
        if (stopped) return;
        stopped = true;
        engineBindings.delete(binding);
        appBindings.delete(engine);
        loops.clear();
        while (teardown.length) {try {teardown.pop()();} catch (_e) {}}
      },
      frame:function(intentional){
        if (stopped || document.hidden || hostPaused) {previous=null;return;}
        const now=performance.now(), dt=now-previous;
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
          if (automaticGraphics && (binding.sampleAllowed() || graphicsListeners.size) &&
              dynamicResolution() && (engineBindings.size===1 || engineBindings.values().next().value===binding)) {
            sampleResolution(null,dt,now,binding.native);
          }
        }
        report(now);
      }
    };
    engine.once('destroy',binding.dispose);
    binding.cleanup(function(){engine.off('destroy',binding.dispose);});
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
      nextDue=nextFrameDeadline(timestamp,nextDue,step);
      return true;
    };
  }

  function attachPlayCanvas(app,library) {
    var device=app.graphicsDevice, canvas=device?.canvas;
    if (!canvas || typeof app.render!=='function' || !['webgpu','webgl2'].includes(device.deviceType)) return;
    var binding=engineBinding(app), due=frameGate();
    var autoSize=false, resizable=false, skipped=false, presented=false, intentional=false;
    binding.resetDeadline=function(){due=frameGate();intentional=false;};
    binding.library=library;
    binding.native=nativePerformance(binding);
    binding.autoMode=library.RESOLUTION_AUTO;
    // PlayCanvas publishes counters for the preceding tick. A capped tick
    // with no presentation must not erase the last rendered draw count.
    function frameUpdate(){
      binding.ticked=true;
      if (presented) binding.drawCalls=app.stats?.drawCallCount;
      presented=false;
    }
    binding.renderer=device.deviceType;
    binding.fps=true;
    binding.usesLoop=function(){return !!(app.autoRender || skipped || binding.onDemand) && !app.xr?.active;};
    binding.sceneScale=function(){
      return !!(binding.camera && binding.camera.frame.enabled!==false && !app.xr?.active &&
        (!binding.viewport || binding.viewport.adaptive));
    };
    binding.resolution=device.maxPixelRatio>0 && library.RESOLUTION_AUTO!=null;
    binding.canResize=function(){
      autoSize=binding.resolution && app.resolutionMode===library.RESOLUTION_AUTO;
      resizable=autoSize && independentlySized(canvas);
      return binding.sampleAllowed();
    };
    binding.sampleAllowed=function(){
      return binding.sceneScale() || resizable && (binding.viewport ? binding.viewport.adaptive : binding.usesLoop());
    };
    var ratio=binding.resolution && managedNumber(function(){return device.maxPixelRatio;},
      function(value){device.maxPixelRatio=value;},function(base,scale){
        if (binding.viewport) {
          const view=binding.viewport;
          const max=Math.min(view.maxDpr,window.devicePixelRatio || 1);
          return Math.min(view.adaptive && automaticGraphics && !binding.sceneScale() ? max * graphicsScale : max,
            view.maxDimension/Math.max(1,canvas.clientWidth,canvas.clientHeight));
        }
        return scale===1 ? base : scaledRatio(Math.min(base,window.devicePixelRatio || 1),scale);
      });
    function applyScale() {
      const scene=binding.sceneScale();
      if (binding.camera) binding.camera.scale(scene && automaticGraphics ? graphicsScale : 1);
      if (!ratio) return;
      try {ratio(!scene && resizable && binding.usesLoop() ? binding.scale() : 1);}
      catch (_e) {binding.resolution=false;ratio=null;}
    }
    binding.apply=function(){
      binding.canResize();
      applyScale();
      if (binding.viewport && autoSize) app.updateCanvasSize();
    };
    // PlayCanvas checks autoRender after framerender. Suppress only an
    // automatic presentation for this tick. Manual draws, renderNextFrame,
    // shader precompilation, simulation, and XR stay under engine control.
    function beforeRender(){
      // All adaptive subscribers and automatic presentation share one deadline.
      binding.time=performance.now();
      binding.due=due(binding.time,app.xr?.active ? 0 : graphicsRate());
      if (app.xr?.active) return;
      if (binding.camera && binding.camera.active!==binding.sceneScale()) binding.apply();
      if (ratio && autoSize!==(app.resolutionMode===library.RESOLUTION_AUTO)) {
        binding.canResize();
        applyScale();
      }
      // A request already made by the application remains authoritative.
      // An unpaused sibling loop can still drive automatic presentation.
      if (app.autoRender && !app.renderNextFrame && (hostPaused || binding.idle || binding.onDemand ||
          (automaticGraphics && (document.hidden || !binding.due)))) {
        skipped=true;
        app.autoRender=false;
      }
    }
    function endFrame(){
      if (skipped) {app.autoRender=true;skipped=false;}
      binding.native.expire(binding.time);
      // The WebGPU command buffer still references the current canvas at
      // postrender. Wait for device.frameEnd to submit before changing scale.
      if (app.xr?.active || document.hidden || hostPaused || binding.idle) return;
      if (presented) {
        binding.native.complete(binding.time);
        binding.frame(intentional);
        intentional=false;
      } else if (binding.due && !intentional) {
        intentional=true;
        clearWindow();
      }
    }
    function rendered(){presented=true;}
    function resetSamples(){
      binding.reset();
      resetAdaptation();
    }
    function started(){
      if (soleApp()===app) for (const adopt of waitingLoops) adopt(app);
    }
    document.addEventListener('visibilitychange',resetSamples);
    device.on?.('devicerestored',resetSamples);
    app.on('start',started);
    app.on('frameupdate',frameUpdate);
    app.on('framerender',beforeRender);
    app.on('frameend',endFrame);
    app.on('postrender',rendered);
    binding.cleanup(function(){
      document.removeEventListener('visibilitychange',resetSamples);
      device.off?.('devicerestored',resetSamples);
      app.off('start',started);
      app.off('frameupdate',frameUpdate);
      app.off('framerender',beforeRender);
      app.off('frameend',endFrame);
      app.off('postrender',rendered);
      if (skipped) app.autoRender=true;
    });
  }

  // Copy descriptors rather than mutating frozen exports or enumerating
  // getters from unrelated engine features. Preserve class/subclass identity.
  function bindGraphicsEngine(id,library) {
    if (typeof Proxy!=='function' || !${JSON.stringify(GRAPHICS_PACKAGES)}.includes(id)) return library;
    playCanvasLoaded=true;
    var descriptors = Object.getOwnPropertyDescriptors(library);
    if (typeof library.Application==='function') {
      var wrapped=new Proxy(library.Application,{construct:function(Target,args,Derived){
        if (!args[1]?.graphicsDevice) {
          var original=args[1]?.graphicsDeviceOptions, options=graphicsOptions(original);
          if (options!==original) args[1]=Object.assign({},args[1],{graphicsDeviceOptions:options});
        }
        var instance=Reflect.construct(Target,args,Derived);
        trackDevice(instance.graphicsDevice);
        if (typeof __registerPlayCanvasApp==='function') __registerPlayCanvasApp(instance,library,getPerformanceProfile);
        try {attachPlayCanvas(instance,library);} catch (_e) { /* Optional APIs must not prevent launch. */ }
        return instance;
      }});
      descriptors.Application={enumerable:true,value:wrapped};
    }
    if (typeof library.createGraphicsDevice==='function') {
      descriptors.createGraphicsDevice={enumerable:true,value:function(canvas,options){
        var selected=Object.assign({},graphicsOptions(options));
        if (Array.isArray(selected.deviceTypes)) selected.deviceTypes=selected.deviceTypes.slice();
        return library.createGraphicsDevice(canvas,selected).then(trackDevice);
      }};
    }
    return Object.freeze(Object.create(Object.getPrototypeOf(library),descriptors));
  }
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    engineBindings.forEach(function(binding){binding.dispose();});
    devices.clear();
    waitingLoops.clear();
  });
`;
