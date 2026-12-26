# Offline game decoders and shader warm-up

Use a Vanilla JavaScript entry in the StudyVerse IDE. The optional `@studyverse/decoders` package is built from the codec files in the pinned Three.js dependency. It is not part of the initial PWA shell download. Launch the project once online in a service-worker-controlled PWA or run offline repair before disconnecting. The worker caches the package after checking its build revision. No asset URL, external worker, CDN, or runtime decoder path is needed.

## Using the package

Use the named `createWorker` import and keep the explicit `createWorker(url)` call in a reachable module. The compiler uses it to enable Blob workers for that project. Importing the decoder package requests WebAssembly through the existing package policy. Network access remains blocked in the sandbox.

```js
import * as THREE from 'three';
import { createWorker } from 'studyverse/sdk';
import { createDecoders, decodeThreeTexture, decodeThreeGeometry } from '@studyverse/decoders';

// Use the exact paths declared in Project Assets. Call after renderer init.
export async function loadProp(renderer, signal) {
  const codecs = createDecoders(url => createWorker(url));
  let geometry, texture;
  try {
    const mesh = await window.StudyVerseAssets.readArrayBuffer('assets/prop.bin');
    geometry = await decodeThreeGeometry(codecs, THREE, mesh, {signal});
    const albedo = await window.StudyVerseAssets.readArrayBuffer('assets/prop.ktx2');
    texture = await decodeThreeTexture(codecs, THREE, renderer, albedo, {maxSize:2048, signal});
    return {geometry, texture};
  } catch (error) {
    geometry?.dispose();
    texture?.dispose();
    throw error;
  } finally {
    codecs.dispose();
  }
}
```

Dispose returned geometry, textures and any materials when their last owner releases them. `userData.studyVerseBytes` estimates the returned buffer payload, not total GPU memory. For a batch, share one decoder set, group jobs by codec and dispose it once. A set runs one worker at a time; switching codecs retires the previous worker. Each job has a 30-second timeout. A worker is released after 15 seconds idle. Keep a simpler local asset available for unsupported devices, invalid data, missing mips or worker failures.

## Raw results for other renderers

- `await codecs.ktx2(bytes, {maxSize, formats, signal})` accepts standalone 2D ETC1S/UASTC LDR KTX2 textures up to 4096 pixels on each side and 32 MiB input. Provide only GPU formats the device supports (`astc`, `bc7`, `etc2`, `s3tc`), or omit formats for RGBA8. Use `result.format`, `alpha`, `srgb`, `premultiplied` and `mipmaps` (each has `width`, `height`, `data`). The size ceiling skips larger authored mip levels; it does not synthesize smaller ones. The Three helper accepts `uncompressed:true` to force RGBA8.
- `await codecs.draco(bytes, {signal})` accepts a standalone Draco triangle mesh as a `.bin` buffer with standard position and optional normal, UV and color semantics. Returns `indices` and `attributes` containing float arrays and component sizes. Supply materials separately. Limit: 16 MiB input, 200,000 triangles and 2 million output scalars including indices.
- `await codecs.meshopt(bytes, {count, stride, mode:'ATTRIBUTES', filter:'NONE', signal})` takes **one** compressed stream in a `.bin` buffer. Use the encoder's element count and byte stride, not the compressed byte length. Modes are `ATTRIBUTES`, `TRIANGLES` and `INDICES`. Optional attribute filters: `OCTAHEDRAL`, `QUATERNION`, `EXPONENTIAL`. Returns a `Uint8Array` of decoded bytes. Limit: 16 MiB per input and output.

These helpers do not change the strict GLB validator, add `.drc` as a new project extension, or enable compressed extensions inside GLB. They are not drop-in Three.js URL loaders. All project import and publication budgets continue to apply.

## PlayCanvas warm-up

In a separate PlayCanvas project, import `prewarmShaders` from `studyverse/sdk`. After configuring the camera, visible representative materials and starting the app, call `await prewarmShaders(app, app.scene)` once behind the loading screen. This requests an actual frame through PlayCanvas and awaits `postrender`, not a hardware compilation fence. Concurrent requests share that frame. It can return false when warm-up is disabled, the device is under pressure, the page is hidden, XR is active, the context is lost or no frame arrives within one second. Continue loading normally in that case. Do not call it in an update callback. Destroy the app when leaving the game.

## Loading large scenes

Forward the priority and signal provided by the world streamer or progressive loader to both the asset reader and the decoder. For instance, a managed zone loader for standalone KTX2 textures can use the following function with the decoder set created during scene setup.

```js
async function loadAsset(path, signal, priority) {
  const options = { signal, priority }
  const bytes = await window.StudyVerseAssets.readArrayBuffer(path, options)
  return decodeThreeTexture(codecs, THREE, renderer, bytes, options)
}
```

Background requests wait for idle time with a bounded timeout. A foreground request can pass queued scenery. A running decode finishes unless cancelled. The graphics preset selects a suitable authored mip when available. Use `original: true` to ignore the preset on a particular texture. The device and caller size limits still apply.

With `manageGpuAssets: true`, the world streamer reads the byte estimate on textures and geometry returned by the Three.js adapters. Provide `gpuBytes(path)` for estimates before loading. Use `getZoneState()` to inspect the number of queued and active reads, ready assets, compact mode and tracked GPU bytes. Provide a fallback for optional assets skipped under pressure.

## Texture output budgets

Pass `maxBytes` to the KTX2 decoder or Three.js texture adapter to limit the combined decoded mip data. The maximum is 96 MiB per texture. For opaque textures with tight budgets the decoder prefers supported ETC or DXT1 compression. Alpha textures keep an alpha-capable format. Graphics quality and the device size limit still apply. If even the smallest available level exceeds the limit, load a fallback.

The returned `avoidedBytes` compares the selected output with the original authored mip chain stored as uncompressed RGBA8. Live Test accumulates this estimate across loads. It does not measure free GPU memory.
