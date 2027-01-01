import {guestSource} from './guestSource';
import {createLifecycle,createStore,createObjectPool,el,mountCustomElement} from './guestUtilities';
import {advisorySource,LAUNCH_HINTS} from './profileSource';
import {BACKGROUND_SOURCE,VISIBILITY_SOURCE} from './backgroundSource';
import { createFixedStep, createSettings } from './simulation';
import { workingSetForMemory } from './resourceBudget';
import { NATIVE_PERFORMANCE_SOURCE } from './nativePerformanceSource';
import { FRAME_TOOLS_SOURCE, FRAME_SECTIONS_SOURCE } from './frameToolsSource';
import { WORLD_STREAMING_SOURCE } from './worldStreamingSource';
import { GAME_MODE_SOURCE, PREWARM_SOURCE } from './gameModeSource';
import { MEMORY_PRESSURE_SOURCE, TRACKED_RESOURCE_SOURCE } from './memoryPressureSource';
import { applicationSource } from './applicationSource';
import { playCanvasFeatures, type PlayCanvasFeatures } from '../playCanvasFeatures';
import { advancedGraphicsSource, managedEffectsSource } from './advancedGraphicsSource';
import { gameplayMotionSource, motionSource } from './gameplayMotionSource';
import { HIERARCHY_SOURCE } from './hierarchySource';
import { engineGraphicsSource } from './engineGraphicsSource';
import { performanceSdkSource, WASM_SIMD_SOURCE } from './performanceSdkSource';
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
export function buildGuestSdkFactoryCode(imports:readonly string[],engineImports:readonly string[]=[],assetMethods?:readonly string[]): string {
  const names = UNIVERSAL_SDK_EXPORTS.filter(name => imports.includes(name));
  const needed = new Set<UniversalSdkExportName>(names);
  for (const name of needed) {
    for (const dependency of dependencies[name] ?? []) needed.add(dependency);
  }
  const features=playCanvasFeatures(imports,engineImports,assetMethods);
  const source = Array.from(needed, name => {
    const service=services[name];
    return typeof service==='function' ? service(features) : service;
  }).join('');
  const fields = names.map(name => name === 'reportGraphicsDiagnostic' ? 'reportGraphicsDiagnostic:emitSdkDiagnostic' : name);
  const base = `function(module,exports,__require){
  'use strict';
  const hostTelemetry=typeof window!=='undefined' && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__==='function';
  var SDK_VERSION = ${JSON.stringify(UNIVERSAL_SDK_VERSION)};
  var registerGlobalCleanup = typeof window !== 'undefined' && typeof window.__STUDYVERSE_REGISTER_CLEANUP__ === 'function'
    ? window.__STUDYVERSE_REGISTER_CLEANUP__
    : null;
`;
  if (!needsEngineBridge(names)) {
    const resources=needed.has('createResourceTracker');
    const profile=resources || needed.has('getPerformanceProfile') || needed.has('onPerformanceProfileChange');
    const discover=needed.has('detectCapabilities');
    const warm=needed.has('prewarmShaders');
    const recovery=needed.has('attachContextLossHandler');
    return `${base}
    ${profile || discover ? budgetSource : ''}
    ${resources || recovery || needed.has('reportGraphicsDiagnostic') ? diagnosticSource : ''}
    ${profile ? advisorySource(resources) : warm ? LAUNCH_HINTS : ''}
    ${!resources && (recovery || warm) ? VISIBILITY_SOURCE : ''}
    ${warm && !resources ? `
      ${profile ? '' : 'const memoryPressure=false;'}
      let memoryStopped=false;
      registerGlobalCleanup?.(()=>{memoryStopped=true;});
      const bindingFor=()=>null;
    ` : ''}
    ${resources ? `${BACKGROUND_SOURCE}
    ${MEMORY_PRESSURE_SOURCE}
    ${resourceMetricsSource}
    const frameResources=resourceMetrics;` : ''}
    ${discover || recovery ? `function playCanvasDevice(target){
      const device=target?.graphicsDevice || target;
      return device?.deviceType==='webgpu' || device?.deviceType==='webgl2' ? device : null;
    }` : ''}
    ${source}
    module.exports=Object.freeze({__esModule:true,${fields.join(',')}});
    return library=>library;
  }`;
  }
  const motion=motionSource(engineImports.includes('RigidBodyComponentSystem'),
    needed.has('registerGameplayMotion'),needed.has('isGameplayPaused'));
  const core = `${base}
  ${budgetSource}
  ${GAME_MODE_SOURCE}
  ${advancedGraphicsSource(features)}
  ${performanceSdkSource(features.effects)}
  ${NATIVE_PERFORMANCE_SOURCE}
  ${features.hierarchy ? HIERARCHY_SOURCE : ''}
  ${motion}
  ${BACKGROUND_SOURCE}
  ${engineGraphicsSource(!!motion,features.effects)}
  ${applicationSource(features.lod)}
  ${FRAME_TOOLS_SOURCE}
  ${MEMORY_PRESSURE_SOURCE}

  ${resourceMetricsSource}
  function frameResources(app) {
    const metrics=resourceMetrics();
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
    if (Number.isSafeInteger(bytes) && bytes>=0) metrics.reportedGpuBytes=bytes;
    return metrics;
  }
  ${diagnosticSource}

`;
  // Export only the requested contract names. Dependencies stay private.
  return `${core}${source}
  module.exports = Object.freeze({__esModule:true,${fields.join(',')}});
  return bindPlayCanvas;
}`;
}

// The module loader caches only exports. Share the private return value of
// the SDK factory with the trusted engine factory, regardless of import order.
export function createGuestSdkModuleFactoryProperty(
  imports:readonly string[], engineFactory:string|undefined, engineImports:readonly string[], assetMethods?:readonly string[],
): string {
  const key = JSON.stringify(UNIVERSAL_SDK_BUILTIN_ID);
  const factory = buildGuestSdkFactoryCode(imports,engineImports,assetMethods);
  if (!engineFactory) return `${key}: ${factory}`;
  return `...(()=>{
    let __connectPlayCanvas;
    return {
      ${key}:function(module,exports,__require){__connectPlayCanvas=(${factory})(module,exports,__require);},
      ${engineFactory}
    };
  })()`;
}

const resourceMetricsSource=`
  // Share bounded, once-per-report telemetry between the SDK loop and the
  // engine adapters. A resource estimate covers only explicitly tracked bytes.
  function resourceMetrics() {
    var metrics = memoryMetrics();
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
    if (globalUsage) {
      metrics.decodedEstimatedBytes=globalUsage.bytes.decoded+globalUsage.bytes.audio;
      metrics.gpuEstimatedBytes=globalUsage.bytes.gpu;
    }
    return metrics;
  }
`;
const diagnosticSource=`
  function emitSdkDiagnostic(payload) {
    if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__ === 'function') {
      try {
        return Boolean(window.__STUDYVERSE_REPORT_DIAGNOSTIC__(payload));
      } catch (_e) { return false; }
    }
    return false;
  }
`;
const budgetSource=`
  // Host policy can lower the device budget. Internal tracking never
  // needs to allocate a public capability report or probe an adapter.
  const nav=typeof navigator==='object' ? navigator : {};
  const ram=typeof __assetRam==='number' ? __assetRam : nav.deviceMemory;
  const threads=typeof __assetThreads==='number' ? __assetThreads : nav.hardwareConcurrency;
  const deviceMemoryGiB=Number.isFinite(ram) && ram>0 ? ram : null;
  const hardwareConcurrency=Number.isFinite(threads) && threads>0 ? Math.floor(threads) : null;
  const deviceBudget=(${workingSetForMemory.toString()})(deviceMemoryGiB);
  function workingSetLimit(){
    const cap=typeof window!=='undefined' && window.__STUDYVERSE_POLICY__?.workingSetBudgetBytes;
    return Number.isFinite(cap) && cap>=1 ? Math.min(deviceBudget,Math.floor(cap)) : deviceBudget;
  }

`;

// These services can run without an application or frame sampling.
const independent = new Set<UniversalSdkExportName>([
  'detectCapabilities','reportGraphicsDiagnostic','getPerformanceProfile','onPerformanceProfileChange',
  'createResourceTracker','createWorldStreamer','attachContextLossHandler','prewarmShaders',
  'SDK_VERSION','createFixedStep','createLifecycle','createStore','createSettings',
  'el','mountCustomElement','createWorker','estimateResourceBytes','createObjectPool','supportsWasmSimd'
]);

export function needsEngineBridge(names:readonly string[]) {
  return names.some(name=>!independent.has(name as UniversalSdkExportName));
}

const dependencies: Partial<Record<UniversalSdkExportName, readonly UniversalSdkExportName[]>> = {
  createLoop: ['createFixedStep', 'prewarmShaders'],
  createWorldStreamer: ['createResourceTracker'],
};

// Development transforms can add a local function-name annotation.
// No bundler helpers or host closures are available inside the iframe.
function guestFunction(name:UniversalSdkExportName,fn:Function,cleanup=false) {
  const body=guestSource(fn);
  return `const ${name}=${body}${cleanup ? '.bind(null,registerGlobalCleanup)' : ''};\n`;
}

// Empty entries are already provided by the host bridge. Keeping the map
// exhaustive makes a missing service a build error when the contract grows.
type ServiceSource=string | ((features:PlayCanvasFeatures)=>string);
const services: Record<UniversalSdkExportName, ServiceSource> = {
  SDK_VERSION: '',
  detectCapabilities: String.raw`
  // Only projects that request capabilities need snapshots. Read the
  // selected device, including restored limits and changes of display.
  const deviceCapabilities=new WeakMap();
  let initialCapabilities;
  function detectCapabilities(target) {
    const device=playCanvasDevice(target);
    const previous=device ? deviceCapabilities.get(device) : initialCapabilities;
    const maxTextureSize=device?.maxTextureSize || null;
    const maxRenderbufferSize=device?.maxRenderBufferSize || null;
    const floatTextures=!!device?.textureFloatRenderable;
    const compressedS3tc=!!device?.extCompressedTextureS3TC;
    const devicePixelRatio=typeof window!=='undefined' && Number(window.devicePixelRatio) || 1;
    const workingSetBudgetBytes=workingSetLimit();
    if (previous && previous.devicePixelRatio===devicePixelRatio &&
        previous.workingSetBudgetBytes===workingSetBudgetBytes && previous.maxTextureSize===maxTextureSize &&
        previous.maxRenderbufferSize===maxRenderbufferSize && previous.extensions.floatTextures===floatTextures &&
        previous.extensions.compressedS3tc===compressedS3tc) return previous;
    const webgpu=device?.deviceType==='webgpu', webgl2=device?.deviceType==='webgl2';
    const low=deviceMemoryGiB>0 && deviceMemoryGiB<=2;
    const result=Object.freeze({
      webgl2,webgpu,webgpuApi:webgpu || typeof nav.gpu?.requestAdapter==='function',
      audio:typeof window!=='undefined' && !!(window.AudioContext || window.webkitAudioContext),
      wasm:typeof WebAssembly==='object' && typeof WebAssembly.instantiate==='function',
      offscreenCanvas:typeof OffscreenCanvas==='function',
      devicePixelRatio,recommendedMaxDpr:Math.max(1,Math.min(low ? 1.5 : 2,devicePixelRatio)),
      maxTextureSize,maxRenderbufferSize,
      extensions:Object.freeze({instancing:webgl2 || webgpu,floatTextures,compressedS3tc}),
      recommendedMaxTextureSize:Math.min(low ? 2048 : deviceMemoryGiB>=8 && (webgl2 || webgpu) ? 8192 : 4096,
        maxTextureSize ?? 2048),
      deviceMemoryGiB,hardwareConcurrency,workingSetBudgetBytes
    });
    if (device) deviceCapabilities.set(device,result);
    else initialCapabilities=result;
    return result;
  }
`,
  getPerformanceProfile: '',
  onPerformanceProfileChange: `
  function onPerformanceProfileChange(listener) {
    if (typeof listener!=='function') throw Error('Provide a performance profile listener.');
    let current=getPerformanceProfile();
    function changed(next){
      if (next===current) return;
      current=next;
      listener(next);
    }
    profileListeners.add(changed);
    try {listener(current);} catch (error) {profileListeners.delete(changed);throw error;}
    return function(){profileListeners.delete(changed);};
  }
`,
  setAutomaticGraphics: '',
  reportGraphicsDiagnostic: '',
  registerPlayCanvasApp: '',
  loadKtx2: `
    async function loadKtx2(app,path,options) {
      if (typeof __queueBasis!=='function' || !/\\.ktx2$/i.test(path)) throw Error('Choose a declared KTX2 texture.');
      return __loadTexture(app,path,{...options,basis:__require('__builtin:basis').openBasis});
    }
  `,
  registerGraphicsEffects: managedEffectsSource,
  isGameplayPaused: 'function isGameplayPaused(){return activeBinding?.paused ?? true;}\n',
  registerGameplayMotion: features=>gameplayMotionSource(features.particles),
  prewarmShaders: PREWARM_SOURCE,
  supportsWasmSimd: WASM_SIMD_SOURCE,
  createWorldStreamer: WORLD_STREAMING_SOURCE,
  createLifecycle: guestFunction('createLifecycle',createLifecycle,true),
  createStore: guestFunction('createStore',createStore),
  el: guestFunction('el',el),
  mountCustomElement: guestFunction('mountCustomElement',mountCustomElement),
  createLoop: FRAME_SECTIONS_SOURCE + `
  function createLoop(tick, options) {
    if (typeof tick !== 'function') throw new Error('createLoop requires a callback function.');
    var opts = options || {};
    var maxDt = Math.max(0.001, Math.min(0.25, Number(opts.maxDt) || 0.05));
    const input=typeof opts.input==='function' ? opts.input : null;
    const nativeLimit=opts.maxDt==null ? Infinity : maxDt;
    var firstUpdate=true, pendingTime=0, actions=0;
    function takeActions(){
      const value=actions;
      actions=0;
      return value;
    }
    var simulation=typeof opts.simulate==='function' ? createFixedStep(function(step){
      if (isRunning()) opts.simulate(step,takeActions());
    },{fixedDt:opts.fixedDt,maxSubSteps:opts.maxSubSteps,maxFrameDt:Math.min(nativeLimit,.25)}) : null;
    var slowFrameMs = Number(opts.slowFrameMs) ? Math.max(18,Math.min(250,Number(opts.slowFrameMs))) : 0;
    var slowFrameBurstLimit = Math.max(1, Math.min(30, Math.floor(Number(opts.slowFrameBurstLimit) || 5)));
    const onSlowFrame=typeof opts.onSlowFrame==='function' ? opts.onSlowFrame : null;
    var pauseOnHidden = opts.pauseOnHidden !== false;
    const emitTelemetry=hostTelemetry && opts.emitTelemetry!==false;
    // A profiled tick may always call mark(), even with diagnostics hidden.
    // Allocate counters only for an active reader and drop them on close.
    const idleMark=opts.profile===true ? function(){} : undefined;
    let sections=null;
    // Only the registered PlayCanvas app owns time and presentation data.
    let frameApp=null, binding=null, updateEvent=null, destroyEvent=null, cancelPreparation=null;
    let running=false, paused=false, disposed=false;
    let prevTime=null, elapsed=0, consecutiveSlowFrames=0;
    var adaptive = opts.adaptive !== false;
    var clock = {
      requestRender:opts.requestRender===true, telemetry:emitTelemetry,
      get active(){return running && !disposed && !suspended();},
      adaptive,
      get sample(){return !!onSlowFrame || sampleTimer!==null;},
      syncProfile:function(active){
        if (idleMark && active && this.active && (showGpuTimings || (frameReports && emitTelemetry) || sampleTimer!==null))
          sections ??= frameSections(nowMs);
        else sections=null;
        return !!sections;
      },
      contribute:function(metrics){
        if (!sections) return;
        const times=sections.stats();
        for (const key of Object.keys(times)) if (times[key]!=null)
          metrics[key]=(metrics[key] || 0)+times[key];
        sections.reset();
      },
      reset:function(){
        resetTime();
        consecutiveSlowFrames=0;
        sections?.reset();
        syncEvents();
      }
    };
    function resetTime(){
      prevTime=null;
      pendingTime=actions=0;
      firstUpdate=true;
    }
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    // A local reader only needs history while polling. One timeout per
    // reader, renewed without rescheduling on every read or every frame.
    const sampleIdleMs=3000;
    let sampleTimer=null, renewedAt=null;
    function expireSample(){
      if (renewedAt!==null) {
        const remaining=sampleIdleMs-(nowMs()-renewedAt);
        renewedAt=null;
        if (remaining>0) {
          sampleTimer=setTimeout(expireSample,remaining);
          return;
        }
      }
      sampleTimer=null;
      if (binding && clock.active) binding.syncLoop(clock);
    }
    function getStats(options) {
      if ((!onSlowFrame || idleMark) && binding) {
        if (sampleTimer===null) {
          sampleTimer=setTimeout(expireSample,sampleIdleMs);
          if (clock.active) binding.syncLoop(clock);
        } else renewedAt=nowMs();
      }
      const samples=binding?.frames;
      const stats=options?.percentiles===true ? samples?.read() : samples?.latest;
      return {
        ...engineStats(frameApp),
        ...(sections ? sections.stats() : {}),
        fps: samples?.fps ?? 0,
        avgFrameMs: Math.round((samples?.average ?? 16.67) * 100) / 100,
        lastFrameMs: Math.round((samples?.last ?? 0) * 100) / 100,
        droppedFrames: binding?.missed ?? 0,
        longFrameCount: binding?.longFrames ?? 0,
        frameIntervalP50Ms: stats?.frameIntervalP50Ms ?? null,
        frameIntervalP95Ms: stats?.frameIntervalP95Ms ?? null,
        worstFrameIntervalMs: stats?.worstFrameIntervalMs ?? null,
        cpuSubmissionMs: binding?.native.prep ?? null,
        gpuElapsedMs: frameApp ? gpuFrameTime(frameApp) : null,
        paused: hostPaused || suspended(),
        running: isRunning(),
        elapsed: elapsed
      };
    }
    function suspended() {
      return paused || (pauseOnHidden && pageHidden);
    }
    // A host hold stops execution without changing which loops own the scene.
    function isRunning() {
      return running && !disposed && !hostPaused && !suspended();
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
          if (!isRunning() || frameApp.timeScale===0 ||
              frameApp.graphicsDevice?.contextLost || event?.event?.repeat) return;
          const bits=map(event);
          if (isRunning()) actions|=bits;
        }));
      }
      listen(frameApp.keyboard,'keydown');
      listen(frameApp.keyboard,'keyup');
      listen(frameApp.mouse,'mousedown');
      listen(frameApp.mouse,'mouseup');
      window.addEventListener('blur',clearActions);
    }
    function cancel() {
      updateEvent?.off();
      updateEvent=null;
      if (inputHandles) {
        for (const handle of inputHandles) handle.off();
        inputHandles=null;
        window.removeEventListener('blur',clearActions);
      }
      clearActions();
    }
    function frame(value) {
      if (!isRunning()) return;
      const first=firstUpdate;
      const delta=first ? 0 : Math.min(nativeLimit,Math.max(0,value));
      firstUpdate=false;
      // Read transient edges once per update, even on a skipped presentation.
      // Carry optional action bits to exactly one simulation step or draw.
      if (input) {
        const bits=input(delta);
        if (!isRunning()) return;
        actions|=bits;
      }
      if (frameApp.timeScale===0) actions=pendingTime=0;
      else pendingTime+=delta;
      if (simulation) {
        if (first) simulation.reset();
        if (delta>0) simulation.update(delta);
        if (!isRunning()) return;
      }
      if (adaptive && !binding.due) return;
      const dt=Math.min(nativeLimit,pendingTime);
      pendingTime=0;
      if (onSlowFrame) {
        const rawMs=prevTime===null ? 0 : binding.time-prevTime;
        prevTime=binding.time;
        if (rawMs>(slowFrameMs || Math.max(34,frameBudget()*1.5))) {
          if (++consecutiveSlowFrames>=slowFrameBurstLimit) {
            consecutiveSlowFrames=0;
            try { onSlowFrame(getStats()); } catch (_e) {}
          }
        } else consecutiveSlowFrames=0;
      }
      if (!isRunning()) return;
      elapsed += dt;
      var draw;
      const alpha=simulation?.getAlpha(), drawActions=simulation ? 0 : takeActions();
      const current=sections;
      if (current) {
        current.begin(nowMs());
        try {draw=tick(dt,elapsed,current.mark,alpha,drawActions);}
        finally {current.end();}
      } else draw=tick(dt,elapsed,idleMark,alpha,drawActions);
      if (clock.requestRender && draw!==false && isRunning()) binding.requestDraw();
    }
    // The host suspends all clocks without changing which ones the game
    // paused. Release only our event handles and leave native UI updates live.
    function syncEvents() {
      if (!isRunning()) cancel();
      else if (!updateEvent) {
        bindInput();
        updateEvent=frameApp.on('update',frame);
      }
    }
    function syncSchedule() {
      binding?.syncLoop(clock);
      clock.reset();
    }
    function notifyVisibility(){opts.onVisibilityChange(pageHidden);}
    if (typeof opts.onVisibilityChange==='function')
      visibilityObservers.add(notifyVisibility);
    async function prepare(app,stage,signal) {
      const owner=!disposed && !cancelPreparation && !running && typeof stage==='function' && bindingFor(app);
      if (!owner)
        throw Error('Prepare a stopped loop with an active PlayCanvas app and a staging callback.');
      const device=app.graphicsDevice;
      if (signal?.aborted || !device || device.contextLost) throw Error('Scene preparation interrupted.');
      // Each attempt owns its hold and listeners. A cancelled load or native
      // precompile may finish after the next attempt has already started.
      return new Promise((resolve,reject)=>{
        const controller=new AbortController();
        const destroyed=app.once('destroy',interrupt);
        const lost=device.once('devicelost',interrupt);
        function release(){
          if (cancelPreparation!==interrupt) return false;
          cancelPreparation=null;
          destroyed.off();
          lost.off();
          signal?.removeEventListener('abort',interrupt);
          owner.stage(-1);
          return true;
        }
        function interrupt(){
          if (!release()) return;
          reject(Error('Scene preparation interrupted.'));
          controller.abort();
        }
        function current(){
          if (cancelPreparation!==interrupt) return false;
          if (bindingFor(app)===owner && app.graphicsDevice===device && !device.contextLost) return true;
          interrupt();
          return false;
        }
        async function load(){
          owner.stage(1);
          if (!current()) return;
          await stage(app,controller.signal);
          if (!current()) return;
          const warmed=await prewarmShaders(app,app.scene,opts,controller.signal);
          if (current() && release()) resolve(warmed);
        }
        cancelPreparation=interrupt;
        signal?.addEventListener('abort',interrupt,{once:true});
        load().catch(error=>{
          if (!release()) return;
          // Promise.all rejects on the first failure. Stop siblings that
          // still hold a broker slot before the caller starts another stage.
          controller.abort();
          reject(error);
        });
      });
    }
    function start(app) {
      if (disposed || running) return;
      if (cancelPreparation) throw Error('Wait for scene preparation before starting.');
      const next=bindingFor(app);
      if (!next) throw Error('Call loop.start(app) with an initialized PlayCanvas application.');
      frameApp=app;
      binding=next;
      destroyEvent=app.once('destroy',stop);
      if (adaptive) adaptiveLoops++;
      running=true;
      syncSchedule();
    }
    function stop() {
      cancelPreparation?.();
      if (running && adaptive) adaptiveLoops--;
      running=false;
      cancel();
      binding?.syncLoop(clock,true);
      if (sampleTimer!==null) clearTimeout(sampleTimer);
      sampleTimer=renewedAt=null;
      sections=null;
      destroyEvent?.off();
      destroyEvent=frameApp=binding=null;
    }
    function pause() {
      if (disposed || paused) return;
      paused = true;
      syncSchedule();
    }
    function resume() {
      if (disposed || !paused) return;
      paused = false;
      syncSchedule();
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      stop();
      visibilityObservers.delete(notifyVisibility);
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({
      prepare: prepare,
      start: start,
      stop: stop,
      pause: pause,
      resume: resume,
      getStats: getStats,
      isRunning,
      dispose: dispose
    });
  }
`,
  observeViewport: `
  // A managed application owns its backing store. Report what PlayCanvas
  // actually allocated, including rounding, browser DPR and device limits.
  function observeApplication(app, binding, onResize, opts) {
    const device=app.graphicsDevice, canvas=device.canvas;
    const sized=independentlySized(canvas);
    if (!binding.resolution || (!sized && !opts.autoFallback) || binding.viewport)
      throw Error('Use one observer per application and set the canvas size in CSS.');
    const maxSize=Math.min(8192,device.maxTextureSize || 4096);
    const priorMode=app.resolutionMode, priorWidth=canvas.width, priorHeight=canvas.height;
    const priorRatio=device.maxPixelRatio;
    let closed=false, measuring=false, last=null, densityQuery=null, resizeFailed=false;
    const {RESOLUTION_AUTO,RESOLUTION_FIXED}=binding.library;
    const view=binding.viewport={maxDpr:2,maxDimension:maxSize,maxPixels:Infinity,scale:1,adaptive:sized,
      mode:priorMode,resize,defer};
    // A CSS-sized canvas with an observer needs no per-draw AUTO check.
    // Keep PlayCanvas AUTO available when a resize cannot be observed.
    function resize(scene){
      if (closed || app.xr?.active || view.mode!==app.resolutionMode) return;
      // An unverified CSS size could depend on the backing store itself.
      // Keep native sizing and resize notifications without scaling its DPR.
      if (!sized) {
        if (view.mode!==RESOLUTION_AUTO) {
          view.mode=RESOLUTION_AUTO;
          app.setCanvasResolution(view.mode);
        } else app.updateCanvasSize();
        return;
      }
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
      if (!sized) return false;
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
      // Synchronous setup and explicit measurements can report errors to
      // their caller. An observer must never interrupt native event delivery.
      try {onResize(last);resizeFailed=false;}
      catch (error) {
        if (force) throw error;
        if (!resizeFailed) emitSdkDiagnostic({stage:'render',code:'unknown_error',severity:'warn',
          safeNote:'The game could not handle a viewport resize.'});
        resizeFailed=true;
      }
      return last;
    }
    function measure(force){
      if (closed) return null;
      measuring=true;
      try {binding.apply();} finally {measuring=false;}
      return deferred ? null : report(force);
    }
    // A fixed backing store is cleared by a resize. On demand-driven
    // scenes, retain the last image across skipped frames and coalesce
    // browser chrome, density and orientation changes into the next draw.
    let pendingResize=null, deferred=false;
    // While a scene is unavailable, presets and limits can change repeatedly.
    // Retain the last image and read only the latest options at the next draw.
    function defer(){
      if (opts.resizeOnDraw && last && (pageHidden || device.contextLost)) {
        deferred=true;
        pendingResize??=app.on('framerender',resizeOnDraw);
      }
      return deferred;
    }
    function resizeOnDraw(){
      if (closed || pageHidden || device.contextLost || app.xr?.active || !(app.autoRender || app.renderNextFrame)) return;
      pendingResize.off();
      pendingResize=null;
      deferred=false;
      measure(false);
    }
    function changed(){
      if (closed) return;
      if (fixed && opts.resizeOnDraw && last?.width && last?.height) pendingResize??=app.on('framerender',resizeOnDraw);
      else measure(false);
    }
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
      pendingResize?.off();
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
    const fixed=sized && observer && RESOLUTION_FIXED!=null && typeof device.resizeCanvas==='function';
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

  function observeViewport(app,onResize,options={}) {
    const binding=bindingFor(app);
    if (!binding || typeof onResize!=='function')
      throw Error('Provide an initialized PlayCanvas application and a resize callback.');
    return observeApplication(app,binding,onResize,options);
  }
`,
  createSettings: `const createSettings=${createSettings.toString()};\n`,
  createFixedStep: `const createFixedStep=${createFixedStep.toString()};\n`,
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
  ${TRACKED_RESOURCE_SOURCE}
  function createResourceTracker(options) {
    return resourceTracker(options);
  }
  function resourceTracker(options,onRetired) {
    var opts = options || {};
    memoryBudget=workingSetLimit();
    var autoTrim=opts.autoTrim!==false;
    var requestedBytes = Number(opts.maxBytes);
    var maxBytes = Number.isFinite(requestedBytes) && requestedBytes > 0 ? Math.max(1024 * 1024, Math.min(16 * 1024 * 1024 * 1024, Math.floor(requestedBytes))) : memoryBudget;
    var requestedEntries = Number(opts.maxEntries);
    var maxEntries = Number.isFinite(requestedEntries) && requestedEntries > 0 ? Math.max(4, Math.min(4096, Math.floor(requestedEntries))) : 256;
    var entries = new Map();
    var inflight = new Map();
    var pinnedKeys = new Set();
    if (!globalUsage) {
      globalUsage=allocationLedger();
      resident=new Map();
    }
    const usage=allocationLedger();
    var disposed = false;
    const idle=idleList();

    function normalizeCategory(raw) {
      if (raw === 'encoded' || raw === 'decoded' || raw === 'gpu' || raw === 'audio' || raw === 'url' || raw === 'worker') {
        return raw;
      }
      return 'decoded';
    }

    function setProtected(entry,active){
      if (entry.protected===active) return;
      entry.protected=active;
      if (active) protectResource(entry);
      usage.protect(entry,active);
    }
    function addRefs(entry,count){
      if (!entry.refs) setProtected(entry,true);
      entry.refs+=count;
      return entry.resource;
    }
    function account(entry,asset){
      entry.allocation=usage.add(entry);
      setProtected(entry,true);
      rememberResource(entry,asset);
    }
    function unaccount(entry,automatic){
      setProtected(entry,false);
      usage.remove(entry);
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
      if (!entry || !canEvict(entry)) return;
      if (!entry.queue && autoTrim) entry.group.blocked--;
      idle.touch(entry);
      if (autoTrim) scheduleIdle(entry.group);
    }
    function evictUnused(limit=maxBytes,automatic=true) {
      while ((usage.total>limit || entries.size>maxEntries) && idle.first) {
        if (!evict(idle.first,automatic)) break;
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
      const parts=native && resource?.type==='container' ? modelAllocations(resource) : null;
      if (native && !parts && !(rawBytes>0)) rawBytes=Number(allocationSize(resource,value));
      var bytes = Number.isFinite(rawBytes) && rawBytes > 0 ? Math.min(16 * 1024 * 1024 * 1024, Math.floor(rawBytes)) : 0;
      var entry = {
        key:k, resource:resource, bytes:bytes, category:category, parts,
        gpuGeneration: meta && typeof meta.gpuGeneration === 'number' ? Math.floor(meta.gpuGeneration) : null,
        refs:existing ? existing.refs+1 : 1,
        disposer: meta && typeof meta.disposer === 'function' ? meta.disposer : null,
        autoTrim, evict, invalidate, protected:false
      };
      if (onRetired) entry.variant=meta.variant;
      entry.handle=value!==resource;
      entry.identity=value!==null && (typeof value==='object' || typeof value==='function') ||
        (typeof value==='string' && value.startsWith('blob:')) ? value : entry;
      entries.set(k,entry);
      account(entry,asset);
      if (existing) unaccount(existing,false);
      evictUnused();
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
      if (releaseOpts && releaseOpts.immediate && evict(entry,false)) return true;
      markIdle(entry);
      evictUnused();
      return true;
    }

    function pin(key) {
      var k = String(key);
      pinnedKeys.add(k);
      var entry = entries.get(k);
      if (entry) setProtected(entry,true);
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

    function disposeAll() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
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
        var before = usage.total;
        evictUnused(Math.min(maxBytes, targetBytes),false);
        return Math.max(0, before - usage.total);
      },
      invalidateGpu: invalidateGpu,
      dispose: disposeEntry,
      disposeAll: disposeAll,
      get: function(key) {
        var hit = entries.get(String(key));
        if (hit && hit.queue) markIdle(hit);
        return hit ? hit.resource : null;
      },
      // Private world lookups must not refresh idle entries or acquire a ref.
      ...(onRetired ? {
        peek:key=>entries.get(key),
        // Move a live world claim aside without retaining, unloading or
        // recounting its native allocation. Only the streamer owns these keys.
        moveLive(from,to){
          const entry=entries.get(from);
          entries.delete(from);
          entry.key=to;
          entries.set(to,entry);
        },
      } : {}),
      listKeys: function() { return Array.from(entries.keys()); },
      get trackedBytes(){return usage.total;},
      getStats: function() {
        return {
          entryCount: entries.size,
          pendingLoads: inflight.size,
          trackedBytes: usage.total,
          memoryPressure: memoryPressure,
          autoTrim: autoTrim,
          pinnedBytes: usage.pinned,
          decodedEstimatedBytes: usage.total-usage.bytes.gpu,
          gpuEstimatedBytes: usage.bytes.gpu,
          categoryBytes: {...usage.bytes},
          maxBytes: maxBytes,
          disposed: disposed
        };
      }
    });
  }
`,
  createObjectPool: guestFunction('createObjectPool',createObjectPool,true),
  attachContextLossHandler: `
  function attachContextLossHandler(target, handlers) {
    var h = handlers || {};
    var disposed = false;
    var generation = 1;
    var restoring = false;
    var rebuilding = false;
    var recoveryFailed = false;
    let pendingResume=0;

    function runSafe(fn, a, b) {
      if (typeof fn !== 'function') return undefined;
      return fn(a, b);
    }

    function onLost(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (disposed) return;
      generation++;
      pendingResume=0;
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

    function current(gen) {return !disposed && gen===generation;}
    function resumeLoop() {
      if (!pendingResume || pageHidden || !current(pendingResume)) return;
      const gen=pendingResume;
      pendingResume=0;
      runSafe(h.onResumeLoop,gen);
    }
    function onRestored(ev) {
      if (disposed || !restoring || rebuilding) return;
      const gen=generation;
      rebuilding=true;
      runSafe(h.onRestoring,gen);
      function restored(){
        if (!current(gen)) return;
        restoring=rebuilding=recoveryFailed=false;
        pendingResume=gen;
        resumeLoop();
        if (!current(gen)) return;
        emitSdkDiagnostic({code:37442,stage:'recovery',severity:'info',recoveryStatus:'restored'});
        runSafe(h.onRestored,ev,gen);
      }
      if (typeof h.onRebuildResources!=='function') return restored();
      Promise.resolve().then(()=>{
        // Loss or disposal may have happened before the queued rebuild ran.
        if (current(gen)) return h.onRebuildResources(gen,ev);
      }).then(restored,error=>{
        if (!current(gen)) return;
        restoring=rebuilding=false;
        recoveryFailed=true;
        emitSdkDiagnostic({code:'context_restore_failed',stage:'recovery',severity:'error',recoveryStatus:'failed'});
        runSafe(h.onRestoreFailed,error,gen);
      });
    }

    function onPageHide(ev) {
      if (disposed) return;
      runSafe(h.onPause, Boolean(ev && ev.persisted));
    }

    function onVisibilityChange(restored) {
      if (disposed) return;
      if (pageHidden) runSafe(h.onPause, false);
      else if (!restoring && !recoveryFailed) {
        resumeLoop();
        if (!disposed && !restoring) runSafe(h.onResume, restored);
      }
    }

    var device = target && playCanvasDevice(target);
    if (!device) throw Error('Pass a PlayCanvas application or graphics device for recovery.');
    device.on('devicelost',onLost);
    device.on('devicerestored',onRestored);
    device.once('destroy',dispose);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', onPageHide);
    }
    visibilityObservers.add(onVisibilityChange);
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof untrack==='function') untrack();
      pendingResume=0;
      restoring=rebuilding=false;
      device.off('devicelost',onLost);
      device.off('devicerestored',onRestored);
      device.off('destroy',dispose);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
      }
      visibilityObservers.delete(onVisibilityChange);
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
    if (typeof Worker !== 'function' || typeof __createTrackedWorker!=='function') {
      throw new Error('Web Workers are unavailable in this runtime.');
    }
    var src = String(scriptOrBlobUrl || '');
    if (src.startsWith('blob:')) return __createTrackedWorker(src,workerOptions);
    if (new RegExp('^(?:https?:|data:|javascript:|/|\\\\.{1,2}/)', 'i').test(src.trim()))
      throw new Error('External or relative Worker script URLs are blocked inside the sandbox.');
    const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
    return __createTrackedWorker(url,workerOptions,true);
  }
`,
};
