/**
 * Contract metadata for the optional StudyVerse Guest SDK (`studyverse/sdk`).
 *
 * Host-safe metadata only: contains no DOM/runtime execution logic and no
 * host persistence/controller imports so both host compilers and standalone
 * bundles can reference contract metadata cleanly.
 */

export const UNIVERSAL_SDK_PACKAGE_NAME = 'studyverse/sdk';
export const UNIVERSAL_SDK_BUILTIN_ID = '__builtin:studyverse/sdk';
export const UNIVERSAL_SDK_VERSION = '1.0.0';

export const UNIVERSAL_SDK_EXPORTS = [
  'SDK_VERSION',
  'createLifecycle',
  'createStore',
  'el',
  'mountCustomElement',
  'setAutomaticGraphics',
  'registerGraphicsEffects',
  'bindGraphicsEngine',
  'createGameRenderer',
  'prewarmShaders',
  'prepareWebGLPrograms',
  'getPerformanceProfile',
  'createGpuCullingBatch',
  'createAnimationScheduler',
  'createInstanceBatch',
  'createVisibilityQueries',
  'createPhysicsSleep',
  'supportsWasmSimd',
  'createLoop',
  'createFixedStep',
  'observeViewport',
  'createInput',
  'createAudio',
  'createSettings',
  'detectCapabilities',
  'createResourceTracker',
  'createWorldStreamer',
  'createObjectPool',
  'createQualityHelper',
  'attachContextLossHandler',
  'createWorker',
  'estimateResourceBytes',
  'reportGraphicsDiagnostic',
] as const;

export type UniversalSdkExportName = (typeof UNIVERSAL_SDK_EXPORTS)[number];

export interface UniversalSdkServiceDescriptor {
  readonly name: UniversalSdkExportName;
  readonly summary: string;
}

export const UNIVERSAL_SDK_SERVICES: readonly UniversalSdkServiceDescriptor[] = [
  {
    name: 'SDK_VERSION',
    summary: 'Semantic version string ("1.0.0") for the bundled guest utility SDK.',
  },
  {
    name: 'createLifecycle',
    summary: 'Idempotent cleanup registry cancelling timers, DOM listeners, and custom disposers.',
  },
  {
    name: 'createStore',
    summary: 'Lightweight reactive state store with subscriptions, selectors, and batched updates.',
  },
  {
    name: 'el',
    summary: 'Composable DOM node builder using safe property/text bindings (no raw HTML injection).',
  },
  {
    name: 'mountCustomElement',
    summary: 'Registers and mounts native custom elements/Shadow DOM safely inside a container.',
  },
  { name: 'setAutomaticGraphics', summary: 'Pass false before engine construction to own frame rate and resolution. Explicit SDK helpers retain their own adaptive option.' },
  { name: 'registerGraphicsEffects', summary: 'Connect live shadows and antiAliasing callbacks to Advanced graphics. Each receives a supported level or null to restore the game default. Returns an unregister function.' },
  { name: 'createGameRenderer', summary: 'await createGameRenderer({webgpu:async(adapter,options)=>renderer,webgl2:async(options)=>renderer}). Use separate canvases, clean up failed attempts, and supply WebGPU only if the project supports both paths offline. WebGL 2 is the required fallback.' },
  { name: 'prepareWebGLPrograms', summary: 'After linking WebGL programs, await prepareWebGLPrograms(gl, programs, signal) during loading. Always check link status before drawing.' },
  { name: 'getPerformanceProfile', summary: 'Returns an advisory tier, particleScale, shadowInterval and lodScale based on device hints, graphics settings and current pressure.' },
  { name: 'prewarmShaders', summary: 'During loading, await prewarmShaders(renderer,scene,camera) for Three.js, prewarmShaders(app,app.scene) for PlayCanvas or prewarmShaders(engine,scene) for Babylon.js. Returns false when unavailable. Include representative effects before starting the loop.' },
  { name: 'bindGraphicsEngine', summary: 'Used by the compiler to connect bundled engines to the graphics menu. Do not wrap managed engines again.' },
  { name: 'createGpuCullingBatch', summary: 'Optional WebGPU sphere culling for an opaque instanced draw. Supply an existing device, capacity and elementCount. Upload world bounds, encode six inward planes and draw using the visible ID vertex slot. Keep a WebGL fallback.' },
  { name: 'createAnimationScheduler', summary: 'One visual scheduler per scene. Register pose samplers with add, update once per frame in seconds and dispose on exit. Critical animations always run. Hide or reduce distant decorative poses.' },
  { name: 'createInstanceBatch', summary: 'Batch repeated Three.js objects with camera frustum culling and an optional visibility predicate.' },
  { name: 'createVisibilityQueries', summary: 'Bounded WebGL2 occlusion queries with delayed results. Reset after a camera or scene change.' },
  { name: 'createPhysicsSleep', summary: 'Enable Matter.js sleeping or observe and wake Rapier bodies without pausing simulation.' },
  { name: 'supportsWasmSimd', summary: 'Check WebAssembly SIMD support before choosing a compatible module.' },
  {
    name: 'createLoop',
    summary: 'Bounded-dt requestAnimationFrame scheduler with visibility pause, frame timing stats, optional qualityHelper sampling, and cleanup. Set profile:true for tick(dt, elapsed, mark) and call mark with physics, animation, effects or render after each section.',
  },
  {
    name: 'createFixedStep',
    summary: 'Bounded fixed-timestep accumulator helper for physics engines such as Rapier or Matter.js.',
  },
  {
    name: 'observeViewport',
    summary: 'ResizeObserver/window viewport observer computing CSS size and GPU-bounded HiDPI dimensions.',
  },
  {
    name: 'createInput',
    summary: 'Scoped keyboard and pointer input tracker that releases held state on blur or visibility loss.',
  },
  {
    name: 'createAudio',
    summary: 'Web Audio helper honoring user-gesture unlock, mute, volume controls, and teardown.',
  },
  {
    name: 'createSettings',
    summary: 'Validated session-local settings helper with schema clamping and change subscriptions.',
  },
  {
    name: 'detectCapabilities',
    summary: 'Detects WebGL2/WebGL limits, conditional WebGPU availability, WASM, Web Audio, DPR, and real navigator.deviceMemory/concurrency when present without fabricated values.',
  },
  {
    name: 'createResourceTracker',
    summary: 'Ref-counted resource cache with pin/unpin, shared memory accounting and automatic cleanup of released GPU resources. Set autoTrim: false to disable idle and pressure sweeps.',
  },
  {
    name: 'createWorldStreamer',
    summary: 'Zone streamer with shared ownership, priority reads, pressure-aware neighbor prefetch and checkpoint protection. Required assets determine readiness. Use manageGpuAssets and getResource for disposable GPU objects. A custom releaseAsset takes precedence. Forward the signal and priority to decoders. getZoneState reports compactMode, activeReads, queuedReads, residentAssets and estimated gpuBytes.',
  },
  {
    name: 'createObjectPool',
    summary: 'Bounded reusable object pool reducing frame-loop allocations with explicit release and clear.',
  },
  {
    name: 'createQualityHelper',
    summary: 'Adaptive render quality helper (low/medium/high) informed by hardware capabilities, pause state, and slow-frame hysteresis.',
  },
  {
    name: 'attachContextLossHandler',
    summary: 'Coordinates cooperative WebGL context lost/restored and bfcache pause, loop stop, generation-checked rebuild, and failure reporting.',
  },
  {
    name: 'createWorker',
    summary: 'Creates a scoped in-memory Blob Worker (rejecting external/SharedWorker URLs) and terminates it automatically on disposal.',
  },
  {
    name: 'estimateResourceBytes',
    summary: 'Computes overflow-checked estimated decoded memory footprints for RGBA images, meshes, and PCM audio buffers.',
  },
  {
    name: 'reportGraphicsDiagnostic',
    summary: 'Sends structured, path-free graphics diagnostic metrics and error codes to the host runtime monitor.',
  },
] as const;

export interface CategoryContractSummary {
  readonly category: 'standard_study' | 'study_session' | 'study_adventure' | 'independent';
  readonly entryFunction: string;
  readonly optionalHtmlEntry: boolean;
  readonly studyScoped: boolean;
  readonly saveScoped: boolean;
}

export const UNIVERSAL_CATEGORY_CONTRACTS: readonly CategoryContractSummary[] = [
  {
    category: 'standard_study',
    entryFunction: 'renderGame',
    optionalHtmlEntry: true,
    studyScoped: true,
    saveScoped: false,
  },
  {
    category: 'study_session',
    entryFunction: 'renderSession',
    optionalHtmlEntry: false,
    studyScoped: true,
    saveScoped: false,
  },
  {
    category: 'study_adventure',
    entryFunction: 'renderAdventure',
    optionalHtmlEntry: false,
    studyScoped: true,
    saveScoped: true,
  },
  {
    category: 'independent',
    entryFunction: 'renderIndependent',
    optionalHtmlEntry: false,
    studyScoped: false,
    saveScoped: true,
  },
] as const;

export function isUniversalSdkSpecifier(specifier: string): boolean {
  const trimmed = specifier.trim();
  return trimmed === UNIVERSAL_SDK_PACKAGE_NAME || trimmed === UNIVERSAL_SDK_BUILTIN_ID;
}
