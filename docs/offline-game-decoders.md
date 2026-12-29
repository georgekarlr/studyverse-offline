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

Pass the world streamer's signal and priority through to the asset reader. A handle owns one texture and keeps its source available for device recovery. Release the handle after the last material stops using it. The application also releases outstanding handles on destruction.

```js
export async function loadSurface(app, material, path, signal, priority) {
  const handle = await window.StudyVerseAssets.loadTexture(app, path, { signal, priority })
  material.diffuseMap = handle.texture
  material.update()
  return handle
}
```

PNG, JPEG, WebP and AVIF use the active texture quality and device size limit. Pass `original: true` for atlases within the hardware limit. DDS requires compatible block compression. Supply a raster fallback for unsupported devices. The handle exposes `gpuBytes` for the world streamer and a safe repeatable `dispose()` method.

## Updating PlayCanvas

1. Set one exact PlayCanvas version in the platform development dependencies. Install the dependencies. The local bundle, package registry, offline inventory and cache URL derive their version from that pin.
2. Run the type check, platform tests and production build. Verify the installed engine exports and the offline inventory. Keep the engine out of the host bundle.
3. Exercise Live Test with WebGPU and WebGL 2. Check texture cleanup, graphics settings, suspension and resumption. Verify a project exported against the previous engine before releasing an upgrade. Add a verified legacy lock mapping for the outgoing engine version if required.
4. In Settings → Offline game packages, prepare PlayCanvas and confirm it is ready before testing offline launch.
