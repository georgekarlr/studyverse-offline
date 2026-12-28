// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.
export const GRAPHICS_PACKAGES: readonly string[] = ['playcanvas'];

export const ENGINE_GRAPHICS_SOURCE = String.raw`
  var engineBindings = new Set(), automaticGraphics = true, explicitSizing = 0;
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
      resolution = resolution || (!explicitSizing && binding.resolution && binding.canResize());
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
  var playCanvasLoaded=false, devices=new Set();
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
  function gpuFrameTime(device) {
    var ms=device?.gpuProfiler?.frameTime;
    return Number.isFinite(ms) && ms>=0 ? ms : null;
  }
  function engineBinding(engine) {
    var stopped = false, previous = 0, lastReport = 0, sum = 0, count = 0;
    var samples = new Float32Array(120);
    var teardown = [];
    var binding = {
      fps:false, resolution:false, hasFrameSamples:true, renderer:null, apply:function(){},
      usesLoop:function(){return true;}, canResize:function(){return true;},
      sampleAllowed:function(){return true;},
      rate:function(){return automaticGraphics ? graphicsRate() : 0;},
      scale:function(){return automaticGraphics && !explicitSizing ? graphicsScale : 1;},
      cleanup:function(fn){teardown.push(fn);},
      dispose:function(){
        if (stopped) return;
        stopped = true;
        engineBindings.delete(binding);
        while (teardown.length) {try {teardown.pop()();} catch (_e) {}}
      },
      frame:function(){
        if (stopped || !automaticGraphics || graphicsClocks.size || document.hidden) {previous=0;return;}
        var now = performance.now(), dt = now-previous;
        if (dt < 2) return; // multiple passes in one frame
        var first = !previous;
        previous = now;
        if (first || dt > 250) {count=sum=0;lastReport=now;return;}
        if (binding.resolution && !explicitSizing && dynamicResolution() && binding.sampleAllowed()) {
          sampleResolution(null,dt,now);
        }
        sum += dt;
        samples[count++ % samples.length] = dt;
        if (now-lastReport < 1000) return;
        if (count >= 4) {
          var sorted = samples.slice(0,Math.min(count,samples.length)).sort();
          emitSdkDiagnostic({stage:'render',severity:'info',code:'unknown_error',
            ...(binding.renderer ? {rendererKind:binding.renderer,rendererSupport:'supported'} : {}),
            metrics:{...frameResources(),gpuElapsedMs:gpuFrameTime(engine.graphicsDevice),
            fps:1000*count/sum,frameIntervalP50Ms:sorted[Math.floor((sorted.length-1)*0.5)],
            frameIntervalP95Ms:sorted[Math.floor((sorted.length-1)*0.95)]
          }});
        }
        count=sum=0;
        lastReport=now;
      }
    };
    engine.once('destroy',binding.dispose);
    binding.cleanup(function(){engine.off('destroy',binding.dispose);});
    engineBindings.add(binding);
    return binding;
  }

  // The engine owns its scheduler. Preserve fractional frame deadlines.
  function frameGate(binding) {
    var nextDue = 0, previousRate = 0;
    return function(timestamp) {
      var fps = binding.rate();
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
    var binding=engineBinding(app), due=frameGate(binding);
    var render=app.render, setResolution=app.setCanvasResolution, autoSize=false, resizable=false;
    binding.renderer=device.deviceType;
    binding.fps=true;
    binding.usesLoop=function(){return !!app.autoRender && !app.xr?.active;};
    binding.resolution=typeof setResolution==='function' && device.maxPixelRatio>0;
    binding.canResize=function(){
      resizable=autoSize && independentlySized(canvas);
      return resizable && binding.usesLoop();
    };
    binding.sampleAllowed=function(){return resizable && binding.usesLoop();};
    var ratio=binding.resolution && managedNumber(function(){return device.maxPixelRatio;},
      function(value){device.maxPixelRatio=value;},function(base,scale){
        return scale===1 ? base : scaledRatio(Math.min(base,window.devicePixelRatio || 1),scale);
      });
    binding.apply=function(){due=frameGate(binding);binding.canResize();};
    // Fixed-size buffers and XR are owned by the game. Only adapt canvases
    // explicitly put in automatic resolution mode after construction.
    if (ratio) app.setCanvasResolution=function(mode,width,height){
      autoSize=mode===library.RESOLUTION_AUTO && width==null && height==null;
      if (!autoSize) ratio(1);
      var result=setResolution.apply(this,arguments);
      binding.canResize();
      return result;
    };
    // Pace automatic draws only. Never skip simulation updates, explicit
    // single-frame requests, XR presentation or a game's manual render loop.
    app.render=function(){
      if (binding.usesLoop()) {
        if (automaticGraphics && !app.renderNextFrame && (document.hidden || !due(performance.now()))) return;
        binding.frame();
        if (ratio && binding.resolution && resizable) {
          try {ratio(binding.scale());} catch (_e) {binding.resolution=false;}
        }
      }
      return render.apply(this,arguments);
    };
    binding.cleanup(function(){app.render=render;if (ratio) app.setCanvasResolution=setResolution;});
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
        if (automaticGraphics) {
          try {attachPlayCanvas(instance,library);} catch (_e) { /* Optional APIs must not prevent launch. */ }
        }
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
  });
`;
