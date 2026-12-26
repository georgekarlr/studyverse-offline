// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.
export const GRAPHICS_PACKAGES: readonly string[] = ['three', 'three/webgpu', '@babylonjs/core', 'pixi.js', 'playcanvas'];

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
  function capRate(base, target) {
    return target ? (base > 0 ? Math.min(base,target) : target) : base;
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
  function engineBinding(engine, disposeMethod) {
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
            metrics:{...frameResources(),
            fps:1000*count/sum,frameIntervalP50Ms:sorted[Math.floor((sorted.length-1)*0.5)],
            frameIntervalP95Ms:sorted[Math.floor((sorted.length-1)*0.95)]
          }});
        }
        count=sum=0;
        lastReport=now;
      }
    };
    var dispose = engine[disposeMethod];
    if (typeof dispose === 'function') engine[disposeMethod] = function(){
      binding.dispose();
      return dispose.apply(this,arguments);
    };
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

  function attachThree(renderer) {
    if (!renderer.domElement || !renderer.getPixelRatio || !renderer.setPixelRatio || !renderer.render) return;
    var binding = engineBinding(renderer,'dispose');
    binding.renderer = renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl2';
    var ratio = managedNumber(function(){return renderer.getPixelRatio();},
      function(value){renderer.setPixelRatio(value);}, scaledRatio);
    var render = renderer.render, animate = renderer.setAnimationLoop, due = frameGate(binding);
    binding.resolution = true;
    var resizable = false;
    function displayPass() {
      return !renderer.xr?.isPresenting && renderer.autoClear !== false && !renderer.getScissorTest?.();
    }
    binding.canResize = function(){
      resizable = independentlySized(renderer.domElement);
      return resizable && displayPass();
    };
    binding.apply = function(){due=frameGate(binding);binding.canResize();};
    binding.sampleAllowed = function(){return resizable;};
    var firstDraw = true;
    // Changing the buffer clears it. Defer until the next on-screen draw and
    // leave XR, offscreen passes, split views and custom compositors alone.
    renderer.render = function(){
      if (displayPass() && !renderer.getRenderTarget?.()) {
        if (firstDraw) {firstDraw=false;binding.canResize();}
        // WebGPURenderer can switch to WebGL during asynchronous init.
        if (renderer.backend) binding.renderer=renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
        binding.frame();
        if (binding.resolution && resizable) {
          try { ratio(binding.scale()); } catch (_e) { binding.resolution=false; }
        }
      }
      return render.apply(this,arguments);
    };
    if (typeof animate !== 'function') return;
    renderer.setAnimationLoop = function(callback) {
      binding.fps = typeof callback === 'function';
      due = frameGate(binding);
      if (!binding.fps) return animate.call(this,callback);
      return animate.call(this,function(timestamp){
        if (!renderer.xr?.isPresenting && !due(timestamp)) return;
        return callback.apply(this,arguments);
      });
    };
  }

  function attachBabylon(engine) {
    var canvas = engine.getRenderingCanvas?.();
    if (!canvas || !engine.onBeginFrameObservable?.add) return;
    var binding = engineBinding(engine,'dispose');
    binding.renderer = engine.isWebGPU ? 'webgpu' : engine.webGLVersion===2 ? 'webgl2' : 'webgl';
    binding.fps = 'maxFPS' in engine;
    binding.usesLoop = function(){return !!engine.activeRenderLoops?.length;};
    var rate = binding.fps && managedNumber(function(){return engine.maxFPS;},
      function(value){engine.maxFPS=value;},capRate);
    binding.resolution = !!(engine.getHardwareScalingLevel && engine.setHardwareScalingLevel);
    var resizable = false;
    binding.canResize = function(){
      resizable = binding.usesLoop() && independentlySized(canvas);
      return resizable;
    };
    binding.sampleAllowed = function(){return resizable && binding.usesLoop() && canSampleRate(engine.maxFPS);};
    var level = binding.resolution && managedNumber(function(){return engine.getHardwareScalingLevel();},
      function(value){engine.setHardwareScalingLevel(value);},
      function(base,scale){return base/scale;});
    binding.apply = function(){
      if (rate) rate(binding.usesLoop() ? binding.rate() : 0);
      if (level && canvas.clientWidth && canvas.clientHeight) level(binding.canResize() ? binding.scale() : 1);
    };
    var wasRunning = false;
    var observer = engine.onBeginFrameObservable.add(function(){
      var running = binding.usesLoop();
      if (running !== wasRunning) {
        wasRunning = running;
        try {binding.apply();} catch (_e) {binding.dispose();return;}
      }
      binding.frame();
    });
    binding.cleanup(function(){engine.onBeginFrameObservable.remove(observer);});
    binding.apply();
  }

  function attachPixi(app) {
    var init = app.init;
    if (typeof init !== 'function') return;
    app.init = async function(options) {
      var selected=graphicsOptions(options);
      var result = await (selected===options ? init.apply(this,arguments) : init.call(this,selected));
      var renderer = app.renderer, ticker = app.ticker;
      if (!renderer) return result;
      var binding;
      try {
        binding = engineBinding(app,'destroy');
        if (renderer.gl) binding.renderer = renderer.gl.drawArraysInstanced ? 'webgl2' : 'webgl';
        else if (renderer.gpu?.device) binding.renderer = 'webgpu';
        binding.fps = !!(ticker && !options?.sharedTicker && 'maxFPS' in ticker && typeof ticker.add==='function');
        binding.hasFrameSamples = binding.fps;
        binding.usesLoop = function(){return binding.fps && app.ticker===ticker && ticker.started!==false;};
        binding.resolution = !!(options?.autoDensity && renderer.resolution > 0);
        binding.sampleAllowed = function(){return binding.usesLoop() && canSampleRate(ticker.maxFPS);};
        var rate = binding.fps && managedNumber(function(){return ticker.maxFPS;},
          function(value){ticker.maxFPS=value;},capRate);
        var ratio = binding.resolution && managedNumber(function(){return renderer.resolution;},
          function(value){renderer.resolution=value;},scaledRatio);
        binding.apply = function(){
          if (rate && app.ticker===ticker) rate(binding.rate());
          if (ratio) ratio(binding.scale());
        };
        if (binding.fps) {
          var sample = function(){if (binding.usesLoop()) binding.frame();};
          ticker.add(sample);
          binding.cleanup(function(){ticker.remove(sample);});
        }
        binding.apply();
      } catch (_e) { if (binding) binding.dispose(); }
      return result;
    };
  }

  function attachPlayCanvas(app,library) {
    var device=app.graphicsDevice, canvas=device?.canvas;
    if (!canvas || typeof app.render!=='function' || !['webgpu','webgl2'].includes(device.deviceType)) return;
    var binding=engineBinding(app,'destroy'), due=frameGate(binding);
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

  // Only optimize local, explicitly sRGB colour maps. Leave untagged
  // textures, nearest filtering and atlas transformations unchanged.
  function bindTextureLoader(library) {
    return new Proxy(library.TextureLoader,{construct:function(Target,args,Derived){
      var loader=Reflect.construct(Target,args,Derived), load=loader.load;
      loader.load=function(url,onLoad,onProgress,onError) {
        return load.call(this,url,function(texture){
          try {
            if (automaticGraphics && library.SRGBColorSpace && texture.colorSpace===library.SRGBColorSpace &&
                texture.magFilter===library.LinearFilter && texture.minFilter===library.LinearMipmapLinearFilter &&
                texture.userData?.preserveResolution!==true &&
                texture.repeat?.x===1 && texture.repeat?.y===1 &&
                texture.offset?.x===0 && texture.offset?.y===0 && !texture.rotation) {
              var fitted=window.StudyVerseAssets?.fitColorMap?.(url,texture.image);
              if (fitted && fitted!==texture.image) {
                texture.image=fitted;
                texture.needsUpdate=true;
              }
            }
          } catch (_e) { /* The decoded original remains a valid fallback. */ }
          if (typeof onLoad==='function') onLoad(texture);
        },onProgress,onError);
      };
      return loader;
    }});
  }

  // Copy descriptors rather than mutating frozen exports or enumerating
  // getters from unrelated engine features. Preserve class/subclass identity.
  function bindGraphicsEngine(id,library) {
    if (typeof Proxy!=='function' || !${JSON.stringify(GRAPHICS_PACKAGES)}.includes(id)) return library;
    var descriptors = Object.getOwnPropertyDescriptors(library);
    function manage(key,optionIndex,attach) {
      if (typeof library[key]!=='function') return;
      var wrapped=new Proxy(library[key],{construct:function(Target,args,Derived){
        if (optionIndex!==null) {
          var selected=graphicsOptions(args[optionIndex]);
          if (selected!==args[optionIndex]) args[optionIndex]=selected;
        } else if (id==='playcanvas' && !args[1]?.graphicsDevice) {
          var original=args[1]?.graphicsDeviceOptions, options=graphicsOptions(original);
          if (options!==original) args[1]=Object.assign({},args[1],{graphicsDeviceOptions:options});
        }
        var instance=Reflect.construct(Target,args,Derived);
        if (automaticGraphics) {
          try {attach(instance,library);} catch (_e) { /* Optional APIs must not prevent launch. */ }
        }
        return instance;
      }});
      descriptors[key]={enumerable:true,value:wrapped};
    }
    if (id==='three' || id==='three/webgpu') {
      manage('WebGLRenderer',0,attachThree);
      manage('WebGPURenderer',0,attachThree);
      if (typeof library.TextureLoader==='function') descriptors.TextureLoader={enumerable:true,value:bindTextureLoader(library)};
    } else if (id==='@babylonjs/core') {
      manage('Engine',2,attachBabylon);
      manage('WebGPUEngine',1,function(engine){
        var init=engine.initAsync, attached=false;
        if (typeof init!=='function') return;
        engine.initAsync=async function(){
          var ready=await init.apply(this,arguments);
          if (!attached) {
            attached=true;
            try {attachBabylon(engine);} catch (_e) {}
          }
          return ready;
        };
      });
    } else if (id==='pixi.js') {
      manage('Application',null,attachPixi);
    } else {
      manage('Application',null,attachPlayCanvas);
      if (typeof library.createGraphicsDevice==='function') {
        descriptors.createGraphicsDevice={enumerable:true,value:function(canvas,options){
          var selected=Object.assign({},graphicsOptions(options));
          if (Array.isArray(selected.deviceTypes)) selected.deviceTypes=selected.deviceTypes.slice();
          return library.createGraphicsDevice(canvas,selected);
        }};
      }
    }
    return Object.freeze(Object.create(Object.getPrototypeOf(library),descriptors));
  }
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    engineBindings.forEach(function(binding){binding.dispose();});
  });
`;
