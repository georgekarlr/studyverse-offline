import { testSdkFactory, initOptions, initializeNativeApp } from './playCanvasHarness';
import { test } from 'node:test';
import * as PlayCanvas from 'playcanvas';
import { EventHandler } from 'playcanvas';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  DEFAULT_CONSERVATIVE_WORKING_SET_BYTES,
  LOW_MEMORY_WORKING_SET_BYTES,
  computeConservativeRuntimeBudget,
  estimateAudioDecodedBytes,
  estimateImageDecodedBytes,
  estimateMeshAllocationBytes,
  evaluateProjectResourceDiagnostics,
} from '../universal/resourceBudget';
import {
  UNIVERSAL_SDK_EXPORTS,
  UNIVERSAL_SDK_SERVICES,
} from '../universal/universalSdkContract';
import { FRAME_TOOLS_SOURCE } from '../universal/frameToolsSource';
import { loadGuestSdkInMockEnv, nativeAppTest, performanceApp } from './playCanvasHarness';
import { buildGuestPolicyAndDiagnosticsScript } from '../universal/sandboxBootstrap';
import { resolveModuleGraph } from '../universal/moduleGraphResolver';
import { SANDBOX_CSP_POLICY, buildSandboxCspPolicy } from '../sandboxPolicy';
import {
  DEFAULT_SANDBOX_EXPECTED_ORIGIN,
  MAX_RUNTIME_CONSOLE_MESSAGES,
  createRuntimeMessageSession,
} from '../runtimeMessageGate';
import { createRuntimeContext } from '../prepareRuntime';
import {
  ASSET_BROKER_PROTOCOL_VERSION,
  attachScopedAssetBroker,
  createMemoryAssetByteSource,
  type ScopedAssetBrokerHostBus,
  type ScopedAssetBrokerTargetWindow,
} from '../assets/scopedAssetBroker';
import { buildGuestAssetRuntimeScript } from '../assets/guestAssetRuntime';
import { validateProjectFiles } from '../../multiFileBundler';

test('P08.01: capability detection never fabricates RAM/VRAM and bounds budgets conservatively', () => {
  const unknownBudget = computeConservativeRuntimeBudget({
    deviceMemoryGiB: null,
    hardwareConcurrency: null,
    maxTextureSize: null,
    devicePixelRatio: 3,
  });
  assert.equal(unknownBudget.memoryHintAvailable, false);
  assert.equal(unknownBudget.workingSetBudgetBytes, DEFAULT_CONSERVATIVE_WORKING_SET_BYTES);
  assert.equal(unknownBudget.recommendedMaxDpr, 2);
  assert.equal(unknownBudget.recommendedMaxTextureSize, 2048);

  const lowMemBudget = computeConservativeRuntimeBudget({
    deviceMemoryGiB: 2,
    hardwareConcurrency: 2,
    maxTextureSize: 8192,
    devicePixelRatio: 3,
  });
  assert.equal(lowMemBudget.memoryHintAvailable, true);
  assert.equal(lowMemBudget.workingSetBudgetBytes, LOW_MEMORY_WORKING_SET_BYTES);
  assert.equal(lowMemBudget.recommendedMaxDpr, 1.5);
  assert.equal(lowMemBudget.recommendedMaxTextureSize, 2048);

  assert.equal(estimateImageDecodedBytes(1024, 1024, 4), 4 * 1024 * 1024);
  assert.equal(
    estimateMeshAllocationBytes({ vertexCount: 1000, indexCount: 3000, bytesPerVertex: 32 }),
    1000 * 32 + 3000 * 4
  );
  assert.equal(estimateAudioDecodedBytes({ byteLength: 100_000, mimeType: 'audio/ogg' }), 900_000);

  // Guest SDK detectCapabilities returns null when navigator.deviceMemory / WebGL absent
  const noHintEnv = loadGuestSdkInMockEnv({
    deviceMemory: undefined,
    devicePixelRatio: 3,
  });
  const unknownCaps = noHintEnv.sdk.detectCapabilities();
  assert.equal(unknownCaps.deviceMemoryGiB, null);
  assert.equal(unknownCaps.hardwareConcurrency, null);
  assert.equal(unknownCaps.maxTextureSize, null);
  assert.equal(unknownCaps.webgl2, false);
  assert.equal(unknownCaps.recommendedMaxDpr, 2);
  assert.equal(unknownCaps.workingSetBudgetBytes, DEFAULT_CONSERVATIVE_WORKING_SET_BYTES);
  assert.equal(Object.prototype.hasOwnProperty.call(unknownCaps, 'vramBytes'), false);
});

test('P08.01: observeViewport preserves aspect ratio under the hardware texture limit', () => {
  const env = performanceApp();
  const {sdk,app,device} = env;
  const element=Object.assign(device.canvas,{clientWidth:2000,clientHeight:1500,width:1,height:1});
  device.maxTextureSize=1024;
  app.updateCanvasSize=()=>{
    element.width=Math.floor(element.clientWidth*device.maxPixelRatio);
    element.height=Math.floor(element.clientHeight*device.maxPixelRatio);
    device.fire('resizecanvas');
  };
  assert.throws(()=>sdk.observeViewport(element,()=>{}),/PlayCanvas/);
  const sizes: number[][] = [];
  const viewport = sdk.observeViewport(
    app,
    ({ backingWidth, backingHeight }: { backingWidth: number; backingHeight: number }) => {
      sizes.push([backingWidth, backingHeight]);
    },
    { maxDimension: 4096 }
  );
  // Rotate the same viewport, then shrink it below the hardware limit.
  element.clientWidth = 1500;
  element.clientHeight = 2000;
  viewport.measure();
  element.clientWidth = 320;
  element.clientHeight = 240;
  viewport.measure();
  viewport.dispose();
  assert.equal(env.probes(), 0);
  env.runCleanups();
  assert.deepEqual(sizes, [[1024, 768], [768, 1024], [640, 480]]);
});

test('P08.02 & P08.03: resource tracker, object pool, performance profile, loop stats, and context-loss handling', async () => {
  for (const name of UNIVERSAL_SDK_EXPORTS) {
    assert.equal(
      UNIVERSAL_SDK_SERVICES.some((s) => s.name === name),
      true,
      `Missing descriptor for ${name}`
    );
  }

  const env = loadGuestSdkInMockEnv({ deviceMemory: 8, devicePixelRatio: 2 });

  // Resource tracker: deduped load, LRU eviction under byte limit, auto-disposal on runCleanups
  const disposedTags: string[] = [];
  let loadCalls = 0;
  const tracker = env.sdk.createResourceTracker({ maxBytes: 1024 * 1024, maxEntries: 2 });
  const loader = async () => {
    loadCalls++;
    return {
      dispose() {
        disposedTags.push('texA');
      },
    };
  };
  const [a1, a2] = await Promise.all([
    tracker.acquire('texA', loader, { bytes: 400_000 }),
    tracker.acquire('texA', loader, { bytes: 400_000 }),
  ]);
  assert.equal(a1, a2);
  assert.equal(loadCalls, 1);

  tracker.retain('blobB', 'blob:null/temp-b', { bytes: 500_000 });
  tracker.release('texA');
  tracker.release('texA'); // refCount === 0, eligible for LRU
  tracker.retain(
    'audioC',
    {
      close() {
        disposedTags.push('audioC');
      },
    },
    { bytes: 300_000 }
  );
  assert.equal(disposedTags.includes('texA'), true);
  assert.equal(tracker.get('texA'), null);

  // Object pool
  const pool = env.sdk.createObjectPool(
    () => ({ x: 0, y: 0 }),
    {
      maxSize: 2,
      reset: (v: { x: number; y: number }) => {
        v.x = 0;
        v.y = 0;
      },
    }
  );
  const v1 = pool.acquire();
  v1.x = 99;
  pool.release(v1);
  const v2 = pool.acquire();
  assert.equal(v1, v2);
  assert.equal(v2.x, 0);
  assert.equal(pool.stats().reused, 1);

  // One profile supplies both reads and notifications without another clock.
  const tiers:string[]=[];
  const unsubscribe=env.sdk.onPerformanceProfileChange((profile:{tier:string})=>{
    assert.equal(profile,env.sdk.getPerformanceProfile());
    assert.ok(Object.isFrozen(profile));
    tiers.push(profile.tier);
  });
  env.applyGraphics('high');
  env.applyGraphics('ultra');
  env.applyGraphics('performance');
  unsubscribe();
  env.applyGraphics('auto');
  assert.deepEqual(tiers,['medium','high','low']);

  // Loop stats + slow frame callback + visibility pause
  let dtSum = 0;
  let slowNotified = 0;
  const loop = env.sdk.createLoop(
    (dt: number) => {
      dtSum += dt;
    },
    {
      maxDt: 0.05,
      slowFrameMs: 30,
      slowFrameBurstLimit: 2,
      onSlowFrame: () => {
        slowNotified++;
      },
    }
  );
  const {app}=performanceApp(env);
  loop.start(app);
  app.step(16);
  app.step(34);
  app.step(34);
  assert.equal(slowNotified, 1);
  assert.equal(loop.getStats().droppedFrames, 2);
  const beforeHidden = dtSum;
  env.setHidden(true);
  app.step(20);
  assert.equal(dtSum, beforeHidden);

  // PlayCanvas abstracts loss and recovery for both backends.
  for (const deviceType of ['webgl2', 'webgpu']) {
    const device = Object.assign(new EventHandler(), {deviceType});
    const events: string[] = [];
    env.sdk.attachContextLossHandler({graphicsDevice:device}, {
      onLost: () => events.push('lost'),
      onRestored: () => events.push('restored'),
      onRebuildResources: () => events.push('rebuild'),
    });
    device.fire('devicelost');
    device.fire('devicerestored');
    device.fire('devicerestored');
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(events, ['lost', 'rebuild', 'restored']);
    device.fire('destroy');
    assert.equal(device.hasEvent('devicelost'), false);
    assert.equal(device.hasEvent('devicerestored'), false);
  }

  // Cleanups terminate all active resources & listeners
  env.runCleanups();
  assert.equal(disposedTags.includes('audioC'), true);
  assert.equal(env.revokedUrls.includes('blob:null/temp-b'), true);
  assert.equal(loop.isRunning(), false);
});

test('P08.04 & P08.05: origin gate, console cap, worker termination, and broker integrity checks', { timeout: 5000 }, async () => {
  // Worker creation, external rejection, and cleanup termination
  const env = loadGuestSdkInMockEnv({ withWorkerMock: true });
  assert.throws(() => env.sdk.createWorker('https://evil.example/worker.js'), /blocked/i);
  assert.throws(() => env.sdk.createWorker('./worker.js'), /blocked/i);
  assert.throws(() => new env.TrackedWorker('https://evil.example/w.js'), /Blob Workers/i);

  const w = env.sdk.createWorker('self.onmessage = () => {};');
  assert.equal(env.createdWorkers.length, 1);
  assert.equal(env.createdWorkers[0].terminated, false);
  env.runCleanups();
  assert.equal(env.createdWorkers[0].terminated, true);
  assert.equal(env.revokedUrls.length >= 1, true);
  void w;

  // moduleGraphResolver treats SDK createWorker() as requiresWorkerBlob -> CSP worker-src blob:
  const sdkWorkerGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import { createWorker } from 'studyverse/sdk';\nexport function renderGame() { return createWorker('postMessage(1)'); }`,
      },
    ],
  });
  assert.equal(sdkWorkerGraph.requiresWorkerBlob, true);
  assert.equal(
    buildSandboxCspPolicy({ allowWorkerBlob: sdkWorkerGraph.requiresWorkerBlob }).includes('worker-src blob:;'),
    true
  );
  assert.equal(SANDBOX_CSP_POLICY.includes('worker-src'), false);

  // runtimeMessageGate origin validation + 200-message console cap
  const item = {
    item_type: 'flashcard' as const,
    content: { front: 'Q', back: 'A' },
    answer_key: { grading_policy: 'completion' as const },
  };
  const ctx = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'practice',
    moduleId: 'mod_sec',
    moduleName: 'Sec Mod',
    item,
    token: 'tok-sec-1',
  });
  const session = createRuntimeMessageSession({ context: ctx, item, initialPhase: 'active' });
  const fakeWin = {};

  assert.equal(DEFAULT_SANDBOX_EXPECTED_ORIGIN, 'null');
  const wrongOrigin = session.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'https://evil.example',
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok-sec-1', level: 'log', text: 'hi' },
  });
  assert.deepEqual(wrongOrigin, { accepted: false, reason: 'invalid_origin' });

  for (let i = 0; i < MAX_RUNTIME_CONSOLE_MESSAGES; i++) {
    const ok = session.handleMessage({
      source: fakeWin,
      expectedSource: fakeWin,
      origin: 'null',
      data: { type: 'STUDYVERSE_CONSOLE', token: 'tok-sec-1', level: 'info', text: `msg-${i}` },
    });
    assert.equal(ok.accepted, true);
  }
  const overCap = session.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'null',
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok-sec-1', level: 'info', text: 'msg-overflow' },
  });
  assert.deepEqual(overCap, { accepted: false, reason: 'console_limit_exceeded' });

  // Scoped asset broker SHA-256 integrity failure + onDiagnostic reporting
  const expectedGood = new TextEncoder().encode('trusted-mesh-bytes');
  const badBytes = new TextEncoder().encode('tampered-mesh-byte');
  const wrongSha = crypto.createHash('sha256').update(expectedGood).digest('hex');

  const source = {
    list: () => [
      {
        path: 'models/hero.bin',
        mimeType: 'application/octet-stream',
        byteLength: badBytes.byteLength,
        digest: wrongSha,
      },
    ],
    getDescriptor: (p: string) =>
      p === 'models/hero.bin'
        ? {
            path: 'models/hero.bin',
            mimeType: 'application/octet-stream',
            byteLength: badBytes.byteLength,
            digest: wrongSha,
          }
        : null,
    readBytes: async () => badBytes,
  };

  let busHandler: ((ev: MessageEvent) => void) | null = null;
  const emitBusMessage = (ev: Record<string, unknown>) => {
    busHandler?.(ev as unknown as MessageEvent);
  };
  const bus: ScopedAssetBrokerHostBus = {
    addEventListener: (_t, fn) => {
      busHandler = fn;
    },
    removeEventListener: () => {
      busHandler = null;
    },
  };
  const sentToGuest: Array<Record<string, unknown>> = [];
  const diagnostics: Array<{ level: string; msg: string }> = [];
  let notifyFirstReply: () => void;
  const firstReply = new Promise<void>(resolve => { notifyFirstReply = resolve; });
  const targetWindow: ScopedAssetBrokerTargetWindow = {
    postMessage(msg) {
      sentToGuest.push(msg as Record<string, unknown>);
      notifyFirstReply();
    },
  };

  const broker = attachScopedAssetBroker({
    getExpectedWindow: () => targetWindow,
    token: 'tok-asset-sec',
    source,
    hostWindow: bus,
    onDiagnostic: (level, msg) => diagnostics.push({ level, msg }),
  });

  emitBusMessage({
    origin: 'null',
    source: targetWindow,
    data: {
      version: ASSET_BROKER_PROTOCOL_VERSION,
      token: 'tok-asset-sec',
      type: 'STUDYVERSE_ASSET_REQUEST',
      requestId: 'req-1',
      path: 'models/hero.bin',
      mode: 'bytes',
    },
  });

  await firstReply;
  assert.equal(sentToGuest.length, 1);
  assert.equal(sentToGuest[0].type, 'STUDYVERSE_ASSET_ERROR');
  assert.equal(sentToGuest[0].code, 'integrity_failed');
  assert.equal(
    diagnostics.some((d) => d.level === 'error' && d.msg.includes('integrity verification')),
    true
  );

  // Traversal path triggers warning diagnostic and invalid_path
  emitBusMessage({
    origin: 'null',
    source: targetWindow,
    data: {
      version: ASSET_BROKER_PROTOCOL_VERSION,
      token: 'tok-asset-sec',
      type: 'STUDYVERSE_ASSET_REQUEST',
      requestId: 'req-2',
      path: '../secret.json',
      mode: 'text',
    },
  });
  assert.equal(sentToGuest[1].code, 'invalid_path');
  assert.equal(
    diagnostics.some((d) => d.level === 'warn' && d.msg.includes('unsafe asset path')),
    true
  );
  broker.dispose();

  // guestAssetRuntime exposes bounded stats
  const guestMem = createMemoryAssetByteSource([
    { path: 'assets/a.png', mimeType: 'image/png', byteLength: 4, bytes: new Uint8Array([1, 2, 3, 4]) },
  ]);
  const runtimeScript = buildGuestAssetRuntimeScript({
    tokenExpr: '"tok"',
    manifest: guestMem.list(),
  });
  assert.equal(runtimeScript.includes('getStats'), true);
  const guest=new Function('window',runtimeScript+';return window.StudyVerseAssets;')({
    addEventListener(){},removeEventListener(){}
  });
  assert.equal(guest.getStats().cachedUrlBytes,0);
  guest.dispose();
});

test('P08.06: IDE diagnostics warn on missing asset refs, huge textures, excessive working sets, and reject bad Workers', () => {
  const resDiags = evaluateProjectResourceDiagnostics(
    [
      {
        path: 'src/main.js',
        content: `
          export function renderGame() {
            return window.StudyVerseAssets.readBytes('models/missing.glb');
          }
        `,
      },
    ],
    [
      {
        path: 'textures/huge.png',
        mimeType: 'image/png',
        byteLength: 100 * 1024 * 1024,
        width: 8192,
        height: 4096,
      },
    ]
  );

  assert.equal(
    resDiags.some((d) => d.severity === 'warning' && d.message.includes('models/missing.glb')),
    true
  );
  assert.equal(
    resDiags.some((d) => d.severity === 'warning' && d.message.includes('8192x4096')),
    true
  );
  assert.equal(
    resDiags.some((d) => d.severity === 'warning' && d.message.includes('decoded RGBA')),
    true
  );
  assert.equal(
    resDiags.some((d) => d.severity === 'warning' && d.message.includes('active working set')),
    true
  );

  // validateProjectFiles catches SharedWorker / external worker / conflicting engines
  const projDiags = validateProjectFiles(
    'vanilla',
    [
      {
        path: 'src/main.js',
        content: `const sw = new SharedWorker('./w.js');\nexport function renderGame() { return sw; }`,
      },
    ],
    'src/main.js'
  );
  assert.equal(
    projDiags.some((d) => d.severity === 'error' && d.message.includes('SharedWorker')),
    true
  );
});

test('Session exit handles orphaned, adopted, already destroyed and late native devices once',async()=>{
  const {sdk,bindPlayCanvas,runCleanups}=loadGuestSdkInMockEnv();
  const destroyed:number[]=[];
  const pc=bindPlayCanvas({...PlayCanvas,async createGraphicsDevice(){
    const device=new PlayCanvas.NullGraphicsDevice();
    Object.defineProperty(device,'deviceType',{value:'webgl2'});
    const index=destroyed.push(0)-1;
    device.on('destroy',()=>destroyed[index]++);
    return device;
  }});
  await pc.createGraphicsDevice();
  const managed=await pc.createGraphicsDevice();
  initializeNativeApp(sdk,pc,managed);
  const raw=await pc.createGraphicsDevice();
  assert.throws(()=>initializeNativeApp(sdk,pc,raw),/active PlayCanvas/);
  (await pc.createGraphicsDevice()).destroy();
  const late=pc.createGraphicsDevice();
  runCleanups();
  await assert.rejects(late,/session has ended/);
  await assert.rejects(pc.createGraphicsDevice(),/session has ended/);
  assert.deepEqual(destroyed,[1,1,1,1,1]);
});

test('PlayCanvas devices supply limits and recovery events without an extra context', async () => {
  const env = loadGuestSdkInMockEnv({ deviceMemory: 8 });
  const { sdk,bindPlayCanvas } = env;
  const device = Object.assign(new EventHandler(), {
    canvas: {clientWidth: 2000, clientHeight: 1200},
    deviceType: 'webgpu', maxTextureSize: 8192, textureFloatRenderable: true,
  });
  const pc = bindPlayCanvas({
    createGraphicsDevice: async () => device,
    AppBase: class extends EventHandler { graphicsDevice = device; render(){} },
  });
  sdk.setAutomaticGraphics(false);
  assert.equal(sdk.detectCapabilities().maxTextureSize, null);
  assert.equal(await pc.createGraphicsDevice(device.canvas), device);
  const caps = sdk.detectCapabilities();
  assert.equal(caps.webgpu, true);
  assert.equal(caps.webgl2, false);
  assert.equal(caps.recommendedMaxTextureSize, 8192);
  assert.equal(caps.webgpuApi, true);
  const app = new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  const second = Object.assign(new EventHandler(), {
    deviceType: 'webgl2', maxTextureSize: 1024, maxRenderBufferSize: 2048,
  });
  assert.equal(sdk.detectCapabilities(second).maxRenderbufferSize, 2048);
  assert.equal(sdk.detectCapabilities(app).maxTextureSize, 8192);
  assert.throws(()=>sdk.observeViewport(device.canvas,()=>{}),/PlayCanvas/);
  sdk.onPerformanceProfileChange(()=>{})();
  let stopped = 0, resumed = 0;
  const recovery = sdk.attachContextLossHandler(device.canvas, {
    onStopLoop: () => stopped++, onResumeLoop: () => resumed++,
  });
  device.fire('devicelost');
  assert.equal(recovery.isRestoring(), true);
  device.fire('devicerestored');
  app.fire('destroy');
  device.fire('destroy');
  device.fire('devicelost');
  assert.deepEqual([stopped, resumed], [1, 1]);
  assert.equal(sdk.detectCapabilities().maxTextureSize, null);
  assert.equal(env.probes(), 0);
  env.runCleanups();
});

test('Engine tick owns precompilation, profiling, pause, resume and disposal', async () => {
  const env = loadGuestSdkInMockEnv({launch:'sv-game:default:warm'});
  let compiled = 0, ticks = 0;
  class App extends EventHandler {
    frameRequestId: number | null = null;
    scene = {};
    graphicsDevice = Object.assign(new EventHandler(), {
      deviceType: 'webgl2', canvas: {}, contextLost: false,
      gpuProfiler: {frameTime: 3.5 as number | undefined},
    });
    async precompile({frustumCulling=false}={}){ compiled++;this.fire('precompile:start'); }
    render() {}
  }
  const pc = env.bindPlayCanvas({AppBase: App});
  const app: App = new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  assert.equal(await env.sdk.prewarmShaders(app, app.scene), false);
  app.frameRequestId = 1;
  assert.equal(await env.sdk.prewarmShaders(app, app.scene), true);
  const cold = loadGuestSdkInMockEnv({launch:'sv-game:default:cold'});
  assert.equal(await cold.sdk.prewarmShaders(app, app.scene), false);
  app.graphicsDevice.contextLost = true;
  assert.equal(await env.sdk.prewarmShaders(app, app.scene), false);
  app.graphicsDevice.contextLost = false;
  assert.equal(compiled, 1);
  const loop = env.sdk.createLoop(() => ticks++, {adaptive:false});
  loop.start(app);
  assert.equal(loop.getStats().gpuElapsedMs, 3.5);
  app.graphicsDevice.gpuProfiler.frameTime = undefined;
  assert.equal(loop.getStats().gpuElapsedMs, null);
  app.fire('update',1/60);
  app.fire('framerender');
  env.setHidden(true);
  app.fire('update',1/60);
  app.fire('framerender');
  env.setHidden(false);
  app.fire('update',1/60);
  app.fire('framerender');
  loop.stop();
  app.fire('update',1/60);
  app.fire('framerender');
  loop.start(app);
  app.fire('update',1/60);
  app.fire('framerender');
  assert.equal(env.pendingFrames(), 0);
  app.fire('destroy');
  app.fire('update',1/60);
  app.fire('framerender');
  assert.equal(ticks, 3);
  assert.equal(loop.isRunning(), false);
  assert.equal(app.render, App.prototype.render);
  env.runCleanups();
});

test('Retired graphics implementations stay out of the sandbox', () => {
  assert.doesNotMatch(testSdkFactory(),
    /createGameRenderer|prepareWebGLPrograms|createGpuCullingBatch|createVisibilityQueries|pollDisjointTimerQuery/);
});

test('PlayCanvas frame events cap presentation without replacing engine methods', () => {
  const env = loadGuestSdkInMockEnv();
  const device = Object.assign(new EventHandler(), {
    canvas: {style:{width:'100%', height:'100%'}}, deviceType:'webgl2', maxPixelRatio:2, maxSamples:4,
  });
  class App extends EventHandler {
    autoRender = true;
    renderNextFrame = false;
    resolutionMode = 'AUTO';
    graphicsDevice = device;
    xr = {active:false};
    render() {}
    setCanvasResolution() {}
    tick() {
      this.fire('frameupdate');
      this.fire('update',1/60);
      this.fire('framerender');
      const due = this.autoRender || this.renderNextFrame;
      if (due) this.fire('postrender');
      this.renderNextFrame = false;
      this.fire('frameend');
      return due;
    }
  }
  const pc = env.bindPlayCanvas({AppBase:App, RESOLUTION_AUTO:'AUTO'});
  const app: App = new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  const light = {castShadows:true, shadowResolution:4096};
  let changes=0;
  const frame = {app, rendering:{samples:1}, update(){changes++;}};
  const unregister = env.sdk.registerGraphicsEffects({cameraFrame:frame, shadowLights:[light]});
  env.applyGraphics('performance', {antiAliasing:'high', shadows:'low'});
  assert.equal(frame.rendering.samples,4);
  assert.equal(light.shadowResolution,512);
  assert.equal(device.maxPixelRatio,1.5);
  assert.equal(app.render,App.prototype.render);
  assert.equal(app.setCanvasResolution,App.prototype.setCanvasResolution);
  assert.equal(app.tick(),true);
  env.stepRaf(10);
  assert.equal(app.tick(),false);
  assert.equal(app.autoRender,false);
  app.renderNextFrame=true;
  assert.equal(app.tick(),true);
  app.xr.active=true;
  assert.equal(app.tick(),true);
  app.xr.active=false;
  app.autoRender=false;
  assert.equal(app.tick(),false);
  assert.equal(app.autoRender,false);
  env.applyGraphics('auto');
  assert.equal(frame.rendering.samples,1);
  assert.equal(light.shadowResolution,4096);
  assert.equal(changes,2);
  assert.equal(device.maxPixelRatio,2);
  unregister();
  app.fire('destroy');
  assert.equal(app.hasEvent('framerender'),false);
  env.runCleanups();
});

test('Only explicitly bound PlayCanvas loops run and share the presentation cap', () => {
  const env = loadGuestSdkInMockEnv();
  const {sdk,bindPlayCanvas} = env;
  const device = Object.assign(new EventHandler(), {canvas:{},deviceType:'webgpu'});
  class App extends EventHandler {
    graphicsDevice=device;
    autoRender=true;
    renderNextFrame=false;
    frameRequestId: number | null=null;
    stats={fps:60,frameTime:16.67,cpuUpdateTime:1.7,cpuRenderTime:3.9,
      drawCallCount:0,vramTextureBytes:1024,gpuFrameTime:4.6};
    render() { this.fire('postrender'); }
    tick() {
      this.fire('frameupdate');
      this.fire('update',1/60);
      this.fire('framerender');
      const drew=this.autoRender || this.renderNextFrame;
      if (drew) {this.render();this.renderNextFrame=false;}
      this.fire('frameend');
      this.stats.drawCallCount=drew ? 17 : 0;
      return drew;
    }
  }
  const pc=bindPlayCanvas({AppBase:App});
  let calls=0, other=0;
  const loop=sdk.createLoop(()=>calls++);
  assert.throws(()=>loop.start(),/PlayCanvas/);
  assert.throws(()=>loop.start(new EventHandler()),/PlayCanvas/);
  assert.equal(loop.setGpuElapsedMs,undefined);
  assert.equal(env.pendingFrames(),0);
  const app:App=new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  app.frameRequestId=3;
  assert.equal(loop.isRunning(),false);
  loop.start(app);
  assert.equal(env.pendingFrames(),0);
  env.applyGraphics('performance');
  loop.getStats(); // Request local history while the overlay is hidden.
  let draws=Number(app.tick());
  env.stepRaf(10);
  const late=sdk.createLoop(()=>other++);
  assert.throws(()=>late.start(),/PlayCanvas/);
  late.start(app);
  assert.equal(env.pendingFrames(),0);
  for (let i=0;i<10;i++) {
    draws+=Number(app.tick());
    env.stepRaf(10);
  }
  assert.equal(draws,4);
  assert.equal(calls,draws);
  assert.equal(other,draws-1);
  const stats=loop.getStats();
  assert.equal(stats.engineFps,60);
  assert.equal(stats.fps,30);
  assert.equal(stats.drawCalls,17);
  assert.equal(stats.engineUpdateMs,1.7);
  assert.equal(stats.engineRenderMs,3.9);
  assert.equal(stats.gpuElapsedMs,4.6);
  assert.equal(stats.textureBytes,1024);
  app.fire('destroy');
  assert.equal(loop.isRunning(),false);
  assert.equal(app.hasEvent('frameupdate'),false);
  assert.equal(env.pendingFrames(),0);
  env.runCleanups();
});

test('PlayCanvas owns automatic resolution and animation evaluation', () => {
  const env=loadGuestSdkInMockEnv();
  const {sdk,bindPlayCanvas}=env;
  const canvas={width:320,height:240,clientWidth:400,clientHeight:300,style:{width:'100%',height:'100%'}};
  const device=Object.assign(new EventHandler(),{canvas,deviceType:'webgl2',maxPixelRatio:1,maxTextureSize:4096});
  class App extends EventHandler {
    autoRender=false;
    graphicsDevice=device;
    resolutionMode='fixed';
    render(){}
    setCanvasResolution(mode:string,w?:number,h?:number){
      this.resolutionMode=mode;
      if (mode==='auto') this.updateCanvasSize();
      else {canvas.width=w!;canvas.height=h!;}
    }
    updateCanvasSize(){
      if(this.resolutionMode!=='auto') return;
      canvas.width=Math.floor(canvas.clientWidth*device.maxPixelRatio);
      canvas.height=Math.floor(canvas.clientHeight*device.maxPixelRatio);
      device.fire('resizecanvas');
    }
  }
  class Anim extends EventHandler {
    evaluationInterval=1;
    offscreenUpdate='full';
    entity=new PlayCanvas.Entity('Character');
    constructor(readonly system:{app:App}){super();}
  }
  const pc=bindPlayCanvas({AppBase:App,RESOLUTION_AUTO:'auto',
    AnimComponent:Anim,OFFSCREENUPDATE_FULL:'full',OFFSCREENUPDATE_STATE:'state'});
  const app:App=new pc.AppBase();
  env.sdk.registerPlayCanvasApp(app);
  app.fire('start');
  const sizes:number[][]=[];
  const viewport=sdk.observeViewport(app,(size:{backingWidth:number;backingHeight:number})=>{
    sizes.push([size.backingWidth,size.backingHeight]);
  },{maxDpr:2,maxDimension:720});
  env.applyGraphics('performance');
  assert.deepEqual(sizes,[[720,540],[600,450]]);
  viewport.dispose();
  assert.equal(app.resolutionMode,'fixed');
  assert.equal(device.maxPixelRatio,1);
  assert.equal(device.hasEvent('resizecanvas'),false);
  const system=Object.assign(new EventHandler(),{app});
  const anim=new Anim(system);
  const off=sdk.onPerformanceProfileChange(({farAnimationInterval}:{farAnimationInterval:number})=>{
    anim.evaluationInterval=farAnimationInterval;
  });
  assert.equal(anim.evaluationInterval,4);
  env.applyGraphics('high');
  assert.equal(anim.evaluationInterval,2);
  off();
  env.applyGraphics('performance');
  assert.equal(anim.evaluationInterval,2);
  app.fire('destroy');
  env.runCleanups();
});

function countNativeReads(stats:object) {
  const reads={timing:0,draw:0,memory:0};
  for (const field of ['cpuUpdateTime','cpuRenderTime','gpuFrameTime','drawCallCount','vramTotalBytes']) {
    const group=field==='vramTotalBytes' ? 'memory' : field==='drawCallCount' ? 'draw' : 'timing';
    Object.defineProperty(stats,field,{get(){reads[group]++;return 1;}});
  }
  return reads;
}

test('Fixed presets read native timings on report only and dynamic resolution resumes sampling',()=>{
  const {app,device,applyGraphics,mockWindow,runCleanups}=performanceApp();
  Object.assign(device,{width:240,height:160});
  const reads=countNativeReads(app.stats);
  const reports:Record<string,number>[]=[];
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(p:{metrics?:Record<string,number>})=>{
    if (p.metrics?.fps) reports.push(p.metrics);
  };
  applyGraphics('high',{},true);
  for (let i=0;i<120;i++) app.step(1000/60);
  assert.equal(app.draws,120);
  assert.equal(reports.length,1);
  assert.equal(reads.timing,3);
  assert.deepEqual([reports[0].canvasWidth,reports[0].canvasHeight,reports[0].fps],[240,160,60]);
  applyGraphics('high',{dynamic:'on'});
  for (let i=0;i<15;i++) app.step(1000/60);
  assert.ok(reads.timing>30);
  const prior=reads.timing;
  applyGraphics('auto',{dynamic:'off'});
  for (let i=0;i<15;i++) app.step(1000/60);
  assert.equal(reads.timing,prior);
  app.fire('destroy');
  runCleanups();
});

test('Manual rendering retains memory checks and enables statistics only for active consumers',()=>{
  const {app,sdk,applyGraphics,profiler,runCleanups}=performanceApp();
  const reads=countNativeReads(app.stats);
  sdk.setAutomaticGraphics(false);
  for (let i=0;i<120;i++) app.step(1000/60);
  assert.equal(app.draws,120);
  assert.deepEqual(reads,{timing:0,draw:0,memory:2});
  applyGraphics('high',{},true);
  for (let i=0;i<65;i++) app.step(1000/60);
  assert.equal(profiler.enabled,true);
  assert.equal(reads.timing,3);
  applyGraphics('high',{},false);
  const before=reads.draw;
  for (let i=0;i<12;i++) app.step(1000/60);
  assert.equal(profiler.enabled,false);
  assert.equal(reads.draw,before);
  const loop=sdk.createLoop(()=>{}, {emitTelemetry:false});
  loop.start(app);
  for (let i=0;i<12;i++) app.step(1000/60);
  assert.equal(reads.draw,before);
  assert.equal(loop.getStats().fps,0);
  for (let i=0;i<12;i++) app.step(1000/60);
  assert.equal(loop.getStats().fps,60);
  assert.ok(reads.draw>before);
  loop.dispose();
  const stopped=reads.draw;
  app.step(20);
  assert.equal(reads.draw,stopped);
  sdk.setAutomaticGraphics(true);
  app.step(20);app.step(20);
  assert.equal(reads.draw,stopped,'automatic resolution has no need for draw counters');
  applyGraphics('high',{},true);
  app.step(20);app.step(20);
  assert.ok(reads.draw>stopped);
  app.fire('destroy');
  runCleanups();
});

test('Throttled diagnostics keep device dimensions without inspecting the DOM',()=>{
  const sent:Record<string,number>[]=[];
  let now=0,scans=0;
  const report=new Function('window','document','performance','send',
    buildGuestPolicyAndDiagnosticsScript({diagnosticEventType:'test',sendExpr:'send'})+
    '\nreturn window.__STUDYVERSE_REPORT_DIAGNOSTIC__;')(
      {},{querySelectorAll(){scans++;return [{width:1280,height:720}];}},
      {now:()=>now},(_type:string,{payload}:{payload:{metrics:Record<string,number>}})=>sent.push(payload.metrics));
  const frame={rendererKind:'webgpu',stage:'render',metrics:{fps:60,canvasWidth:240,canvasHeight:160}};
  report(frame);
  now=100;
  const stalled={fps:.9,worstFrameIntervalMs:1100,longFrameCount:3,droppedFrames:195};
  assert.equal(report({...frame,metrics:{...frame.metrics,...stalled,cpuSubmissionMs:null}}),false);
  now=1200;
  report({stage:'decode',rendererKind:'webgpu',metrics:{activeRequests:2}});
  assert.equal(scans,0);
  assert.deepEqual(sent.map(m=>[m.canvasWidth,m.canvasHeight]),[[240,160],[240,160]]);
  assert.equal(sent[1].cpuSubmissionMs,null);
  for (const [key,value] of Object.entries(stalled)) assert.equal(sent[1][key],value);
  now=2300;
  report({stage:'render',rendererKind:'canvas2d',metrics:{fps:30}});
  assert.equal(scans,0);
  assert.equal(sent[2].canvasWidth,undefined);
});

test('A prepared loop simulates between capped draws and clears the accumulator after a pause',async()=>{
  const {sdk,app,applyGraphics,runCleanups,setHidden,pendingFrames}=performanceApp();
  app.autoRender=false;
  applyGraphics('performance');
  let updates=0, ticks=0, staged=false;
  const loop=sdk.createLoop((_dt:number,_elapsed:number,_mark:unknown,alpha:number)=>{
    assert.ok(alpha>=0 && alpha<1);
    return ++ticks!==2;
  },{fixedDt:.01,simulate:()=>updates++,requestRender:true});
  assert.equal(await loop.prepare(app,()=>{staged=true;}),true);
  assert.ok(staged);
  assert.equal(app.compiled,1);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(loop.prepare(app,()=>assert.fail(),controller.signal),/interrupted/);
  loop.start(app);
  for(let i=0;i<11;i++) app.step(10);
  assert.equal(updates,10);
  assert.equal(ticks,4);
  assert.equal(app.draws,3);
  assert.equal(pendingFrames(),0);
  setHidden(true);
  app.step(1000);
  setHidden(false);
  app.step(1000);
  assert.equal(updates,10);
  app.step(10);
  assert.equal(updates,11);
  loop.stop();
  const pending=loop.prepare(app,()=>loop.stop());
  await assert.rejects(pending,/interrupted/);
  app.fire('destroy');
  runCleanups();
});

test('Native timing respects profiler ownership, visibility, context loss and idle frames',()=>{
  const {app,device,profiler,applyGraphics,runCleanups,setHidden}=performanceApp();
  applyGraphics('auto',{},true);
  assert.ok(profiler.enabled);
  setHidden(true);
  assert.equal(profiler.enabled,false);
  setHidden(false);
  assert.ok(profiler.enabled);
  device.fire('devicelost');
  assert.equal(profiler.enabled,false);
  device.fire('devicerestored');
  assert.ok(profiler.enabled);
  applyGraphics('auto');
  assert.equal(profiler.enabled,false);
  for (let i=0;i<10;i++) app.step(34);
  assert.ok(profiler.enabled);
  app.autoRender=false;
  app.step(700);
  assert.equal(profiler.enabled,false);
  device.extDisjointTimerQuery=false;
  applyGraphics('auto',{},true);
  assert.equal(profiler.enabled,false);
  device.extDisjointTimerQuery=true;
  profiler.enabled=true;
  applyGraphics('auto');
  app.fire('destroy');
  runCleanups();
  assert.ok(profiler.enabled);
});

test('Dynamic scaling follows the selected frame budget and avoids CPU-limited reductions',()=>{
  for (const [fps,cpu,gpu,reduce] of [['120',1,13,true],['90',1,15,true],['120',14,1,false],['120',1,1,false],['60',1,13,false],['30',1,23,false]] as const) {
    const {app,device,applyGraphics,runCleanups}=performanceApp();
    app.stats.cpuUpdateTime=cpu;
    app.stats.gpuFrameTime=gpu;
    applyGraphics('auto',{fps,dynamic:'on'},true);
    for (let i=0;i<145;i++) app.step(1000/60);
    assert.equal(device.maxPixelRatio<1,reduce,JSON.stringify({fps,cpu,gpu}));
    app.fire('destroy');
    runCleanups();
  }
});

test('Untracked PlayCanvas VRAM applies pressure with hysteresis and releases on destroy',()=>{
  const {app,sdk,runCleanups}=performanceApp();
  const tier=sdk.getPerformanceProfile().tier;
  assert.notEqual(tier,'low');
  app.stats.vramTotalBytes=1024**3;
  app.step(10);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  app.stats.vramTotalBytes=1024;
  app.step(500);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  app.step(510);
  assert.equal(sdk.getPerformanceProfile().tier,tier);
  app.stats.vramTotalBytes=1024**3;
  app.step(1010);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  app.fire('destroy');
  assert.equal(sdk.getPerformanceProfile().tier,tier);
  runCleanups();
});

test('Frame percentile work is shared until a new presentation, including a full ring and resets',()=>{
  let sorts=0;
  class Counter extends Float64Array {
    sort(){sorts++;return super.sort();}
  }
  const samples=new Function('Float64Array',FRAME_TOOLS_SOURCE+'\nreturn frameIntervals();')(Counter);
  assert.equal(samples.read().fps,0);
  samples.add(100);
  for(let i=0;i<119;i++) samples.add(20);
  for(let i=0;i<20;i++) assert.equal(samples.read().worstFrameIntervalMs,100);
  assert.equal(sorts,1);
  samples.add(20);
  assert.equal(samples.read().worstFrameIntervalMs,20);
  assert.equal(samples.read().fps,50);
  assert.equal(samples.average,20);
  assert.equal(sorts,2);
  samples.reset();
  assert.equal(samples.read().frameIntervalP95Ms,null);
  samples.add(25);
  assert.equal(samples.read().fps,40);
  assert.equal(samples.average,25);
  assert.equal(sorts,3);
});

test('Only managed real-time shadows change cadence and all light settings are restored',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const light={system:{app},castShadows:true,shadowResolution:2048,shadowUpdateMode:2};
  const baked={...light,shadowUpdateMode:0};
  const release=sdk.registerGraphicsEffects({shadowLights:[light,baked]});
  applyGraphics('performance',{shadows:'low'});
  const updates:number[]=[];
  app.on('prerender',()=>{
    updates.push(light.shadowUpdateMode);
    // A submitted one-shot becomes cached inside the native renderer.
    if (light.shadowUpdateMode===1) light.shadowUpdateMode=0;
  });
  for(let i=0;i<5;i++) {
    app.step(34);
    assert.equal(light.shadowUpdateMode,0);
  }
  assert.deepEqual(updates,[1,0,0,1,0]);
  assert.equal(baked.shadowUpdateMode,0);
  assert.equal(light.shadowResolution,512);
  release();
  assert.equal(light.shadowUpdateMode,2);
  assert.equal(light.shadowResolution,2048);
  app.fire('destroy');
  runCleanups();
});

test('A 45 FPS cap accepts uneven display intervals and restoration resets the simulation delta',()=>{
  const {app,sdk,applyGraphics,device,runCleanups}=performanceApp();
  applyGraphics('auto',{fps:'45',dynamic:'on'});
  let steps=0;
  const loop=sdk.createLoop(()=>{}, {simulate:()=>steps++});
  loop.start(app);
  loop.getStats();
  for(let i=0;i<180;i++) app.step(1000/60);
  const stats=loop.getStats();
  assert.ok(Math.abs(stats.fps-45)<1);
  assert.equal(stats.droppedFrames,0);
  assert.equal(device.maxPixelRatio,1);
  const previous=steps;
  device.fire('devicelost');
  device.fire('devicerestored');
  app.step(1500);
  assert.equal(steps,previous);
  app.fire('destroy');
  runCleanups();
});

test('Resize follows command submission and multiple loops share one presentation sample',()=>{
  const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
  app.stats.gpuFrameTime=17;
  applyGraphics('auto',{fps:'120',dynamic:'on'},true);
  const a=sdk.createLoop(()=>{}), b=sdk.createLoop(()=>{});
  a.start(app);
  b.start(app);
  let prior=device.maxPixelRatio;
  app.on('postrender',()=>assert.equal(device.maxPixelRatio,prior));
  for(let i=0;i<130;i++) {
    app.step(1000/60);
    prior=device.maxPixelRatio;
  }
  assert.equal(prior,.9);
  assert.equal(a.getStats().fps,60);
  assert.equal(b.getStats().fps,60);
  app.fire('destroy');
  runCleanups();
});

test('Engine and tracker estimates share one GPU budget and decoded memory counts separately',()=>{
  const {app,sdk,runCleanups}=performanceApp();
  const tracker=sdk.createResourceTracker();
  const bytes=Math.floor(sdk.detectCapabilities(app.graphicsDevice).workingSetBudgetBytes*.6);
  const texture={};
  tracker.retain('texture',texture,{bytes,category:'gpu'});
  tracker.retain('alias',texture,{bytes,category:'gpu'});
  app.stats.vramTotalBytes=bytes;
  app.step(20);
  assert.notEqual(sdk.getPerformanceProfile().tier,'low');
  tracker.retain('decoded',{}, {bytes:Math.floor(bytes*.55),category:'decoded'});
  app.stats.vramTotalBytes++;
  app.step(1001);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  app.fire('destroy');
  runCleanups();
});

test('An expired GPU result cannot lower resolution after recovery, including repeated native versions',()=>{
  for (const repeat of [false,true]) {
    const {app,applyGraphics,profiler,device,runCleanups}=performanceApp();
    applyGraphics('auto',{},repeat);
    for (let i=0;i<450;i++) {
      const slow=i<39;
      Object.assign(profiler,{renderVersion:Math.min(i,38)});
      app.stats.gpuFrameTime=profiler.enabled ? (slow || repeat ? 24 : 4) : undefined;
      app.step(slow ? 25 : 1000/60);
      assert.equal(device.maxPixelRatio,1);
    }
    app.fire('destroy');
    runCleanups();
  }
});

test('On-demand and paused ticks leave native autoRender alone between mode changes',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  let auto=true,writes=0,ticks=0;
  Object.defineProperty(app,'autoRender',{get:()=>auto,set:v=>{writes++;auto=v;}});
  const xr={active:false};
  Object.assign(app,{xr});
  const loop=sdk.createLoop(()=>++ticks%30===0,{requestRender:true,telemetry:false});
  loop.start(app);
  assert.equal(auto,false);
  for (let i=0;i<120;i++) app.step(1000/60);
  assert.deepEqual([ticks,app.draws,writes],[120,4,1]);
  loop.pause();
  for (let i=0;i<120;i++) app.step(1000/60);
  assert.deepEqual([ticks,app.draws,writes],[120,4,1]);
  loop.resume();
  const continuous=sdk.createLoop(()=>{});
  continuous.start(app);
  assert.equal(auto,true);
  applyGraphics('auto',{},false,true);
  assert.equal(auto,false);
  applyGraphics('auto');
  assert.equal(auto,true);
  continuous.dispose();
  assert.equal(auto,false);
  xr.active=true;
  app.step(16);
  assert.equal(auto,true);
  xr.active=false;
  app.step(16);
  assert.equal(auto,false);
  loop.dispose();
  assert.equal(auto,true);
  app.fire('destroy');
  runCleanups();
});

test('An on-demand app redraws once after a native resize, scale change or restoration',()=>{
  const {app,sdk,applyGraphics,device,runCleanups}=performanceApp();
  const loop=sdk.createLoop(()=>false,{requestRender:true,emitTelemetry:false});
  loop.start(app);
  const canvas=Object.assign(device.canvas,{width:500,height:300,clientWidth:500,clientHeight:300});
  app.updateCanvasSize=()=>{
    const w=Math.floor(canvas.clientWidth*device.maxPixelRatio);
    if (w===canvas.width) return;
    canvas.width=w;
    device.fire('resizecanvas',w,canvas.height);
  };
  const view=sdk.observeViewport(app,()=>{},{maxDpr:1});
  const idle=(draws:number)=>{
    for (let i=0;i<60;i++) app.step(1000/60);
    assert.equal(app.draws,draws);
    assert.equal(app.autoRender,false);
    assert.equal(app.renderNextFrame,false);
  };
  idle(0);
  canvas.clientWidth=400;
  view.measure();
  view.setLimits({scale:.75});
  idle(1);
  view.measure();
  idle(1);
  loop.pause();
  view.setLimits({scale:.5});
  idle(1);
  loop.resume();
  idle(2);
  device.fire('devicerestored');
  idle(3);
  const frame={app,rendering:{renderTargetScale:1,samples:1},enabled:true,update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('performance');
  idle(4);
  applyGraphics('performance');
  idle(4);
  off();view.dispose();loop.dispose();
  assert.equal(device.hasEvent('resizecanvas'),false);
  app.fire('destroy');runCleanups();
});

for(const fps of ['unlimited','60']) test('Quiet on-demand frames cannot drive idle resolution changes at '+fps,()=>{
  let reads=0;
  const env=loadGuestSdkInMockEnv({clockRead:()=>reads++});
  const {app,sdk,applyGraphics,profiler,runCleanups}=performanceApp(env);
  const frame={app,rendering:{renderTargetScale:1,samples:1},update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  let active=false;
  const loop=sdk.createLoop(()=>active,{requestRender:true,emitTelemetry:false});
  loop.start(app);
  applyGraphics('auto',{dynamic:'on',fps});
  for(let expected=1;expected<=2;expected++){
    app.renderNextFrame=true;
    app.step(40);
    reads=0;
    for(let i=0;i<200;i++){
      app.step(40);
      assert.equal(profiler.enabled,false);
    }
    assert.equal(reads,0);
    assert.equal(app.draws,expected);
    assert.equal(frame.rendering.renderTargetScale,1);
  }
  // Sustained, genuinely slow presentations still trigger load relief.
  active=true;
  for(let i=0;i<70;i++) app.step(40);
  assert.ok(frame.rendering.renderTargetScale<1);
  loop.dispose();off();app.fire('destroy');runCleanups();
});

test('Native shadow and camera changes share one on-demand redraw and defer while paused',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const loop=sdk.createLoop(()=>false,{requestRender:true,emitTelemetry:false});
  loop.start(app);
  let updates=0;
  const frame={app,rendering:{renderTargetScale:1,samples:1},update(){updates++;}};
  const sun={system:{app},castShadows:true,shadowResolution:128,shadowUpdateMode:2};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:[sun]});
  const set=(shadows:string,antiAliasing:string)=>applyGraphics('auto',{dynamic:'off',shadows,antiAliasing});
  function idle(draws:number){
    for (let i=0;i<10;i++) app.step(16);
    assert.equal(app.draws,draws);
    assert.equal(app.renderNextFrame,false);
  }
  set('low','off');idle(0);
  set('off','off');idle(1);
  set('off','high');idle(2);
  set('off','high');idle(2);
  set('medium','off');idle(3);
  assert.equal(updates,2);
  loop.pause();
  set('high','high');idle(3);
  loop.resume();idle(4);
  off();idle(5);
  loop.dispose();app.fire('destroy');runCleanups();
});

test('An atlas-only change refreshes the managed scene once across all its owners',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const lighting={shadowAtlasResolution:4096};
  Object.assign(app.scene,{clusteredLightingEnabled:true,lighting});
  const loop=sdk.createLoop(()=>false,{requestRender:true,emitTelemetry:false});
  loop.start(app);
  const register=(type:string)=>sdk.registerGraphicsEffects({shadowLights:[
    {type,system:{app},castShadows:true,shadowResolution:256,shadowUpdateMode:2},
  ]});
  const point=register('omni'),spot=register('spot');
  applyGraphics('auto',{dynamic:'off',shadows:'low'});
  app.step(16);app.step(16);
  assert.deepEqual([lighting.shadowAtlasResolution,app.draws],[512,1]);
  point();app.step(16);
  assert.equal(app.draws,1);
  spot();app.step(16);app.step(16);
  assert.deepEqual([lighting.shadowAtlasResolution,app.draws],[4096,2]);
  loop.dispose();app.fire('destroy');runCleanups();
});

test('Shadow overrides keep disabled shadows off and Low caps only larger maps and atlases',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const lighting={shadowAtlasResolution:256};
  Object.assign(app.scene,{clusteredLightingEnabled:true,lighting});
  const light=(shadowResolution:number,castShadows=true,type='directional')=>({
    system:{app},type,castShadows,shadowResolution,shadowUpdateMode:2,
  });
  const tiny=light(128),large=light(4096),disabled=light(256,false),spot=light(1024,true,'spot');
  const off=sdk.registerGraphicsEffects({shadowLights:[tiny,large,disabled,spot]});
  const values=()=>[tiny.shadowResolution,large.shadowResolution,disabled.castShadows,lighting.shadowAtlasResolution];
  applyGraphics('auto',{shadows:'low'});
  assert.deepEqual(values(),[128,512,false,256]);
  applyGraphics('auto',{shadows:'high'});
  assert.deepEqual(values(),[2048,2048,false,2048]);
  applyGraphics('auto',{shadows:'off'});
  assert.deepEqual([large.castShadows,disabled.castShadows],[false,false]);
  applyGraphics('auto',{shadows:'medium'});
  assert.deepEqual([large.castShadows,disabled.castShadows],[true,false]);
  assert.deepEqual(values(),[1024,1024,false,1024]);
  applyGraphics('auto',{shadows:'low'});
  assert.deepEqual(values(),[128,512,false,256]);
  tiny.shadowResolution=64;
  lighting.shadowAtlasResolution=128;
  applyGraphics('auto',{shadows:'medium'});
  off();
  assert.deepEqual(values(),[64,4096,false,128]);
  app.fire('destroy');runCleanups();
});

test('Manual PlayCanvas applications keep control after effects, resize and restoration',()=>{
  const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
  app.autoRender=false;
  const loop=sdk.createLoop(()=>false,{requestRender:true});
  loop.start(app);
  const frame={app,rendering:{samples:1,renderTargetScale:1},update(){}};
  const sun={system:{app},castShadows:true,shadowResolution:128,shadowUpdateMode:2};
  sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:[sun]});
  applyGraphics('auto',{shadows:'off',antiAliasing:'high'});
  device.fire('resizecanvas',600,400);
  device.fire('devicerestored');
  app.step(16);
  assert.equal(app.draws,0);
  app.renderNextFrame=true;
  app.step(16);
  assert.equal(app.draws,1);
  loop.dispose();
  assert.equal(app.autoRender,false);
  app.fire('destroy');runCleanups();
});

test('A deliberate 10 Hz scene on a 60 Hz clock has no false misses or downscaling',()=>{
  for (const auto of [true,false]) {
    const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
    device.extDisjointTimerQuery=false;
    app.autoRender=auto;
    Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600});
    sdk.observeViewport(app,()=>{},{maxDpr:1});
    applyGraphics('auto');
    let ticks=0;
    const loop=sdk.createLoop(()=>++ticks%6===0,{requestRender:true});
    loop.start(app);
    loop.getStats();
    for(let i=0;i<381;i++) app.step(1000/60);
    assert.equal(app.draws,63);
    assert.equal(loop.getStats().fps,10);
    assert.equal(loop.getStats().droppedFrames,0);
    assert.equal(loop.getStats().longFrameCount,0);
    assert.equal(device.maxPixelRatio,1);
    loop.dispose();
    assert.equal(app.autoRender,auto);
    app.fire('destroy');
    runCleanups();
  }
});

test('The last paused loop idles the app without blocking requests, siblings or host resume',()=>{
  const {app,sdk,applyGraphics,profiler,runCleanups}=performanceApp();
  applyGraphics('auto',{},true);
  let delta=-1;
  const first=sdk.createLoop((dt:number)=>delta=dt), second=sdk.createLoop(()=>{});
  first.start(app);
  second.start(app);
  first.pause();
  app.step(16);
  assert.equal(app.draws,1);
  second.pause();
  for(let i=0;i<120;i++) app.step(1000/60);
  assert.equal(app.draws,1);
  assert.equal(profiler.enabled,false);
  app.renderNextFrame=true;
  app.step(16);
  assert.equal(app.draws,2);
  first.resume();
  app.step(16);
  assert.equal(delta,0);
  assert.equal(app.draws,3);
  assert.ok(profiler.enabled);
  applyGraphics('auto',{},true,true);
  app.step(2000);
  assert.equal(app.draws,3);
  assert.equal(profiler.enabled,false);
  applyGraphics('auto',{},true,false);
  app.step(400);
  assert.equal(app.draws,4);
  assert.equal(delta,0);
  assert.equal(first.getStats().droppedFrames,0);
  app.fire('destroy');
  runCleanups();
});

test('One native report serves all active clocks and retains profiling sections',()=>{
  const {app,sdk,mockWindow,runCleanups}=performanceApp();
  const reports:Record<string,number>[]=[];
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(p:{metrics:Record<string,number>})=>{
    if (p.metrics?.fps) reports.push(p.metrics);
  };
  const loops=['animation','physics','effects','render'].map(name=>{
    const loop=sdk.createLoop((_dt:number,_elapsed:number,mark:(name:string)=>void)=>mark(name),{profile:true});
    loop.start(app);
    return loop;
  });
  for(let i=0;i<201;i++) app.step(1000/60);
  assert.equal(reports.length,3);
  for (const name of ['animation','physics','effects','render']) assert.equal(reports[0][name+'Ms'],0);
  loops.forEach(loop=>loop.dispose());
  app.fire('destroy');
  runCleanups();
});

test('The native performance profile does not downgrade a display-limited app on a 120 FPS target',()=>{
  const {app,sdk,device,applyGraphics,runCleanups}=performanceApp(
    loadGuestSdkInMockEnv({deviceMemory:8,hardwareConcurrency:8}));
  applyGraphics('auto',{dynamic:'on',fps:'120'},true);
  app.stats.gpuFrameTime=1;
  const tiers:string[]=[];
  sdk.onPerformanceProfileChange((p:{tier:string})=>tiers.push(p.tier));
  const loop=sdk.createLoop(()=>{});
  loop.start(app);
  for (let i=0;i<380;i++) app.step(1000/60);
  assert.equal(sdk.getPerformanceProfile().tier,'high');
  assert.equal(device.maxPixelRatio,1);
  app.stats.vramTotalBytes=1024**3;
  app.step(1010);
  assert.equal(sdk.getPerformanceProfile().tier,'low');
  app.stats.vramTotalBytes=1024;
  app.step(1010);
  assert.equal(sdk.getPerformanceProfile().tier,'high');
  assert.deepEqual(tiers,['high','low','high']);
  app.fire('destroy');
  runCleanups();
});

test('Shadow hooks detach at native cadence and retain explicitly throttled real-time lights',t=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  applyGraphics('high');
  const on=t.mock.method(app,'on');
  function hooks(name:string){
    // Count live native handles, including removals through handle.off().
    // Profiling can independently reattach its preparation event.
    return on.mock.calls.filter(c=>c.arguments[0]===name && c.arguments[1].name!=='prepared' &&
      !c.result?.removed).length;
  }
  function check(expected:number){
    assert.equal(hooks('prerender'),expected);
    assert.equal(hooks('postrender'),0,'one-shots need no restore hook');
  }
  const lights=Array.from({length:16},()=>({system:{app},castShadows:true,shadowResolution:1024,shadowUpdateMode:2}));
  const release=sdk.registerGraphicsEffects({shadowLights:lights});
  check(0);
  applyGraphics('balanced');
  check(1);
  const explicit=sdk.registerGraphicsEffects({shadowLights:[{...lights[0]}],shadowInterval:3});
  applyGraphics('ultra');
  check(1);
  applyGraphics('ultra',{shadows:'off'});
  check(0);
  applyGraphics('ultra');
  check(1);
  explicit();
  check(0);
  applyGraphics('auto',{shadows:'medium'});
  check(1);
  sdk.setAutomaticGraphics(false);
  check(0);
  sdk.setAutomaticGraphics(true);
  check(1);
  release();
  check(0);
  app.fire('destroy');runCleanups();
});

test('Automatic shadow relief never enables disabled lights or enlarges their maps',()=>{
  const {app,sdk,runCleanups}=performanceApp();
  const disabled={system:{app},castShadows:false,shadowResolution:256,shadowUpdateMode:2};
  const small={...disabled,castShadows:true},large={...small,shadowResolution:2048};
  const off=sdk.registerGraphicsEffects({shadowLights:[disabled,small,large]});
  app.stats.vramTotalBytes=1024**3;
  for(let i=0;i<60;i++) app.step(1000/60);
  assert.equal(disabled.castShadows,false);
  assert.equal(small.shadowResolution,256);
  assert.equal(large.shadowResolution,512);
  off();
  assert.equal(large.shadowResolution,2048);
  app.fire('destroy');
  runCleanups();
});

test('A CameraFrame scales the 3D target once and restores viewport scaling on release',()=>{
  const {app,sdk,applyGraphics,device,runCleanups}=performanceApp();
  const frame={app,rendering:{renderTargetScale:.8,samples:1},enabled:true,update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('performance');
  assert.equal(device.maxPixelRatio,1);
  assert.ok(Math.abs(frame.rendering.renderTargetScale-.6)<1e-6);
  applyGraphics('performance',{scale:'50'});
  assert.equal(frame.rendering.renderTargetScale,.4);
  frame.enabled=false;
  app.step(33);
  assert.equal(frame.rendering.renderTargetScale,.8);
  assert.equal(device.maxPixelRatio,.5);
  frame.enabled=true;
  app.step(33);
  assert.equal(device.maxPixelRatio,1);
  assert.equal(frame.rendering.renderTargetScale,.4);
  off();
  assert.equal(frame.rendering.renderTargetScale,.8);
  assert.equal(device.maxPixelRatio,.5);
  const manual=sdk.registerGraphicsEffects({cameraFrame:frame,sceneScale:false});
  applyGraphics('balanced');
  assert.equal(frame.rendering.renderTargetScale,.8);
  assert.equal(device.maxPixelRatio,.9);
  manual();
  app.fire('destroy');
  runCleanups();
});

test('PlayCanvas evaluates rigid tracks and gameplay pause preserves authored animation settings',()=>{
  const {sdk,create,pc,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({animation:true});
  const prop=new pc.Entity('Platform',app);
  app.root.addChild(prop);
  prop.addComponent('render',{type:'box'});
  prop.addComponent('anim');
  const anim=prop.anim;
  const slide=new pc.AnimTrack('Slide',10,[new pc.AnimData(1,new Float32Array([0,10]))],
    [new pc.AnimData(3,new Float32Array([0,0,0,10,0,0]))],
    [new pc.AnimCurve([{entityPath:[prop.name],component:'graph',propertyPath:['localPosition']}],
      0,0,pc.INTERPOLATION_LINEAR)]);
  anim.assignAnimation('Slide',slide);
  anim.playing=true;
  sdk.registerGameplayMotion({animations:[anim]});
  assert.equal(anim.offscreenUpdate,pc.OFFSCREENUPDATE_FULL);
  for(let i=0;i<6;i++) app.update(1/30);
  assert.ok(prop.getLocalPosition().x>0);
  const x=prop.getLocalPosition().x;
  applyGraphics('performance',{},false,true);
  for(let i=0;i<60;i++) {
    app.update(1/60);
    assert.equal(app.stats.frame.animEvaluated,0);
  }
  assert.equal(prop.getLocalPosition().x,x);
  applyGraphics('high');
  app.update(1/30);
  assert.ok(prop.getLocalPosition().x>x);
  anim.offscreenUpdate=pc.OFFSCREENUPDATE_NONE;
  anim.evaluationInterval=6;
  const before=anim.baseLayer.activeStateCurrentTime;
  for (const tier of ['performance','high']) {
    applyGraphics(tier);
    app.update(1/30);
    assert.equal(anim.evaluationInterval,6);
    assert.equal(anim.offscreenUpdate,pc.OFFSCREENUPDATE_NONE);
    assert.equal(anim.baseLayer.activeStateCurrentTime,before);
  }
  assert.equal(anim.offscreenUpdate,pc.OFFSCREENUPDATE_NONE);
  assert.equal(anim.evaluationInterval,6);
  app.destroy();runCleanups();
});

test('SDK 11.0 starters install only their selected PlayCanvas systems and loaders',()=>{
  for (const scene of ['sprites','lit']) {
    const {sdk,pc,create,runCleanups}=nativeAppTest();
    assert.equal(sdk.SDK_VERSION,'11.0.0');
    assert.equal('Application' in pc,false);
    const app=create({scene});
    assert.ok(app instanceof PlayCanvas.AppBase);
    const world=scene!=='sprites';
    assert.ok(app.systems.camera && app.loader.getHandler('texture'));
    assert.ok(!app.soundManager && !app.systems.sound && !app.systems.audiolistener && !app.systems.anim);
    for (const type of ['audio','animation','animclip','animstategraph']) assert.ok(!app.loader.getHandler(type));
    assert.equal(app.scene.clusteredLightingEnabled,world);
    assert.equal(!!app.systems.sprite,!world);
    assert.equal(!!app.loader.getHandler('textureatlas'),!world);
    assert.ok(!app.loader.getHandler('container') && !app.loader.getHandler('binary') && !app.loader.getHandler('json'));
    assert.equal(!!app.systems.render,world);
    assert.equal(!!app.systems.light,world);
    assert.equal(!!app.systems.particlesystem,false);
    assert.equal(!!app.batcher,false);
    assert.ok(!app.systems.rigidbody && !app.systems.element && !app.systems.script && !app.xr);
    assert.ok(!app.loader.getHandler('html') && !app.loader.getHandler('css'));
    assert.equal(app.hasEvent('framerender'),true);
    app.destroy();
    assert.equal(app.hasEvent('framerender'),false);
    runCleanups();
  }
});

test('3D sprites, particles and batching install independently without an application factory',t=>{
  const sprite=t.mock.method(PlayCanvas.SpriteComponentSystem.prototype,'onUpdate');
  const particle=t.mock.method(PlayCanvas.ParticleSystemComponentSystem.prototype,'onUpdate');
  for (let flags=0;flags<8;flags++) {
    const {create,runCleanups}=nativeAppTest();
    const sprites=!!(flags&1),particles=!!(flags&2),batching=!!(flags&4);
    const app=create({sprites,particles,batching});
    assert.equal(!!app.systems.sprite,sprites);
    assert.equal(!!app.loader.getHandler('sprite'),sprites);
    assert.equal(!!app.loader.getHandler('textureatlas'),sprites);
    assert.equal(!!app.systems.particlesystem,particles);
    assert.equal(!!app.batcher,batching);
    assert.ok(app.systems.render && app.systems.light && app.loader.getHandler('render'));
    const before=[sprite.mock.callCount(),particle.mock.callCount()];
    for(let i=0;i<24;i++) app.update(1/60);
    assert.deepEqual([sprite.mock.callCount()-before[0],particle.mock.callCount()-before[1]],
      [sprites?24:0,particles?24:0]);
    app.destroy();runCleanups();
  }
  const {sdk,runCleanups}=nativeAppTest();
  assert.equal('createPlayCanvasApp' in sdk,false);
  runCleanups();
});

test('Unlit 3D and stock sprites skip lighting work while WebGPU keeps clusters and native options stay intact',()=>{
  for (const backend of ['webgl2','webgpu'] as const) {
    for (const mode of ['sprite','lit','native','world','baked','bakedWithLights']) {
      const {create,pc,device,sdk,runCleanups}=nativeAppTest('',backend);
      const options=new pc.AppOptions();
      options.graphicsDevice=device;
      options.componentSystems=[pc.CameraComponentSystem,pc.SpriteComponentSystem];
      options.devtools=false;
      const app=mode==='native' ? initOptions(sdk,pc,options)
        : mode==='baked' ? create({unlit:true,batching:true,resourceHandlers:[pc.ContainerHandler]})
        : mode==='bakedWithLights' ? create({unlit:true,componentSystems:[pc.LightComponentSystem]})
        : mode==='world' ? create() : create({scene:'sprites',
          componentSystems:mode==='lit' ? [pc.LightComponentSystem] : []});
      const unlit=mode==='sprite' || mode==='baked';
      assert.equal(app.scene.clusteredLightingEnabled,!unlit || backend==='webgpu');
      assert.equal(app.scene.lighting.shadowsEnabled,!unlit || backend==='webgl2');
      if(mode==='baked') {
        assert.ok(app.batcher && app.systems.render && app.loader.getHandler('container'));
        assert.ok(!app.systems.light && !app.systems.sprite);
      }
      if(mode==='bakedWithLights') assert.ok(app.systems.light);
      app.destroy();
      runCleanups();
    }
  }
});

test('Silent and static scenes omit idle updates while explicit audio and animation use native systems',t=>{
  const sound=t.mock.method(PlayCanvas.SoundComponentSystem.prototype,'onUpdate');
  const listener=t.mock.method(PlayCanvas.AudioListenerComponentSystem.prototype,'onUpdate');
  const anim=t.mock.method(PlayCanvas.AnimComponentSystem.prototype,'onAnimationUpdate');
  for (const enabled of [false,true]) {
    const {create,pc,runCleanups}=nativeAppTest();
    const manager=enabled ? new pc.SoundManager() : undefined;
    const app=create(enabled ? {audio:true,animation:true,soundManager:manager,
      componentSystems:[pc.SoundComponentSystem,pc.AnimComponentSystem],resourceHandlers:[pc.AudioHandler]} : {});
    if (enabled) {
      assert.equal(app.soundManager,manager);
      assert.ok(app.systems.sound && app.systems.audiolistener && app.systems.anim);
      for (const type of ['audio','animation','animclip','animstategraph']) assert.ok(app.loader.getHandler(type));
    }
    for (let i=0;i<240;i++) app.update(1/60);
    for (const fn of [sound,listener,anim]) assert.equal(fn.mock.callCount(),enabled?240:0);
    app.destroy();
    runCleanups();
  }
});

test('A silent application rejects sound requests before reading offline bytes',async()=>{
  const manifest=[{path:'clip.wav',mimeType:'audio/wav',byteLength:1}];
  const {mockWindow,create,runCleanups}=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest}));
  const app=create();
  const assets=mockWindow.StudyVerseAssets as {
    loadSound(app:PlayCanvas.AppBase,path:string):Promise<PlayCanvas.Asset>;
    dispose():void;
  };
  await assert.rejects(assets.loadSound(app,'clip.wav'),/AudioHandler/);
  assert.equal(app.assets.list().length,0);
  app.destroy();assets.dispose();runCleanups();
});

test('SDK rejects uninitialized applications and accepts additional native systems',()=>{
  const {pc,create,runCleanups}=nativeAppTest();
  const env=loadGuestSdkInMockEnv();
  env.bindPlayCanvas(PlayCanvas);
  assert.throws(()=>env.sdk.registerPlayCanvasApp({}),/Initialize a native/);
  env.runCleanups();
  const app=create({audio:false,componentSystems:[pc.CameraComponentSystem,pc.ParticleSystemComponentSystem],
    resourceHandlers:[pc.TextureHandler,pc.TextHandler]});
  assert.ok(app.systems.particlesystem && app.loader.getHandler('text'));
  assert.ok(!app.soundManager && !app.systems.sound && !app.loader.getHandler('audio'));
  app.destroy();
  runCleanups();
});

test('Native gameplay motion waits for the last pause reason and preserves authored playback',()=>{
  const {create,sdk,applyGraphics,setHidden,runCleanups}=nativeAppTest();
  const app=create({particles:true,animation:true});
  function actor(){
    const entity=new PlayCanvas.Entity('actor',app);
    app.root.addChild(entity);
    entity.addComponent('anim');
    entity.anim!.playing=true;
    entity.addComponent('particlesystem',{numParticles:2,loop:true});
    return entity;
  }
  const player=actor(), menu=actor(), idle=actor();
  idle.anim!.playing=false;
  idle.particlesystem!.pause();
  sdk.registerGameplayMotion({animations:[player.anim,idle.anim],particles:[player.particlesystem,idle.particlesystem]});
  const a=sdk.createLoop(()=>{}), b=sdk.createLoop(()=>{});
  a.start(app);b.start(app);
  function check(active:boolean){
    const game=player.particlesystem!.emitter!, ui=menu.particlesystem!.emitter!;
    const before=game.simTimeTotal, menuBefore=ui.simTimeTotal;
    app.update(1/60);
    assert.equal(app.stats.frame.animEvaluated,active ? 2 : 1);
    assert.equal(game.simTimeTotal>before,active);
    assert.ok(ui.simTimeTotal>menuBefore);
    assert.ok(player.anim!.enabled && menu.anim!.enabled);
    assert.equal(player.anim!.playing,active);
    assert.equal(player.particlesystem!.isPlaying(),active);
    assert.equal(idle.anim!.playing,false);
    assert.equal(idle.particlesystem!.isPlaying(),false);
    assert.ok(menu.anim!.playing && menu.particlesystem!.isPlaying());
  }
  a.pause();check(true);
  b.pause();check(false);
  applyGraphics('performance',{},false,true);
  a.resume();check(false);
  setHidden(true);
  applyGraphics('auto');check(false);
  setHidden(false);check(true);
  setHidden(true);check(false);
  setHidden(false);check(true);
  a.pause();check(false);
  a.resume();check(true);
  a.dispose();b.dispose();app.destroy();runCleanups();
});

test('Animation registration shares one removal listener and uses native playback flags across holds',t=>{
  const {create,sdk,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({animation:true});
  const system=app.systems.anim!;
  const once=t.mock.method(app,'once'),on=t.mock.method(system,'on');
  const actors=Array.from({length:512},()=>{
    const entity=new PlayCanvas.Entity('Actor',app);
    app.root.addChild(entity);
    entity.addComponent('anim');
    const anim=entity.anim!;
    anim.playing=true;
    anim.evaluationInterval=3;
    return anim;
  });
  assert.equal(on.mock.callCount(),0);
  const single=sdk.registerGameplayMotion({animations:[actors[0]]});
  const release=sdk.registerGameplayMotion({animations:actors.slice(1)});
  applyGraphics('performance',{},false,true);
  applyGraphics('high',{},false,true);
  assert.equal(once.mock.calls.filter(c=>c.arguments[0]==='destroy').length,0);
  assert.deepEqual(on.mock.calls.map(c=>c.arguments[0]),['beforeremove']);
  assert.ok(actors.every(a=>a.enabled && !a.playing && !a.hasEvent('beforeremove')));
  app.update(1/60);
  assert.equal(app.stats.frame.animEvaluated,0);
  single();
  actors[0].playing=false;
  actors[1].entity.removeComponent('anim');
  applyGraphics('high');
  assert.equal(on.mock.callCount(),1);
  assert.ok(actors[0].enabled && !actors[0].playing);
  assert.equal(actors[1].entity.anim,undefined);
  assert.ok(actors.slice(2).every(a=>a.enabled && a.playing && a.evaluationInterval===3));
  release();
  assert.ok(on.mock.calls.every(c=>c.result?.removed));
  sdk.registerGameplayMotion({animations:actors.slice(2)});
  applyGraphics('auto',{},false,true);
  app.destroy();runCleanups();
  assert.ok(on.mock.calls.every(c=>c.result?.removed));
});

test('A managed AppBase honors a host pause present before start',()=>{
  const {sdk,applyGraphics,bindPlayCanvas,runCleanups}=loadGuestSdkInMockEnv({telemetry:false});
  const pc=bindPlayCanvas(PlayCanvas);
  const device=new PlayCanvas.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  const app=initializeNativeApp(sdk,pc,device,{animation:true});
  const add=(menu=false)=>{
    const entity=new pc.Entity('actor',app);
    app.root.addChild(entity);
    const animation=entity.addComponent('anim',{playing:true});
    if (!menu) sdk.registerGameplayMotion({animations:[animation]});
    return animation;
  };
  const early=add();
  applyGraphics('auto',{},false,true);
  app.start();
  const late=add(),menu=add(true);
  assert.ok(early.enabled && late.enabled && menu.enabled);
  app.update(1/60);
  assert.equal(app.stats.frame.animEvaluated,1);
  applyGraphics('auto');
  app.update(1/60);
  assert.equal(app.stats.frame.animEvaluated,3);
  app.destroy();runCleanups();
});

test('Animations assigned after a pause stay frozen and preserve disabled actors, UI and replacements',()=>{
  const {create,sdk,pc,applyGraphics,setHidden,runCleanups}=nativeAppTest();
  const app=create({animation:true});
  const add=(ui=false,enabled=true)=>{
    const entity=new pc.Entity('Actor',app);
    if (ui) entity.addComponent('render',{type:'box',layers:[pc.LAYERID_UI]});
    entity.addComponent('anim',{enabled});
    app.root.addChild(entity);
    return entity;
  };
  const disabled=add(false,false);
  applyGraphics('high',{},false,true);
  const game=add(),menu=add(true),old=add();
  const removed=old.anim;
  sdk.registerGameplayMotion({animations:[removed]});
  old.removeComponent('anim');
  old.addComponent('anim');
  const slide=new pc.AnimTrack('Slide',10,[new pc.AnimData(1,new Float32Array([0,10]))],
    [new pc.AnimData(3,new Float32Array([0,0,0,10,0,0]))],
    [new pc.AnimCurve([{entityPath:['Actor'],component:'graph',propertyPath:['localPosition']}],
      0,0,pc.INTERPOLATION_LINEAR)]);
  for (const actor of [game,menu,old,disabled]) actor.anim.assignAnimation('Slide',slide);
  sdk.registerGameplayMotion({animations:[game.anim,old.anim,disabled.anim]});
  menu.anim.evaluationInterval=3;
  setHidden(true);applyGraphics('auto');
  let evaluations=0, skips=0;
  for(let i=0;i<6;i++) {
    app.update(1/30);
    evaluations+=app.stats.frame.animEvaluated;
    skips+=app.stats.frame.animIntervalSkipped;
  }
  assert.deepEqual([evaluations,skips],[2,4]);
  assert.equal(game.getLocalPosition().x,0);
  assert.equal(old.getLocalPosition().x,0);
  assert.ok(menu.getLocalPosition().x>0);
  setHidden(false);
  for(let i=0;i<6;i++) app.update(1/30);
  assert.ok(game.getLocalPosition().x>0 && old.getLocalPosition().x>0);
  assert.equal(disabled.anim.enabled,false);
  assert.notEqual(old.anim,removed);
  app.destroy();runCleanups();
});

test('Cloning and changing enabled during a pause preserve native animation intent',()=>{
  const {create,sdk,applyGraphics,setHidden,runCleanups}=nativeAppTest();
  const app=create({animation:true});
  const source=new PlayCanvas.Entity('Actor',app);
  app.root.addChild(source);
  source.addComponent('anim',{playing:true});
  const off=source.clone();
  app.root.addChild(off);
  off.anim!.enabled=false;
  sdk.registerGameplayMotion({animations:[source.anim,off.anim]});
  applyGraphics('auto',{},false,true);
  const copy=source.clone(), disabled=off.clone();
  app.root.addChild(copy);
  app.root.addChild(disabled);
  assert.ok(copy.anim!.enabled && !disabled.anim!.enabled);
  // Clones are native, independent instances. Set their desired playback
  // before registering so the source's temporary pause is never inherited.
  copy.anim!.playing=disabled.anim!.playing=true;
  sdk.registerGameplayMotion({animations:[copy.anim,disabled.anim]});
  source.anim!.enabled=false;
  off.anim!.enabled=true;
  setHidden(true);
  applyGraphics('auto');
  app.update(1/60);
  assert.equal(app.stats.frame.animEvaluated,0);
  setHidden(false);
  app.update(1/60);
  assert.equal(app.stats.frame.animEvaluated,2);
  assert.ok(copy.anim!.enabled && off.anim!.enabled);
  assert.ok(!source.anim!.enabled && !disabled.anim!.enabled);
  app.destroy();runCleanups();
});

test('Motion registration rolls back partial registration and rejects mismatched components',()=>{
  const {create,sdk,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({sprites:true});
  const entity=new PlayCanvas.Entity('actor',app);
  app.root.addChild(entity);
  entity.addComponent('sprite');
  const sprite=entity.sprite!;
  applyGraphics('auto',{},false,true);
  assert.throws(()=>sdk.registerGameplayMotion({sprites:[sprite,{}]}),/component/);
  for(const invalid of [{animations:[sprite]},{particles:[sprite]}])
    assert.throws(()=>sdk.registerGameplayMotion(invalid),/component/);
  assert.ok(!sprite.hasEvent('play') && !sprite.hasEvent('resume'));
  const off=sdk.registerGameplayMotion({sprites:[sprite]});
  const tracked=sdk.registerGameplayMotion({sprites:[sprite]});
  off();off();
  assert.ok(sprite.hasEvent('play'));
  entity.removeComponent('sprite');
  assert.ok(!sprite.hasEvent('play') && !sprite.hasEvent('resume'));
  applyGraphics('auto');
  tracked();
  app.destroy();runCleanups();
});

test('A lazy CameraFrame commits AA and scale together without a canvas ratio round trip',()=>{
  const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
  Object.assign(device.canvas,{width:800,height:600,clientWidth:800,clientHeight:600});
  let resizes=0, ratio=1;
  app.updateCanvasSize=()=>{resizes++;};
  const viewport=sdk.observeViewport(app,()=>{},{maxDpr:1});
  const writes:number[]=[], frames:number[][]=[];
  Object.defineProperty(device,'maxPixelRatio',{get:()=>ratio,set(next){writes.push(next);ratio=next;}});
  const frame={app,rendering:{samples:1,renderTargetScale:1},update(){
    frames.push([this.rendering.samples,this.rendering.renderTargetScale]);
  }};
  let release:(()=>void)|undefined;
  const off=sdk.registerGraphicsEffects({lowAntiAliasing:true,antiAliasing(level:string|null){
    if (!level || level==='off') {release?.();release=undefined;}
    else if (!release) release=sdk.registerGraphicsEffects({cameraFrame:frame});
  }});
  resizes=0;
  applyGraphics('performance',{antiAliasing:'high'});
  assert.deepEqual(frames,[[4,.75]]);
  assert.deepEqual(writes,[]);
  assert.equal(resizes,1);
  applyGraphics('balanced',{antiAliasing:'low'});
  assert.deepEqual(frames,[[4,.75],[1,.9]]);
  applyGraphics('balanced',{antiAliasing:'low',texture:'low'});
  assert.equal(resizes,2);
  applyGraphics('performance',{antiAliasing:'off'});
  assert.deepEqual(frames,[[4,.75],[1,.9],[1,1]]);
  assert.deepEqual(writes,[.75]);
  assert.equal(resizes,3);
  off();viewport.dispose();app.fire('destroy');runCleanups();
});

test('Leaving automatic relief publishes a single restore for each affected setting',()=>{
  const {app,sdk,applyGraphics,mockWindow,runCleanups}=performanceApp();
  const textures:string[]=[], levels:(string|null)[]=[];
  mockWindow.StudyVerseAssets={setTextureQuality:(quality:string)=>textures.push(quality)};
  const off=sdk.registerGraphicsEffects({antiAliasing:(level:string|null)=>levels.push(level)});
  applyGraphics('auto',{antiAliasing:'high'},false,false,true);
  app.stats.vramTotalBytes=1024**3;
  for (let i=0;i<150;i++) app.step(1000/60);
  assert.deepEqual(levels,['high']);
  assert.deepEqual(textures,['auto','performance']);
  applyGraphics('balanced');
  assert.deepEqual(levels,['high',null]);
  assert.deepEqual(textures,['auto','performance','balanced']);
  off();app.fire('destroy');runCleanups();
});

test('Removing one light or camera preserves sibling effects and unregisters only its own listeners',()=>{
  const {app,sdk,device,applyGraphics,runCleanups}=performanceApp();
  const light=(mode=2)=>Object.assign(new EventHandler(),{
    system:{app},castShadows:true,shadowResolution:2048,shadowUpdateMode:mode,
  });
  const a=light(), b=light(), baked=light(0), full=light();
  const camera=new EventHandler();
  let updates=0;
  const frame={app,cameraComponent:camera,rendering:{samples:1,renderTargetScale:1},update(){updates++;}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame,shadowLights:[a,b,b,baked]});
  const other=sdk.registerGraphicsEffects({shadowLights:[full],shadowInterval:1});
  applyGraphics('performance',{antiAliasing:'high',shadows:'low'});
  assert.equal(updates,1);
  a.fire('beforeremove');baked.fire('beforeremove');full.fire('beforeremove');
  for (const removed of [a,baked,full]) {
    assert.equal(removed.hasEvent('beforeremove'),false);
    assert.equal(removed.shadowResolution,2048);
  }
  assert.equal(baked.shadowUpdateMode,0);
  assert.equal(b.shadowResolution,512);
  assert.equal(frame.rendering.samples,4);
  assert.equal(device.maxPixelRatio,1);
  applyGraphics('balanced',{antiAliasing:'low',shadows:'medium'});
  assert.equal(updates,2);
  assert.equal(b.shadowResolution,1024);
  camera.fire('beforeremove');
  assert.equal(camera.hasEvent('beforeremove'),false);
  assert.equal(device.maxPixelRatio,.9);
  assert.equal(updates,2);
  applyGraphics('performance',{shadows:'low'});
  assert.equal(b.shadowResolution,512);
  app.step(40);
  assert.equal(b.shadowUpdateMode,1);
  app.fire('destroy');
  assert.equal(b.shadowUpdateMode,2);
  assert.equal(b.hasEvent('beforeremove'),false);
  assert.equal(app.hasEvent('prerender'),false);
  applyGraphics('auto');
  assert.equal(updates,2);
  off();off();other();runCleanups();
});

test('Native update time drives gameplay independently of real presentation deadlines',()=>{
  const {create,sdk,applyGraphics,stepRaf,runCleanups}=nativeAppTest();
  const app=create();
  app.autoRender=app.renderNextFrame=false;
  let t=1000, steps=0, draws=0, seconds=0;
  function frames(count:number) {
    for (let i=0;i<count;i++) {
      stepRaf(20);
      app.tick(t+=20);
    }
  }
  const loop=sdk.createLoop((dt:number)=>{draws++;seconds+=dt;return false;},
    {simulate:()=>steps++,fixedDt:.01,requestRender:true});
  applyGraphics('performance');
  loop.start(app);
  frames(1);
  for (const [speed,cap,expected] of [[1,.1,1],[.5,.1,.5],[0,.1,0],[1,.01,.5],[2,.1,2]]) {
    app.timeScale=speed;
    app.maxDeltaTime=cap;
    draws=steps=seconds=0;
    frames(50);
    assert.equal(draws,30);
    assert.equal(steps,Math.round(expected*100));
    assert.ok(Math.abs(seconds-expected)<1e-6);
  }
  assert.equal(loop.getStats().droppedFrames,0);
  loop.dispose();
  app.destroy();runCleanups();
});

test('Input precedes PlayCanvas snapshots and survives a skipped draw or a substep without repeating',()=>{
  const {create,sdk,applyGraphics,stepRaf,setHidden,runCleanups}=nativeAppTest();
  let edge=0, snapshots=0, reads=0;
  const keyboard={update(){edge=0;snapshots++;},off(){},detach(){}};
  const app=create({keyboard});
  app.autoRender=app.renderNextFrame=false;
  let t=1000;
  function frame(ms:number,flags=0){
    edge=flags;stepRaf(ms);app.tick(t+=ms);
    assert.equal(edge,0);
  }
  const actions:number[]=[], draws:number[]=[];
  const simulation=sdk.createLoop(()=>false,{
    input(){reads++;return edge;},
    simulate(_dt:number,bits:number){actions.push(bits);},
    fixedDt:.02,requestRender:true,
  });
  const presentation=sdk.createLoop((_dt:number,_elapsed:number,_mark:unknown,_alpha:unknown,bits:number)=>{
    draws.push(bits);
    return false;
  },{input:()=>edge,requestRender:true});
  applyGraphics('performance');
  simulation.start(app);presentation.start(app);
  frame(10);frame(5,1);frame(5,2);
  assert.deepEqual(actions,[]);
  assert.deepEqual(draws,[0]);
  frame(55);
  assert.deepEqual(actions,[3,0,0]);
  assert.deepEqual(draws,[0,3]);
  assert.equal(reads,snapshots);
  frame(2,4);simulation.pause();frame(50,8);simulation.resume();
  frame(20);frame(20);
  assert.equal(actions.at(-1),0);
  frame(2,16);setHidden(true);frame(100);setHidden(false);
  frame(20);frame(20);
  assert.equal(actions.at(-1),0);
  frame(1,32);applyGraphics('performance',{},false,true);frame(20);
  applyGraphics('performance');frame(20);frame(20);
  assert.equal(actions.at(-1),0);
  frame(1,64);app.timeScale=0;frame(50,128);app.timeScale=1;frame(20);
  assert.equal(actions.at(-1),0);
  simulation.dispose();presentation.dispose();app.destroy();runCleanups();
});

test('A render callback cannot consume pending simulation input before the first fixed step',()=>{
  const {create,sdk,runCleanups}=nativeAppTest();
  const app=create();
  let edge=0;
  const actions:number[]=[];
  const loop=sdk.createLoop(()=>false,{input:()=>edge,fixedDt:.02,
    simulate:(_dt:number,mask:number)=>actions.push(mask)});
  loop.start(app);
  app.update(0);
  edge=1;app.update(.01);edge=0;app.update(.01);
  assert.deepEqual(actions,[1]);
  loop.dispose();app.destroy();runCleanups();
});

test('Registered sprite clips freeze during staging and nested pauses and respect stop, replacement and removal',async()=>{
  const {create,sdk,applyGraphics,setHidden,runCleanups}=nativeAppTest();
  const app=create({scene:'sprites',audio:false});
  const sprite=new PlayCanvas.Sprite(app.graphicsDevice,{frameKeys:['0','1','2','3']});
  function actor(){
    const entity=new PlayCanvas.Entity('sprite',app);
    app.root.addChild(entity);
    entity.addComponent('sprite',{type:'animated'});
    const component=entity.sprite!;
    for (const name of ['run','jump']) component.addClip({name,fps:4,loop:true,sprite});
    component.play('run');
    return component;
  }
  const hero=actor(), menu=actor(), idle=actor();
  idle.pause();
  const loop=sdk.createLoop(()=>false);
  const release=sdk.registerGameplayMotion({sprites:[hero,idle]});
  await loop.prepare(app,()=>{
    assert.ok(hero.currentClip.isPaused && idle.currentClip.isPaused);
    assert.ok(!menu.currentClip.isPaused);
  });
  assert.ok(!hero.currentClip.isPaused && idle.currentClip.isPaused);
  loop.start(app);
  const watching=(active:boolean)=>{
    for (const event of ['play','resume']) assert.equal(hero.hasEvent(event),active);
  };
  watching(false);
  const run=hero.currentClip;
  app.update(.1);
  const time=run.time;
  loop.pause();
  watching(true);
  hero.resume();
  app.update(.1);
  assert.ok(run.isPaused);
  assert.equal(run.time,time);
  applyGraphics('auto',{},false,true);
  loop.resume();
  watching(true);
  run.resume();
  app.update(.2);
  assert.equal(run.time,time);
  assert.ok(menu.currentClip.time>time);
  assert.ok(run.isPaused && idle.currentClip.isPaused);
  setHidden(true);applyGraphics('auto');app.update(.1);
  assert.equal(run.time,time);
  setHidden(false);app.update(.1);
  watching(false);
  assert.ok(run.time>time && idle.currentClip.isPaused);
  loop.pause();
  const jump=hero.play('jump');
  assert.ok(jump.isPaused);
  loop.resume();
  assert.ok(!jump.isPaused && jump.isPlaying);
  loop.pause();hero.stop();loop.resume();
  assert.equal(jump.isPlaying,false);
  hero.play('run');loop.pause();
  const also=sdk.registerGameplayMotion({sprites:[hero]});
  release();release();
  assert.ok(hero.currentClip.isPaused);
  also();assert.ok(!hero.currentClip.isPaused);
  watching(false);
  const remove=sdk.registerGameplayMotion({sprites:[hero]});
  hero.entity.removeComponent('sprite');
  watching(false);
  assert.equal(hero.hasEvent('beforeremove'),false);
  remove();loop.dispose();app.destroy();sprite.destroy();runCleanups();
});

test('Clustered point and spot lights share a reversible atlas override independently of directional lights',()=>{
  const {sdk,app,applyGraphics,runCleanups}=performanceApp();
  const lighting={shadowAtlasResolution:4096};
  Object.assign(app.scene,{clusteredLightingEnabled:true,lighting});
  const light=(type:string)=>Object.assign(new EventHandler(),{
    system:{app},type,castShadows:true,shadowResolution:2048,shadowUpdateMode:2,
  });
  const point=light('omni'), spot=light('spot'), sun=light('directional');
  const off=sdk.registerGraphicsEffects({shadowLights:[point,sun]});
  applyGraphics('performance',{shadows:'low'});
  const other=sdk.registerGraphicsEffects({shadowLights:[spot]});
  assert.equal(lighting.shadowAtlasResolution,512);
  assert.deepEqual([point.shadowResolution,spot.shadowResolution,sun.shadowResolution],[2048,2048,512]);
  point.fire('beforeremove');
  applyGraphics('balanced',{shadows:'medium'});
  assert.equal(lighting.shadowAtlasResolution,1024);
  assert.equal(sun.shadowResolution,1024);
  other();other();
  assert.equal(lighting.shadowAtlasResolution,4096);
  assert.equal(sun.shadowResolution,1024);
  off();assert.equal(sun.shadowResolution,2048);
  app.fire('destroy');runCleanups();
});

function trackedTextures(){
  const manifest=['one.png','two.png'].map(path=>({path,mimeType:'image/png',byteLength:1,width:1,height:1}));
  const env=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"token"',manifest})+`
    const createImageBitmap=async()=>({width:1,height:1,close(){}});
    __installInlineAssets(${JSON.stringify(manifest.map(({path})=>({path,mediaType:'image/png',dataBase64:'AA=='})))});
  `);
  Object.assign(env.device,{_isImageBrowserInterface:()=>true});
  const app=env.create({audio:false});
  const assets=env.mockWindow.StudyVerseAssets as {
    loadTexture(app:PlayCanvas.AppBase,path:string):Promise<{texture:PlayCanvas.Texture,dispose():void}>;
    dispose():void;
  };
  const load=(path='one.png')=>assets.loadTexture(app,path);
  const close=()=>{app.destroy();assets.dispose();env.runCleanups();};
  return {...env,app,load,close};
}

test('Native retirement clears pinned handles, direct textures and aliases across trackers without damaging a replacement',async()=>{
  for (const remove of [true,false]) {
    const {sdk,app,load,close}=trackedTextures();
    const a=sdk.createResourceTracker(),b=sdk.createResourceTracker();
    const meta={category:'gpu'};
    const first=await a.acquire('a',load,meta);
    const asset=app.assets.list()[0];
    const second=await load();
    a.retain('alias',second,meta);
    a.pin('a');
    a.release('a');
    b.retain('direct',first.texture,meta);
    b.retain('native',asset,meta);
    assert.equal(a.trackedBytes,4);
    assert.equal(b.trackedBytes,4);
    if (remove) app.assets.remove(asset);
    else asset.unload();
    assert.equal(a.get('a'),null);
    assert.equal(b.get('direct'),null);
    assert.equal(a.getStats().entryCount+b.getStats().entryCount,0);
    assert.equal(a.getStats().pinnedBytes+b.trackedBytes,0);
    await assert.rejects(a.acquire('late',()=>first,meta),/unloaded/);
    const fresh=await a.acquire('a',load,meta);
    first.dispose();
    second.dispose();
    assert.notEqual(first.texture,fresh.texture);
    assert.equal(app.assets.list()[0].resource,fresh.texture);
    a.disposeAll();b.disposeAll();close();
  }
});

test('Managed worlds retire shared required assets once and reload only missing claims on transition',async()=>{
  const {sdk,app,load,close}=trackedTextures();
  const reads:string[]=[];
  const world=sdk.createWorldStreamer({manageGpuAssets:true,maxPrefetch:0,
    zones:['a','b'].map(id=>({id,requiredAssets:['one.png','two.png']})),
    loadAsset(path:string){reads.push(path);return load(path);}});
  await world.transitionTo('a');
  world.pinCheckpoint('a');
  await world.transitionTo('b');
  const first=world.getResource('one.png'),other=world.getResource('two.png');
  app.assets.list().find(asset=>asset.resource===first.texture)!.unload();
  const stale=world.getZoneState();
  assert.equal(world.getResource('one.png'),null);
  assert.deepEqual([stale.gpuBytes,stale.residentAssets,stale.checkpointZoneId],[4,1,'a']);
  assert.deepEqual(stale.loadedZones,[]);
  await world.transitionTo('b');
  await world.transitionTo('a');
  assert.notEqual(world.getResource('one.png').texture,first.texture);
  assert.equal(world.getResource('two.png'),other);
  assert.deepEqual(reads,['one.png','two.png','one.png']);
  assert.equal(world.getZoneState().residentAssets,2);
  assert.equal(world.getZoneState().gpuBytes,8);
  const pending=world.transitionTo('b');
  app.assets.list().find(asset=>asset.resource===other.texture)!.unload();
  await assert.rejects(pending,/unloaded/);
  assert.equal(world.getZoneState().targetZoneId,null);
  await world.transitionTo('b');
  assert.deepEqual(reads,['one.png','two.png','one.png','two.png']);
  world.dispose();
  assert.equal(world.getZoneState().residentAssets,0);
  close();
});

test('Resource counters follow aliases, promotions, pins, replacements and concurrent acquisitions',async()=>{
  const {sdk,runCleanups}=loadGuestSdkInMockEnv();
  const t=sdk.createResourceTracker(), shared={};
  const check=(bytes:number,pinned:number,gpu:number)=>{
    const s=t.getStats();
    assert.deepEqual([t.trackedBytes,s.trackedBytes,s.pinnedBytes,s.gpuEstimatedBytes,s.categoryBytes.gpu,
      s.decodedEstimatedBytes],[bytes,bytes,pinned,gpu,gpu,bytes-gpu]);
    s.categoryBytes.gpu=-1;
  };
  t.retain('one',shared,{bytes:64});
  t.retain('two',shared,{bytes:128,category:'gpu'});
  check(128,128,128);
  t.release('one');t.pin('one');t.pin('one');t.release('two');
  check(128,128,128);
  t.unpin('one');check(128,0,128);
  await Promise.all([t.acquire('two',()=>{}),t.acquire('two',()=>{})]);
  t.release('two');check(128,128,128);
  t.retain('two',{}, {bytes:10,category:'audio'});
  check(138,10,128);
  t.release('two');t.release('two');check(138,0,128);
  t.trim();check(0,0,0);
  const refs=await Promise.all([1,2].map(()=>t.acquire('key',()=>({}),{bytes:32})));
  assert.equal(refs[0],refs[1]);
  t.release('key');check(32,32,0);
  t.release('key');check(32,0,0);
  t.disposeAll();check(0,0,0);runCleanups();
});

test('Polling 512 tracked resources and a 128-asset zone visits only the zone record',async()=>{
  let visits=0;
  class MeteredMap<K,V> extends Map<K,V> {
    override forEach(...args:Parameters<Map<K,V>['forEach']>){visits+=this.size;super.forEach(...args);}
    override values(){visits+=this.size;return super.values();}
    override entries(){visits+=this.size;return super.entries();}
    override [Symbol.iterator](){visits+=this.size;return super[Symbol.iterator]();}
  }
  const {sdk,runCleanups}=loadGuestSdkInMockEnv({mapType:MeteredMap});
  const t=sdk.createResourceTracker({maxEntries:512});
  for(let i=0;i<512;i++)t.retain(i,{},{bytes:256});
  const world=sdk.createWorldStreamer({manageGpuAssets:true,
    zones:[{id:'one',requiredAssets:Array.from({length:128},(_,i)=>'asset'+i)}],
    loadAsset:()=>({gpuSize:256})});
  await world.transitionTo('one');
  visits=0;
  for(let i=0;i<60;i++)assert.equal(t.getStats().trackedBytes,512*256);
  assert.equal(visits,0);
  for(let i=0;i<60;i++)assert.equal(world.getZoneState().gpuBytes,128*256);
  assert.equal(visits,60);
  world.dispose();t.disposeAll();runCleanups();
});

test('PlayCanvas GPU accounting charges allocations once while disposing independent handles and aliases',()=>{
  const {sdk,create,device,runCleanups}=nativeAppTest();
  const app=create();
  const first=sdk.createResourceTracker(),second=sdk.createResourceTracker();
  const texture=new PlayCanvas.Texture(device,{width:512,height:512,mipmaps:true});
  const bytes=texture.gpuSize;
  assert.equal(bytes,1398100);
  const buffer=new PlayCanvas.IndexBuffer(device,PlayCanvas.INDEXFORMAT_UINT16,16);
  first.retain('raw',texture,{category:'gpu'});
  first.retain('index',buffer,{category:'gpu'});
  assert.equal(first.getStats().gpuEstimatedBytes,bytes+32);
  first.dispose('index');
  let closed=0;
  const wrap=()=>({texture,gpuBytes:bytes,dispose(){closed++;}});
  const a=wrap(),b=wrap();
  first.retain('a',a,{category:'gpu'});
  first.retain('b',b,{category:'gpu'});
  second.retain('alias',a,{category:'gpu'});
  const stats=first.getStats();
  assert.deepEqual([stats.trackedBytes,stats.gpuEstimatedBytes,stats.pinnedBytes,stats.categoryBytes.gpu],
    [bytes,bytes,bytes,bytes]);
  first.dispose('raw'); first.dispose('a');
  assert.equal(closed,0);
  first.disposeAll();
  assert.equal(closed,1);
  assert.equal(second.getStats().trackedBytes,bytes);
  second.disposeAll();
  assert.equal(closed,2);
  texture.destroy();app.destroy();runCleanups();
});

test('World prefetch reads native VRAM between frames and preserves the requested transition',async()=>{
  const {sdk,app,runCleanups}=performanceApp();
  const budget=sdk.detectCapabilities().workingSetBudgetBytes;
  const calls:string[]=[];
  const streamer=sdk.createWorldStreamer({
    zones:[{id:'first',neighbors:['next'],requiredAssets:[]},{id:'next',requiredAssets:['bridge']}],
    manageGpuAssets:true,gpuBytes:()=>8*1024**2,
    loadAsset(_path:string,_signal:AbortSignal,priority:string){calls.push(priority);return {dispose(){}};},
  });
  app.stats.vramTotalBytes=budget*.75-4*1024**2;
  await streamer.transitionTo('first');
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.deepEqual(calls,[]);
  await streamer.transitionTo('next');
  assert.deepEqual(calls,['required']);
  assert.equal(streamer.getZoneState().activeZoneId,'next');
  streamer.dispose();app.fire('destroy');runCleanups();
});

test('Model prefetch reserves fitted mip chains and geometry, skips unknown costs and always honors explicit travel',async t=>{
  const modelGpu={geometryBytes:1024*1024,uint8Indices:0,images:[{source:0,srgb:true,width:2048,height:2048,samplers:1,mipmaps:true}]};
  const manifest=[
    {path:'arena.glb',mimeType:'model/gltf-binary',byteLength:64,modelGpu},
    {path:'unknown.glb',mimeType:'model/gltf-binary',byteLength:64},
  ];
  const env=nativeAppTest(buildGuestAssetRuntimeScript({tokenExpr:'"test"',manifest}));
  const {sdk,device,mockWindow,create,runCleanups}=env;
  Object.assign(device,{maxTextureSize:4096});
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*1024**2};
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const api=mockWindow.StudyVerseAssets as {setTextureQuality(mode:string):void};
  for (const [path,quality,override,expected] of [
    ['arena.glb','original',false,'required'],
    ['arena.glb','performance',false,'background'],
    ['unknown.glb','performance',false,'required'],
    ['unknown.glb','original',true,'background'],
  ] as const) {
    api.setTextureQuality(quality);
    const calls:string[]=[];
    const world=sdk.createWorldStreamer({app,manageGpuAssets:true,
      zones:[{id:'entry',neighbors:['arena']},{id:'arena',requiredAssets:[path]}],
      ...(override?{gpuBytes:()=>512}:{}),
      loadAsset(_path:string,_signal:AbortSignal,priority:string){calls.push(priority);return {dispose(){}};},
    });
    await world.transitionTo('entry');
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.deepEqual(calls,expected==='required'?[]:['background']);
    await world.transitionTo('arena');
    assert.deepEqual(calls,[expected]);
    world.dispose();
  }
});

test('Shared model buffers contribute once to global pressure even across separate trackers',()=>{
  const {app,sdk,runCleanups}=performanceApp();
  const budget=sdk.detectCapabilities().workingSetBudgetBytes;
  const shared={numBytes:Math.floor(budget*.55)};
  const model=()=>({type:'container',resource:{data:{renders:[{meshes:[{vertexBuffer:shared}]}]}}});
  const a=sdk.createResourceTracker(),b=sdk.createResourceTracker();
  a.retain('low',model(),{category:'gpu'});
  b.retain('high',model(),{category:'gpu'});
  app.stats.vramTotalBytes=1;app.step(1001);
  assert.equal(a.getStats().memoryPressure,false);
  assert.equal(b.trackedBytes,shared.numBytes);
  a.disposeAll();
  b.retain('scratch',{}, {bytes:Math.floor(budget*.42)});
  app.stats.vramTotalBytes=2;app.step(1001);
  assert.equal(b.getStats().memoryPressure,true);
  b.disposeAll();
  app.fire('destroy');runCleanups();
});

test('Device creation avoids a second MSAA pass and preserves explicit project settings',async()=>{
  const {sdk,bindPlayCanvas,runCleanups}=loadGuestSdkInMockEnv({launch:'sv-game:high-performance:warm'});
  const pc=bindPlayCanvas({createGraphicsDevice:async (_:unknown,options:unknown)=>options});
  const original=Object.freeze({deviceTypes:Object.freeze(['webgpu'])});
  const defaults=await pc.createGraphicsDevice({},original);
  assert.equal(defaults.antialias,false);
  assert.equal(defaults.powerPreference,'high-performance');
  assert.notEqual(original.deviceTypes,defaults.deviceTypes);
  assert.equal((await pc.createGraphicsDevice({},{antialias:true})).antialias,true);
  sdk.setAutomaticGraphics(false);
  assert.equal((await pc.createGraphicsDevice({},{})).antialias,undefined);
  runCleanups();
});

test('PlayCanvas events preserve complete taps between updates, ignore repeats and drop stale input',()=>{
  const {app,sdk,applyGraphics,runCleanups,setHidden}=performanceApp();
  const keyboard=new EventHandler(),mouse=new EventHandler();
  Object.assign(app,{keyboard,mouse,timeScale:1});
  const actions:number[]=[];
  const loop=sdk.createLoop(()=>false,{fixedDt:.01,simulate:(_dt:number,bits:number)=>actions.push(bits),
    inputEvents:{keydown:()=>1,keyup:()=>2,mousedown:()=>4,mouseup:()=>8}});
  applyGraphics('performance');
  loop.start(app);
  const tap=()=>{
    keyboard.fire('keydown',{});keyboard.fire('keyup',{});
    mouse.fire('mousedown',{});mouse.fire('mouseup',{});
  };
  app.step(5);tap();app.step(5);
  assert.deepEqual(actions,[]);
  app.step(25);
  assert.deepEqual(actions,[15,0,0]);
  keyboard.fire('keydown',{event:{repeat:true}});app.step(10);
  assert.equal(actions.at(-1),0);
  tap();loop.pause();assert.equal(keyboard.hasEvent('keydown'),false);
  loop.resume();app.step(10);app.step(10);
  tap();applyGraphics('performance',{},false,true);tap();applyGraphics('performance');
  app.step(10);app.step(10);
  tap();setHidden(true);tap();setHidden(false);app.step(10);app.step(10);
  assert.ok(actions.slice(1).every(bits=>bits===0));
  tap();app.step(10);assert.equal(actions.at(-1),15);
  loop.dispose();assert.ok(!keyboard.hasEvent('keyup') && !mouse.hasEvent('mousedown'));
  app.fire('destroy');runCleanups();
});

test('Sandbox disposal destroys a remaining native app once and skips already destroyed apps',()=>{
  for(const manual of [false,true]){
    const {create,runCleanups}=nativeAppTest();
    const app=create();
    let calls=0;
    const destroy=app.destroy.bind(app);
    app.destroy=()=>{calls++;destroy();};
    if(manual) app.destroy();
    runCleanups();runCleanups();
    assert.equal(calls,1);
    assert.ok(!app.graphicsDevice);
  }
});

test('Whole-scene precompile is the default and visibility filtering is opt in for both warmup APIs',async()=>{
  const {sdk,app,runCleanups}=performanceApp();
  const modes:boolean[]=[];
  Object.assign(app,{precompile:async (options:{frustumCulling:boolean})=>{modes.push(options.frustumCulling);app.fire('precompile:start');}});
  assert.ok(await sdk.prewarmShaders(app,app.scene));
  assert.ok(await sdk.prewarmShaders(app,app.scene,{frustumCulling:true}));
  const loop=sdk.createLoop(()=>{}, {frustumCulling:true});
  assert.ok(await loop.prepare(app,()=>{}));
  assert.deepEqual(modes,[false,true,true]);
  loop.dispose();app.fire('destroy');runCleanups();
});

test('Shader warmup uses the same opted-in camera passes as the next native draw',async()=>{
  const {bindPlayCanvas,sdk,runCleanups}=loadGuestSdkInMockEnv({launch:'sv-game:default:warm'});
  const pc=bindPlayCanvas(PlayCanvas),device=new PlayCanvas.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  Object.assign(device,{samples:1,maxSamples:4});
  const app=initializeNativeApp(sdk,pc,device);
  const frames=Array.from({length:3},()=>{
    const e=new PlayCanvas.Entity('camera',app);
    app.root.addChild(e);
    e.addComponent('camera',{clearColor:new pc.Color(0,0,0,1)});
    const frame=new PlayCanvas.CameraFrame(app,e.camera!);
    frame.rendering.renderFormats=[];
    return frame;
  });
  const releases=frames.map((frame,i)=>sdk.registerGraphicsEffects({
    cameraFrame:frame,bypassEmptyFrame:i!==2,sceneScale:i===0
  }));
  const snapshot=()=>frames.map(frame=>frame.cameraComponent.framePasses.length);
  const compiled:number[][]=[];
  Object.assign(app,{async precompile({frustumCulling=false}={}){compiled.push(snapshot());app.fire('precompile:start');}});
  const loop=sdk.createLoop(()=>{});
  assert.equal(await sdk.prewarmShaders(app,app.scene),false);
  assert.deepEqual(snapshot(),[1,1,1]);
  app.frameRequestId=1;
  assert.ok(await loop.prepare(app,()=>{}));
  assert.deepEqual(compiled[0],[0,0,1]);
  app.fire('prerender');
  assert.deepEqual(snapshot(),compiled[0]);
  frames[0].grading.enabled=true;
  releases[1]();
  assert.ok(await sdk.prewarmShaders(app,app.scene));
  assert.deepEqual(compiled[1],[1,1,1]);
  app.fire('prerender');
  assert.deepEqual(snapshot(),compiled[1]);
  loop.dispose();app.frameRequestId=null;
  for(const release of releases)release();
  for(const frame of frames)frame.destroy();
  app.destroy();runCleanups();
});

test('Gameplay audio holds only registered instances and respects overlapping pauses, stop and removal',()=>{
  const {sdk,create,setHidden,applyGraphics,runCleanups}=nativeAppTest();
  const app=create({audio:true});
  const entity=new PlayCanvas.Entity('source',app);
  app.root.addChild(entity);
  entity.addComponent('sound',{positional:false});
  const component=entity.sound!;
  const run=component.addSlot('run',{overlap:true})!;
  const menu=component.addSlot('menu')!;
  // Drive native slot events with silent test instances in Node.
  function start(slot:PlayCanvas.SoundSlot,paused=false){
    const instance={
      isPlaying:!paused,isPaused:paused,
      pause(){this.isPaused=true;this.isPlaying=false;return true;},
      resume(){this.isPaused=false;this.isPlaying=true;slot.fire('resume',this);},
      stop(){this.isPlaying=this.isPaused=false;slot.instances.splice(slot.instances.indexOf(this as unknown as PlayCanvas.SoundInstance),1);slot.fire('stop',this);},
    };
    slot.instances.push(instance as unknown as PlayCanvas.SoundInstance);
    if(!paused) slot.fire('play',instance);
    return instance;
  }
  const a=start(run),idle=start(run,true),ui=start(menu);
  const loop=sdk.createLoop(()=>false);
  loop.start(app);
  assert.throws(()=>sdk.registerGameplayMotion({sounds:[{component,slots:['constructor']}]}),/existing/);
  const config={sounds:[{component,slots:['run']}]};
  const off=sdk.registerGameplayMotion(config), duplicate=sdk.registerGameplayMotion(config);
  const watching=(active:boolean)=>{
    for(const event of ['play','resume','stop','end']) assert.equal(run.hasEvent(event),active);
  };
  watching(false);
  loop.pause();
  watching(true);
  a.resume();
  assert.ok(a.isPaused && idle.isPaused && ui.isPlaying);
  const b=start(run);
  assert.ok(b.isPaused);
  applyGraphics('auto',{},false,true);setHidden(true);loop.resume();
  a.stop();off();off();setHidden(false);
  watching(true);
  assert.ok(b.isPaused);
  applyGraphics('auto');
  watching(false);
  assert.ok(b.isPlaying && idle.isPaused && !a.isPlaying);
  loop.pause();duplicate();
  watching(false);
  assert.ok(b.isPlaying && idle.isPaused);
  const release=sdk.registerGameplayMotion({sounds:[component]});
  assert.ok(ui.isPaused);
  entity.removeComponent('sound');
  watching(false);
  release();loop.dispose();app.destroy();runCleanups();
});

test('Native AppOptions pass through without default systems, audio or a second clock',()=>{
  const {sdk,pc,device,stepRaf,pendingFrames,applyGraphics,runCleanups}=nativeAppTest();
  const options=new pc.AppOptions();
  options.graphicsDevice=device;
  options.devtools=false;
  options.componentSystems=[pc.CameraComponentSystem];
  options.resourceHandlers=[pc.BinaryHandler];
  const app=initOptions(sdk,pc,options);
  assert.ok(app instanceof PlayCanvas.AppBase && app.systems.camera && app.loader.getHandler('binary'));
  assert.ok(!app.systems.render && !app.soundManager && !app.loader.getHandler('texture'));
  assert.equal(app.update,PlayCanvas.AppBase.prototype.update);
  assert.equal(app.render,PlayCanvas.AppBase.prototype.render);
  app.start();
  let calls=0,steps=0,draws=0;
  app.on('postrender',()=>draws++);
  const loop=sdk.createLoop(()=>{calls++;},{fixedDt:1/60,simulate(){steps++;}});
  loop.start(app);
  applyGraphics('balanced');
  for (let i=0;i<120;i++) {
    stepRaf(1000/60+(i%2 ? -1 : 1));
    app.tick(3200+i*1000/60);
  }
  assert.equal(calls,120);
  assert.equal(draws,120);
  assert.equal(steps,119);
  assert.equal(pendingFrames(),0);
  loop.dispose();app.destroy();runCleanups();
});

test('Hard canvas limits prevent transient oversized renders and return uncapped apps to AUTO',()=>{
  let changed:()=>void,disconnected=false;
  class Observer {
    constructor(callback:()=>void){changed=callback;}
    observe(){}
    disconnect(){disconnected=true;}
  }
  const {sdk,bindPlayCanvas,mockWindow,applyGraphics,runCleanups}=loadGuestSdkInMockEnv({observer:Observer});
  const density=new EventTarget();
  const queries:string[]=[];
  mockWindow.matchMedia=(query:string)=>{queries.push(query);return density;};
  const canvas={width:240,height:160,clientWidth:240,clientHeight:160,style:{width:'100%',height:'100%'}};
  const allocations:number[][]=[];
  let checks=0;
  const device=Object.assign(new EventHandler(),{
    canvas,deviceType:'webgl2',maxPixelRatio:1,maxTextureSize:4096,
    resizeCanvas(w:number,h:number){
      checks++;
      w=Math.floor(w*this.maxPixelRatio);h=Math.floor(h*this.maxPixelRatio);
      if (!w || !h || (w===canvas.width && h===canvas.height)) return;
      this.setResolution(w,h);
    },
    setResolution(w:number,h:number){
      canvas.width=w;canvas.height=h;
      allocations.push([w,h]);device.fire('resizecanvas',w,h);
    }
  });
  class App extends EventHandler {
    autoRender=true;
    graphicsDevice=device;
    resolutionMode='auto';
    xr=Object.assign(new EventHandler(),{active:false});
    render(){this.updateCanvasSize();}
    updateCanvasSize(){
      if (!this.xr.active && this.resolutionMode==='auto') device.resizeCanvas(canvas.clientWidth,canvas.clientHeight);
    }
    setCanvasResolution(mode:string,w=canvas.clientWidth,h=canvas.clientHeight){
      this.resolutionMode=mode;device.resizeCanvas(w,h);
    }
  }
  const pc=bindPlayCanvas({AppBase:App,RESOLUTION_AUTO:'auto',RESOLUTION_FIXED:'fixed'});
  const app:App=new pc.AppBase();
  sdk.registerPlayCanvasApp(app);
  app.fire('start');
  const view=sdk.observeViewport(app,()=>{},{maxDpr:1});
  assert.equal(app.resolutionMode,'fixed');
  checks=0;
  for(let i=0;i<60;i++) app.render();
  assert.equal(checks,0);
  view.setLimits({maxPixels:38400});
  assert.equal(app.resolutionMode,'fixed');
  for (const [w,h] of [[480,320],[480,270],[240,160]]) {
    canvas.clientWidth=w;canvas.clientHeight=h;
    app.render(); // PlayCanvas can render before the observer is notified.
    changed!();app.render();
  }
  assert.deepEqual(allocations,[[261,146],[240,160]]);
  view.setLimits({maxPixels:1});
  assert.deepEqual(allocations.at(-1),[1,1]);
  app.xr.active=true;
  view.setLimits({maxPixels:Infinity,maxDimension:120});
  assert.equal(allocations.length,3);
  app.xr.active=false;app.xr.fire('end');
  assert.equal(canvas.width,120);
  view.setLimits({maxDimension:4096});
  assert.equal(app.resolutionMode,'fixed');
  view.setLimits({maxPixels:38400});
  applyGraphics('performance');
  assert.equal(canvas.width,180);
  applyGraphics('high');
  view.setLimits({maxDpr:2,maxPixels:Infinity});
  mockWindow.devicePixelRatio=1.5;
  density.dispatchEvent(new Event('change'));
  assert.equal(canvas.width,360);
  assert.deepEqual(queries,['(resolution: 2dppx)','(resolution: 1.5dppx)']);
  view.dispose();
  density.dispatchEvent(new Event('change'));
  assert.equal(queries.length,2);
  assert.equal(app.resolutionMode,'auto');
  assert.equal(device.maxPixelRatio,1);
  assert.equal(disconnected,true);
  assert.equal(app.xr.hasEvent('end'),false);
  app.fire('destroy');runCleanups();
});

test('Viewport changes keep one observer and apply the pixel budget in place',()=>{
  const {app,device,sdk,applyGraphics,cleanupCount,runCleanups}=performanceApp();
  const canvas=Object.assign(device.canvas,{width:480,height:320,clientWidth:480,clientHeight:320});
  const start=cleanupCount();
  let resizes=0;
  app.updateCanvasSize=()=>{
    const w=Math.floor(canvas.clientWidth*device.maxPixelRatio),h=Math.floor(canvas.clientHeight*device.maxPixelRatio);
    if (w===canvas.width && h===canvas.height) return;
    resizes++;canvas.width=w;canvas.height=h;device.fire('resizecanvas',w,h);
  };
  const sizes:number[]=[];
  const view=sdk.observeViewport(app,(s:{backingWidth:number})=>sizes.push(s.backingWidth),{maxDpr:1,scale:.75});
  for(const scale of [.85,.75,.85,.75,.75]) view.setLimits({scale});
  assert.deepEqual(sizes,[360,408,360,408,360]);
  assert.equal(resizes,5);
  view.setLimits({scale:1,maxPixels:240*160});
  assert.equal(canvas.width,240);
  view.setLimits({maxPixels:Infinity,maxDimension:384,adaptive:false});
  applyGraphics('performance');
  assert.equal(canvas.width,384);
  view.setLimits({adaptive:true});
  assert.equal(canvas.width,360);
  view.dispose();
  assert.equal(view.setLimits({maxDpr:1}),null);
  assert.equal(device.hasEvent('resizecanvas'),false);
  assert.equal(cleanupCount(),start);
  app.fire('destroy');runCleanups();
});

test('Cached and one-shot shadow choices survive presets, manual graphics and deregistration',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const light={system:{app},castShadows:true,shadowResolution:1024,shadowUpdateMode:2};
  const sun={...light,type:'directional',numCascades:3,shadowUpdateOverrides:null as number[]|null};
  const release=sdk.registerGraphicsEffects({shadowLights:[sun]});
  const releaseLight=sdk.registerGraphicsEffects({shadowLights:[light]});
  applyGraphics('performance',{shadows:'low'});
  app.step(34);app.step(34);
  assert.ok(sun.shadowUpdateOverrides);
  // Hand the single-map light back before choosing a manual cached mode.
  releaseLight();
  assert.equal(light.shadowUpdateMode,2);
  light.shadowUpdateMode=0;
  const releaseCached=sdk.registerGraphicsEffects({shadowLights:[light]});
  sun.shadowUpdateMode=1;
  app.step(34);
  assert.equal(sun.shadowUpdateOverrides,null);
  assert.equal(sun.shadowUpdateMode,1);
  sun.shadowUpdateMode=0; // PlayCanvas consumes a one-shot on render.
  applyGraphics('high',{shadows:'high'});
  app.step(34);
  assert.equal(sun.shadowUpdateMode,0);
  assert.equal(light.shadowUpdateMode,0);
  light.shadowUpdateMode=1;
  sdk.setAutomaticGraphics(false);
  app.step(34);
  release();
  releaseCached();
  assert.equal(light.shadowUpdateMode,1);
  assert.equal(sun.shadowUpdateMode,0);
  app.fire('destroy');runCleanups();
});

test('Directional shadows initialize all cascades then reuse the native override array',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const sun={system:{app},type:'directional',numCascades:3,castShadows:true,
    shadowResolution:1024,shadowUpdateMode:2,shadowUpdateOverrides:null as number[]|null};
  const authored={...sun,shadowUpdateOverrides:[2,0,0]};
  const release=sdk.registerGraphicsEffects({shadowLights:[sun,authored]});
  applyGraphics('performance',{shadows:'low'});
  app.step(34);
  const mask=sun.shadowUpdateOverrides;
  assert.deepEqual(mask,[2,2,2]);
  for(const expected of [[2,0,0],[0,2,0],[0,0,2],[2,0,0]]) {
    app.step(34);
    assert.equal(sun.shadowUpdateOverrides,mask);
    assert.deepEqual(mask,expected);
  }
  applyGraphics('high',{shadows:'high'});app.step(34);
  assert.equal(sun.shadowUpdateOverrides,null);
  assert.equal(sun.shadowUpdateMode,2);
  applyGraphics('auto',{shadows:'medium'});app.step(34);
  assert.deepEqual(sun.shadowUpdateOverrides,[2,2,2]);
  release();
  assert.equal(sun.shadowUpdateOverrides,null);
  assert.deepEqual(authored.shadowUpdateOverrides,[2,0,0]);
  app.fire('destroy');runCleanups();
});

test('CameraFrame AA switches one active method at a time and restores authored effects',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const taa={enabled:true}, smaa={enabled:true};
  const frame={app,rendering:{samples:1},taa,getEffect:()=>smaa,update(){}};
  const release=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('high',{antiAliasing:'high'});
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[1,true,false]);
  applyGraphics('high',{antiAliasing:'low'});
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[1,false,true]);
  applyGraphics('high',{antiAliasing:'off'});
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[1,false,false]);
  release();
  assert.deepEqual([frame.rendering.samples,taa.enabled,smaa.enabled],[1,true,true]);
  app.fire('destroy');runCleanups();
});

test('Explicitly disposed helpers release their sandbox cleanup entries',()=>{
  const {sdk,cleanupCount,runCleanups}=loadGuestSdkInMockEnv();
  const baseline=cleanupCount();
  for(let i=0;i<20;i++) {
    sdk.createLoop(()=>{}).dispose();
    sdk.createLifecycle().dispose();
    sdk.onPerformanceProfileChange(()=>{})();
    sdk.createResourceTracker().disposeAll();
  }
  assert.equal(cleanupCount(),baseline);
  runCleanups();
  assert.equal(cleanupCount(),0);
});

test('Explicit registration preserves native lifecycle and host controls',()=>{
  const {sdk,bindPlayCanvas,applyGraphics,stepRaf,pendingFrames,runCleanups}=loadGuestSdkInMockEnv();
  assert.equal(typeof sdk.registerPlayCanvasApp,"function");
  const pc=bindPlayCanvas(PlayCanvas);
  const device=new PlayCanvas.NullGraphicsDevice();
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  const app=new pc.AppBase(device.canvas);
  const options=new pc.AppOptions();
  options.graphicsDevice=device;
  options.devtools=false;
  options.componentSystems=[pc.CameraComponentSystem];
  app.init(options);
  sdk.registerPlayCanvasApp(app);
  assert.equal(app.init,PlayCanvas.AppBase.prototype.init);
  assert.equal(app.update,PlayCanvas.AppBase.prototype.update);
  assert.equal(app.render,PlayCanvas.AppBase.prototype.render);
  app.start();
  applyGraphics('performance',{shadows:'low',antiAliasing:'off'});
  let renders=0;
  app.on('postrender',()=>renders++);
  for (let i=0;i<90;i++) {stepRaf(1000/60);app.tick(1000+i*1000/60);}
  assert.equal(renders,45);
  assert.equal(pendingFrames(),0);
  runCleanups();
  assert.ok(!app.graphicsDevice);
});

for (const backend of ['webgl2','webgpu'] as const) test('Low never installs a new camera effect on '+backend,()=>{
  const {device,create,sdk,applyGraphics,runCleanups}=nativeAppTest('',backend);
  Object.assign(device,{maxSamples:4});
  const app=create();
  const camera=new PlayCanvas.Entity('camera',app);
  app.root.addChild(camera);camera.addComponent('camera');
  const frame=new PlayCanvas.CameraFrame(app,camera.camera!);
  frame.rendering.samples=4;
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  for (const level of ['low','high','low','off','low']) {
    applyGraphics('auto',{dynamic:'off',antiAliasing:level});
    assert.equal(frame.getEffect('smaa'),undefined);
    assert.equal(frame.rendering.samples,level==='high'?4:1);
  }
  off();
  assert.equal(frame.rendering.samples,4);
  frame.destroy();app.destroy();runCleanups();
});

test('Low uses one sample without enabling disabled effects or waking an unchanged scene',()=>{
  const {app,sdk,applyGraphics,runCleanups}=performanceApp();
  const loop=sdk.createLoop(()=>false,{requestRender:true,emitTelemetry:false});
  loop.start(app);
  const smaa={enabled:false};
  const frame={app,rendering:{samples:1},getEffect:()=>smaa,update(){}};
  const off=sdk.registerGraphicsEffects({cameraFrame:frame});
  applyGraphics('auto',{dynamic:'off',antiAliasing:'low'});
  app.step(16);
  assert.deepEqual([smaa.enabled,app.draws],[false,0]);
  applyGraphics('auto',{dynamic:'off'});
  frame.rendering.samples=4;
  applyGraphics('auto',{dynamic:'off',antiAliasing:'low'});
  app.step(16);app.step(16);
  assert.deepEqual([frame.rendering.samples,smaa.enabled,app.draws],[1,false,1]);
  off();
  assert.equal(frame.rendering.samples,4);
  loop.dispose();app.fire('destroy');runCleanups();
});

test('Closing a native loading screen releases an initialized AppBase before start',()=>{
  const {sdk,bindPlayCanvas,runCleanups}=loadGuestSdkInMockEnv();
  const pc=bindPlayCanvas(PlayCanvas);
  const device=new PlayCanvas.NullGraphicsDevice();
  const app=new pc.AppBase(device.canvas);
  Object.defineProperty(device,"deviceType",{value:"webgl2"});
  app.init(Object.assign(new pc.AppOptions(),{graphicsDevice:device,devtools:false}));
  sdk.registerPlayCanvasApp(app);
  let destroyed=0;
  app.on('destroy',()=>destroyed++);
  runCleanups();runCleanups();
  assert.equal(destroyed,1);
  assert.ok(!app.graphicsDevice);
});

test('IDE explains retired asset calls and automatic texture accounting',()=>{
  const diagnostics=evaluateProjectResourceDiagnostics([{path:'main.js',content:[
    "window.StudyVerseAssets.getImageUrl('tile.png')",
    "StudyVerseAssets.getGlbBytes('mesh.glb')",
    "StudyVerseAssets.loadTextureBitmap('tile.png')",
    "window.StudyVerseAssets.reportTextureSavings(2048)"
  ].join('\n')}],[]);
  assert.ok(diagnostics.some(d=>d.line===1 && /loadTexture.*getObjectUrl/.test(d.message)));
  assert.ok(diagnostics.some(d=>d.line===2 && /loadModel.*readBytes/.test(d.message)));
  assert.ok(diagnostics.some(d=>d.line===3 && /loadTexture.*dispose/.test(d.message)));
  assert.ok(diagnostics.some(d=>d.line===4 && /measures texture savings/.test(d.message)));
});

test('Trackers share one hardware budget and one initialization report per native device',t=>{
  const {sdk,mockWindow,create,device,runCleanups}=nativeAppTest();
  let init=0;
  mockWindow.__STUDYVERSE_REPORT_DIAGNOSTIC__=(payload:{stage:string})=>{
    if (payload.stage==='init') init++;
  };
  const app=create();
  t.after(()=>{app.destroy();runCleanups();});
  const before=sdk.detectCapabilities(app);
  for (let i=0;i<16;i++) sdk.createResourceTracker().disposeAll();
  assert.equal(init,1);
  assert.equal(sdk.detectCapabilities(device),before);
  assert.ok(Object.isFrozen(before) && Object.isFrozen(before.extensions));
  for (const key of ['recommendedDpr','webgl','checkWebGpuAdapter']) assert.equal(key in before,false);
  mockWindow.devicePixelRatio=1;
  assert.equal(sdk.detectCapabilities().recommendedMaxDpr,1);
  mockWindow.__STUDYVERSE_POLICY__={workingSetBudgetBytes:10*1024**2};
  assert.equal(sdk.detectCapabilities().workingSetBudgetBytes,10*1024**2);
  Object.assign(device,{maxTextureSize:2048});
  device.fire('devicerestored');
  assert.equal(sdk.detectCapabilities(app).maxTextureSize,2048);
  assert.equal(init,1);
});
