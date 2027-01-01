# Boss Arena — Required full-body asset-driven animation

## Goals and decisions
Preserve authored geometry, visual identity, controls, encounter rules, accessibility and the existing WebGL 2 renderer. Remove gameplay-time procedural body hierarchy evaluation and compatibility graphics. Keep the native composed asset format. Physical animation pages are mandatory components of each logical character package, split for transport rather than treated as optional assets. No size optimization target is imposed for this phase; actual host and GPU limits still apply.

| Before | After |
|---|---|
| Local skeletal matrices plus procedural mixed joints | Complete offline actor-local rigid-part palettes |
| Runtime hierarchy evaluation | Sample full-body palette layers and blend their deltas |
| World-space CPU body part transforms | One live GPU actor placement transform |
| Optional animation, scenery and shaders | Required resources and explicit loading failures |
| Standalone material atlas substitute | Only the embedded shared environment atlas |
| Transparent shell or opaque arcs | Required transparent shell for every tier |
| Existing Display and help design | Same design, updated descriptions and diagnostics |

## Architecture
```text
Offline authoring rig and existing production geometry
  -> complete local part palettes (neutral + sampled animation layers)
  -> six geometry packages + required animation pages
  -> strict descriptor, range and resource validation
  -> state selection / interpolation / sampled palette blending
  -> one GPU actor placement per body draw
  -> existing material/effect/shield programs and UI
```

## Specific logic and implementation sequence
1. Capture every selected body variant in actor-local space, including rigid part matrices, material colors and glow. Validate the captured shape and fixed-placement sequence against the authored geometry. Sample normal and reduced-motion states independently.
2. Bake full palettes for gait, casts, mobility, breathing, nod, wings, Guardian action and phase motions, victory, summon rest/charge/lifecycle/hover and solar spin as applicable. Each dynamic layer uses 24 intervals; constant states use one. Store base palette rows as Float32 and the 12 matrix plus glow deltas as signed 16-bit samples at scale 2048.
3. Author the descriptor in each existing geometry package; put the required binary palette payload into 1 MiB physical pages. Six characters use 14 pages totaling 10,396,854 bytes of palette payload. Geometry vertex/index bytes are preserved. Old local-joint and rotation-basis extensions are no longer needed in the game package.
4. Load all character pages, all composed models, embedded material atlas, the required primitive libraries, effect curves, shader programs and transparent shield before gameplay. Missing data, invalid topology or unavailable graphics resources must fail explicitly; do not substitute a legacy body, environment, effect shader, material texture or opaque shield.
5. Select the appropriate baked palette by quality variant and authoritative world state. Interpolate the complete part matrices and blend independent sampled layers. Submit the composed body in one indexed draw with the live actor position/heading in a shader uniform. The procedural rig remains an offline authoring input only.
6. Retain separate authored mesh instances for standalone projectiles, particles, shadows, cast-focus attachments, protection cues and interactive health indicators. Shared effect curves are required; their live positions and timing still respond to gameplay. Adapt the current help and Display copy, not the UI layout.
7. Publish directly to the default production branch with CI-skip commit messages. No tests or CI runs are manually started.

## Scope and limitations
This is complete baked actor-local body palette playback rather than a local skeletal hierarchy at runtime. It is not an exhaustive table of every continuous action, gait, heading, time and world-position combination. Independently baked palette deltas are blended at runtime; mixed large rotations or lifecycle overlaps may differ from the original rig. Effects still use live gameplay-dependent placement and shader parameters. No browser launch, mobile performance, visual parity or deterministic regeneration tests were performed for this phase. Historical compatibility-path tests/documentation are superseded. No StudyVerse Offline code or encounter rules are intentionally changed.
