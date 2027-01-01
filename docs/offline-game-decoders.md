# PlayCanvas assets and platform upgrades

The game sandbox supplies one external package, `playcanvas`. The optional `studyverse/sdk` import resolves to built-in code for StudyVerse sessions, lifecycle, resource limits and settings. The IDE and PWA keep their own application dependencies.

## Migrating an editable project

| Previous dependency or API | Action |
| --- | --- |
| Matter.js, Rapier, or `createPhysicsSleep` | For simple collisions use PlayCanvas bounds and rays. For rigid bodies, add the collision and rigid body systems and set `options.physicsWorld = new AmmoPhysicsWorld()`. Use a named import to include offline physics. |
| Draco or Meshopt decoding | The editor expands supported indexed Draco triangle meshes at import. Export Meshopt models without compression. |
| Basis or KTX2 transcoding | Import `loadKtx2` by name. Flat Basis textures with mipmaps use a shared offline worker where supported. Each world transition checks the selected mip and accounts for decoded GPU bytes. |
| `pc.Application` or the retired SDK factory | Initialize `AppBase` with `AppOptions` and only the required systems and handlers. |
| `bindGraphicsEngine` | Call `registerPlayCanvasApp(app)` immediately after `app.init(options)` for managed services. |
| `loadTextureBitmap` | Use `await StudyVerseAssets.loadTexture(app, path, options)`. Assign the returned handle’s `texture` to a material and call `dispose()` on the handle when finished. |
| `reportTextureSavings` | Remove manual reports. StudyVerse records savings during resizing. |
| `getImageUrl(path)` | Use `await StudyVerseAssets.loadTexture(app, path)` for PlayCanvas textures. For an HTML image, use `await StudyVerseAssets.getObjectUrl(path)` and release the path when finished. |
| `getGlbBytes(path)` | Use `await StudyVerseAssets.loadModel(app, path)` for PlayCanvas models or `await StudyVerseAssets.readBytes(path)` for a private copy of the data. |
| `loadDds`, `fitColorMap` or manual texture uploads | Use `StudyVerseAssets.loadTexture(app, path, options)`. Choose linear sampling for data maps with `srgb: false`. |
| Canvas loss listeners or a raw GPU device | Pass the PlayCanvas application to `attachContextLossHandler`. Use its loss, rebuild and restoration hooks. |
| Application presets | Copy a native PlayCanvas starter from Details in the JavaScript editor and edit its imports. |
| A separate browser frame loop | For new projects, start the application once and attach a capped SDK loop with `loop.start(app)`. |

SDK 11.0.0 rejects earlier SDK locks. Rebuild projects with the current SDK and PlayCanvas packages.

Set both canvas dimensions in a stylesheet or inline before calling `await createScene(canvas, signal, onResize)`. Each starter calls `observeViewport(app, onResize, {autoFallback:true})`. When the browser can confirm a CSS size and observe changes, PlayCanvas uses fixed resolution between changes. If the size cannot be confirmed, the starter uses `RESOLUTION_AUTO` without adaptive scaling. The optional callback receives actual buffer dimensions initially and after changes in either mode. An error in a resize notification during play produces a diagnostic and leaves the app registered for later changes and cleanup. Errors during initial setup or explicit measurement go back to the caller. Destroying the app disconnects the observer.

Choose Procedural 3D for generated meshes. It initializes camera and render component systems without resource handlers. Unlit 3D and Lit 3D include texture and render handlers. For declared GLB models, `StudyVerseAssets.loadModel` installs the native container handler on first use and keeps a handler supplied by the game. For direct registry loads, add `ContainerHandler` to the named imports and `options.resourceHandlers`. Sprite starters include the texture, atlas and sprite handlers. Add JSON, binary, material and cubemap handlers only when required.

Use ES modules in game scripts. The compiler resolves relative imports before running the game. A Standard JavaScript entry must export `renderGame(ctx)` or a default function. Validation rejects CommonJS references such as `require()`, `module.exports` and `exports`. Preview and standalone builds share the same module loader.

Use named imports or named re-exports for `playcanvas` and `studyverse/sdk`. The linker drops unused package bindings, keeps explicit re-exports and preserves local module initialization. A reference inside a template expression counts as a use. It includes Ammo only for a live `AmmoPhysicsWorld` binding and Basis only for a live `loadKtx2` binding with declared KTX2 textures. Aliases such as `import { Entity as Actor } from "playcanvas"` work across modules. Namespace and dynamic imports remain available for relative modules. A pure PlayCanvas project omits the SDK cleanup registry, diagnostic channel and resource policy. Native raster and container handlers use their own dependencies. The linker adds compressed texture formats for DDS and KTX2 readers and PlayCanvas sizing utilities for world streaming. For managed projects call `registerPlayCanvasApp(app)` before installing gameplay listeners. Start one application and destroy it on exit. The [combined catalog](../games/README.md) tracks the eight projects awaiting SDK 11 migration.

Use direct calls, literal property names, local `const` aliases or simple destructuring of `StudyVerseAssets` to omit unused helpers. The compiler can follow a named local helper into another project module and recognize event targets passed to listener functions or native PlayCanvas input devices. Reading dimensions with `const { innerWidth, innerHeight } = window` and passing `window` to a known listener with a default target need no asset helpers. The compiler follows an asset parameter through a `var` redeclaration in the same function. Dynamic lookups and values passed to unknown code retain the full asset API. For example, `const { getStats } = window.StudyVerseAssets` keeps the declared asset count without embedding individual descriptors.

Named imports of `createResourceTracker`, `createWorldStreamer`, `prewarmShaders` and `attachContextLossHandler` can run without registering a renderer. Use `registerPlayCanvasApp` when you need shared graphics controls or native asset loading. Statistics, texture settings and resident LOD work without a manifest. Path discovery with `list()` and `has()` needs only the declared paths. Use `getMediaType(path)` for format checks. The compiler keeps full descriptors for `getMetadata(path)`, `listManifest()`, world streaming and dynamic access. Typed loaders alone omit unrelated descriptors, and `getStats().manifestCount` still counts all declared assets. Calling `pin`, `unpin`, `acquireLease`, `releaseLease` or `release` does not enable the byte broker or broaden the set of embedded assets. Lease acquisition checks declared paths even without a loader. The same applies to `loadProgressive` and `createStreamedLod` when their callbacks use no byte readers. Typed loaders select inline bytes and large transfers only for formats they can read. Discovery still lists every declared asset. Raw reads and dynamic references keep all formats available. Compiling and instantiating WebAssembly modules require no worker helpers. Text, JSON, range and stream readers omit the full binary cache when used on their own. Native texture, audio and geometry-only model loads also skip that cache. Host-backed whole-file binary readers and models that may need image variants keep it. Embedded models reuse the inline source. For `readRanges`, each result is copied directly from resident bytes. Only host reads merge nearby ranges before splitting the response. Object URLs retain their own cache, with pin and lease protection when requested. The compiler skips the asset service for scripts that never reference it. When all readable assets are embedded, it omits the host request queue and message handling. Mixed projects keep the broker. Inline assets decode on first use. Later reads share the internal bytes and return independent copies to callers. Simple existence checks preserve this selection. Dynamic access keeps texture quality controls even without project assets. With a declared Wasm asset, the compiler recognizes calls to `runWasm`, `createPhysicsWorker` and `createPhysicsPool` on `StudyVerseAssets`, through local `const` aliases or through destructuring. Reading a helper without calling it does not enable workers.

Use `StudyVerseAssets.createLod(levels, {app})` for resident meshes and entities, including procedural scenes with no project assets. Give each level an ascending `distance` starting at zero and a distinct `mesh` or `entity`. The synchronous `update(distance)` selects one target. Detached entities and children of disabled parents retain their local state until activation. Call `dispose()` to restore the original settings.

For levels that need loading, use `StudyVerseAssets.createStreamedLod(levels, {load, show, unload})` with a declared `path` and `distance` per level. Forward the signal from `load(path, signal)` to asset requests. The current model remains visible until the replacement is ready. Repeated selections share a promise. Disposing the controller inside `show` also releases the incoming model. Overlapping loads of the same path and value share one `unload(value)` callback. Free the native asset there. If you use an object URL or a raw byte cache, call `release(path)` after its last consumer finishes. Both LOD methods use the same performance profile for `update(distance)`, independent of texture size. Override it with `update(distance, tier)` using `low`, `medium` or `high`.

KTX2 uses one active read and transcode per guest. Up to 32 requests can wait without allocating a decode buffer. Use `{priority: "background", signal}` for optional scenery. A required request for the same texture promotes the pending work. The last caller can cancel a queued texture before it reads bytes. Before a queued automatic read starts, a lower quality limit can move it to a smaller mip or join an existing texture at that size. A live `maxSize` or `original` request preserves its selection. At capacity, a required read can displace the newest waiting background request. Handle the rejected background promise and retry optional assets later. Active transfers and promoted requests are protected. For larger batches, load in stages. `getStats()` reports `activeTranscodes` and `queuedTranscodes` separately from broker requests.

With `attachContextLossHandler`, disposal, device destruction or another loss cancels a queued rebuild. A successful recovery while hidden defers `onResumeLoop` until the page becomes visible.

Use `detectCapabilities(device)` to read `webgl2` and `webgpu` for the active renderer, `webgpuApi` for browser API availability and `recommendedMaxDpr` for the suggested pixel ratio limit. Each PlayCanvas device reports initialization once. The SDK reads current limits and policy without probing adapters. Resolve retired imports, opt into required systems and rebuild with the current packages. Previously exported runnable games retain their own code until rebuilt. Local WebAssembly jobs remain available only when the project declares a WebAssembly asset. No physics or decoder package is downloaded for them.

Session protocol 2 requires rebuilt guests. Use `ctx.requestDefeatReview(revision)` for terminal defeat review. The old defeat exit alias has been removed. Use `ctx.subscribeClock(listener)` for remaining seconds and `ctx.subscribe(listener)` for independent public state snapshots. A timer change sends just the current revision and seconds in the authenticated session envelope. Dispose both subscriptions with the session. Untimed sessions receive `null` and have no countdown callback scheduled.

The asset broker exposes a single statistics reader per launch. Transfer reservations, bounded queues and cancellation remain active with diagnostics closed. The overlay and Live Test share one sample per second while visible. The session menu requests a snapshot when it opens.

For registered directional lights, default real-time shadow scheduling limits Performance to two cascades and Battery Saver or automatic relief to one. Explicit overrides, fixed bounds, custom schedules and cached lights retain the authored count. For a verified direct rendering path, opt into `registerGraphicsEffects({cameraFrame, bypassEmptyFrame:true})` with an opaque black clear color and `cameraFrame.rendering.renderFormats = []`. Keep the default for HDR. Test color output on both backends. Set up registered cameras before shader warmup. The SDK checks each opted-in camera before `app.precompile()` and again before drawing. A camera that needs effects, scaling or an extra buffer gets its pass back automatically. Release the registration before destroying the frame.

Session Live Test, saved practice and exported games use the same inspected dimensions to select the PlayCanvas texture loader. Inline bytes travel separately from the manifest. When a loader is needed, the asset store keeps only the decoded bytes. The browser must support native typed array Base64 conversion. Inline assets use strict decoding. Imports retain their file, size and integrity checks. For runtime tests on Node 24, pass `--js-base-64` to Node to enable these built-ins.

Standard Study uses the shared asset runtime for inline PNGs in Live Test, saved practice and Download App. Use `loadTexture` for these images. The runtime document including inline PNGs must fit 12 MiB with PlayCanvas or 2 MiB without it.

Standalone Session, Adventure and Independent HTML exports allow up to 12 MiB for the compiled PlayCanvas game or 2 MiB without the engine. The whole HTML document, including the sample content and any inline assets, must fit 14 MiB. Use Export Package for quota-backed resources.

Range and stream reads reuse cached data for the same revision. Callers can edit their returned buffers independently. Concurrent `getObjectUrl` calls share one URL per path and revision, even with different abort signals. Call `release(path)` after the last consumer stops using the URLs. The cache must have room for the new URL alongside earlier revisions of that path and any protected entries. Release unused assets or choose a smaller image if the request exceeds the budget. Whole-file byte reads can still return data when the cache is full. They skip the optional copy if keeping it would evict an object URL or exceed the budget. Pins and leases protect resident data. They do not reserve space for future reads.

## Loading textures

Pass the world streamer's signal and priority through to the asset reader. When gameplay requests the same asset as a queued background job, the job moves ahead of other optional work. The PlayCanvas asset registry shares matching texture loads per application, including concurrent requests. Each caller owns a handle. Release the handle once its materials stop using the texture. Cancelling one request leaves other users intact. Variants at the same resolution can share a decoded bitmap while keeping independent color space and mipmap settings. The last release for each variant unloads its texture. The bitmap closes when its last user releases it. Application destruction also clears outstanding handles. Use `shared: false` if you will change pixels or sampling settings for just one material. Preview requests stay independent.

```js
export async function loadSurface(app, material, path, signal, priority) {
  const handle = await window.StudyVerseAssets.loadTexture(app, path, { signal, priority })
  material.diffuseMap = handle.texture
  material.update()
  return handle
}
```

PNG, JPEG, WebP and AVIF use the active texture quality and device size limit. PlayCanvas loads compatible full-size textures through `app.assets.load` using the device’s image decoder. When PlayCanvas selects an image element, full-size textures go directly to the registry. An oversized image is reduced once before upload. PlayCanvas opens shared and resized pixels through `TextureHandler.open`. The SDK registers no additional texture parsers. Access the texture through its handle or registry asset. A texture created from existing pixels has no separate URL loader cache entry. On image-only devices this uses a temporary canvas at the requested size. Supply a smaller source if the device cannot resize it. Pass `original: true` for atlases within the hardware limit. DDS requires compatible block compression. Set `maxSize` to select an authored mip level. Pass `mipmaps: false` to upload only that level into a linearly filtered PlayCanvas texture. The loader skips previews and reads just the header and selected level on range-capable sources. Whole-file sources still transfer the asset. Single-level and full-chain textures have separate registry entries. Leave mipmaps enabled on surfaces viewed at a distance. Pinned and leased sources keep the original bytes and copy only the requested levels for upload. Supply a raster fallback for unsupported devices. The handle exposes `gpuBytes` for the world streamer and a safe repeatable `dispose()` method.

## Loading models at different quality settings

Use `StudyVerseAssets.loadModel(app, path, {maxSize, signal})` to limit embedded PNG and JPEG images. Omit `maxSize` to follow the current quality setting. Each caller can cancel independently. After the last caller cancels, queued images are skipped and any active decode finishes with its result discarded. A retry waits for the old registry entry to retire. On a fresh parse, geometry allocation waits for required textures to succeed.

Project validation records image dimensions, duplicate sources and color usage once. Structural and semantic checks share one parsed GLB document. Session Live Test and export inspect verified bytes directly. Imports still check encoding, integrity and image dimensions. The runtime uses this information to skip repeated image scans. For JPEGs with orientation metadata, the browser determines the displayed dimensions. PlayCanvas loads verified models without embedded images directly through its container handler.

For textured models, a single PlayCanvas buffer callback delays mesh allocation until the required images are ready. The native container parser resolves all buffer views. The loader skips unreferenced images. Byte-identical embedded images with compatible labels and color usage share a decode even when they occupy different byte ranges. PlayCanvas reuses the texture for matching samplers and creates separate textures for different sampler settings. Color and linear data maps remain separate. When all samplers of an image use only the base level (NEAREST or LINEAR), the texture skips mip generation. An unspecified filter or a sampler that needs mipmaps keeps the chain for that image and its sampler variants. Authored indices, labels and saved bytes stay intact.

Load the replacement model before unloading the previous quality. Matching effective sizes reuse one registered asset. When several caps join the initial read, the largest required size loads first. Cancelled requests are ignored and background requests take precedence only when all callers are in the background. Smaller sizes can resize the original pixels directly. This also applies when a smaller model is already live and several upgrades include a full-size request. Different sizes can share matching PlayCanvas textures and compatible rigid meshes within one application, path and revision. Flat-shaded primitives with an implicit default material also share geometry. Each container owns its materials and texture assets. A shared texture survives until the last asset unloads. Treat shared resources as read-only. Pass `shared: false` to `loadModel` for a private model when editing textures or samplers. Models with skins or morph targets use the full native parser for each size. Destroy instances before unloading their asset. Calling `asset.unload()` on a private model also removes its unique PlayCanvas registry entry. Load a new private model when you need it again.

For textured models, the runtime can keep the original transfer in the existing encoded cache until the last variant unloads. Admission requires free space, a transfer no larger than half the budget and normal memory pressure. Inline assets already have a local source. Eviction or `release(path)` can require another read. Use a pin or lease to protect cached data across unloads.

For repeated geometry, group nearby objects that share a mesh and material. Use PlayCanvas `MeshInstance.setInstancing` with a shared vertex buffer, and switch distant groups to lower-detail meshes. Keep groups with different visibility or motion separate. Update only moving transforms and destroy the buffer on teardown. The platform does not walk the scene to regroup objects each frame.

## Streaming worlds within a GPU budget

Pass the PlayCanvas application to `createWorldStreamer` and set `manageGpuAssets` to true. Return the asset from `StudyVerseAssets.loadModel` in `loadAsset`. Forward the signal and priority. For a separate resource tracker, retain the asset in the `gpu` category. Both paths count native vertex buffers, index buffers and textures once per allocation, including across overlapping quality levels. `getZoneState().gpuBytes` includes managed assets still held in the streamer's cache.

A custom image loader can read `StudyVerseAssets.getTextureLimit()` and use raw bytes or `loadProgressive`. The streamer uses the declared dimensions and the active quality limit to estimate residency and check reuse across quality changes without loading a texture decoder.

The streamer admits background work up to 75% of the working budget. It counts PlayCanvas memory, tracked allocations and pending required and background reads across worlds in the guest. A required read with an unknown cost pauses new speculative loads until the cost is known or the read finishes. Required travel can exceed this limit. It admits whole neighbors in priority order and uses the remaining space for individual scenery items. A shared path or a compatible cached allocation costs no extra space. Managed worlds also check the PlayCanvas asset registry and tracked GPU ownership in the same application. A matching model or default texture needs one reservation across worlds, including during a shared native load. Each world acquires and releases its own claim. Cancelling one world leaves the reservation in place for the others. Compact devices release unused outgoing assets before calculating space for the next neighbor. A queued read checks available memory again when it starts.

Forward the original signal and priority through to the reader. When a neighbor becomes the destination, the same job moves ahead of optional reads in the broker and decoder queues. Unrelated transfers can finish independently.

GLB estimates include geometry, the renderer’s index format and the selected texture levels for each distinct sampler. For supported flat DXT1, DXT3 and DXT5 textures, the streamer uses PlayCanvas level sizes and the same authored mip selection as the loader. The first upload still verifies the file header. Unknown or unsupported GLB and DDS layouts wait for explicit travel. Supply `gpuBytes(path)` for a custom loader, private texture, fallback, size override or single-level DDS request.

Both live and idle assets require a matching application, graphics device, revision and effective texture size. Adjacent zones can use different versions of the same path. The current scene and pinned checkpoint retain their versions until released. Wait for `transitionTo` to resolve before using `getResource(path)` for the destination. The streamer checks pending uploads again before publishing them. Automatic raster and GLB loads recheck quality before decoding, including when another model size is already live. If the requested size changes, the loader can join a matching PlayCanvas asset or use the bytes already transferred. For DDS, the loader checks quality before reading ahead. If the first chunk is already unnecessary, it skips allocating the full buffer. A raw reader or another consumer that still needs the full file keeps its transfer. Smaller DDS textures sharing that transfer receive independent copies of only the selected mip levels. Color and mipmap settings still apply independently. A live `original: true` or `maxSize` request protects its selection until cancelled or released.

Acquire a replacement DDS before releasing the previous handle. The loader can copy matching mip levels from a live PlayCanvas texture in the same app, device, path and revision. Lower detail can require no new reads. When upgrading from `mipmaps: false`, the loader copies matching single levels and any compatible lower-resolution chain from PlayCanvas. It reads only the gaps on range-capable sources. The replacement keeps its own storage after the previous texture unloads. Private textures and previews stay separate. Missing or incompatible levels fall back to the declared asset.

For smaller standalone textures and embedded model images, the loader can resize the full-resolution image already held by PlayCanvas for the same application, path and revision. Standalone requests can also wait for an original that is still loading. They wait outside the transfer and decode queues and release their temporary references after resizing. It never resizes from a reduced variant. A private texture (`shared: false`) skips reuse. When the original is unavailable or the browser cannot resize it, the loader decodes the original bytes.

For GLB quality changes, the streamer reserves only the additional allocations when it can verify reuse of tracked rigid meshes and unchanged PlayCanvas textures in the same app and revision. It checks again when a queued load starts and holds the source container until the load settles. Changed samplers, resized maps and geometry that requires a fresh parse still count toward the estimate. Compact devices and worlds under memory pressure release unused resources first.

For mutable content, set `revision(path)` on the streamer and forward the fourth argument of `loadAsset(path, signal, priority, revision)` to the asset reader. Keep the revision stable until the content or custom variant changes. A continuously changing revision stops the load so the caller can retry the zone.

## Timing and native resources

Start the application once. Call `loop.start(app)` for capped gameplay callbacks. Avoid calling `app.update()` or `app.render()` inside the engine tick.

Use `observeViewport(app, onResize, {maxDpr, maxDimension})` with a CSS-sized canvas. PlayCanvas sets the buffer dimensions. The callback reports the actual size for layout and input. Dispose the observer to restore the original resolution mode.

In standalone exports, opening the Game menu suspends SDK gameplay and automatic draws on a registered PlayCanvas application. The session defeat dialog keeps the same hold. Closing a dialog preserves any pause requested by the game. Native UI updates and explicit draws still work.

Use `createLifecycle()` for events and timers. The functions returned by `onEvent`, `setTimeout` and `setInterval` cancel their registrations immediately. The function returned by `add` only unregisters the cleanup callback. Standard exports release SDK resources on Play Again and final page exit, including for SDK-only projects. Each replay gets a fresh asset service. Pending loads are cancelled, object URLs are revoked and leases expire. Reacquire the service, URLs and leases in the new run. Release a lease with `lease.release()` or `releaseLease(lease.token)`. The token is a unique symbol local to the current run. A stale token or lease object cannot release a new lease. Embedded source bytes stay available without a second Base64 decode.

For on-demand rendering, leave automatic rendering enabled at setup and pass `requestRender: true` to every active loop. Set `adaptive: false` for callbacks on every native update, even with a frame cap. Managed draw requests between deadlines share one pending draw. Return `false` on idle ticks to leave any earlier request intact. An explicit `app.renderNextFrame` draw can satisfy it early. The SDK combines changes to canvas size, scene resolution, registered shadows and CameraFrame anti-aliasing into one PlayCanvas draw. Device restoration also requests a draw. Paused loops defer this draw until resumed. For manual rendering, set `app.autoRender = false` before starting the loop and set `app.renderNextFrame = true` when you need a redraw.

During `await loop.prepare(app, stage, signal)`, PlayCanvas continues to tick and compile shaders. When no other loop is active, automatic draws, guarded gameplay, rigid-body simulation and registered effects pause together. UI effects continue updating. Request a loading screen refresh with `app.renderNextFrame = true`. Pass the signal supplied to `stage(app, signal)` to every loader and check it before publishing results. Aborting, stopping or disposing the loop, destroying the app or losing the device rejects preparation and releases its hold immediately. Warmup requests with the same scope share a pending PlayCanvas scan. If the previous scan has already started, including through a direct `app.precompile()` call, the next preparation waits for compilation to finish and scans the replacement scene. A manually rendered app stays manual.

Loops share a visibility snapshot updated on tab switches and cached page restores. Use `onVisibilityChange(hidden)` for notifications with either visibility setting. With `pauseOnHidden: false`, a loop stays attached while hidden. Browser limits on background updates still apply. Both `loop.isRunning()` and `loop.getStats()` reflect the loop setting, host suspension and local pauses. Repeating `pause()` or `resume()` without changing state preserves timing and queued input.

Use named PlayCanvas imports of `CameraFrame` for managed camera passes and `LightComponentSystem` for managed shadows. The offline build includes each only when selected with `registerGraphicsEffects`. Custom `shadows` and `antiAliasing` callbacks work without either import.

On registered cameras, Performance disables depth of field and screen-space ambient occlusion and limits bloom to two standard-quality blur levels. Performance also caps `cameraFrame.volumetricFog` at `scale = 0.25`, `steps = 12` and `localSteps = 6`, preserving smaller values. Battery Saver and automatic relief disable all four optional effects. Balanced, High, Ultra and the final release restore the original values. Set `postProcessing: false` on all owners of a camera to leave those effects under game control.

With automatic graphics, Performance and Battery Saver select Low for registered shadows and anti-aliasing. Explicit Advanced settings take priority per effect. Leaving these presets restores the authored settings unless another override applies. Low anti-aliasing uses one sample on both WebGL2 and WebGPU, reuses enabled SMAA and disables temporal anti-aliasing. A lazy `antiAliasing` callback receives `off` for both Low and Off so it can release an unused MSAA pass. Register `lowAntiAliasing: true` to handle `low` separately for a custom filter. Existing CameraFrame instances retain their own effect policy.

At first registration, `shadowLights` skips lights with `castShadows: false`. They use no SDK shadow schedule, removal listener or atlas settings. If a light becomes a caster later, enable shadows and register it then. Off temporarily suppresses registered casters. Other groups can still share them while Off is selected. A disabled light or parent leaves the schedule until PlayCanvas enables it again. Disabling `app.scene.lighting.shadowsEnabled` in a clustered scene suspends local shadow scheduling while directional lights continue. Local maps refresh on the first draw after reactivation. Low shadows and automatic shadow relief cap registered directional maps and the shared clustered light atlas at 512 pixels. Smaller authored sizes stay intact. Medium and High still select 1024 and 2048 pixels respectively.

Use `SoundManager`, `SoundComponentSystem`, `AudioListenerComponentSystem` and `AudioHandler` for audio. Add `AnimComponentSystem` for animated models. For baked 3D and unlit sprites omit `LightComponentSystem`. Disable clustered lighting on WebGL2 or clustered shadows on WebGPU before the first draw.

For a lit scene with 16 visible local lights and up to eight lights per cluster cell, set `app.scene.lighting.maxLights = 16` and `app.scene.lighting.maxLightsPerCell = 8` before the first draw. Underestimating either can omit lights. Leave the defaults when peak demand is unknown.

Replace `createAudio` and generated tones with local clips. Prepare each sound slot once and play it after user interaction.

```js
export async function prepareCue(app, entity, path, signal) {
  const clip = await StudyVerseAssets.loadSound(app, path, { signal })
  if (!entity.sound) entity.addComponent('sound', { positional: false })
  entity.sound.addSlot('cue', { asset: clip.id })
  return () => entity.sound.play('cue')
}
```

The registered application holds gameplay during host suspension, while hidden, when every active loop pauses or when preparing without a running loop. Native rigid-body physics resumes at its previous speed once all holds clear. PlayCanvas continues its normal update phases.

Use `ScriptComponentSystem` for native scripts. Check the shared pause state at the start of both gameplay methods and any gameplay event handlers. The guard is also true outside the lifetime of the registered app. Enabled, disabled and cloned scripts keep their authored settings. Menu scripts can run without the guard.

```js
import { Script } from 'playcanvas'
import { isGameplayPaused, registerGameplayMotion } from 'studyverse/sdk'

class Mover extends Script {
  static scriptName = 'mover'
  update(dt) {
    if (isGameplayPaused()) return
    this.entity.translateLocal(0, 0, -dt)
  }
  postUpdate() {
    if (isGameplayPaused()) return
    this.entity.fire('movement:complete')
  }
}

function trackActor(actor) {
  return registerGameplayMotion({
    animations: [actor.anim],
    particles: [actor.particlesystem]
  })
}
```

Register gameplay effects after configuring each actor or clone. Include only the components that exist. Leave menu effects unregistered. The SDK pauses playing animations with `anim.playing` and running emitters with `pause()`. A registered emitter first enabled during a hold also waits, including when an inactive parent is enabled. On resume, the SDK restores only the effects it held. To change playback during a hold, release the registration, set the desired native state and register it again synchronously before the next update. This includes assigning a track that starts automatically. Set the intended playback state on a new clone before registering it. Release the registration on teardown.

Register gameplay sprites with `registerGameplayMotion({ sprites: [actor.sprite] })`. A registered clip started or resumed during suspension stays paused until play resumes. Sprite and sound playback listeners are attached only during suspension.

Register gameplay slots with `registerGameplayMotion({ sounds: [{ component: entity.sound, slots: ['cue'] }] })` when they should pause during a question. Release the registration on teardown. PlayCanvas owns the audio context.

For distant decorative actors, set `entity.anim.evaluationInterval` from the current performance profile and restore it on approach. Keep timing-sensitive clips at 1. Animated sprite clips only need the native sprite system.

Live Test forwards at most 200 console messages per run, with up to 16 arguments and 2,000 characters per message. Objects and functions appear as placeholders. Log the individual properties you want to inspect. Practice and standalone builds use the browser console directly. Runtime errors and unhandled promise rejections have a separate reporting path.

Live Test and the visible performance overlay receive periodic frame reports. Hiding the overlay stops those reports and routine memory, streaming and texture notifications. Local counters, eviction, error reports and device recovery continue. Session games retain a bounded interval history and compute percentiles when the pause menu requests a snapshot. Other players skip history unless requested. Set `emitTelemetry:false` on every active loop to skip the session history while no profiler, performance overlay, slow-frame callback or stats request needs it. Automatic resolution measures intervals only when the canvas or a registered camera can scale. It uses each completed draw once, even with frame history off. Idle updates cannot trigger scaling or GPU timing probes. Standalone exports skip automatic reports when no host receives them. Frame caps use PlayCanvas tick intervals independently of frame history. Leave `adaptive` enabled for capped game callbacks, or pass `adaptive:false` to run on every engine update. For manual graphics, call `setAutomaticGraphics(false)` and choose your own rendering cadence. Memory checks still use the PlayCanvas render timestamp. A `loop.getStats()` call requests local sampling for three seconds. Each read renews that interval. In a loop with `profile: true`, marks remain callable but only measure sections during Live Test reporting, a visible overlay or local sampling. When the last reader leaves, the SDK discards section counters and stops measuring scene preparation. The session menu only needs presentation history. When it expires, other active consumers keep their own sampling. Without existing samples, FPS starts at zero and percentiles start at null.

FPS and mean frame time use the most recent 120 presentation intervals. Active draw intervals over one second count in full toward those metrics and stall statistics. Automatic graphics counts at most 250 ms per interval and waits for multiple intervals before assessing load. Pauses, hidden tabs, XR and device restoration interrupt the measurement window.

The dropped-frame counter uses the requested cap and the observed PlayCanvas tick interval. For example, a 60 Hz display running smoothly with a 120 FPS cap reports 60 FPS and zero dropped frames. Automatic resolution compares the unscaled tick times of completed draws so variation in render work alone does not signal a slower display. Measured GPU load still uses the requested budget. Once pressure clears, a stable display can regain resolution and then Game Mode effects even below the selected cap.

During a host pause the SDK detaches its presentation and measurement callbacks. Native PlayCanvas UI can still request a frame. Live Test reports engine tick rate, CPU update and render time, draw calls and texture bytes from PlayCanvas. Presentation FPS and percentiles sample completed renders. GPU time is optional and may lag the current frame. Profiling stays off unless explicitly enabled.

## Updating PlayCanvas

1. Set one exact PlayCanvas version in the platform development dependencies. Install the dependencies. The local bundle, package registry, offline inventory and cache URL derive their version from that pin.
2. Run the type check, platform tests and production build. Verify the installed engine exports and the offline inventory. Keep the engine out of the host bundle.
3. Exercise Live Test with WebGPU and WebGL 2. Check texture cleanup, graphics settings, suspension and resumption. Verify that a project rebuilt against the new engine works and that stale dependency locks are rejected.
4. In Settings → Offline game packages, prepare PlayCanvas and confirm it is ready before testing offline launch.
