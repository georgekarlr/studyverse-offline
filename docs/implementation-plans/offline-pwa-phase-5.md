# StudyVerse Offline PWA phase 5 — Frame pacing and rendering

## Goals and decisions

Keep controls responsive during combat and expose how each game spends its CPU time. Extend the existing guest SDK, performance overlay and Live Test panel. Keep simulation authoritative and use device suggestions for cosmetic detail. Protect user graphics overrides and reduced-motion preferences. Preserve the other game editions.

## Before and after

| Cause | Previous behavior | Solution |
| --- | --- | --- |
| Immediate shader checks | The arena waited for each shader before submitting the next program | Link the main and shadow programs together and poll driver completion where supported |
| Stalls and changing frame caps | Late frames could cause bursts of simulation or stale scheduling deadlines | Discard expired deadlines, retain fractional simulation time and bound the arena to three steps |
| Repeated transforms | An unchanged Three.js batch could trigger a full matrix upload | Compare visible slots and upload the changed range |
| Visibility results arrive later | A result could describe an older view | Invalidate outstanding queries when the supplied view revision changes |
| Fixed detail | Effects could compete with essential combat cues | Adapt optional echoes, model detail and shadow cadence while preserving every attack warning |
| Repeated WASM initialization | One-off work started a worker for every task | Offer one persistent, cancellable worker for compatible batches |
| Combined frame timing | CPU and GPU readings alone could not isolate gameplay work | Add opt-in Physics, Effects and Render CPU readings |
| Device variation | Custom games duplicated quality decisions | Offer a shared device profile that follows explicit graphics presets and automatic relief |

## Architecture

```mermaid
flowchart TD
  Menu[Graphics settings] --> Profile[Device profile]
  Memory[Tracked memory pressure] --> Profile
  Loop[Frame scheduler] --> Sim[Fixed simulation]
  Sim --> Scene[Effects and camera]
  Profile --> Scene
  Scene --> Renderer[Instanced renderer]
  Loop --> Marks[Opt-in CPU timing]
  Marks --> Gate[Bounded diagnostics]
  Gate --> UI[Overlay and Live Test]
  Sim -. Independent batches .-> Worker[Optional WASM worker]
```

## Implementation and UI steps

1. Share a frame deadline calculation between the SDK loop and managed engine callbacks. Keep a fractional interpolation remainder after the substep cap.
2. Add an advisory profile using available memory and processor hints. Apply the selected tier to optional game details. No new graphics menu is required.
3. Provide asynchronous shader preparation with a bounded wait and ordinary link checks as fallback. Rebuild after context loss.
4. Compare packed instance matrices after frustum and optional occlusion checks. Preserve pending dirty ranges until the renderer consumes them.
5. Offer a worker for self-contained WASM modules with exported memory. Limit transfers to 64 KiB per step and one outstanding request. Reuse the two existing background slots and stop on timeout, cancellation or scene disposal.
6. Extend the existing diagnostic fields with bounded mean CPU time per marked section. Display a row only if the game reports that section. Keep the separate GPU reading.
7. Update only Crystal Boss Arena 3D WASM in the games repository. Keep its synchronous collision kernel for the small batch of up to 16 projectiles. Avoid a round trip on every authoritative hit check.
8. Release the PWA, confirm the production revision and publish the updated game source. Marketplace packages require a separate rebuild and publication.

## Creator integration

Use a fixed simulation with an interpolated draw. In a profiled loop, each mark closes the section that just ran. Omit unmeasured sections.

```js
import {createLoop, createFixedStep, getPerformanceProfile} from 'studyverse/sdk'

const physics = createFixedStep(step, {fixedDt: 1 / 60, maxSubSteps: 3})
const loop = createLoop((dt, elapsed, mark) => {
  physics.update(dt)
  mark('physics')
  updateEffects(getPerformanceProfile().particleScale)
  mark('effects')
  draw(physics.getAlpha())
  mark('render')
}, {profile: true, maxDt: 0.05})
loop.start()
```

For independent batch physics, call `StudyVerseAssets.createPhysicsWorker(path, {signal})` directly in a project declaring the WASM asset. The returned worker exposes `busy`, `step(name, values, args, offset)` and `dispose()`. A step copies a Float64Array into the module at an aligned byte offset, calls the export with the supplied numeric arguments and returns a copy of the same region. Use a dedicated workspace inside the module. Discard stale results after scene changes. Keep local fallback logic for devices without worker support.

Performance gains require measurement on real devices. The production build alone does not establish FPS, latency or driver behavior.
