import { NATIVE_PERFORMANCE_SOURCE } from './nativePerformanceSource';
import { ANIMATION_SCHEDULER_SOURCE } from './animationSchedulerSource';
import { BROWSER_AUDIO_SOURCE, BROWSER_CLOCK_SOURCE } from './browserCompatibilitySource';
import { FRAME_TOOLS_SOURCE, FRAME_SECTIONS_SOURCE } from './frameToolsSource';
import { WORLD_STREAMING_SOURCE } from './worldStreamingSource';
import { GAME_MODE_SOURCE, PREWARM_SOURCE } from './gameModeSource';
import { MEMORY_PRESSURE_SOURCE } from './memoryPressureSource';
import { APPLICATION_SOURCE, PROFILE_SOURCE } from './applicationSource';
import { MANAGED_EFFECTS_SOURCE } from './advancedGraphicsSource';
import { GAMEPLAY_MOTION_SOURCE } from './gameplayMotionSource';
import { ENGINE_GRAPHICS_SOURCE } from './engineGraphicsSource';
import { PERFORMANCE_SDK_SOURCE, WASM_SIMD_SOURCE } from './performanceSdkSource';
import {
  UNIVERSAL_SDK_BUILTIN_ID,
  UNIVERSAL_SDK_EXPORTS,
  UNIVERSAL_SDK_VERSION,
  type UniversalSdkExportName,
} from './universalSdkContract';

/**
 * Generates the lazy CommonJS module factory source string for `'studyverse/sdk'`.
 *
 * When embedded inside a guest sandbox document, zero runtime resources are
 * allocated unless game code calls `load('__builtin:studyverse/sdk')` /
 * `import ... from 'studyverse/sdk'`.
 */
export function buildGuestSdkFactoryCode(bridgeOnly = false, imports?: readonly string[]): string {
  const core = `function(module){
  'use strict';
  var SDK_VERSION = ${JSON.stringify(UNIVERSAL_SDK_VERSION)};
  var registerGlobalCleanup = typeof window !== 'undefined' && typeof window.__STUDYVERSE_REGISTER_CLEANUP__ === 'function'
    ? window.__STUDYVERSE_REGISTER_CLEANUP__
    : null;

  ${GAME_MODE_SOURCE}
  ${PERFORMANCE_SDK_SOURCE}
  ${NATIVE_PERFORMANCE_SOURCE}
  ${ENGINE_GRAPHICS_SOURCE}
  ${APPLICATION_SOURCE}
  ${FRAME_TOOLS_SOURCE}
  ${MEMORY_PRESSURE_SOURCE}

  var animationSamples=0, animationDeferrals=0;
  // Share bounded, once-per-report telemetry between the SDK loop and the
  // engine adapters. A resource estimate covers only explicitly tracked bytes.
  var resourceReports = new Set(), hadResourceReport = false;
  function frameResources(app) {
    var metrics = memoryMetrics();
    metrics.animationSamples=animationSamples;
    metrics.animationDeferrals=animationDeferrals;
    try {
      var assets = window.StudyVerseAssets?.getStats?.();
      if (assets) {
        metrics.physicsWorkers=assets.physicsWorkers;
        metrics.physicsBatches=assets.physicsBatches;
        metrics.streamedBytes=assets.streamedBytes;
        metrics.rangeReads=assets.rangeReads;
        metrics.cachedResourceCount = assets.cachedResourceCount;
        metrics.encodedCachedBytes = assets.encodedCachedBytes;
        metrics.trimmedCacheBytes = assets.trimmedCacheBytes;
        metrics.optimizedTextures = assets.optimizedTextures;
        metrics.avoidedTextureBytes = assets.avoidedTextureBytes;
        metrics.pinnedBytes = assets.pinnedBytes;
        metrics.activeRequests = assets.pendingRequests;
        metrics.queuedRequests = assets.queuedRequests;
      }
    } catch (_e) {}
    if (resourceReports.size || hadResourceReport) {
      var reported = null;
      resourceReports.forEach(function(read) {
        var value=read();
        if (value!==null) reported=Math.max(reported || 0,value);
      });
      metrics.decodedEstimatedBytes = trackedDecoded;
      metrics.gpuEstimatedBytes = trackedGpu;
      metrics.reportedGpuBytes = reported;
      hadResourceReport = true;
    }
    // Engine totals cover tracked buffers and textures. Never add them to
    // per-game estimates, which may refer to the same GPU allocations.
    if (!app) app=soleApp();
    if (app) {
      Object.assign(metrics,engineStats(app));
      const device=app.graphicsDevice;
      if (device) {
        const width=device.width, height=device.height;
        if (width>0 && height>0) {
          metrics.canvasWidth=width;
          metrics.canvasHeight=height;
        }
      }
    }
    const bytes=app?.stats?.vramTotalBytes;
    if (Number.isSafeInteger(bytes) && bytes>0) metrics.reportedGpuBytes=bytes;
    return metrics;
  }
  function emitSdkDiagnostic(payload) {
    if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__ === 'function') {
      try {
        return Boolean(window.__STUDYVERSE_REPORT_DIAGNOSTIC__(payload));
      } catch (_e) { return false; }
    }
    return false;
  }

  // The selected PlayCanvas device is the only source of renderer limits.
  // Before initialization, keep conservative budgets and unknown support.
  function detectCapabilities(target) {
    var device=playCanvasDevice(target);
    var webgpu=device?.deviceType==='webgpu', webgl2=device?.deviceType==='webgl2';
    var maxTextureSize=device?.maxTextureSize || null;
    var webgpuApi = webgpu || typeof navigator !== 'undefined' && Boolean(navigator.gpu) && typeof navigator.gpu.requestAdapter === 'function';
    var audio = typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
    var wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
    var offscreenCanvas = typeof OffscreenCanvas === 'function';
    var rawDpr = typeof window !== 'undefined' ? (Number(window.devicePixelRatio) || 1) : 1;
    var deviceMemoryGiB = typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number' && Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory > 0
      ? navigator.deviceMemory
      : null;
    var hardwareConcurrency = typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number' && Number.isFinite(navigator.hardwareConcurrency) && navigator.hardwareConcurrency > 0
      ? Math.floor(navigator.hardwareConcurrency)
      : null;
    var workingSetBudgetBytes = 96 * 1024 * 1024;
    if (deviceMemoryGiB !== null) {
      if (deviceMemoryGiB <= 2) workingSetBudgetBytes = 64 * 1024 * 1024;
      else if (deviceMemoryGiB >= 8) workingSetBudgetBytes = 256 * 1024 * 1024;
      else if (deviceMemoryGiB >= 4) workingSetBudgetBytes = 160 * 1024 * 1024;
    }
    var policy = typeof window !== 'undefined' && window.__STUDYVERSE_POLICY__ && typeof window.__STUDYVERSE_POLICY__ === 'object'
      ? window.__STUDYVERSE_POLICY__
      : null;
    if (policy && typeof policy.workingSetBudgetBytes === 'number' && Number.isFinite(policy.workingSetBudgetBytes) && policy.workingSetBudgetBytes > 0) {
      workingSetBudgetBytes = Math.min(workingSetBudgetBytes, Math.floor(policy.workingSetBudgetBytes));
    }
    var dprCap = deviceMemoryGiB !== null && deviceMemoryGiB <= 2 ? 1.5 : 2;
    var boundedDpr = Math.max(1, Math.min(dprCap, rawDpr));
    var recommendedMaxTextureSize = Math.min(
      deviceMemoryGiB !== null && deviceMemoryGiB <= 2 ? 2048 : deviceMemoryGiB >= 8 && (webgl2 || webgpu) ? 8192 : 4096,
      maxTextureSize !== null ? maxTextureSize : 2048
    );
    emitSdkDiagnostic({
      code: 'unknown_error',
      stage: 'init',
      severity: 'info',
      rendererKind: device?.deviceType || 'unknown',
      rendererSupport: device ? 'supported' : 'unknown',
    });
    return Object.freeze({
      webgl2: webgl2,
      webgl: webgl2,
      webgpu: webgpu,
      webgpuApi: webgpuApi,
      checkWebGpuAdapter: function(){ return Promise.resolve(webgpu); },
      audio: audio,
      wasm: wasm,
      offscreenCanvas: offscreenCanvas,
      devicePixelRatio: rawDpr,
      recommendedDpr: boundedDpr,
      recommendedMaxDpr: boundedDpr,
      maxTextureSize: maxTextureSize,
      maxRenderbufferSize: device?.maxRenderBufferSize || null,
      extensions: Object.freeze({
        instancing: webgl2 || webgpu,
        floatTextures: !!device?.textureFloatRenderable,
        compressedS3tc: !!device?.extCompressedTextureS3TC
      }),
      recommendedMaxTextureSize: recommendedMaxTextureSize,
      deviceMemoryGiB: deviceMemoryGiB,
      hardwareConcurrency: hardwareConcurrency,
      workingSetBudgetBytes: workingSetBudgetBytes
    });
  }

  function disposeSingleResource(res, customDisposer) {
    if (typeof customDisposer === 'function') {
      try { customDisposer(res); return; } catch (_e) {}
    }
    if (!res) return;
    if (typeof res === 'string' && res.indexOf('blob:') === 0 && typeof URL !== 'undefined' && URL && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(res); } catch (_e) {}
      return;
    }
    if (typeof res === 'object' || typeof res === 'function') {
      if (typeof res.unload === 'function' && typeof res.registry?.remove === 'function') {
        try { res.unload(); res.registry?.remove(res); } catch (_e) {}
        return;
      }
      if (typeof res.dispose === 'function') { try { res.dispose(); } catch (_e) {} return; }
      if (typeof res.destroy === 'function') { try { res.destroy(); } catch (_e) {} return; }
      if (typeof res.terminate === 'function') { try { res.terminate(); } catch (_e) {} return; }
      if (typeof res.disconnect === 'function') { try { res.disconnect(); } catch (_e) {} }
      if (typeof res.close === 'function') { try { res.close(); } catch (_e) {} }
    }
  }

`;
  // A direct PlayCanvas import needs only the host bridge. Keep optional
  // game services out of the sandbox until the project imports the SDK.
  if (bridgeOnly) return core + 'module.exports=Object.freeze({bindGraphicsEngine});}';
  // Select only trusted contract names. Unknown or computed namespace access
  // keeps the complete public interface. Dependencies stay private.
  const names = imports === undefined ? UNIVERSAL_SDK_EXPORTS :
    UNIVERSAL_SDK_EXPORTS.filter(name => name === 'bindGraphicsEngine' || imports.includes(name));
  const needed = new Set<UniversalSdkExportName>(names);
  for (const name of needed) {
    for (const dependency of dependencies[name] ?? []) needed.add(dependency);
  }
  const source = Array.from(needed, name => services[name]).join('');
  const fields = names.map(name => name === 'reportGraphicsDiagnostic' ? 'reportGraphicsDiagnostic:emitSdkDiagnostic' : name);
  return `${core}${source}
  module.exports = Object.freeze({__esModule:true,${fields.join(',')}});
}`;
}

export function createGuestSdkModuleFactoryProperty(bridgeOnly = false, imports?: readonly string[]): string {
  return `${JSON.stringify(UNIVERSAL_SDK_BUILTIN_ID)}: ${buildGuestSdkFactoryCode(bridgeOnly, imports)}`;
}

const dependencies: Partial<Record<UniversalSdkExportName, readonly UniversalSdkExportName[]>> = {
  createLoop: ['createFixedStep', 'prewarmShaders'],
  createAnimationScheduler: ['registerGameplayMotion'],
  createWorldStreamer: ['createResourceTracker'],
};

// Empty entries are already provided by the host bridge. Keeping the map
// exhaustive makes a missing service a build error when the contract grows.
const services: Record<UniversalSdkExportName, string> = {
  SDK_VERSION: '',
  bindGraphicsEngine: '',
  detectCapabilities: '',
  getPerformanceProfile: '',
  setAutomaticGraphics: '',
  reportGraphicsDiagnostic: '',
  createPlayCanvasApp: PROFILE_SOURCE,
  registerGraphicsEffects: MANAGED_EFFECTS_SOURCE,
  registerGameplayMotion: GAMEPLAY_MOTION_SOURCE,
  prewarmShaders: PREWARM_SOURCE,
  supportsWasmSimd: WASM_SIMD_SOURCE,
  createAnimationScheduler: ANIMATION_SCHEDULER_SOURCE,
  createWorldStreamer: WORLD_STREAMING_SOURCE,
  createLifecycle: `
  function createLifecycle() {
    var tasks = [];
    var disposed = false;
    function add(fn) {
      if (typeof fn !== 'function') return function() {};
      if (disposed) {
        try { fn(); } catch (_e) {}
        return function() {};
      }
      tasks.push(fn);
      var removed = false;
      return function remove() {
        if (removed) return;
        removed = true;
        var idx = tasks.indexOf(fn);
        if (idx >= 0) tasks.splice(idx, 1);
      };
    }
    function onEvent(target, type, handler, options) {
      if (!target || typeof target.addEventListener !== 'function' || typeof handler !== 'function') {
        return function() {};
      }
      if (disposed) return function() {};
      target.addEventListener(type, handler, options);
      return add(function() {
        if (typeof target.removeEventListener === 'function') {
          target.removeEventListener(type, handler, options);
        }
      });
    }
    function setTimeoutScoped(fn, ms) {
      if (disposed || typeof fn !== 'function') return function() {};
      var id = setTimeout(function() {
        if (!disposed) fn();
      }, Math.max(0, Number(ms) || 0));
      return add(function() { clearTimeout(id); });
    }
    function setIntervalScoped(fn, ms) {
      if (disposed || typeof fn !== 'function') return function() {};
      var id = setInterval(function() {
        if (!disposed) fn();
      }, Math.max(1, Number(ms) || 16));
      return add(function() { clearInterval(id); });
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      var pending = tasks.slice().reverse();
      tasks.length = 0;
      for (var i = 0; i < pending.length; i++) {
        try { pending[i](); } catch (_err) {}
      }
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      add: add,
      onDispose: add,
      onEvent: onEvent,
      setTimeout: setTimeoutScoped,
      setInterval: setIntervalScoped,
      isDisposed: function() { return disposed; },
      dispose: dispose
    });
  }
`,
  createStore: `
  function createStore(initialState) {
    var state = initialState;
    var listeners = new Set();
    var batchDepth = 0;
    var dirty = false;
    function cloneOut(v) {
      if (v && typeof v === 'object' && typeof structuredClone === 'function') {
        try { return structuredClone(v); } catch (_e) {}
      }
      return v;
    }
    function notify() {
      if (batchDepth > 0) {
        dirty = true;
        return;
      }
      dirty = false;
      var snapshot = cloneOut(state);
      var current = Array.from(listeners);
      for (var i = 0; i < current.length; i++) {
        current[i](snapshot);
      }
    }
    function setState(updater) {
      var next = typeof updater === 'function'
        ? updater(cloneOut(state))
        : (state && typeof state === 'object' && !Array.isArray(state) && updater && typeof updater === 'object' && !Array.isArray(updater))
        ? Object.assign({}, state, updater)
        : updater;
      if (Object.is(next, state)) return state;
      state = next;
      notify();
      return cloneOut(state);
    }
    function batch(fn) {
      batchDepth++;
      try {
        return fn();
      } finally {
        batchDepth--;
        if (batchDepth === 0 && dirty) notify();
      }
    }
    function subscribe(listener, opts) {
      if (typeof listener !== 'function') throw new Error('createStore listener must be a function.');
      listeners.add(listener);
      if (!opts || opts.immediate !== false) {
        listener(cloneOut(state));
      }
      return function unsubscribe() { listeners.delete(listener); };
    }
    function select(selector, listener, equals) {
      if (typeof selector !== 'function' || typeof listener !== 'function') {
        throw new Error('select requires selector and listener functions.');
      }
      var eq = typeof equals === 'function' ? equals : Object.is;
      var prevSlice = selector(cloneOut(state));
      listener(prevSlice);
      return subscribe(function(snap) {
        var nextSlice = selector(snap);
        if (!eq(prevSlice, nextSlice)) {
          prevSlice = nextSlice;
          listener(nextSlice);
        }
      }, { immediate: false });
    }
    return Object.freeze({
      getState: function() { return cloneOut(state); },
      setState: setState,
      batch: batch,
      subscribe: subscribe,
      select: select
    });
  }
`,
  el: `
  function appendChildSafe(parent, child) {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (Array.isArray(child)) {
      for (var i = 0; i < child.length; i++) appendChildSafe(parent, child[i]);
      return;
    }
    if (typeof Node !== 'undefined' && child instanceof Node) {
      parent.appendChild(child);
      return;
    }
    parent.appendChild(document.createTextNode(String(child)));
  }

  function el(tag, props) {
    var node = document.createElement(String(tag));
    var startArg = 1;
    if (props && typeof props === 'object' && !Array.isArray(props) && !(typeof Node !== 'undefined' && props instanceof Node)) {
      startArg = 2;
      var keys = Object.keys(props);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var val = props[k];
        if (val === undefined || val === null) continue;
        if (k === 'className' || k === 'class') {
          node.className = String(val);
        } else if (k === 'textContent') {
          node.textContent = String(val);
        } else if (k === 'style' && typeof val === 'object') {
          Object.assign(node.style, val);
        } else if (k === 'dataset' && typeof val === 'object') {
          var dKeys = Object.keys(val);
          for (var j = 0; j < dKeys.length; j++) {
            node.dataset[dKeys[j]] = String(val[dKeys[j]]);
          }
        } else if (k === 'ref' && typeof val === 'function') {
          val(node);
        } else if (k.indexOf('on') === 0 && typeof val === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), val);
        } else if (k === 'attrs' && typeof val === 'object') {
          var aKeys = Object.keys(val);
          for (var a = 0; a < aKeys.length; a++) {
            var aVal = val[aKeys[a]];
            if (aVal !== false && aVal !== null && aVal !== undefined) {
              node.setAttribute(aKeys[a], aVal === true ? '' : String(aVal));
            }
          }
        } else if (k in node && k !== 'list' && k !== 'type') {
          try { node[k] = val; } catch (_e) { node.setAttribute(k, String(val)); }
        } else {
          if (val !== false) node.setAttribute(k, val === true ? '' : String(val));
        }
      }
    }
    for (var c = startArg; c < arguments.length; c++) {
      appendChildSafe(node, arguments[c]);
    }
    return node;
  }
`,
  mountCustomElement: `
  function mountCustomElement(tagName, ElementClass, container, props) {
    if (typeof customElements === 'undefined') {
      throw new Error('Custom elements are unavailable in this runtime.');
    }
    var name = String(tagName || '').trim().toLowerCase();
    if (!name || name.indexOf('-') === -1) {
      throw new Error('Custom element tag name must contain a hyphen.');
    }
    if (!customElements.get(name)) {
      customElements.define(name, ElementClass);
    }
    var instance = document.createElement(name);
    if (props && typeof props === 'object') {
      var pKeys = Object.keys(props);
      for (var i = 0; i < pKeys.length; i++) {
        instance[pKeys[i]] = props[pKeys[i]];
      }
    }
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(instance);
    }
    return instance;
  }
`,
  createLoop: FRAME_SECTIONS_SOURCE + BROWSER_CLOCK_SOURCE + `
  function createLoop(tick, options) {
    if (typeof tick !== 'function') throw new Error('createLoop requires a callback function.');
    var opts = options || {};
    var maxDt = Math.max(0.001, Math.min(0.25, Number(opts.maxDt) || 0.05));
    const input=typeof opts.input==='function' ? opts.input : null;
    const nativeLimit=opts.maxDt==null ? Infinity : maxDt;
    var firstUpdate=true, pendingTime=0, actions=0, preparing=false, generation=0;
    function takeActions(){
      const value=actions;
      actions=0;
      return value;
    }
    var simulation=typeof opts.simulate==='function' ? createFixedStep(function(step){
      if (running && !disposed && !suspended()) opts.simulate(step,takeActions());
    },{fixedDt:opts.fixedDt,maxSubSteps:opts.maxSubSteps,maxFrameDt:Math.min(nativeLimit,.25)}) : null;
    var slowFrameMs = Number(opts.slowFrameMs) ? Math.max(18,Math.min(250,Number(opts.slowFrameMs))) : 0;
    var slowFrameBurstLimit = Math.max(1, Math.min(30, Math.floor(Number(opts.slowFrameBurstLimit) || 5)));
    var quality = opts.qualityHelper;
    var pauseOnHidden = opts.pauseOnHidden !== false;
    var emitTelemetry = opts.emitTelemetry !== false;
    var sections = opts.profile===true ? frameSections(nowMs) : null;
    // app.start() owns the clock when a PlayCanvas application is supplied.
    // Subscribe once per active period, including after a visibility change.
    var frameApp = null, binding = null, subscribed = false;
    var browserClock = null;
    var running = false;
    var paused = false;
    var disposed = false;
    var prevTime = 0;
    var elapsed = 0;
    var droppedFrames = 0;
    var longFrameCount = 0;
    var intervals = null;
    var cpuSubmissionMs = null;
    var gpuElapsedMs = null;
    var lastTelemetryEmitMs = 0;
    var consecutiveSlowFrames = 0;
    var fallbackGate = null;
    var adaptive = opts.adaptive !== false;
    if (adaptive) adaptiveLoops++;
    var clock = {
      requestRender:opts.requestRender===true, telemetry:emitTelemetry, active:false,
      contribute:function(metrics){
        if (gpuElapsedMs!==null) metrics.gpuElapsedMs=gpuElapsedMs;
        if (!sections) return;
        const times=sections.stats();
        for (const key of Object.keys(times)) if (times[key]!=null)
          metrics[key]=(metrics[key] || 0)+times[key];
        sections.reset();
      },
      reset:function(){
        resetTime();
        consecutiveSlowFrames=0;
        fallbackGate=null;
        sections?.reset();
        intervals?.reset();
      }
    };
    function resetTime(){
      prevTime=pendingTime=actions=0;
      firstUpdate=true;
      browserClock?.reset();
    }
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function getStats() {
      const samples=binding?.ticked ? binding.frames : intervals;
      const stats=samples?.read();
      return {
        ...engineStats(frameApp || soleApp()),
        ...(sections ? sections.stats() : {}),
        fps: stats?.fps ?? 0,
        avgFrameMs: Math.round((samples?.average ?? 16.67) * 100) / 100,
        lastFrameMs: Math.round((samples?.last ?? 0) * 100) / 100,
        droppedFrames: binding?.ticked ? binding.missed : droppedFrames,
        longFrameCount: binding?.ticked ? binding.longFrames : longFrameCount,
        frameIntervalP50Ms: stats?.frameIntervalP50Ms ?? null,
        frameIntervalP95Ms: stats?.frameIntervalP95Ms ?? null,
        worstFrameIntervalMs: stats?.worstFrameIntervalMs ?? null,
        cpuSubmissionMs: binding?.ticked ? binding.native.prep : cpuSubmissionMs,
        gpuElapsedMs: gpuElapsedMs !== null ? Math.round(gpuElapsedMs * 100) / 100 : gpuFrameTime(frameApp || soleApp()),
        paused: paused || hostPaused,
        running: running && !hostPaused && !paused && !disposed,
        elapsed: elapsed
      };
    }
    function suspended() {
      return paused || (pauseOnHidden && typeof document !== 'undefined' && document.hidden);
    }
    // Capture both edges even when down and up occur before the next
    // PlayCanvas snapshot. No event objects are retained or polled per frame.
    let inputHandles=null;
    function clearActions(){actions=0;}
    function bindInput(){
      const handlers=opts.inputEvents;
      if (!handlers) return;
      inputHandles=[];
      function listen(device,name){
        const map=handlers[name];
        if (!device || typeof map!=='function') return;
        inputHandles.push(device.on(name,event=>{
          if (!running || disposed || hostPaused || suspended() || frameApp.timeScale===0 ||
              frameApp.graphicsDevice?.contextLost || event?.event?.repeat) return;
          const bits=map(event);
          if (running && !disposed && !hostPaused && !suspended()) actions|=bits;
        }));
      }
      listen(frameApp.keyboard,'keydown');
      listen(frameApp.keyboard,'keyup');
      listen(frameApp.mouse,'mousedown');
      listen(frameApp.mouse,'mouseup');
      window.addEventListener('blur',clearActions);
    }
    function schedule() {
      if (!running || disposed || suspended() || (hostPaused && !frameApp)) return;
      if (frameApp) {
        if (!subscribed) {
          bindInput();
          frameApp.on('update', frame);
          subscribed = true;
        }
      } else {
        if (!browserClock) browserClock=browserFrameClock(frame,maxDt);
        browserClock.schedule();
      }
    }
    function cancel() {
      if (subscribed) {
        frameApp.off('update', frame);
        if (inputHandles) {
          for (const handle of inputHandles) handle.off();
          inputHandles=null;
          window.removeEventListener('blur',clearActions);
        }
        clearActions();
        subscribed = false;
      }
      browserClock?.cancel();
      browserClock=null;
    }
    function maybeEmitTelemetry(curMs) {
      if (!emitTelemetry || !intervals?.count) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (curMs - lastTelemetryEmitMs < 1000) return;
      lastTelemetryEmitMs = curMs;
      var s = getStats();
      sections?.reset();
      emitSdkDiagnostic({
        code: 'unknown_error',
        stage: 'render',
        severity: 'info',
        metrics: {
          ...frameResources(frameApp),
          fps: s.fps,
          droppedFrames: s.droppedFrames,
          frameIntervalP50Ms: s.frameIntervalP50Ms,
          frameIntervalP95Ms: s.frameIntervalP95Ms,
          worstFrameIntervalMs: s.worstFrameIntervalMs,
          longFrameCount: s.longFrameCount,
          ...(sections ? {physicsMs:s.physicsMs,animationMs:s.animationMs,effectsMs:s.effectsMs,renderMs:s.renderMs} : {}),
          cpuSubmissionMs: s.cpuSubmissionMs,
          gpuElapsedMs: s.gpuElapsedMs
        }
      });
    }
    // Native update events already supply scaled simulation seconds.
    function frame(value,browserTime) {
      if (!running || disposed || hostPaused || suspended()) return;
      const cur=binding ? binding.time : frameApp ? nowMs() : browserTime;
      const first=firstUpdate;
      const delta=first ? 0 : Math.min(nativeLimit,Math.max(0,value));
      firstUpdate=false;
      // Read transient edges once per update, even on a skipped presentation.
      // Carry optional action bits to exactly one simulation step or draw.
      if (input) {
        const bits=input(delta);
        if (!running || disposed || suspended()) return;
        actions|=bits;
      }
      if (frameApp?.timeScale===0) actions=pendingTime=0;
      else if (frameApp) pendingTime+=delta;
      if (simulation) {
        if (first) simulation.reset();
        if (delta>0) simulation.update(delta);
        if (!running || disposed || suspended()) return;
      }
      if (adaptive) {
        if (binding) {
          if (!binding.due) return;
        } else {
          if (!fallbackGate) fallbackGate=frameGate();
          if (!fallbackGate(cur,graphicsRate())) {schedule();return;}
        }
      }
      var rawMs = prevTime > 0 ? Math.max(0, cur - prevTime) : 0;
      const dt=frameApp ? Math.min(nativeLimit,pendingTime) : Math.min(maxDt,rawMs/1000);
      pendingTime=0;
      prevTime = cur;
      // Native presentations are sampled once per app, even with multiple loops.
      const native=binding?.ticked;
      if (rawMs > 0 && (!native || opts.onSlowFrame || (quality && !managedQuality.has(quality)))) {
        if (!native) {
          if (adaptive) sampleResolution(clock,rawMs,cur);
          if (!intervals) intervals=frameIntervals();
          intervals.add(Math.min(60000,rawMs));
        }
        if (quality && (!binding?.ticked || !managedQuality.has(quality)) && typeof quality.recordFrameTime === 'function') {
          try { quality.recordFrameTime(rawMs); } catch (_e) {}
        }
        if (rawMs > (slowFrameMs || Math.max(34,frameBudget()*1.5))) {
          droppedFrames++;
          longFrameCount++;
          consecutiveSlowFrames++;
          if (consecutiveSlowFrames >= slowFrameBurstLimit && typeof opts.onSlowFrame === 'function') {
            consecutiveSlowFrames = 0;
            try { opts.onSlowFrame(getStats()); } catch (_e) {}
          }
        } else {
          consecutiveSlowFrames = 0;
        }
      }
      if (!running || disposed || suspended()) return;
      elapsed += dt;
      var tickStart = sections || !binding?.ticked ? nowMs() : 0;
      var draw;
      const alpha=simulation?.getAlpha(), drawActions=simulation ? 0 : takeActions();
      if (sections) {
        sections.begin(tickStart);
        try {draw=tick(dt,elapsed,sections.mark,alpha,drawActions);}
        finally {sections.end();}
      } else draw=tick(dt,elapsed,undefined,alpha,drawActions);
      if (opts.requestRender===true && draw!==false && running && !disposed && frameApp && !suspended())
        frameApp.renderNextFrame=true;
      if (!binding?.ticked) {
        var tickDur = Math.max(0, nowMs() - tickStart);
        cpuSubmissionMs = cpuSubmissionMs === null ? tickDur : cpuSubmissionMs * 0.85 + tickDur * 0.15;
      }
      if (typeof opts.getGpuElapsedMs === 'function') {
        try {
          var measuredGpu = opts.getGpuElapsedMs();
          gpuElapsedMs = typeof measuredGpu === 'number' && Number.isFinite(measuredGpu) && measuredGpu >= 0 ? measuredGpu : null;
        } catch (_e) {}
      }
      if (!native) maybeEmitTelemetry(cur);
      if (!frameApp && running && !disposed) schedule();
    }
    function syncSchedule() {
      resetTime();
      binding?.syncLoop(clock,running && !disposed && !suspended());
      sections?.reset();
      consecutiveSlowFrames = 0;
      fallbackGate = null;
      if (suspended() || !running || disposed) {graphicsClocks.delete(clock);cancel();}
      else {
        if (adaptive && !binding) graphicsClocks.add(clock);
        else graphicsClocks.delete(clock);
        schedule();
      }
    }
    function onVisChange() {
      syncSchedule();
      if (typeof opts.onVisibilityChange === 'function') {
        try { opts.onVisibilityChange(typeof document !== 'undefined' ? Boolean(document.hidden) : false); } catch (_e) {}
      }
    }
    function onPageShow(ev) {
      if (ev && ev.persisted) {
        cancel();
        syncSchedule();
        if (typeof opts.onVisibilityChange === 'function') {
          try { opts.onVisibilityChange(typeof document !== 'undefined' ? Boolean(document.hidden) : false); } catch (_e) {}
        }
      }
    }
    if (typeof document !== 'undefined' && pauseOnHidden) {
      document.addEventListener('visibilitychange', onVisChange);
    }
    if (typeof window !== 'undefined' && pauseOnHidden) {
      window.addEventListener('pageshow', onPageShow);
    }
    function adopt(app) {
      if (!running || disposed || frameApp) return;
      waitingLoops.delete(adopt);
      cancel();
      intervals=null;
      cpuSubmissionMs=null;
      frameApp=app;
      binding=bindingFor(app);
      app.once('destroy',stop);
      syncSchedule();
    }
    async function prepare(app,stage,signal) {
      if (disposed || preparing || running || typeof stage!=='function' || !bindingFor(app))
        throw Error('Prepare a stopped loop with an active PlayCanvas app and a staging callback.');
      const id=++generation;
      function check() {
        if (id!==generation || signal?.aborted || !appBindings.has(app) || !app.graphicsDevice || app.graphicsDevice.contextLost)
          throw Error('Scene preparation interrupted.');
      }
      preparing=true;
      try {
        check();
        await stage(app,signal);
        check();
        const warmed=await prewarmShaders(app,app.scene,opts);
        check();
        return warmed;
      } finally {preparing=false;}
    }
    adopt.hostPause=function(){
      if (!frameApp && running) {clock.reset();if (hostPaused) cancel();else schedule();}
    };
    function start(app) {
      if (disposed || running) return;
      if (preparing) throw Error('Wait for scene preparation before starting.');
      // Older manual-draw projects never start the application. Only adopt a
      // running engine clock, never start a second loop on their behalf.
      if (app == null) {
        const candidate=soleApp();
        if (candidate?.frameRequestId != null) app=candidate;
      }
      frameApp = app?.graphicsDevice && typeof app.on==='function' && typeof app.off==='function' ? app : null;
      binding=frameApp && bindingFor(frameApp);
      if (!frameApp) waitingLoops.add(adopt);
      frameApp?.once('destroy',stop);
      running = true;
      syncSchedule();
    }
    function stop() {
      generation++;
      running = false;
      waitingLoops.delete(adopt);
      graphicsClocks.delete(clock);
      prevTime = 0;
      cancel();
      binding?.syncLoop(clock,null);
      frameApp?.off('destroy',stop);
      frameApp = binding = null;
    }
    function pause() {
      paused = true;
      syncSchedule();
    }
    function resume() {
      paused = false;
      syncSchedule();
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      if (adaptive) adaptiveLoops--;
      stop();
      if (typeof document !== 'undefined' && pauseOnHidden) {
        document.removeEventListener('visibilitychange', onVisChange);
      }
      if (typeof window !== 'undefined' && pauseOnHidden) {
        window.removeEventListener('pageshow', onPageShow);
      }
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      prepare: prepare,
      start: start,
      stop: stop,
      pause: pause,
      resume: resume,
      setGpuElapsedMs: function(ms) {
        gpuElapsedMs = typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null;
      },
      getStats: getStats,
      isRunning: function() { return running && !hostPaused && !paused && !disposed; },
      dispose: dispose
    });
  }
`,
  observeViewport: `
  // A managed application owns its backing store. Report what PlayCanvas
  // actually allocated, including rounding, browser DPR and device limits.
  function observeApplication(app, binding, onResize, opts) {
    const device=app.graphicsDevice, canvas=device.canvas;
    if (!binding.resolution || !independentlySized(canvas) || binding.viewport)
      throw Error('Use one observer per application and set the canvas size in CSS.');
    const maxSize=Math.min(8192,device.maxTextureSize || 4096);
    const priorMode=app.resolutionMode, priorWidth=canvas.width, priorHeight=canvas.height;
    const priorRatio=device.maxPixelRatio;
    let closed=false, measuring=false, last=null, densityQuery=null;
    const {RESOLUTION_AUTO,RESOLUTION_FIXED}=binding.library;
    const view=binding.viewport={maxDpr:2,maxDimension:maxSize,maxPixels:Infinity,scale:1,adaptive:true,
      mode:priorMode,resize};
    // A CSS-sized canvas with an observer needs no per-draw AUTO check.
    // Keep PlayCanvas AUTO available when a resize cannot be observed.
    function resize(scene){
      if (closed || app.xr?.active || view.mode!==app.resolutionMode) return;
      const width=canvas.clientWidth, height=canvas.clientHeight;
      const scale=view.adaptive && automaticGraphics && !scene ? graphicsScale : 1;
      const dpr=Math.min(view.maxDpr,window.devicePixelRatio || 1)*view.scale*scale;
      const ratio=Math.min(dpr,view.maxDimension/Math.max(1,width,height),
        view.maxPixels===Infinity ? Infinity : Math.sqrt(view.maxPixels/Math.max(1,width*height)));
      if (device.maxPixelRatio!==ratio) device.maxPixelRatio=ratio;
      const mode=fixed ? RESOLUTION_FIXED : RESOLUTION_AUTO;
      const switching=view.mode!==mode;
      if (switching) {
        view.mode=mode;
        app.setCanvasResolution(mode,width,height);
        binding.canResize();
      }
      // resizeCanvas skips zero-sized results. A thin, nonempty viewport
      // still needs a one-pixel short edge without exceeding the budget.
      if (width && height && Math.min(width,height)*ratio<1 && device.setResolution) {
        const w=Math.max(1,Math.floor(Math.min(view.maxPixels,width*ratio)));
        const h=Math.max(1,Math.floor(Math.min(view.maxPixels,height*ratio)));
        if (canvas.width!==w || canvas.height!==h) device.setResolution(w,h);
      } else if (switching) return;
      else if (mode===RESOLUTION_FIXED) device.resizeCanvas(width,height);
      else app.updateCanvasSize();
    }
    function configure(next) {
      const {maxDpr,maxDimension,maxPixels,scale,adaptive}=view;
      if ('maxDpr' in next) view.maxDpr=Math.max(.5,Math.min(Number(next.maxDpr) || 2,4));
      if ('maxDimension' in next) view.maxDimension=Math.max(1,Math.min(Number(next.maxDimension) || maxSize,maxSize));
      if ('maxPixels' in next) view.maxPixels=Math.max(1,Number(next.maxPixels) || Infinity);
      if ('scale' in next) view.scale=Math.min(1,Math.max(.1,Number(next.scale) || 1));
      if ('adaptive' in next) view.adaptive=next.adaptive!==false;
      return scale!==view.scale || maxPixels!==view.maxPixels || maxDpr!==view.maxDpr ||
        maxDimension!==view.maxDimension || adaptive!==view.adaptive;
    }
    function setLimits(next) {
      return !closed && configure(next) ? measure(false) : null;
    }
    function report(force){
      if (measuring || closed) return null;
      const width=canvas.clientWidth, height=canvas.clientHeight;
      const backingWidth=canvas.width, backingHeight=canvas.height;
      if (!force && last && last.width===width && last.height===height &&
          last.backingWidth===backingWidth && last.backingHeight===backingHeight) return null;
      last={width,height,backingWidth,backingHeight,dpr:width ? backingWidth/width : 1};
      onResize(last);
      return last;
    }
    function measure(force){
      if (closed) return null;
      measuring=true;
      try {binding.apply();} finally {measuring=false;}
      return report(force);
    }
    function changed(){measure(false);}
    // A window can move between displays without a CSS size change.
    function watchDensity(){
      const query=fixed && window.matchMedia?.('(resolution: '+(window.devicePixelRatio || 1)+'dppx)');
      if (query?.addEventListener) {
        densityQuery=query;
        query.addEventListener('change',densityChanged,{once:true});
      } else window.addEventListener('resize',changed);
    }
    function densityChanged(){
      if (closed) return;
      watchDensity();
      changed();
    }
    function resized(){report(false);}
    function destroy(){dispose(true);}
    function dispose(destroyed){
      if (closed) return;
      closed=true;
      observer?.disconnect();
      densityQuery?.removeEventListener('change',densityChanged);
      window.removeEventListener('resize',changed);
      app.xr?.off?.('end',changed);
      device.off('resizecanvas',resized);
      app.off('destroy',destroy);
      binding.viewport=null;
      if (!destroyed && app.graphicsDevice && app.resolutionMode===view.mode) {
        device.maxPixelRatio=priorRatio;
        if (priorMode!==RESOLUTION_AUTO) {
          device.maxPixelRatio=1;
          app.setCanvasResolution(priorMode,priorWidth,priorHeight);
          device.maxPixelRatio=priorRatio;
        } else if (view.mode!==priorMode) app.setCanvasResolution(priorMode);
        binding.apply();
        if (priorMode===RESOLUTION_AUTO) app.updateCanvasSize();
      }
    }
    const observer=typeof ResizeObserver==='function' ? new ResizeObserver(changed) : null;
    const fixed=observer && RESOLUTION_FIXED!=null && typeof device.resizeCanvas==='function';
    try {
      configure(opts);
      binding.apply();
      observer?.observe(canvas);
      watchDensity();
      app.xr?.on?.('end',changed);
      device.on('resizecanvas',resized);
      app.once('destroy',destroy);
      if (opts.immediate!==false) report(true);
    } catch (error) {dispose();throw error;}
    // Managed apps already have a sandbox destroy hook.
    return Object.freeze({measure:()=>measure(true),setLimits,dispose:()=>dispose(false)});
  }

  function observeViewport(element, onResize, options) {
    if (!element || typeof onResize !== 'function') {
      throw new Error('observeViewport requires an element and callback.');
    }
    var opts = options || {};
    var managed=bindingFor(element);
    if (managed) return observeApplication(element,managed,onResize,opts);
    // Fixed-resolution projects still supply a DOM element and own sizing.
    var viewportDevice=playCanvasDevice(element);
    var caps = detectCapabilities(viewportDevice);
    var hwTexCap = typeof caps.maxTextureSize === 'number' && caps.maxTextureSize >= 256 ? Math.min(4096, caps.maxTextureSize) : 4096;
    var maxDpr = Math.max(1, Math.min(caps.recommendedMaxDpr || 2, Number(opts.maxDpr) || 2));
    var maxDimension = Math.max(256, Math.min(hwTexCap, Number(opts.maxDimension) || Math.min(2048, hwTexCap)));
    var disposed = false;
    var lastW = -1;
    var lastH = -1;
    var lastDpr = -1;
    function measure(force) {
      if (disposed) return null;
      var rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : { width: 0, height: 0 };
      var width = Math.max(0, Math.round(rect.width || element.clientWidth || 0));
      var height = Math.max(0, Math.round(rect.height || element.clientHeight || 0));
      var rawDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
      const app=soleApp();
      const scaledScene=app && viewportDevice===app.graphicsDevice && bindingFor(app)?.sceneScale();
      var scale = opts.adaptive === false || scaledScene ? 1 : graphicsScale;
      var dpr = Math.max(1, Math.min(maxDpr, rawDpr)) * scale;
      // Preserve the aspect ratio when one axis reaches the hardware cap.
      dpr = Math.min(dpr, maxDimension/Math.max(1,width,height));
      if (!force && width === lastW && height === lastH && dpr === lastDpr) return null;
      lastW = width;
      lastH = height;
      lastDpr = dpr;
      var backingWidth = Math.max(1, Math.min(maxDimension, Math.round(width * dpr)));
      var backingHeight = Math.max(1, Math.min(maxDimension, Math.round(height * dpr)));
      var metrics = { width: width, height: height, dpr: dpr, backingWidth: backingWidth, backingHeight: backingHeight };
      onResize(metrics);
      return metrics;
    }
    var obs = null;
    function onWinResize() { measure(false); }
    if (typeof ResizeObserver === 'function') {
      obs = new ResizeObserver(function() { measure(false); });
      obs.observe(element);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onWinResize);
    }
    explicitSizing++;
    if (opts.adaptive !== false) graphicsListeners.add(onWinResize);
    if (opts.immediate !== false) measure(true);
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      explicitSizing--;
      graphicsListeners.delete(onWinResize);
      if (obs) { obs.disconnect(); obs = null; }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onWinResize);
      }
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      measure: function() { return measure(true); },
      dispose: dispose
    });
  }
`,
  createAudio: BROWSER_AUDIO_SOURCE + `
  function createAudio(options) {
    var opts = options || {};
    var muted = Boolean(opts.muted);
    var volume = Math.max(0, Math.min(1, opts.volume !== undefined ? Number(opts.volume) : 0.6));
    var ctx = null;
    var activeNodes = new Set();
    var disposed = false;
    var owner=null, manager=null;
    function detachAudio() {
      stopAll();
      owner?.off('destroy',detachAudio);
      owner=manager=ctx=null;
    }
    function unlock() {
      if (disposed || muted) return false;
      if (!ctx) {
        try {
          const app=opts.app || soleApp();
          if (app) {
            manager=app.soundManager;
            ctx=manager?.context;
            if (ctx) {
              owner=app;
              owner.once('destroy',detachAudio);
            }
          } else ctx=standaloneAudioContext();
        } catch (_e) { return false; }
        if (!ctx) return false;
      }
      if (manager?.suspended) return false;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try { ctx.resume()?.catch?.(function(){}); } catch (_e) {}
      }
      return Boolean(ctx);
    }
    function stopAll() {
      var list = Array.from(activeNodes);
      activeNodes.clear();
      for (var i = 0; i < list.length; i++) {
        try { list[i].stop(); } catch (_e) {}
        try { list[i].disconnect(); } catch (_e) {}
      }
    }
    function playTone(params) {
      if (disposed || muted) return false;
      if (!ctx || manager?.suspended || manager?.volume===0 || volume===0) return false;
      var p = params || {};
      var freq = Math.max(40, Math.min(4000, Number(p.freq) || 440));
      var dur = Math.max(0.02, Math.min(2, Number(p.duration) || 0.12));
      var level = Math.max(0.001, Math.min(1, (p.gain !== undefined ? Number(p.gain) : 0.2) * volume * (manager?.volume ?? 1)));
      try {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = p.type || 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(level, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        activeNodes.add(osc);
        osc.onended = function() {
          activeNodes.delete(osc);
          try { gain.disconnect(); } catch (_e) {}
        };
        osc.start();
        osc.stop(ctx.currentTime + dur);
        return true;
      } catch (_e) {
        return false;
      }
    }
    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted) stopAll();
    }
    function setVolume(nextVol) {
      var n = Number(nextVol);
      if (Number.isFinite(n)) volume = Math.max(0, Math.min(1, n));
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      if (!owner && ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_e) {}
      }
      detachAudio();
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      unlock: unlock,
      playTone: playTone,
      stopAll: stopAll,
      setMuted: setMuted,
      isMuted: function() { return muted; },
      setVolume: setVolume,
      getVolume: function() { return volume; },
      isUnlocked: function() { return Boolean(ctx && ctx.state === 'running'); },
      dispose: dispose
    });
  }
`,
  createSettings: `
  function createSettings(defaults, normalizers) {
    var base = Object.assign({}, defaults || {});
    var rules = normalizers || {};
    function normalizeAll(source) {
      var out = {};
      var keys = Object.keys(base);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var raw = source && Object.prototype.hasOwnProperty.call(source, k) ? source[k] : base[k];
        if (typeof rules[k] === 'function') {
          out[k] = rules[k](raw, base[k]);
        } else if (typeof base[k] === 'number') {
          var n = Number(raw);
          out[k] = Number.isFinite(n) ? n : base[k];
        } else if (typeof base[k] === 'boolean') {
          out[k] = Boolean(raw);
        } else {
          out[k] = raw === undefined ? base[k] : raw;
        }
      }
      return out;
    }
    var current = normalizeAll(base);
    var listeners = new Set();
    function emit() {
      var snap = Object.assign({}, current);
      var list = Array.from(listeners);
      for (var i = 0; i < list.length; i++) list[i](snap);
    }
    return Object.freeze({
      get: function() { return Object.assign({}, current); },
      update: function(patch) {
        current = normalizeAll(Object.assign({}, current, patch || {}));
        emit();
        return Object.assign({}, current);
      },
      reset: function() {
        current = normalizeAll(base);
        emit();
        return Object.assign({}, current);
      },
      subscribe: function(listener) {
        if (typeof listener !== 'function') throw new Error('Settings subscriber must be a function.');
        listeners.add(listener);
        listener(Object.assign({}, current));
        return function() { listeners.delete(listener); };
      }
    });
  }
`,
  createFixedStep: `
  function createFixedStep(stepFn, options) {
    if (typeof stepFn !== 'function') throw new Error('createFixedStep requires a step callback.');
    var opts = options || {};
    var fixedDt = Math.max(1 / 240, Math.min(0.1, Number(opts.fixedDt) || 1 / 60));
    var maxSubSteps = Math.max(1, Math.min(12, Math.floor(Number(opts.maxSubSteps) || 4)));
    var maxFrameDt = Math.max(fixedDt, Math.min(0.25, Number(opts.maxFrameDt) || 0.1));
    var accumulator = 0;
    // Round only at a step boundary. Repeated subtraction can leave an
    // integral number of steps a few machine epsilons short.
    const boundary=fixedDt-Number.EPSILON*8;
    function update(dt) {
      var clamped = Math.max(0, Math.min(maxFrameDt, Number(dt) || 0));
      accumulator += clamped;
      var steps = 0;
      while (accumulator >= boundary && steps < maxSubSteps) {
        stepFn(fixedDt);
        accumulator -= fixedDt;
        steps++;
      }
      // Discard only overdue whole steps. Preserve interpolation phase.
      if (steps >= maxSubSteps && accumulator >= fixedDt) accumulator %= fixedDt;
      if (accumulator<0 || accumulator>=boundary) accumulator=0;
      return steps;
    }
    function reset() {
      accumulator = 0;
    }
    return Object.freeze({
      fixedDt: fixedDt,
      update: update,
      reset: reset,
      getAlpha: function() { return accumulator / fixedDt; }
    });
  }
`,
  estimateResourceBytes: `
  function safeIntMul(a, b, c) {
    var x = Math.max(0, Math.floor(Number(a) || 0));
    var y = Math.max(0, Math.floor(Number(b) || 0));
    var z = c === undefined ? 1 : Math.max(0, Math.floor(Number(c) || 0));
    if (x === 0 || y === 0 || z === 0) return 0;
    if (x > Math.floor(Number.MAX_SAFE_INTEGER / y)) return Number.MAX_SAFE_INTEGER;
    var xy = x * y;
    if (xy > Math.floor(Number.MAX_SAFE_INTEGER / z)) return Number.MAX_SAFE_INTEGER;
    return xy * z;
  }

  function safeIntAdd(a, b) {
    var x = Math.max(0, Math.floor(Number(a) || 0));
    var y = Math.max(0, Math.floor(Number(b) || 0));
    if (x >= Number.MAX_SAFE_INTEGER - y) return Number.MAX_SAFE_INTEGER;
    return x + y;
  }

  var estimateResourceBytes = Object.freeze({
    image: function(width, height, bytesPerPixel) {
      var bpp = Math.max(1, Math.min(16, Math.floor(Number(bytesPerPixel) || 4)));
      return safeIntMul(width, height, bpp);
    },
    mesh: function(opts) {
      var o = opts || {};
      var vertices = Math.max(0, Math.floor(Number(o.vertexCount) || 0));
      var indices = Math.max(0, Math.floor(Number(o.indexCount) || 0));
      var bpv = Math.max(12, Math.min(256, Math.floor(Number(o.bytesPerVertex) || 32)));
      var bpi = o.bytesPerIndex === 2 ? 2 : 4;
      return safeIntAdd(safeIntMul(vertices, bpv), safeIntMul(indices, bpi));
    },
    audio: function(opts) {
      var o = opts || {};
      var sr = Math.max(8000, Math.min(192000, Math.floor(Number(o.sampleRate) || 48000)));
      var ch = Math.max(1, Math.min(8, Math.floor(Number(o.channels) || 2)));
      if (typeof o.durationSeconds === 'number' && Number.isFinite(o.durationSeconds) && o.durationSeconds > 0) {
        var raw = o.durationSeconds * sr * ch * 4;
        return Number.isFinite(raw) ? Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(raw)) : Number.MAX_SAFE_INTEGER;
      }
      var byteLen = Math.max(0, Math.floor(Number(o.byteLength) || 0));
      if (byteLen === 0) return 0;
      var mime = String(o.mimeType || '').toLowerCase();
      return safeIntMul(byteLen, mime.indexOf('wav') >= 0 || mime.indexOf('pcm') >= 0 ? 2 : 9);
    }
  });
`,
  createResourceTracker: `
  function createResourceTracker(options) {
    return resourceTracker(options);
  }
  function resourceTracker(options,onRetired) {
    var opts = options || {};
    var caps = detectCapabilities();
    memoryBudget=caps.workingSetBudgetBytes;
    var autoTrim=opts.autoTrim!==false;
    var requestedBytes = Number(opts.maxBytes);
    var maxBytes = Number.isFinite(requestedBytes) && requestedBytes > 0 ? Math.max(1024 * 1024, Math.min(16 * 1024 * 1024 * 1024, Math.floor(requestedBytes))) : (caps.workingSetBudgetBytes || 96 * 1024 * 1024);
    var requestedEntries = Number(opts.maxEntries);
    var maxEntries = Number.isFinite(requestedEntries) && requestedEntries > 0 ? Math.max(4, Math.min(4096, Math.floor(requestedEntries))) : 256;
    var entries = new Map();
    var inflight = new Map();
    var pinnedKeys = new Set();
    var totalBytes = 0;
    var reportedGpuBytes = null;
    var disposed = false;
    var seq = 1;

    function normalizeCategory(raw) {
      if (raw === 'encoded' || raw === 'decoded' || raw === 'gpu' || raw === 'audio' || raw === 'url' || raw === 'worker') {
        return raw;
      }
      return 'decoded';
    }

    // Charge each allocation once, even when several keys pin or use it.
    const allocations=new Map();
    const categoryBytes={encoded:0,decoded:0,gpu:0,audio:0,url:0,worker:0};
    let pinnedBytes=0;
    function setProtected(entry,active){
      if (entry.protected===active) return;
      entry.protected=active;
      const a=entry.allocation;
      if (active) {
        if (++a.protected===1) pinnedBytes+=a.bytes;
      } else if (!--a.protected) pinnedBytes-=a.bytes;
    }
    function addRefs(entry,count){
      if (!entry.refs) setProtected(entry,true);
      entry.refs+=count;
      entry.lastUsed=seq++;
      return entry.resource;
    }
    function account(entry,asset){
      let allocation=allocations.get(entry.identity);
      if (!allocation) {
        allocation={count:0,bytes:0,category:entry.category,protected:0};
        allocations.set(entry.identity,allocation);
      }
      entry.allocation=allocation;
      allocation.count++;
      if (entry.category==='gpu' && allocation.category!=='gpu') {
        categoryBytes[allocation.category]-=allocation.bytes;
        allocation.category='gpu';
        categoryBytes.gpu+=allocation.bytes;
      }
      const extra=entry.bytes-allocation.bytes;
      if (extra>0) {
        totalBytes+=extra;
        categoryBytes[allocation.category]+=extra;
        if (allocation.protected) pinnedBytes+=extra;
        allocation.bytes=entry.bytes;
      }
      setProtected(entry,true);
      rememberResource(entry,asset);
    }
    function unaccount(entry,automatic){
      const allocation=entry.allocation;
      setProtected(entry,false);
      if (!--allocation.count) {
        totalBytes-=allocation.bytes;
        categoryBytes[allocation.category]-=allocation.bytes;
        allocations.delete(entry.identity);
      }
      forgetResource(entry,automatic);
    }
    function invalidate(entry){
      if (entries.get(entry.key)!==entry) return;
      entries.delete(entry.key);
      unaccount(entry,false);
      onRetired?.(entry.key);
    }

    function canEvict(entry) {
      return !disposed && entries.get(entry.key)===entry && entry.refs===0 &&
        !inflight.has(entry.key) && !pinnedKeys.has(entry.key);
    }
    function evict(entry,automatic) {
      if (!canEvict(entry)) return false;
      entries.delete(entry.key);
      unaccount(entry,automatic);
      return true;
    }
    function markIdle(entry) {
      if (!entry || entry.refs || !autoTrim) return;
      entry.idleSince=memoryNow();
      if (memoryPressure || workingBytes()>=memoryBudget*0.9 ||
          (typeof document!=='undefined' && document.hidden)) requestSweep(100);
      else if (resident.get(entry.identity)?.gpu) requestSweep(idleGpuMs);
    }
    function evictUnused(keepKey, limit = maxBytes, automatic = true) {
      if (totalBytes <= limit && entries.size <= maxEntries) return;
      var candidates = [];
      entries.forEach(function(entry, key) {
        if (key !== keepKey && canEvict(entry)) candidates.push(entry);
      });
      candidates.sort(function(a, b) { return a.lastUsed - b.lastUsed; });
      for (var i=0;i<candidates.length && (totalBytes>limit || entries.size>maxEntries);i++) {
        evict(candidates[i],automatic);
      }
    }

    function retain(key, resource, meta) {
      if (disposed) {
        if (!registeredResource(resource)) disposeSingleResource(resource, meta && meta.disposer);
        return resource;
      }
      var k = String(key);
      var existing = entries.get(k);
      if (existing && existing.resource===resource) return addRefs(existing,1);
      var category = normalizeCategory(meta && meta.category);
      var rawBytes = Number(meta && meta.bytes);
      const native=category==='gpu';
      const value=nativeAllocation(resource);
      const owner=typeof __textureOwners==='undefined' ? undefined : __textureOwners.get(value);
      if (owner===null) throw Error('Texture was unloaded.');
      const asset=owner?.asset || (resource?.registry && typeof resource.once==='function' &&
        typeof resource.unload==='function' ? resource : null);
      if (native && !(rawBytes>0)) rawBytes=Number(allocationSize(resource,value));
      var bytes = Number.isFinite(rawBytes) && rawBytes > 0 ? Math.min(16 * 1024 * 1024 * 1024, Math.floor(rawBytes)) : 0;
      var entry = {
        key:k, resource:resource, bytes:bytes, category:category,
        gpuGeneration: meta && typeof meta.gpuGeneration === 'number' ? Math.floor(meta.gpuGeneration) : null,
        refs:existing ? existing.refs+1 : 1, lastUsed:seq++, idleSince:0,
        disposer: meta && typeof meta.disposer === 'function' ? meta.disposer : null,
        autoTrim:autoTrim, canEvict:canEvict, evict:evict, invalidate, protected:false
      };
      entry.handle=value!==resource;
      entry.identity=value!==null && (typeof value==='object' || typeof value==='function') ||
        (typeof value==='string' && value.startsWith('blob:')) ? value : entry;
      entries.set(k,entry);
      account(entry,asset);
      if (existing) unaccount(existing,false);
      evictUnused(k);
      return resource;
    }

    function acquire(key, loader, meta) {
      var k = String(key);
      if (disposed) return Promise.reject(new Error('Resource tracker has been disposed.'));
      var existing = entries.get(k);
      if (existing) return Promise.resolve(addRefs(existing,1));
      var pending = inflight.get(k);
      if (pending) { pending.refs++; return pending.promise; }
      pending = {
        refs: 1, category: normalizeCategory(meta && meta.category),
        gpuGeneration: meta && typeof meta.gpuGeneration === 'number' ? Math.floor(meta.gpuGeneration) : null,
        promise: null
      };
      pending.promise = Promise.resolve().then(function() {
        if (disposed || inflight.get(k) !== pending) throw new Error('Resource load invalidated.');
        return loader();
      }).then(function(resource) {
        if (disposed || inflight.get(k) !== pending) {
          if (!registeredResource(resource)) disposeSingleResource(resource, meta && meta.disposer);
          throw new Error('Resource load invalidated.');
        }
        inflight.delete(k);
        var current = entries.get(k);
        // A synchronous retain may have published the key while loading.
        if (current) {
          if (!registeredResource(resource)) disposeSingleResource(resource, meta && meta.disposer);
          return addRefs(current,pending.refs);
        }
        var result = retain(k, resource, meta);
        var entry = entries.get(k);
        if (entry) entry.refs += pending.refs - 1;
        return result;
      }, function(err) {
        if (inflight.get(k) === pending) {
          inflight.delete(k);
          markIdle(entries.get(k));
          evictUnused();
        }
        throw err;
      });
      inflight.set(k, pending);
      return pending.promise;
    }

    function release(key, releaseOpts) {
      var k = String(key);
      var entry = entries.get(k);
      if (!entry) return false;
      if (!entry.refs) return !!(releaseOpts && releaseOpts.immediate && evict(entry,false));
      entry.refs--;
      if (!entry.refs && !pinnedKeys.has(k)) setProtected(entry,false);
      entry.lastUsed=seq++;
      if (releaseOpts && releaseOpts.immediate && evict(entry,false)) return true;
      markIdle(entry);
      evictUnused();
      return true;
    }

    function pin(key) {
      var k = String(key);
      pinnedKeys.add(k);
      var entry = entries.get(k);
      if (entry) {entry.lastUsed=seq++;setProtected(entry,true);}
      return true;
    }

    function unpin(key) {
      var k = String(key);
      var removed = pinnedKeys.delete(k);
      const entry=entries.get(k);
      if (removed && entry && !entry.refs) {
        setProtected(entry,false);
        markIdle(entry);
      }
      evictUnused();
      return removed;
    }

    function invalidateGpu(generation) {
      var targetGen = typeof generation === 'number' && Number.isFinite(generation) ? Math.floor(generation) : null;
      var toDelete = [];
      entries.forEach(function(entry, key) {
        if (entry.category === 'gpu' && (targetGen === null || entry.gpuGeneration === null || entry.gpuGeneration < targetGen)) {
          toDelete.push(key);
        }
      });
      for (var i = 0; i < toDelete.length; i++) {
        disposeEntry(toDelete[i]);
      }
      // In-flight GPU resources from an invalid context must never republish.
      var cancelled = 0;
      inflight.forEach(function(entry,key) {
        if (entry.category === 'gpu' && (targetGen === null || entry.gpuGeneration === null || entry.gpuGeneration < targetGen)) {
          inflight.delete(key); cancelled++;
        }
      });
      return toDelete.length + cancelled;
    }

    function setReportedGpuBytes(bytesOrNull) {
      reportedGpuBytes = typeof bytesOrNull === 'number' && Number.isFinite(bytesOrNull) && bytesOrNull >= 0
        ? Math.floor(bytesOrNull)
        : null;
    }

    function disposeEntry(key) {
      var k = String(key);
      var entry = entries.get(k);
      pinnedKeys.delete(k);
      var invalidatedLoad = inflight.delete(k);
      if (!entry) return invalidatedLoad;
      entries.delete(k);
      unaccount(entry,false);
      return true;
    }

    function resourceReport() {
      return reportedGpuBytes;
    }
    resourceReports.add(resourceReport);
    function disposeAll() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      resourceReports.delete(resourceReport);
      inflight.clear();
      pinnedKeys.clear();
      var all = Array.from(entries.values());
      entries.clear();
      for (var i = all.length - 1; i >= 0; i--) {
        unaccount(all[i],false);
      }
    }

    const untrack=registerGlobalCleanup?.(disposeAll);
    return Object.freeze({
      retain: retain,
      acquire: acquire,
      release: release,
      pin: pin,
      unpin: unpin,
      trim: function(targetBytes = 0) {
        if (!Number.isFinite(targetBytes) || targetBytes < 0) return 0;
        var before = totalBytes;
        evictUnused(null, Math.min(maxBytes, targetBytes),false);
        return Math.max(0, before - totalBytes);
      },
      invalidateGpu: invalidateGpu,
      setReportedGpuBytes: setReportedGpuBytes,
      dispose: disposeEntry,
      disposeAll: disposeAll,
      get: function(key) {
        var hit = entries.get(String(key));
        if (hit) {hit.lastUsed=seq++;markIdle(hit);}
        return hit ? hit.resource : null;
      },
      listKeys: function() { return Array.from(entries.keys()); },
      get trackedBytes(){return totalBytes;},
      getStats: function() {
        return {
          entryCount: entries.size,
          pendingLoads: inflight.size,
          trackedBytes: totalBytes,
          memoryPressure: memoryPressure,
          autoTrim: autoTrim,
          pinnedBytes,
          decodedEstimatedBytes: totalBytes-categoryBytes.gpu,
          gpuEstimatedBytes: categoryBytes.gpu,
          reportedGpuBytes: reportedGpuBytes,
          categoryBytes: {...categoryBytes},
          maxBytes: maxBytes,
          disposed: disposed
        };
      }
    });
  }
`,
  createObjectPool: `
  function createObjectPool(factory, options) {
    if (typeof factory !== 'function') throw new Error('createObjectPool requires a factory function.');
    var opts = options || {};
    var maxSize = Math.max(1, Math.min(2048, Math.floor(Number(opts.maxSize) || 64)));
    var free = [];
    var active = new Set();
    var created = 0;
    var reused = 0;
    function acquire() {
      var item;
      if (free.length > 0) {
        item = free.pop();
        reused++;
      } else {
        item = factory();
        created++;
      }
      active.add(item);
      if (typeof opts.onAcquire === 'function') opts.onAcquire(item);
      return item;
    }
    function release(item) {
      if (!item || !active.has(item)) return false;
      active.delete(item);
      if (typeof opts.reset === 'function') opts.reset(item);
      if (free.length < maxSize) {
        free.push(item);
      } else if (typeof opts.disposeItem === 'function') {
        try { opts.disposeItem(item); } catch (_e) {}
      }
      return true;
    }
    // Keep snapshot semantics for reset/disposal callbacks that re-enter
    // the pool, reusing the scratch array between ordinary batch releases.
    var scratch=[];
    function drain(clearing) {
      const items=scratch || [];
      scratch=null;
      try {
        if(clearing){
          for (const item of free) items.push(item);
          free.length=0;
        }
        for (const item of active) items.push(item);
        if(clearing) active.clear();
        for (const item of items) {
          if(!clearing) release(item);
          else if(opts.disposeItem) try {opts.disposeItem(item);} catch (_e) {}
        }
      } finally {items.length=0;scratch=items;}
    }
    function clear(){drain(true);}
    function releaseAll(){drain(false);}
    if (registerGlobalCleanup) registerGlobalCleanup(clear);
    return Object.freeze({
      acquire: acquire,
      release: release,
      releaseAll: releaseAll,
      clear: clear,
      stats: function() {
        return { active: active.size, pooled: free.length, created: created, reused: reused, maxSize: maxSize };
      }
    });
  }
`,
  createQualityHelper: `
  function createQualityHelper(options) {
    var opts = options || {};
    var caps = detectCapabilities();
    var initialTier = opts.initialTier === 'low' || opts.initialTier === 'medium' || opts.initialTier === 'high'
      ? opts.initialTier
      : !caps.webgl2 && !caps.webgpu ? 'low' : defaultPerformanceTier();
    var tier = initialTier;
    var locked = Boolean(opts.locked);
    var paused = false;
    var slowSamples = 0;
    var fastSamples = 0;
    var cooldownMs = opts.cooldownMs !== undefined ? Math.max(0, Number(opts.cooldownMs) || 0) : 5000;
    var lastAutoSwitchAt = null;
    var qualityStart = nowMs();
    var listeners = new Set();
    var presets = {
      low: { tier: 'low', dpr: 1, maxTextureSize: Math.min(1024, caps.recommendedMaxTextureSize), shadows: false, postProcessing: false, particleScale: 0.5 },
      medium: { tier: 'medium', dpr: Math.min(1.5, caps.recommendedMaxDpr), maxTextureSize: Math.min(2048, caps.recommendedMaxTextureSize), shadows: true, postProcessing: false, particleScale: 0.75 },
      high: { tier: 'high', dpr: caps.recommendedMaxDpr, maxTextureSize: caps.recommendedMaxTextureSize, shadows: true, postProcessing: true, particleScale: 1 }
    };
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function getProfile() {
      var selected = !locked && opts.adaptive !== false ? graphicsModes[graphicsMode].tier : null;
      var reduced=!selected && !locked && opts.adaptive!==false && (gameRelief || memoryPressure);
      var profile = Object.assign({}, presets[selected || (reduced ? 'low' : tier)]);
      if (!locked && opts.adaptive !== false) {
        // A native camera target already owns scale. Keep legacy consumers
        // from applying it to the backing store a second time.
        const app=soleApp();
        if (!app || !bindingFor(app)?.sceneScale()) profile.dpr *= graphicsScale;
      }
      return profile;
    }
    function emit() {
      var snap = getProfile();
      listeners.forEach(function(fn) { try { fn(snap); } catch (_e) {} });
    }
    function setTier(nextTier, lockChoice) {
      if (nextTier !== 'low' && nextTier !== 'medium' && nextTier !== 'high') return getProfile();
      tier = nextTier;
      if (lockChoice !== undefined) {
        locked = Boolean(lockChoice);
        if (locked) graphicsListeners.delete(emit);
        else if(opts.adaptive !== false) graphicsListeners.add(emit);
      }
      slowSamples = 0;
      fastSamples = 0;
      emit();
      return getProfile();
    }
    function notifyPaused(nextPaused) {
      paused = Boolean(nextPaused);
      if (paused) {
        slowSamples = 0;
        fastSamples = 0;
      }
    }
    function shouldSample() {
      return !paused && !(typeof document !== 'undefined' && document.hidden);
    }
    function recordFrameTime(frameMs) {
      // Fixed scale must also keep an adaptive quality tier from moving DPR.
      if (locked || (opts.adaptive !== false && (graphicsMode !== 'auto' || !dynamicResolution())) || !shouldSample()) return false;
      var t = nowMs();
      var ms = Number(frameMs);
      if (!Number.isFinite(ms) || ms <= 0 || ms > 250) { slowSamples = fastSamples = 0; return false; }
      var downThresh = Number(opts.downgradeThresholdMs) || frameBudget()*1.55;
      var upThresh = Number(opts.upgradeThresholdMs) || frameBudget()*1.06;
      var downCount = Number(opts.slowSamplesToDowngrade) || 8;
      var upCount = Number(opts.fastSamplesToUpgrade) || 60;
      if (ms > downThresh) {
        slowSamples++;
        fastSamples = 0;
        if (slowSamples >= downCount && (lastAutoSwitchAt === null || t - lastAutoSwitchAt >= cooldownMs)) {
          slowSamples = 0;
          if (tier === 'high') { lastAutoSwitchAt = t; setTier('medium'); return true; }
          if (tier === 'medium') { lastAutoSwitchAt = t; setTier('low'); return true; }
        }
      } else if (opts.allowUpgrade && ms > 0 && ms <= upThresh) {
        fastSamples++;
        slowSamples = Math.max(0, slowSamples - 1);
        if (fastSamples >= upCount && t - (lastAutoSwitchAt === null ? qualityStart : lastAutoSwitchAt) >= cooldownMs * 2) {
          fastSamples = 0;
          if (tier === 'low') { lastAutoSwitchAt = t; setTier('medium'); return true; }
          if (tier === 'medium') { lastAutoSwitchAt = t; setTier('high'); return true; }
        }
      } else {
        slowSamples = Math.max(0, slowSamples - 1); fastSamples = 0;
      }
      return false;
    }
    var qualityDisposed = false;
    function adaptiveChange(publishing){if (!publishing && !locked && opts.adaptive!==false) emit();}
    profileListeners.add(adaptiveChange);
    if (!locked && opts.adaptive !== false) graphicsListeners.add(emit);
    function dispose() {
      if (qualityDisposed) return;
      qualityDisposed = true;
      if (typeof untrack==='function') untrack();
      profileListeners.delete(adaptiveChange);
      graphicsListeners.delete(emit);
      listeners.clear();
    }
    const untrack=registerGlobalCleanup?.(dispose);
    const helper=Object.freeze({
      getProfile: getProfile,
      getTier: function() { return getProfile().tier; },
      setTier: setTier,
      notifyPaused: notifyPaused,
      shouldSample: shouldSample,
      recordFrameTime: recordFrameTime,
      subscribe: function(fn) {
        if (typeof fn !== 'function') throw new Error('Quality listener must be a function.');
        listeners.add(fn);
        fn(getProfile());
        return function() { listeners.delete(fn); };
      },
      dispose: dispose
    });
    managedQuality.add(helper);
    return helper;
  }
`,
  attachContextLossHandler: `
  function attachContextLossHandler(target, handlers) {
    var h = handlers || {};
    var disposed = false;
    var generation = 1;
    var restoring = false;
    var rebuilding = false;
    var recoveryFailed = false;

    function runSafe(fn, a, b) {
      if (typeof fn !== 'function') return undefined;
      return fn(a, b);
    }

    function onLost(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (disposed) return;
      generation++;
      restoring = true; rebuilding = false; recoveryFailed = false;
      runSafe(h.onStopLoop);
      runSafe(h.onSuspendInput);
      emitSdkDiagnostic({
        code: 37442,
        stage: 'recovery',
        severity: 'warn',
        recoveryStatus: 'restoring'
      });
      if (typeof h.onLost === 'function') h.onLost(ev, generation);
    }

    function onRestored(ev) {
      if (disposed || !restoring || rebuilding) return;
      var activeGen = generation;
      rebuilding = true;
      runSafe(h.onRestoring, activeGen);
      if (typeof h.onRebuildResources === 'function') {
        Promise.resolve().then(function() {
          return h.onRebuildResources(activeGen, ev);
        }).then(function() {
          if (disposed || activeGen !== generation) return;
          restoring = false; rebuilding = false; recoveryFailed = false;
          if (typeof document === 'undefined' || !document.hidden) runSafe(h.onResumeLoop, activeGen);
          emitSdkDiagnostic({
            code: 37442,
            stage: 'recovery',
            severity: 'info',
            recoveryStatus: 'restored'
          });
          if (typeof h.onRestored === 'function') h.onRestored(ev, activeGen);
        }, function(err) {
          if (disposed || activeGen !== generation) return;
          restoring = false; rebuilding = false; recoveryFailed = true;
          emitSdkDiagnostic({
            code: 'context_restore_failed',
            stage: 'recovery',
            severity: 'error',
            recoveryStatus: 'failed'
          });
          if (typeof h.onRestoreFailed === 'function') h.onRestoreFailed(err, activeGen);
        });
      } else {
        restoring = false; rebuilding = false; recoveryFailed = false;
        if (typeof document === 'undefined' || !document.hidden) runSafe(h.onResumeLoop, activeGen);
        emitSdkDiagnostic({
          code: 37442,
          stage: 'recovery',
          severity: 'info',
          recoveryStatus: 'restored'
        });
        if (typeof h.onRestored === 'function') h.onRestored(ev, activeGen);
      }
    }

    function onPageHide(ev) {
      if (disposed) return;
      runSafe(h.onPause, Boolean(ev && ev.persisted));
    }

    function onPageShow(ev) {
      if (disposed) return;
      if (ev && ev.persisted && !restoring && !recoveryFailed) {
        runSafe(h.onResume, true);
      }
    }

    function onVisibilityChange() {
      if (disposed || typeof document === 'undefined') return;
      if (document.hidden) runSafe(h.onPause, false);
      else if (!restoring && !recoveryFailed) runSafe(h.onResume, false);
    }

    var device = target && playCanvasDevice(target);
    if (!device) throw Error('Pass a PlayCanvas application or graphics device for recovery.');
    device.on('devicelost',onLost);
    device.on('devicerestored',onRestored);
    device.once('destroy',dispose);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('pageshow', onPageShow);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      device.off('devicelost',onLost);
      device.off('devicerestored',onRestored);
      device.off('destroy',dispose);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      getGeneration: function() { return generation; },
      isRestoring: function() { return restoring; },
      dispose: dispose
    });
  }
`,
  createWorker: `
  function createWorker(scriptOrBlobUrl, workerOptions) {
    if (typeof Worker !== 'function') {
      throw new Error('Web Workers are unavailable in this runtime.');
    }
    var src = String(scriptOrBlobUrl || '');
    var blobUrl = null;
    var targetUrl;
    if (src.indexOf('blob:') === 0) {
      targetUrl = src;
    } else if (new RegExp('^(?:https?:|data:|javascript:|/|\\\\.{1,2}/)', 'i').test(src.trim())) {
      throw new Error('External or relative Worker script URLs are blocked inside the sandbox.');
    } else {
      blobUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_TRACK_BLOB_URL__ === 'function') {
        window.__STUDYVERSE_TRACK_BLOB_URL__(blobUrl);
      }
      targetUrl = blobUrl;
    }
    var worker = workerOptions !== undefined ? new Worker(targetUrl, workerOptions) : new Worker(targetUrl);
    if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_TRACK_WORKER__ === 'function') {
      window.__STUDYVERSE_TRACK_WORKER__(worker);
    }
    var origTerminate = typeof worker.terminate === 'function' ? worker.terminate.bind(worker) : function() {};
    var cleanup = function() {
      try { origTerminate(); } catch (_e) {}
      if (blobUrl && typeof URL !== 'undefined' && URL && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(blobUrl); } catch (_e) {}
        blobUrl = null;
      }
    };
    worker.terminate = cleanup;
    if (registerGlobalCleanup) registerGlobalCleanup(cleanup);
    return worker;
  }
`,
};
