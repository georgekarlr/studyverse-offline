# StudyVerse Offline PWA phase 6 — Larger scenes on the existing engines

## Goals and decisions

Reduce unnecessary rendering, animation, asset reads and texture allocations. Keep Three.js, Babylon.js, PlayCanvas and PixiJS available through their existing entry points. Games can use the scene scheduler, streaming and worker helpers independently. The indirect rendering path is opt-in for a renderer that owns a WebGPU device and its vertex pipeline.

Keep browser isolation, marketplace validation, account quotas, and sandbox permissions in place. Use private WASM instances on separate workers for independent records. Shared-memory WASM and pthread-dependent projects remain unsupported. Preserve the current WebGL paths and avoid mandatory GPU work during startup.

## Causes, before and after

| Earlier behavior and cause | Phase 6 change |
| --- | --- |
| The CPU selected visible instances even for large groups | A compute pass filters bounding spheres, compacts instance IDs and writes an indirect draw count |
| Distant and hidden actors could consume the same animation time as the player | Update critical poses first, skip hidden decoration, and rotate deferred work across frames |
| Separate nearby slices required separate broker calls | Plan reads in offset order, merge adjacent ranges and return exact slices in the requested order |
| Large buffer assembly waited for every chunk before requesting another | Allow a single background read ahead when the broker has spare slots |
| Texture dimensions alone did not describe decoded memory | Size the mip chain before allocating and choose a compatible chain under a per-texture byte limit |
| Each physics helper ran one module instance | Divide independent records across up to two private instances and restore the original ordering |
| Frame totals did not identify animation or transfer work | Add animation timing and bounded workload counters to the existing diagnostics |

## Architecture

```mermaid
flowchart TD
  Game[Game frame] --> Poses[Visual pose scheduler]
  Game --> Physics[Independent WASM batches]
  Game --> View[Camera planes and world bounds]
  View --> Compute[WebGPU compute]
  Compute --> Draw[Indirect instance draw]
  View --> Fallback[Existing fallback renderer]
  Broker[Verified asset broker] --> Ranges[Grouped range reads]
  Ranges --> Game
  Broker --> Texture[Bounded mip selection]
  Texture --> Game
  Game --> Reports[Rate-limited diagnostics]
  Reports --> Panel[Performance and Live Test]
```

## Implementation steps and interface

1. Register the visual scheduler and GPU culling helpers in the guest SDK. Keep device acquisition and fallback selection in the renderer.
2. Create one culling batch per independent view. Validate finite inputs, bound allocation, and release GPU resources on disposal and device loss.
3. Let creators register critical and decorative poses. Never use a visual budget to delay input, damage or study scoring.
4. Route grouped slices and read-ahead through the existing checks for revision, cancellation, byte budgets and transfer priority.
5. Apply the texture budget inside the pinned decoder worker before allocating output. Reject a texture when no authored level fits.
6. Reuse the existing WASM worker slots. Keep a single lane on small devices. Reject overlapping batches and stop the pool if one partition fails.
7. Reuse the current interface and typography. Live Test → Performance shows Game workload when counters are available. The overlay keeps short readings. Timing rows appear only for reported sections. The GPU input count measures submitted spheres, including repeated frames. It does not claim a visibility or FPS result.
8. Update the manual and creator prompts, release through the direct Pages production build, and compare the active revision with main. Device performance and runtime compatibility need separate verification.

## Creator reference

### Opaque WebGPU instances

Use the same device as the game renderer. The render pipeline needs a spare vertex buffer layout with stride 4, step mode `instance`, and a `uint32` attribute at offset 0. Use that integer in the vertex shader to look up the original transform and material. Choose a shader location that is free in the game pipeline. The buffer slot is the index of that layout. The example uses slot 1.

```js
import {createGpuCullingBatch} from 'studyverse/sdk'

const batch = await createGpuCullingBatch(device, {
  capacity: 10000, elementCount: indexCount, indexed: true, signal
})
if (batch) batch.setBounds(worldSpheres)

function render(planes) {
  if (!batch || batch.disposed) return renderFallback()
  const encoder = device.createCommandEncoder()
  batch.encode(encoder, planes)
  const pass = encoder.beginRenderPass(passDescriptor)
  bindMeshAndPipeline(pass)
  batch.draw(pass, 1)
  pass.end()
  device.queue.submit([encoder.finish()])
}
```

Pack center X, Y, Z and nonnegative radius into a Float32Array for each instance. Update changed bounds before encoding. Supply six inward-facing world planes as 24 floats. The inside half-space has a nonnegative signed distance. Submit each view before reusing its buffers. Compaction order is unspecified, so use a separate ordering strategy for transparency. Use a fresh batch after device loss. Call `batch?.dispose()` on exit. Capacity is capped at 65,536 spheres per batch and 16 MiB of owned culling buffers per guest.

### Animation and diagnostics

```js
import {createAnimationScheduler, createLoop} from 'studyverse/sdk'

const poses = createAnimationScheduler({budgetMs: 2})
poses.add(dt => playerMixer.update(dt), {critical: true})
const crowd = poses.add(dt => crowdMixer.update(dt), {far: true})
const loop = createLoop((dt, elapsed, mark) => {
  simulate(dt)
  mark('physics')
  crowd.setVisible(crowdVisible())
  poses.update(dt)
  mark('animation')
  renderScene()
  mark('render')
}, {profile: true})
loop.start()
```

Call the scheduler from the existing tick if the engine owns the frame loop. The time budget is a soft limit checked between callbacks. Critical callbacks always run. Distant poses target up to 12, 20 or 30 updates per second based on profile. Decorative poses accumulate at most 150 ms. Dispose removed tracks, the scheduler and the loop at teardown.

### Streaming and texture limits

Call `StudyVerseAssets.readRanges(path, [{offset, length}], {signal})` for up to 128 ranges, each at most 1 MiB, with 8 MiB maximum returned bytes. Adjacent requests can include a gap up to 256 bytes. The caller receives independent exact slices. Use `streamBytes(path, {readAhead: true, signal})` when processing sequential content. Set `readAhead: false` to disable automatic look-ahead during large buffer assembly.

Use `maxBytes` in the KTX2 decoder options for the combined output of the selected levels, up to 96 MiB. A limit of 8 MiB is `8 * 1024 * 1024`. Supply authored mip levels and a fallback texture. The byte limit excludes decoder scratch space and driver allocations.

### Independent physics records

```js
const pool = await StudyVerseAssets.createPhysicsPool(path, {signal, workers: 2})
try {
  const output = await pool.step('integrate', input, {stride: 6, args: [dt], offset: 0})
  applyBatch(output)
} finally {
  pool.dispose()
}
```

Keep a pool alive across repeated batches. Use a declared, import-free module with exported memory. The export receives the local record count followed by the numeric arguments and writes results in place. The stride counts Float64 elements. The byte offset must be eight-byte aligned and refer to a reserved workspace. Input is capped at 64 KiB total per call. A partition must work independently of other records and previous worker state. Never split interacting bodies, shared contacts, or ordered side effects. Keep a synchronous fallback for devices without workers.
