import { BINARY_PACKAGE_WORK_LIMITS, BINARY_WIRE_LIMITS, MiB } from '../../marketplace/binaryPolicy/binary-validation-budget';
import { advancedOptions, graphicsControls } from '../advancedGraphics';
import { graphicsModes } from '../studyPlatform';

export const gameVisuals = [
  { value: 'auto', label: 'Automatic', hint: 'Choose a 2D or 3D PlayCanvas scene to suit the game.' },
  { value: '2d', label: '2D', hint: 'Use PlayCanvas sprites, texture atlases and an orthographic camera.' },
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

function platformGuidance({ studySetup }: RenderingPromptOptions): string {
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
    '- Use app.start() as the frame scheduler and attach the SDK loop via loop.start(app). For capped callbacks use `createLoop(tick, options)` and `observeViewport` from `studyverse/sdk`. Use one observeViewport(app, onResize) with a CSS-sized canvas. Keep the observer and call its setLimits({maxDpr, maxDimension, maxPixels, scale}) when limits change. PlayCanvas owns the backing store. Use CSS pixels for input and HUD. For manual draws use app.autoRender=false and options {simulate, fixedDt:1/60, maxSubSteps:4, requestRender:true}. The fourth tick argument is interpolation alpha. Return false to skip a draw. Use loop.pause() and loop.resume() for static overlays. Pausing every loop suppresses automatic draws. Use PlayCanvas update time with app.timeScale and app.maxDeltaTime for simulation. Use native unscaled PlayCanvas tick intervals for frame limits. FPS measures actual draws. Use Live Test or the performance overlay for diagnostics. Request loop.getStats() only when you need local measurements. Local sampling expires three seconds after the last read. Use only one simulation clock. Before loop.start(app), optionally await loop.prepare(app, stage, signal) to stage the scene and prewarm shaders. During preparation without an active sibling loop, set app.renderNextFrame=true to show progress updates. Full-scene warmup avoids later compilation. For streamed environments, set frustumCulling:true on createLoop to warm only visible meshes. Pause on host overlays and visibility loss, clear held input and resume without a time jump.',
    '- For platform frame caps, leave automatic rendering enabled at setup. The SDK switches to native renderNextFrame for capped draws. For on-demand scenes, set requestRender:true on every active loop and return false on idle ticks. The SDK manages app.autoRender and honors app.renderNextFrame. Managed on-demand scenes redraw once after resizing, device recovery or changes to registered shadows or CameraFrame anti-aliasing. With manual rendering, request that draw yourself. Use prewarmShaders(app, app.scene) only if staging outside loop.prepare. PlayCanvas already updates the scene on this clock.',
    '- Load a local GLB via await StudyVerseAssets.loadModel(app, path, {signal}). Pass maxSize to cap embedded textures. Matching sizes share the registry asset. Treat shared model textures as read-only across quality changes. Pass shared:false to loadModel for an editable copy. Reload after a quality change and replace instances explicitly. Then call asset.resource.instantiateRenderEntity(). For audio, enable audio:true in the profile. Load a local clip with await StudyVerseAssets.loadSound(app, path, {signal}). Add the asset to a native SoundComponent slot once and reuse that slot for playback. Use StudyVerseAssets.loadTexture(app, path) for raster or compatible DDS textures. Pass {maxSize} to select smaller DDS levels. Use mipmaps:false for a single DDS level without previews. Keep mipmaps for surfaces viewed at a distance. Acquire the next quality before releasing the previous handle to reuse matching mip levels. Prefetched texture bytes are consumed unless pinned or leased. PlayCanvas shares the same GPU allocation across presets for matching image revisions, selected resolutions, color spaces and mipmaps. Call dispose() once per acquired handle. Acquire a fresh handle after native asset unload. Request shared:false if the texture will be modified. Unload shared assets after the last instance or let app.destroy() release them.',
    '- Use native Keyboard, Mouse, TouchDevice or GamePads for gameplay. Use createLoop inputEvents with keydown, keyup, mousedown and mouseup callbacks for complete taps between updates. Sample other controls with input(dt). Return action bits for one-time delivery to simulate(step, actions) or the fifth tick argument without simulation. Read held movement with isPressed. Preserve accessible HTML inputs, pause when study questions or overlays are active, and require fresh input on resume.',
    '- Use native AnimComponent.offscreenUpdate = pc.OFFSCREENUPDATE_STATE for decorative skinned or morphed actors when appropriate. Keep pc.OFFSCREENUPDATE_FULL for rigid animation and evaluationInterval at 1 with full updates for players and attack cues. Use getPerformanceProfile().farAnimationInterval only for distant decorations. Preserve stricter authored limits and restore the normal interval on approach. Register gameplay motion with registerGameplayMotion({animations:[actor.anim],particles:[spray.particlesystem],sprites:[actor.sprite]}). Register gameplay sound slots with sounds:[{component:actor.sound,slots:["run"]}]. Leave menu effects and sounds independent. Release the registration on teardown. Keep simulation and scoring on the fixed clock.',
    '- For neighboring sections in one asset, await StudyVerseAssets.readRanges(path, [{offset,length}], {signal}). Use at most 128 ranges of 1 MiB each and 8 MiB returned per batch. streamBytes supports readAhead:true for one speculative chunk while active and visible. Export compressed meshes as plain GLB before import. Supply raster fallbacks for DDS.',
    '- For resident detail use StudyVerseAssets.createLod(levels, {app}) with ascending distance from zero and a mesh (MeshInstance) or entity per level. Call update(distance) and dispose on exit. Streamed levels with load, show and unload callbacks reuse one promise per selection. Avoid attaching the same callback every frame. Call onPerformanceProfileChange(listener) once for adaptive detail. It immediately supplies the current profile and returns an unsubscribe function. Use the PlayCanvas clock for timing.',
    '- Wire real effects via `registerGraphicsEffects` from `studyverse/sdk`. Pass an existing cameraFrame and/or an array of shadowLights (PlayCanvas light components), or supply custom shadows(level) and/or antiAliasing(level) callbacks. Restore game defaults on null. Keep shadow intervals and camera settings consistent across groups that share a light or frame. Unregister each group before destroying its CameraFrame. Removing an individual camera or light automatically detaches its own effects. Clustered spot and omni lights share a managed shadow atlas. Low caps maps and the atlas at 512 pixels and preserves disabled shadows. Leave the canvas antialias option off for CameraFrame. CameraFrame uses rendering.renderTargetScale for scene-only scaling. Never multiply the same scale into the canvas. Use sceneScale:false for the canvas fallback. Performance limits bloom to two blur levels and turns off depth of field and SSAO. Battery Saver and automatic relief also turn off bloom. Use postProcessing:false for gameplay-critical effects. Registered real-time lights refresh in phases. Performance caps automatic directional shadows at two cascades. Battery Saver and automatic relief use one. Only use bypassEmptyFrame:true for a visually verified LDR camera with renderFormats:[] and an opaque black clear color. Unregister them before changing their shadow mode manually. Use SHADOWUPDATE_THISFRAME for a one-shot refresh or SHADOWUPDATE_NONE for cached shadows. PlayCanvas staggers directional cascades unless custom overrides are present. Allow the registered CameraFrame to select one anti-aliasing effect at a time. Performance and Battery Saver default registered shadows and anti-aliasing to Low unless explicitly overridden. Low uses one sample on both backends and keeps SMAA only if already enabled. Set shadowInterval to 1 for critical shadows. For live anti-aliasing, use an adjustable scene pass before the HUD and release unused targets when off.',
    '- Texture quality affects subsequent compatible loads. Low, medium, high and ultra target longest sides of 1024, 2048, 4096 and 8192 pixels where supported. Use {original:true} for atlases and {srgb:false} for raster data maps.',
    '- Dispose observers, loops, subscriptions and resources on exit. Use reportGraphicsDiagnostic for supported path-free metrics. Read engine timings and draw calls from app.stats. Keep engine tick rate separate from presentation FPS. Never invent performance results.',
  ].filter(Boolean).join('\n');
}

function sceneGuidance(visuals: GameVisuals): string {
  return [
    '- Render every game scene and visual effect with PlayCanvas. Use one PlayCanvas app for the world, sprites, shadows, particles, trails and post-processing. Keep the HUD, controls, menus, study questions and focusable answer elements in accessible HTML. Do not add a second drawing context or overlay renderer.',
    '- Import * as pc from "playcanvas". Create the device with await pc.createGraphicsDevice(canvas, {deviceTypes:[pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2]}). Handle a missing device and initialization failures. Initialize pc.AppBase with pc.AppOptions and only the required systems and handlers. Import only playcanvas when no SDK helpers are needed. For a preset, import createPlayCanvasApp from "studyverse/sdk" and use createPlayCanvasApp(pc, canvas, {graphicsDevice, profile}). Use CSS sizing and PlayCanvas automatic resolution. Call app.start() once for automatic rendering. Destroy the app on exit and release late devices after cancellation.',
    '- Select the smallest suitable AppBase profile. Use "lightweight-2d" for unlit sprites and atlases or "standard-3d" (default) for render components, lights and GLB models. Enable sprites:true, particles:true and batching:true independently as needed. Set unlit:true only for 3D scenes that need no dynamic lights. Use unlit materials or baked lighting. Audio and AnimComponent are opt-in. Set animation:true for animated models. Sprite clips only need the sprite system. Add individual native systems or loaders through componentSystems or resourceHandlers.',
    '- Use built-in materials, keep effects compatible with the WebGL 2 fallback, and use local assets. Before disconnecting, prepare PlayCanvas in Settings → Offline game packages.',
    visuals !== '3d' && visuals !== 'wasm3d' && '- For 2D, use an orthographic PlayCanvas camera, sprites, texture atlases and layers. Reuse sprite assets and pool particles.',
    visuals !== '2d' && '- For 3D, package render-ready meshes, materials, textures, scenery and animations. Use camera.worldToScreen for HTML labels. Rely on PlayCanvas mesh culling. For expensive work before rendering, use Frustum with BoundingSphere or BoundingBox. Use MeshInstance.setInstancing with a shared VertexBuffer for identical meshes and materials. Dispose the buffer on exit. For WebGPU cameras with long view distances, use reverseZ with compatible materials and a floating-point depth buffer. Keep a base LOD resident and unload optional detail on lower tiers.',
    '- Use getPerformanceProfile() to budget optional particles, animation sampling and shadow updates. Preserve all gameplay cues. Keep simulation and input timing independent of rendering quality.',
    '- Pair createResourceTracker acquire/retain with release. Use category: "gpu" for PlayCanvas textures, buffers and GLB assets. Specify bytes and a disposer for custom resources. Neighbor prefetch and optional scenery share the same budget. Pass app to createWorldStreamer so managed worlds share matching pending and registered allocations. Await transitionTo before fetching the destination version with getResource. Quality switches reuse compatible GLB meshes and pixels when memory permits. The streamer sizes GLBs and DDS mip levels at the active quality. Up to four required assets can load concurrently. Handle any completion order. Use tracker.trackedBytes for the total. Reacquire after eviction or native asset unload. For disposable GPU-only zones use createWorldStreamer with manageGpuAssets: true and getResource(path). Omit releaseAsset and call predictNext for nearby areas. Supply gpuBytes(path) for custom estimates or quality overrides. If a required managed asset is unloaded, call transitionTo again to reacquire it. Trim inactive zones first. Forward the original signal, priority and revision from loadAsset(path,signal,priority,revision) to allow queued reads to become required. Supply revision(path) for changing content. Use getZoneState() for activeReads, queuedReads, compactMode and estimated gpuBytes. Handle optional asset skips under memory pressure.',
  ].filter(Boolean).join('\n');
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
  if (isHtmlEntry) {
    return [
      '### Accessible HTML interface',
      'Use this HTML profile for accessible controls, menus and study questions only. Game scenes and effects require the JavaScript entry profile with PlayCanvas.',
      'Keep keyboard navigation, visible focus and touch input working through resize and pause. Verify local assets and study submission in Live Test.',
    ].join('\n');
  }
  const target = gameVisuals.find(item => item.value === visuals) ?? gameVisuals[0];
  return [
    `### Game visuals — ${target.label}\n${target.hint}`,
    platformGuidance(options),
    sceneGuidance(visuals),
    visuals === '3d' && 'Implement gameplay in JavaScript without requiring a custom WASM build.',
    (visuals === 'auto' || visuals === 'wasm3d') && wasmGuidance(visuals === 'wasm3d'),
    '### Offline delivery\n- Supply every referenced asset or a complete reproducible local generation step. Distinguish required content from optional upgrades. Explain how to verify launch, live graphics changes, pause, recovery and cleanup in Live Test. Keep filenames and debug paths out of gameplay.',
  ].filter(Boolean).join('\n\n');
}
