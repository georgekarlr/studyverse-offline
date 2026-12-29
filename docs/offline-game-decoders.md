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
| A separate browser frame loop | For new projects, start the application once and attach a capped SDK loop with `loop.start(app)`. |

SDK 4 verifies source and package locks before upgrading compatible older projects. Resolve retired imports before rebuilding. Previously exported runnable games retain their own code until rebuilt. Local WebAssembly jobs remain available only when the project declares a WebAssembly asset. No physics or decoder package is downloaded for them.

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

PNG, JPEG, WebP and AVIF use the active texture quality and device size limit. Pass `original: true` for atlases within the hardware limit. DDS requires compatible block compression. Supply a raster fallback for unsupported devices. The handle exposes `gpuBytes` for the world streamer and a safe repeatable `dispose()` method.

## Timing and native resources

Start the application once. Call `loop.start(app)` for capped gameplay callbacks. An unbound loop adopts the single application when it starts. Existing manual renderers without a running application keep their browser clock. Avoid calling `app.update()` or `app.render()` inside the engine tick.

Use `observeViewport(app, onResize, {maxDpr, maxDimension})` with a CSS-sized canvas. PlayCanvas sets the buffer dimensions. The callback reports the actual size for layout and input. Dispose the observer to restore the original resolution mode.

Use `createAudio({app})` after application setup. The tone helper borrows the engine context. Use PlayCanvas sound slots for recorded audio.

Use `scheduler.track(entity.anim, {far: true})` for distant actors and `{critical: true}` for timing-sensitive clips. Native animation state and event progression stay on the PlayCanvas clock. Call `setFar(false)` on the handle when the actor approaches, and `dispose()` to restore the original settings.

Live Test reports engine tick rate, CPU update and render time, draw calls and texture bytes from PlayCanvas. Presentation FPS and percentiles sample completed renders. GPU time is optional and may lag the current frame. Profiling stays off unless explicitly enabled.

## Updating PlayCanvas

1. Set one exact PlayCanvas version in the platform development dependencies. Install the dependencies. The local bundle, package registry, offline inventory and cache URL derive their version from that pin.
2. Run the type check, platform tests and production build. Verify the installed engine exports and the offline inventory. Keep the engine out of the host bundle.
3. Exercise Live Test with WebGPU and WebGL 2. Check texture cleanup, graphics settings, suspension and resumption. Verify a project exported against the previous engine before releasing an upgrade. Add a verified legacy lock mapping for the outgoing engine version if required.
4. In Settings → Offline game packages, prepare PlayCanvas and confirm it is ready before testing offline launch.
