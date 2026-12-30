import { sceneFeatures, type SceneType } from '../playCanvasTemplate';
import * as PlayCanvas from 'playcanvas';
import { EventHandler } from 'playcanvas';
import { buildGuestSdkFactoryCode } from '../universal/guestSdkSource';
import { UNIVERSAL_SDK_EXPORTS } from '../universal/universalSdkContract';
import { buildGuestCleanupHostScript } from '../universal/sandboxBootstrap';

export function testSdkFactory(imports:readonly string[]=UNIVERSAL_SDK_EXPORTS) {
  return buildGuestSdkFactoryCode(imports,Object.keys(PlayCanvas));
}

export function loadGuestSdkInMockEnv(overrides: {
  imports?:readonly string[];
  deviceMemory?: number;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
  withWorkerMock?: boolean;
  failWorker?: boolean;
  clockRead?: () => void;
  telemetry?: boolean;
  launch?: string;
  observer?: unknown;
  assetSource?: string;
  mapType?: MapConstructor;
  floatType?: Float64ArrayConstructor;
  byteType?: Uint8ArrayConstructor;
} = {}) {
  const cleanups: Array<() => void> = [];
  const docListeners = new Map<string, Set<(ev?: unknown) => void>>();
  const winListeners = new Map<string, Set<(ev?: unknown) => void>>();
  let hidden = false, visibilityReads=0;
  let now = 0;
  let rafSeq = 1;
  let probes = 0;
  const rafQueue = new Map<number, (ts: number) => void>();
  const createdWorkers: Array<{ url: string; terminated: boolean; terminate(): void }> = [];
  const revokedUrls: string[] = [];
  let blobUrlSeq = 1;

  const mockDocument = {
    get hidden() {
      visibilityReads++;
      return hidden;
    },
    addEventListener(type: string, fn: (ev?: unknown) => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev?: unknown) => void) {
      docListeners.get(type)?.delete(fn);
    },
    createElement(tag: string) {
      if (tag !== 'canvas') return {};
      probes++;
      return {};
    },
  };

  const mockWindow: Record<string, unknown> = {
    name: overrides.launch,
    __STUDYVERSE_REPORT_DIAGNOSTIC__: overrides.telemetry===false ? undefined : () => true,
    parent: {},
    devicePixelRatio: overrides.devicePixelRatio ?? 2,
    AudioContext: function MockAudioContext() {},
    __STUDYVERSE_REGISTER_CLEANUP__: (fn: () => void) => cleanups.push(fn),
    addEventListener(type: string, fn: (ev?: unknown) => void) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev?: unknown) => void) {
      winListeners.get(type)?.delete(fn);
    },
  };

  const mockNavigator: Record<string, unknown> = {};
  if (overrides.deviceMemory !== undefined) mockNavigator.deviceMemory = overrides.deviceMemory;
  if (overrides.hardwareConcurrency !== undefined) {
    mockNavigator.hardwareConcurrency = overrides.hardwareConcurrency;
  }

  const MockURL = {
    createObjectURL: () => `blob:null/mock-${blobUrlSeq++}`,
    revokeObjectURL: (url: string) => {
      revokedUrls.push(url);
    },
  };

  const MockWorker = overrides.withWorkerMock
    ? function MockWorkerCtor(this: Record<string, unknown>, url: string) {
        if (overrides.failWorker) throw Error('Worker creation failed');
        const w = {
          url,
          terminated: false,
          terminate() {
            w.terminated = true;
          },
        };
        createdWorkers.push(w);
        return w;
      }
    : undefined;

  const factoryFn = new Function(
    'window',
    'document',
    'navigator',
    'performance',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'URL',
    'Blob',
    'Worker',
    'ResizeObserver',
    'Map',
    'Float64Array',
    'Uint8Array',
    `
    const globalThis = window;
    if (Worker) globalThis.Worker = Worker;
    ${buildGuestCleanupHostScript(true)}
    ${overrides.assetSource || ''}
    if (globalThis.Worker) Worker = globalThis.Worker;
    const mod = { exports: {} };
    const factory = ${testSdkFactory(overrides.imports)};
    const bindPlayCanvas=factory(mod);
    return { bindPlayCanvas, sdk: mod.exports, runCleanups: runRegisteredSdkCleanups, cleanupCount:()=>__sdkCleanups.size, Worker: globalThis.Worker };
    `
  );

  const res = factoryFn(
    mockWindow,
    mockDocument,
    mockNavigator,
    { now: () => {overrides.clockRead?.();return now;} },
    (cb: (ts: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    },
    (id: number) => {
      rafQueue.delete(id);
    },
    MockURL,
    function MockBlob(parts: unknown[], opts?: { type?: string }) {
      return { parts, type: opts?.type ?? '' };
    },
    MockWorker,
    overrides.observer,
    overrides.mapType ?? Map,
    overrides.floatType ?? Float64Array,
    overrides.byteType ?? Uint8Array
  );

  return {
    mockWindow,
    get time(){return now;},
    probes: () => probes,
    applyGraphics(mode: string, advanced = {}, profileGpu=false, suspended=false, gameMode=false, menuStats=false) {
      const response={closed:false,reply:undefined as unknown};
      const event = {source:mockWindow.parent, data:{type:'STUDYVERSE_GRAPHICS_PRESET', mode, advanced, profileGpu, suspended, gameMode, menuStats},
        ports:[{postMessage(value:unknown) {response.reply=value;}, close() {response.closed=true;}}]};
      winListeners.get('message')?.forEach(fn => fn(event));
      return response;
    },
    pendingFrames: () => rafQueue.size,
    cleanupCount: res.cleanupCount as () => number,
    sdk: res.sdk as Record<string, any>,
    bindPlayCanvas: res.bindPlayCanvas as (pc:object)=>any,
    runCleanups: res.runCleanups as () => void,
    TrackedWorker: res.Worker as new (url: string) => unknown,
    cleanups,
    createdWorkers,
    revokedUrls,
    get visibilityReads(){return visibilityReads;},
    visibilityListeners:()=>[docListeners.get('visibilitychange')?.size,winListeners.get('pageshow')?.size],
    restorePage(next:boolean){
      hidden=next;
      winListeners.get('pageshow')?.forEach(fn=>fn({persisted:true}));
    },
    setHidden(next: boolean) {
      hidden = next;
      docListeners.get('visibilitychange')?.forEach((fn) => fn());
    },
    stepRaf(deltaMs: number) {
      now += deltaMs;
      const batch = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of batch) cb(now);
    },
  };
}

export function performanceApp(env=loadGuestSdkInMockEnv({launch:'sv-game:default:warm'})) {
  const profiler={enabled:false};
  const device=Object.assign(new EventHandler(), {
    canvas:{style:{width:'100%',height:'100%'}}, deviceType:'webgl2', maxPixelRatio:1, maxSamples:4,
    extDisjointTimerQuery:true, gpuProfiler:profiler, maxTextureSize:4096, contextLost:false,
  });
  class App extends EventHandler {
    graphicsDevice=device;
    resolutionMode='auto';
    frameRequestId=1;
    scene={};
    autoRender=true;
    renderNextFrame=false;
    compiled=0;
    draws=0;
    updateCanvasSize(){}
    stats={frame:{renderStart:0},vramTotalBytes:0,cpuUpdateTime:1,cpuRenderTime:1,gpuFrameTime:undefined as number|undefined};
    async precompile({frustumCulling=false}={}){this.compiled++;this.fire('precompile:start');}
    render(){this.stats.frame.renderStart=env.time;this.fire('prerender');this.draws++;this.fire('postrender');}
    step(ms:number) {
      env.stepRaf(ms);
      this.fire('frameupdate',ms);
      this.fire('update',ms/1000);
      this.fire('framerender');
      if (this.autoRender || this.renderNextFrame) this.render();
      this.renderNextFrame=false;
      this.fire('frameend');
    }
  }
  const pc=env.bindPlayCanvas({AppBase:App, RESOLUTION_AUTO:'auto', RESOLUTION_FIXED:'fixed',
    SHADOWUPDATE_NONE:0, SHADOWUPDATE_THISFRAME:1, SHADOWUPDATE_REALTIME:2});
  const app:App=new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  return {...env,app,device,profiler};
}

export function nativeAppTest(assetSource='',deviceType:'webgl2'|'webgpu'='webgl2',byteType?:Uint8ArrayConstructor) {
  const env=loadGuestSdkInMockEnv({assetSource,byteType});
  const pc=env.bindPlayCanvas(PlayCanvas);
  // Use native systems and resource handlers with a CPU-only test device.
  const device=new PlayCanvas.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:deviceType});
  device.disableParticleSystem=false;
  const create=(options={})=>initializeNativeApp(env.sdk,pc,device,options);
  return {...env,pc,device,create};
}

export function initOptions(sdk:any,pc:any,options:any):PlayCanvas.AppBase {
  const app=new pc.AppBase(options.graphicsDevice.canvas);
  app.init(options);
  sdk.registerPlayCanvasApp(app);
  return app;
}

// Native fixtures can install additional systems independently of the starter.
export function initializeNativeApp(sdk:any,pc:any,device:any,options:any={}):PlayCanvas.AppBase {
  const type:SceneType=options.scene ?? (options.unlit ? 'unlit' : 'lit');
  const {systems,handlers}=sceneFeatures(type);
  if(options.sprites){
    systems.push('SpriteComponentSystem');
    handlers.push('TextureAtlasHandler','SpriteHandler');
  }
  if(options.particles) systems.push('ParticleSystemComponentSystem');
  if(options.animation){
    systems.push('AnimComponentSystem');
    handlers.push('AnimationHandler','AnimClipHandler','AnimStateGraphHandler');
  }
  if(options.audio){
    systems.push('AudioListenerComponentSystem','SoundComponentSystem');
    handlers.push('AudioHandler');
  }
  const settings=Object.assign(new pc.AppOptions(),{
    devtools:false,graphicsDevice:device,keyboard:options.keyboard,
    soundManager:options.soundManager ?? (options.audio ? new pc.SoundManager() : undefined),
    batchManager:options.batching ? pc.BatchManager : undefined,
    componentSystems:[...new Set([...systems.map(k=>pc[k]),...(options.componentSystems ?? [])])],
    resourceHandlers:[...new Set([...handlers.map(k=>pc[k]),...(options.resourceHandlers ?? [])])]
  });
  const app=initOptions(sdk,pc,settings);
  if(!app.systems.light){
    if(device.deviceType==='webgl2') app.scene.clusteredLightingEnabled=false;
    else app.scene.lighting.shadowsEnabled=false;
  }
  return app;
}
