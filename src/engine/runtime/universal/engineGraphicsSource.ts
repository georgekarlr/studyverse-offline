// Engine bundles are evaluated inside the guest only. Each guest has its own
// SDK instance. Never replace browser scheduling, canvas or WebGL prototypes.
export const GRAPHICS_PACKAGES: readonly string[] = ['three', '@babylonjs/core', 'pixi.js'];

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

  function attachThree(renderer) {
    if (!renderer.domElement || !renderer.getPixelRatio || !renderer.setPixelRatio || !renderer.render) return;
    var binding = engineBinding(renderer,'dispose');
    binding.renderer = 'webgl2';
    var ratio = managedNumber(function(){return renderer.getPixelRatio();},
      function(value){renderer.setPixelRatio(value);}, scaledRatio);
    var render = renderer.render, animate = renderer.setAnimationLoop, nextDue = 0;
    binding.resolution = true;
    var resizable = false;
    function displayPass() {
      return !renderer.xr?.isPresenting && renderer.autoClear !== false && !renderer.getScissorTest?.();
    }
    binding.canResize = function(){
      resizable = independentlySized(renderer.domElement);
      return resizable && displayPass();
    };
    binding.apply = function(){nextDue=0;binding.canResize();};
    binding.sampleAllowed = function(){return resizable;};
    var firstDraw = true;
    // Changing the buffer clears it. Defer until the next on-screen draw and
    // leave XR, offscreen passes, split views and custom compositors alone.
    renderer.render = function(){
      if (displayPass() && !renderer.getRenderTarget?.()) {
        if (firstDraw) {firstDraw=false;binding.canResize();}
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
      nextDue = 0;
      if (!binding.fps) return animate.call(this,callback);
      return animate.call(this,function(timestamp){
        var fps = binding.rate();
        if (fps && Number.isFinite(timestamp) && !renderer.xr?.isPresenting) {
          var step = 1000/fps;
          if (nextDue && timestamp+0.65 < nextDue) return;
          if (!nextDue || timestamp-nextDue > step) nextDue=timestamp;
          nextDue+=step;
        }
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
    binding.sampleAllowed = function(){return resizable && canSampleRate(engine.maxFPS);};
    var level = binding.resolution && managedNumber(function(){return engine.getHardwareScalingLevel();},
      function(value){engine.setHardwareScalingLevel(value);},
      function(base,scale){return base/scale;});
    binding.apply = function(){
      if (rate) rate(binding.usesLoop() ? binding.rate() : 0);
      if (level && canvas.clientWidth && canvas.clientHeight) level(binding.canResize() ? binding.scale() : 1);
    };
    var wasRunning = false;
    var observer = engine.onBeginFrameObservable.add(function(){
      if (!wasRunning && binding.usesLoop()) {
        wasRunning = true;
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
        binding.resolution = !!(options?.autoDensity && renderer.resolution > 0);
        binding.sampleAllowed = function(){return canSampleRate(ticker.maxFPS);};
        var rate = binding.fps && managedNumber(function(){return ticker.maxFPS;},
          function(value){ticker.maxFPS=value;},capRate);
        var ratio = binding.resolution && managedNumber(function(){return renderer.resolution;},
          function(value){renderer.resolution=value;},scaledRatio);
        binding.apply = function(){
          if (rate) rate(binding.rate());
          if (ratio) ratio(binding.scale());
        };
        if (binding.fps) {
          ticker.add(binding.frame);
          binding.cleanup(function(){ticker.remove(binding.frame);});
        }
        binding.apply();
      } catch (_e) { if (binding) binding.dispose(); }
      return result;
    };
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
    var key = id==='three' ? 'WebGLRenderer' : id==='@babylonjs/core' ? 'Engine' :
      id==='pixi.js' ? 'Application' : null;
    if (!key || typeof library[key]!=='function' || typeof Proxy!=='function') return library;
    var descriptors = Object.getOwnPropertyDescriptors(library);
    var wrapped = new Proxy(library[key],{construct:function(Target,args,Derived){
      if (id==='three' || id==='@babylonjs/core') {
        var index=id==='three' ? 0 : 2;
        var selected=graphicsOptions(args[index]);
        if (selected!==args[index]) args[index]=selected;
      }
      var instance = Reflect.construct(Target,args,Derived);
      if (automaticGraphics) {
        try {
          if (id==='three') attachThree(instance);
          else if (id==='@babylonjs/core') attachBabylon(instance);
          else attachPixi(instance);
        } catch (_e) { /* A missing optional API must not prevent launch. */ }
      }
      return instance;
    }});
    descriptors[key]={enumerable:true,value:wrapped};
    if (id==='@babylonjs/core' && typeof library.WebGPUEngine==='function') {
      descriptors.WebGPUEngine={enumerable:true,value:new Proxy(library.WebGPUEngine,{construct:function(Target,args,Derived){
        var options=graphicsOptions(args[1]);
        if (options!==args[1]) args[1]=options;
        var engine=Reflect.construct(Target,args,Derived);
        if (automaticGraphics && typeof engine.initAsync==='function') {
          var init=engine.initAsync, attached=false;
          engine.initAsync=async function(){
            var ready=await init.apply(this,arguments);
            if (!attached) {
              attached=true;
              try {attachBabylon(engine);} catch (_e) {}
            }
            return ready;
          };
        }
        return engine;
      }})};
    }
    if (id==='three' && typeof library.TextureLoader==='function') {
      descriptors.TextureLoader={enumerable:true,value:bindTextureLoader(library)};
    }
    return Object.freeze(Object.create(Object.getPrototypeOf(library),descriptors));
  }
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    engineBindings.forEach(function(binding){binding.dispose();});
  });
`;
