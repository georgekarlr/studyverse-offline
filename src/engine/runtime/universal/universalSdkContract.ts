/**
 * Contract metadata for the optional StudyVerse Guest SDK (`studyverse/sdk`).
 *
 * Host-safe metadata only: contains no DOM/runtime execution logic and no
 * host persistence/controller imports so both host compilers and standalone
 * bundles can reference contract metadata cleanly.
 */

export const UNIVERSAL_SDK_PACKAGE_NAME = 'studyverse/sdk';
export const UNIVERSAL_SDK_BUILTIN_ID = '__builtin:studyverse/sdk';
export const UNIVERSAL_SDK_VERSION = '5.0.0';

export const UNIVERSAL_SDK_EXPORTS = [
  'SDK_VERSION',
  'createLifecycle',
  'createStore',
  'el',
  'mountCustomElement',
  'setAutomaticGraphics',
  'createPlayCanvasApp',
  'registerPlayCanvasApp',
  'loadKtx2',
  'registerGameplayMotion',
  'registerGraphicsEffects',
  'prewarmShaders',
  'getPerformanceProfile',
  'onPerformanceProfileChange',
  'supportsWasmSimd',
  'createLoop',
  'createFixedStep',
  'observeViewport',
  'createSettings',
  'detectCapabilities',
  'createResourceTracker',
  'createWorldStreamer',
  'createObjectPool',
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
    summary: 'Semantic version string for the bundled guest utility SDK.',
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
  { name: 'loadKtx2', summary: 'Use a named SDK import for loadKtx2(app, path, options). Prepare KTX2 textures offline first. Load flat Basis Universal KTX2 with optional maxSize, mipmaps, srgb, signal and shared settings. Dispose the returned texture handle when done.' },
  { name: 'registerPlayCanvasApp', summary: 'For a manually initialized native AppBase, call registerPlayCanvasApp(app) once after app.init(options) to connect study controls, graphics settings, offline assets and teardown. One managed application per sandbox. Native systems stay unchanged. Destroy it before replacing it.' },
  { name: 'createPlayCanvasApp', summary: 'With a named createGraphicsDevice import, use createPlayCanvasApp(canvas, {graphicsDevice, profile}) for a native AppBase. Named PlayCanvas imports include their engine dependencies automatically. The helper owns registration. Use one application per sandbox. Pass a native AppOptions instance as the options argument to supply exactly your own systems and handlers. Choose lightweight-2d for unlit sprites or standard-3d (default) for GLB scenes. Enable sprites:true, particles:true and batching:true independently as needed. Set unlit:true only for 3D scenes that need no dynamic lights. Use unlit materials or baked lighting. For known peak local light counts, set lighting:{maxLights:16,maxLightsPerCell:8} with your own limits. Omit lighting for native defaults. Opt in with animation:true for AnimComponent and audio:true for SoundManager, sound slots, listener and audio loading. Sprite clips work without AnimComponent. Extend with componentSystems and resourceHandlers arrays of PlayCanvas constructors. Automatic graphics reserves MSAA for CameraFrame unless antialias:true is explicit at device creation. Call app.destroy() on exit. The sandbox cleans up remaining managed apps and unattached devices from pc.createGraphicsDevice.' },
  { name: 'registerGameplayMotion', summary: 'Pass {sprites:[entity.sprite], sounds:[{component:entity.sound,slots:["run"]}]} to pause native gameplay sprites and sounds during host suspension, visibility loss, preparation without a running loop or when every active SDK loop pauses. Returns an unregister function. Animations and particles pause automatically. PlayCanvas preserves playback settings, changes made during suspension and the order of system updates. For menu animations and particles, use only pc.LAYERID_UI or add the studyverse-ui tag before adding the component. Leave menu sprites and sounds unregistered.' },
  { name: 'registerGraphicsEffects', summary: 'Connect an existing PlayCanvas cameraFrame (sceneScale:false opts out of scene-only resolution scaling) and shadowLights array with adaptive real-time shadow cadence (shadowInterval:1 keeps full rate) or supply shadows and antiAliasing callbacks to Advanced graphics. Each receives a supported level or null to restore the game default. Anti-aliasing callbacks receive off for Low to release an unused multisampling pass. Set lowAntiAliasing:true only if your custom effect implements a separate low level. Clustered local lights share one scene atlas. Low caps the atlas and shadow maps at 512 pixels. Lights with castShadows:false are skipped at first registration. Register them after enabling shadows. Disabling a registered light or a parent suspends its shadow updates. Enabling it resumes the same registration. Turning off clustered shadows leaves directional lights active. Throttled lights refresh in phases using native one-shot requests or directional cascade masks. Unregister before changing a managed shadow mode. Native cached and one-shot shadow modes take priority. Explicit anti-aliasing settings use one native method at a time and restore the original effects on reset. Performance and Battery Saver default registered effects to Low under automatic graphics. Explicit per-effect overrides take priority. Low uses one sample on both backends and keeps SMAA only if already enabled. Overlapping groups share one schedule per light and one set of overrides per CameraFrame. Use matching shadow intervals and matching scene scale, anti-aliasing and post-processing controls. Default real-time directional lights use at most two cascades in Performance and one in Battery Saver or automatic relief. Fixed bounds, manual schedules and explicit shadow choices take priority. Set bypassEmptyFrame:true only for a verified direct-rendering camera with renderFormats:[], an opaque black clear color and standard linear tone mapping. The pass returns on the next draw when required by effects, buffers, sampling or scaling. Performance disables depth of field and SSAO and limits bloom to two blur levels. Performance caps volumetric fog at scale 0.25, 12 steps and 6 local steps. Battery Saver and automatic relief also disable bloom and volumetric fog. Pass postProcessing:false to retain control of these effects. Conflicting registrations throw. The last release restores the originals. Unregister all owners before destroying a CameraFrame.' },
  { name: 'getPerformanceProfile', summary: 'Returns an advisory tier, particleScale, farAnimationInterval, shadowInterval and lodScale. For distant decorative actors, apply farAnimationInterval to the PlayCanvas AnimComponent.evaluationInterval. Keep player and attack cues at 1.' },
  { name: 'onPerformanceProfileChange', summary: 'Pass a listener to receive the current immutable performance profile immediately and whenever its tier changes. Call the returned function to unsubscribe. PlayCanvas supplies frame timings automatically.' },
  { name: 'prewarmShaders', summary: 'After app.start(), await prewarmShaders(app, app.scene) during loading. When Game Mode requests warmup, checks opted-in direct cameras before calling PlayCanvas app.precompile(). Pass {frustumCulling:true} as the third argument for visible meshes only. Full-scene warmup is the default. Returns false if disabled or no engine tick is running.' },
  { name: 'supportsWasmSimd', summary: 'Check WebAssembly SIMD support before choosing a compatible module.' },
  {
    name: 'createLoop',
    summary: 'Use loop.start(app) with a started PlayCanvas application to use its update delta, timeScale and maxDeltaTime. Presentation limits use the unscaled PlayCanvas tick interval and renderNextFrame. Set autoRender to false before starting for manual control. FPS measures actual draws including long stalls. Set emitTelemetry:false on all loops to skip history when no profiler, overlay, statistics request or slow-frame callback needs it. Dynamic resolution measures intervals only for scalable views. Standalone exports skip automatic reports without a receiver. Frame limits still work. Set adaptive:false to run the callback on every update. Local loop.getStats() sampling expires three seconds after the last call. If sampling was off the first read starts an empty history. loop.getStats() reads live FPS and the last reported percentiles. Request loop.getStats({percentiles:true}) for current percentiles on demand. Use inputEvents with keydown, keyup, mousedown and mouseup callbacks returning action bits for taps between updates. Optional input(dt) runs before PlayCanvas clears transient input, even between draws. Return action bits to combine until the next simulate(step, actions) or the fifth tick argument without simulation. Optionally await loop.prepare(app, stage, signal) first to stage assets and warm shaders. With no other active loop, gameplay motion pauses. Request each loading draw using app.renderNextFrame=true. Set frustumCulling:true for visible-only warmup. Pass simulate, fixedDt and maxSubSteps for fixed simulation before frame capping. The fourth tick argument gives interpolation alpha. Set requestRender:true on all active loops for native on-demand rendering. Return false for idle frames. The SDK manages autoRender and honors explicit renderNextFrame requests. Managed on-demand scenes redraw once after resizing, restoring the graphics device or changing registered shadows or CameraFrame effects. Pause all loops to suppress automatic draws. Only Live Test and the visible overlay request periodic frame reports and routine resource updates. The session pause menu requests one snapshot of recent presentations. The app argument is required. PlayCanvas is the only clock and source of GPU timing. Loops share page visibility updates and support bounded dt and timing stats. Use onVisibilityChange(hidden) for notifications or pauseOnHidden:false to keep a loop subscribed while hidden. Set profile:true for tick(dt, elapsed, mark) and call mark with physics, animation, effects or render after each section. Marks stay callable but skip timing without a reader. Live Test, the visible overlay or local getStats() sampling enables detailed timing for profiled loops. Scene preparation timing (cpuSubmissionMs) is null outside those intervals unless the overlay is active.',
  },
  {
    name: 'createFixedStep',
    summary: 'Bounded fixed-timestep accumulator helper for gameplay simulation and collision checks.',
  },
  {
    name: 'observeViewport',
    summary: 'Use observeViewport(app, callback, options) on a CSS-sized canvas for actual PlayCanvas backing dimensions. The observer uses a fixed resolution between changes where supported and enforces pixel and dimension limits. Use the returned setLimits({maxDpr, maxDimension, maxPixels, scale, adaptive}) to update only the supplied limits in place. The first argument must be the PlayCanvas application.',
  },
  {
    name: 'createSettings',
    summary: 'Validated session-local settings helper with schema clamping and change subscriptions.',
  },
  {
    name: 'detectCapabilities',
    summary: 'Reads graphics and memory limits from the active PlayCanvas device and current policy. Pass the device explicitly when using several canvases. webgl2 and webgpu identify the active backend. webgpuApi reports browser API availability. Use recommendedMaxDpr for the suggested pixel ratio limit.',
  },
  {
    name: 'createResourceTracker',
    summary: 'Ref-counted resource cache with pin/unpin, shared memory accounting and automatic cleanup of released GPU resources. Released keys are evicted in least recently used order. GPU entries measure native buffers and textures, including those in GLB assets. Shared allocations count once across model variants. Pressure cleanup checks app.stats.vramTotalBytes after releasing a GPU allocation and stops at the recovery target. Read trackedBytes for the total. Native asset unload invalidates tracked handles even if pinned. Set autoTrim: false to disable idle and pressure sweeps.',
  },
  {
    name: 'createWorldStreamer',
    summary: 'Zone streamer with shared ownership, priority reads, pressure-aware neighbor prefetch and checkpoint protection. Whole neighbors and optional scenery share a 75% working budget, including PlayCanvas usage, tracked resources and pending required and background reads. Only new background work waits for headroom. Managed worlds on the same PlayCanvas app count matching registered GPU resources and pending native loads once. Compact devices release outgoing resources before budgeting for nearby zones. Estimates cover GLB geometry, texture levels per sampler and the selected DDS levels. DDS quality changes reuse matching PlayCanvas mip levels in either direction and can skip unnecessary reads during a transfer. Unknown GLB and DDS costs wait for explicit travel. Supply gpuBytes(path) for a custom estimate. Destinations match the device, effective quality and revision even for assets shared with a live scene or checkpoint. getResource returns the active zone’s version while travel is pending. GLB quality changes budget only additional allocations when the streamer can verify and retain reusable PlayCanvas meshes and textures. Smaller standalone and embedded textures can reuse an original PlayCanvas image. Supply revision(path) for changing content and forward the fourth loadAsset argument to the reader. Hidden or paused games defer new optional and neighboring reads until play resumes. Required transitions remain available. Required assets load concurrently in any completion order, with up to four reads shared by all zones or two on compact devices or under memory pressure. Changing destination preserves shared reads and promotes pending assets in the transfer and decode queues. All required assets must finish before entry. Use manageGpuAssets and getResource for disposable GPU objects. After native unload, getResource returns null. Use transitionTo to reacquire missing resources. A custom releaseAsset takes precedence. Forward the signal and priority to asset readers. getZoneState reports prefetchPaused, compactMode, activeReads, queuedReads, residentAssets and estimated gpuBytes.',
  },
  {
    name: 'createObjectPool',
    summary: 'Reuse objects with acquire and release. clear() disposes active and idle objects and detaches cleanup until the next acquire.',
  },
  {
    name: 'attachContextLossHandler',
    summary: 'Pass the PlayCanvas application, device or its canvas for native device loss and recovery events. Coordinates page suspension, loop stop, generation-checked rebuild and failure reporting.',
  },
  {
    name: 'createWorker',
    summary: 'Creates a scoped in-memory Blob Worker. Call terminate() to release it early. The SDK revokes its own URLs. Callers retain ownership of supplied Blob URLs.',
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
