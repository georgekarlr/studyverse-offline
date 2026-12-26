import { BINARY_PACKAGE_WORK_LIMITS, BINARY_WIRE_LIMITS, MiB } from '../../marketplace/binaryPolicy/binary-validation-budget';
import { advancedOptions, graphicsControls } from '../advancedGraphics';
import { graphicsModes } from '../studyPlatform';

export const gameVisuals = [
  { value: 'auto', label: 'Automatic', hint: 'Choose the simplest approach that fits the concept.' },
  { value: '2d', label: '2D', hint: 'Use accessible controls, sprites and lightweight 2D rendering.' },
  { value: '3d', label: 'Asset-based 3D', hint: 'Package models, textures and animation data for offline play.' },
  { value: 'wasm3d', label: 'Asset-based 3D + WASM', hint: 'Add compiled SIMD and scalar modules for CPU-heavy gameplay.' },
] as const;

export type GameVisuals = typeof gameVisuals[number]['value'];
export interface RenderingPromptOptions {
  visuals?: GameVisuals;
  isHtmlEntry?: boolean;
  studySetup?: boolean;
}

export function gamePromptTitle(concept: string | undefined, fallback: string, visuals?: GameVisuals): string {
  const title = concept?.trim() || fallback;
  return visuals === 'wasm3d' && !/\bwasm$/i.test(title) ? title + ' WASM' : title;
}

function platformGuidance({ studySetup, isHtmlEntry }: RenderingPromptOptions): string {
  const presets = graphicsModes.map(([, label, description]) => `  - ${label} — ${description}`);
  const controls = graphicsControls.map(key => `  - ${key}: ${advancedOptions[key].join(' / ')}${key === 'scale' ? ' (%)' : ''}`);
  return [
    '### StudyVerse platform settings',
    studySetup && 'Configure Study Session shows Platform settings in Step 4 when a game will run. Respect the launch settings and live changes without restarting the round. Keep platform feedback sounds separate from game audio.',
    '- StudyVerse owns the live Graphics menu, per-game preferences, performance overlay, floating menu position and optional progress display. Keep both center edges clear. Never read or write host preferences or duplicate the quality selector or performance overlay.',
    '- The host handles Save profile and Auto-save advanced changes. A temporary override may last only for the run. Keep these settings out of game saves and project metadata.',
    '- Presets are targets and depend on device and game support. Automatic adapts to sustained frame times. Keep platform adaptation enabled.',
    ...presets,
    '- Advanced controls override individual preset values until reset to Preset. Unlimited removes the platform FPS cap. Resolution scale stays fixed unless dynamic resolution is on, when it sets the ceiling.',
    ...controls,
    '- Use one frame scheduler. For custom rendering use `createLoop(tick, options)` and `observeViewport` from `studyverse/sdk`. Use the reported backingWidth and backingHeight directly or apply size.dpr once and use CSS pixels for input and HUD. Use bounded elapsed time and fixed simulation steps with capped catch-up. Pause on host overlays and visibility loss, clear held input and resume without a time jump.',
    !isHtmlEntry && '- Bundled Three.js setAnimationLoop, Babylon.js runRenderLoop, PlayCanvas automatic rendering and private PixiJS tickers support platform frame caps. Do not wrap an engine loop in a second scheduler. For PixiJS use autoDensity with a private ticker for adaptive rendering.',
    '- For many animated objects, createAnimationScheduler({budgetMs:2}) can sample visual poses in your existing frame loop. Add the player and attack cues as critical, mark distant decoration as far, hide inactive actors and dispose removed tracks. Keep simulation and scoring on the fixed clock.',
    '- For neighboring sections in one asset, await StudyVerseAssets.readRanges(path, [{offset,length}], {signal}). Use at most 128 ranges of 1 MiB each and 8 MiB returned per batch. streamBytes supports readAhead:true. For KTX2 textures set a decoded maxBytes budget and provide smaller authored mips and a fallback.',
    '- For adaptive detail, pass {qualityHelper} from createQualityHelper to createLoop and use qualityHelper.subscribe for scene detail. Respect pause via notifyPaused. Avoid competing resolution controllers.',
    '- Wire real effects via `registerGraphicsEffects` from `studyverse/sdk`. Supply only implemented callbacks, shadows(level) and/or antiAliasing(level). Restore game defaults on null and call the returned unregister function on teardown. Scale shadow resolution or cadence. For live anti-aliasing, use an adjustable scene pass before the HUD and release unused targets when off.',
    '- Texture quality affects subsequent compatible loads. Low, medium, high and ultra target longest sides of 1024, 2048, 4096 and 8192 pixels where supported. Use `await window.StudyVerseAssets.loadTextureBitmap(path)` for scalable textures and {original:true} for atlases, pixel art and data maps. Close decoded bitmaps after use.',
    '- Dispose observers, loops, subscriptions and resources on exit. Use reportGraphicsDiagnostic for supported path-free metrics. Report measured FPS, p50/p95 frame times and estimated GPU bytes only when available. Never invent performance results.',
  ].filter(Boolean).join('\n');
}

function sceneGuidance(isHtmlEntry: boolean): string {
  return [
    '- Package render-ready meshes, materials, textures, reusable scenery and animation clips or pose data. Use procedural logic for placement and changes during play. Validate asset references and LOD pairs before use.',
    isHtmlEntry
      ? '- Render with native WebGL2 and instanced drawing. Keep all decoding and shaders local.'
      : '- Use native WebGL2 or one bundled 3D engine: Three.js, Babylon.js or PlayCanvas. Batch repeated geometry with native instancing or the SDK createInstanceBatch helper for Three.js.',
    ...(!isHtmlEntry ? [
      '- PlayCanvas: `import * as pc from "playcanvas"`. For built-in materials use `const graphicsDevice = await pc.createGraphicsDevice(canvas, {deviceTypes:[pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2]})`. Reject null devices, handle initialization failure and retry WebGL 2 on a fresh canvas if needed. Use `new pc.Application(canvas, {graphicsDevice})`, independent CSS width and height, `app.setCanvasResolution(pc.RESOLUTION_AUTO)` and `app.start()`. Destroy the app on exit. Do not download shader translators, scripts or decoders.',
      '- Three.js: import scene objects from "three". For compatible materials optionally import { WebGPURenderer } from "three/webgpu" and await renderer.init(). Keep WebGLRenderer for GLSL ShaderMaterial or WebGL-only addons. Use createGameRenderer from studyverse/sdk for custom WebGPU and WebGL 2 factories, with separate canvases and cleanup of failed attempts.',
      '- Initialize asynchronously inside the game lifecycle, guard against disposal during setup, and release late devices. Before disconnecting, prepare any required PlayCanvas, Three.js WebGPU or decoder packages in Settings → Offline game packages.',
    ] : []),
    '- Custom WebGPU renderers may await createGpuCullingBatch(device,{capacity,elementCount,indexed}) for opaque repeated geometry. Supply packed world spheres with setBounds, encode six inward frustum planes before the render pass, then draw using a uint32 per-instance ID vertex slot. Submit once per view. Fall back to normal instancing on null, missing WebGPU or device loss.',
    '- Use getPerformanceProfile() to budget optional particles, model detail and shadow updates. Preserve all gameplay cues. For raw WebGL, link programs during loading, await prepareWebGLPrograms(gl, programs, signal), then check every link status. Use createLoop with profile:true and call mark("physics"), mark("animation"), mark("effects") and mark("render") after those sections using its third callback argument.',
    '- Cull outside the frustum. If using createVisibilityQueries, bound queries and invalidate stale results through hidden(id, drawProxy, revision) after camera or scene changes. Reuse buffers, keep a lightweight base LOD resident for active areas and unload optional detail on lower tiers. Use StudyVerseAssets.createLod(levels, {load,show,unload}) with ascending {distance,path} levels starting at zero, update(distance) for automatic detail or update(distance,tier) for a fixed tier, then dispose(). For compatible GPUs use loadDds(gl,path,{maxSize}) with a fallback texture.',
    '- Pair createResourceTracker acquire/retain with release. Provide category: "gpu", bytes and a disposer for GPU handles. Reacquire evicted resources. For disposable GPU-only zones use createWorldStreamer with manageGpuAssets: true, gpuBytes(path) and getResource(path), omit releaseAsset and call predictNext for nearby areas. Trim inactive zones first. Forward signal and priority from loadAsset(path,signal,priority) to asset readers and offline decoders. Use getZoneState() for activeReads, queuedReads, compactMode and estimated gpuBytes. Handle optional asset skips under memory pressure.',
  ].join('\n');
}

function wasmGuidance(required: boolean): string {
  return [
    required
      ? '### Required WebAssembly edition\n- When adapting a game, preserve the original and give the separate edition a unique title ending in WASM.'
      : '### Optional WebAssembly\n- Only add WebAssembly for a meaningful CPU bottleneck. Skip this section when unnecessary.',
    '- Move actual batched numeric work such as movement, collision detection or visibility into WASM. Reuse bounded typed-array buffers and refresh views after memory growth. Keep input, UI, the host bridge and GPU drawing in JavaScript. Avoid one JS/WASM call per object. Benchmark equivalent workloads before claiming a speedup.',
    '- Package real scalar and SIMD binaries with matching exports. At startup check supportsWasmSimd() from studyverse/sdk, then use `await window.StudyVerseAssets.instantiateWasm(path, imports)` to get {module, instance}. Load the scalar version if SIMD is unavailable or fails. If no valid module loads, show a clear recovery action. Reuse the instance throughout play.',
    `- Declare offline modules with explicit memory maxima and no shared memory. Publication limits are ${BINARY_WIRE_LIMITS.wasm / MiB} MiB per module and ${BINARY_PACKAGE_WORK_LIMITS.wasmBytes / MiB} MiB combined. compileWasm(path) supports separate compilation. Reserve StudyVerseAssets.runWasm(path, exportName, args, {signal}) for isolated import-free numeric jobs outside the frame loop.`,
    '- For heavy asynchronous physics with an import-free module exporting memory, call await StudyVerseAssets.createPhysicsWorker(path,{signal}). Await worker.step(name,values,args,offset) with one Float64Array up to 64 KiB at an eight-byte aligned byte offset, one request at a time. Consume the returned array and dispose the worker on exit. Keep a synchronous fallback and do not block input on worker completion.',
    '- For independent WASM records, await StudyVerseAssets.createPhysicsPool(path,{signal}) and then await pool.step(name, values, {stride, args, offset}). Stride counts Float64 elements. The export receives its local record count first. Never split coupled collisions or shared state across workers. Use a local fallback. Dispose on exit.',
    '- Include reproducible build commands and source outside the import folder. Place compiled outputs in the project assets. If binary delivery is unavailable, provide a complete local build step and state that it is required before import. Never substitute placeholders or remote downloads.',
  ].join('\n');
}

export function buildGameRenderingPrompt(options: RenderingPromptOptions = {}): string {
  const { visuals = 'auto', isHtmlEntry = false } = options;
  const target = gameVisuals.find(item => item.value === visuals) ?? gameVisuals[0];
  return [
    `### Game visuals — ${target.label}\n${target.hint}`,
    visuals === '2d' && 'Prefer DOM or Canvas 2D. Batch sprite draws, reuse decoded assets and avoid 3D engines and WASM dependencies.',
    platformGuidance(options),
    visuals !== '2d' && (visuals === 'auto' ? '### Only if the concept needs 3D' : '### Required offline 3D scene'),
    visuals !== '2d' && sceneGuidance(isHtmlEntry),
    visuals === '3d' && 'Implement gameplay in JavaScript without requiring a custom WASM build.',
    (visuals === 'auto' || visuals === 'wasm3d') && wasmGuidance(visuals === 'wasm3d'),
    '### Offline delivery\n- Supply every referenced asset or a complete reproducible local generation step. Distinguish required content from optional upgrades. Explain how to verify launch, live graphics changes, pause, recovery and cleanup in Live Test. Keep filenames and debug paths out of gameplay.',
  ].filter(Boolean).join('\n\n');
}
