# PlayCanvas assets and platform upgrades

The game sandbox supplies one external package, `playcanvas`. The optional `studyverse/sdk` import resolves to built-in code for StudyVerse sessions, lifecycle, resource limits and settings. The IDE and PWA keep their own application dependencies.

## Migrating an editable project

| Previous dependency or API | Action |
| --- | --- |
| Matter.js, Rapier, or `createPhysicsSleep` | Review the movement model. Use PlayCanvas transforms, bounding boxes, spheres and rays with bounded fixed steps for simple collisions. Full rigid-body dynamics require a separate physics library and are unavailable here. |
| Draco or Meshopt decoding | Export self-contained, uncompressed GLB models before import. Load with `StudyVerseAssets.loadModel(app, path)` and instantiate the render entity. |
| Basis or KTX2 transcoding | Export raster textures or DDS with authored mip levels. Existing KTX2 bytes can still be stored and exported. |
| `fitColorMap` or manual texture uploads | Use `StudyVerseAssets.loadTexture(app, path, options)`. Choose linear sampling for data maps with `srgb: false`. |
| Canvas loss listeners or a raw GPU device | Pass the PlayCanvas application to `attachContextLossHandler`. Use its loss, rebuild and restoration hooks. |
| `advanced-3d` | Use `standard-3d` and enable only the native features the scene uses with `sprites: true`, `particles: true` and `batching: true`. |
| A separate browser frame loop | For new projects, start the application once and attach a capped SDK loop with `loop.start(app)`. |

SDK 4.18.0 rejects earlier SDK locks. Resolve retired imports, opt into required systems and rebuild with the current packages. Previously exported runnable games retain their own code until rebuilt. Local WebAssembly jobs remain available only when the project declares a WebAssembly asset. No physics or decoder package is downloaded for them.

Standalone Session, Adventure and Independent HTML exports allow up to 12 MiB for the compiled PlayCanvas game or 2 MiB without the engine. The whole HTML document, including the sample content and any inline assets, must fit 14 MiB. Use Export Package for quota-backed resources.

Range and stream reads reuse cached data for the same revision. Callers can edit their returned buffers independently. Concurrent `getObjectUrl` calls share one URL per path and revision, even with different abort signals. Call `release(path)` after the last consumer stops using the URLs.

## Loading textures

Pass the world streamer's signal and priority through to the asset reader. The PlayCanvas asset registry shares matching texture loads per application, including concurrent requests. Each caller owns a handle. Release the handle once its materials stop using the texture. Cancelling one request leaves other users intact. The last release unloads the texture and closes the source bitmap. Application destruction also clears outstanding handles. Use `shared: false` if you will change pixels or sampling settings for just one material. Preview requests stay independent.

```js
export async function loadSurface(app, material, path, signal, priority) {
  const handle = await window.StudyVerseAssets.loadTexture(app, path, { signal, priority })
  material.diffuseMap = handle.texture
  material.update()
  return handle
}
```

PNG, JPEG, WebP and AVIF use the active texture quality and device size limit. On devices with ImageBitmap support, PlayCanvas loads compatible full-size textures through `app.assets.load`. Images that need resizing still use the SDK decoder. Pass `original: true` for atlases within the hardware limit. DDS requires compatible block compression. Supply a raster fallback for unsupported devices. The handle exposes `gpuBytes` for the world streamer and a safe repeatable `dispose()` method.

## Timing and native resources

Start the application once. Call `loop.start(app)` for capped gameplay callbacks. Avoid calling `app.update()` or `app.render()` inside the engine tick.

Use `observeViewport(app, onResize, {maxDpr, maxDimension})` with a CSS-sized canvas. PlayCanvas sets the buffer dimensions. The callback reports the actual size for layout and input. Dispose the observer to restore the original resolution mode.

SDK profiles omit sound and model animation by default. Set `audio: true` for sound and `animation: true` for AnimComponent. For `standard-3d` scenes with only unlit materials or baked lighting, pass `unlit: true` at startup to omit the light system while keeping GLB loading. The stock `lightweight-2d` profile uses unlit sprites. Both modes disable clustered lighting on WebGL2. WebGPU requires clusters, so only clustered shadows are disabled. For lit sprites, add `pc.LightComponentSystem` to `componentSystems` before initialization. Native `pc.AppOptions` uses the systems and handlers you supply.

Replace `createAudio` and generated tones with local clips. Prepare each sound slot once and play it after user interaction.

```js
export async function prepareCue(app, entity, path, signal) {
  const clip = await StudyVerseAssets.loadSound(app, path, { signal })
  if (!entity.sound) entity.addComponent('sound', { positional: false })
  entity.sound.addSlot('cue', { asset: clip.id })
  return () => entity.sound.play('cue')
}
```

Register gameplay slots with `registerGameplayMotion({ sounds: [{ component: entity.sound, slots: ['cue'] }] })` when they should pause during a question. Release the registration on teardown. PlayCanvas owns the audio context.

For distant decorative actors, set `entity.anim.evaluationInterval` from the current performance profile and restore it on approach. Keep timing-sensitive clips at 1. Animated sprite clips only need the native sprite system.

During a host pause the SDK detaches its presentation and measurement callbacks. Native PlayCanvas UI can still request a frame. Live Test reports engine tick rate, CPU update and render time, draw calls and texture bytes from PlayCanvas. Presentation FPS and percentiles sample completed renders. GPU time is optional and may lag the current frame. Profiling stays off unless explicitly enabled.

## Updating PlayCanvas

1. Set one exact PlayCanvas version in the platform development dependencies. Install the dependencies. The local bundle, package registry, offline inventory and cache URL derive their version from that pin.
2. Run the type check, platform tests and production build. Verify the installed engine exports and the offline inventory. Keep the engine out of the host bundle.
3. Exercise Live Test with WebGPU and WebGL 2. Check texture cleanup, graphics settings, suspension and resumption. Verify that a project rebuilt against the new engine works and that stale dependency locks are rejected.
4. In Settings → Offline game packages, prepare PlayCanvas and confirm it is ready before testing offline launch.
