# Boss Arena 3D: silent frame stability (phase 2)

## Goals and decisions
User reported remaining intermittent slowdowns at both High and Low after phase 1. Keep original art, asset-first geometry and study rules. Remove audio entirely (not mute). No changes to the host, Crystal Arena, asset files, save schema or grading. Prefer a bounded CPU workload and stable display cadence over trying to force 60 FPS through stalls. No claim that source-level risks prove the cause on the user's phone.

## Specific causes and solutions / before and after
| Shared cost or risk | Before | After |
|---|---|---|
| Audio | Web Audio context, oscillators, ambience, cues, input unlock, Sound tab | Removed runtime module, all hooks and settings; existing visual and accessible cues remain |
| Simulation | More than 100 ms discarded immediately | Six steps per callback, bounded 250 ms backlog retained and caught up; pause clears debt |
| Frame pacing | One slow callback resets high-refresh divisor | Hysteresis; 12 sustained slow intervals required, isolated long stall retains divisor |
| GPU measurements | Driver queries throughout play | Disabled by default; opt-in pooled low-frequency query objects |
| Camera/pose | Simulation delta drives smoothing | Separate presentation clock, bounded elapsed time |
| Canvas layout | Multiple synchronous size reads per render | ResizeObserver cache, DPR checked independently; fallback if unsupported |
| GPU bandwidth | Native multisampling on all quality tiers | Disabled, simpler Low lighting; may show more aliasing |
| HUD | 20 Hz and redundant writes at rest | 10 Hz active, state-triggered updates, transform meter, 5% cooldown rings |
| Simulation allocation | Per-tick filters and pacing objects | In-place compaction, immutable pacing cache and reusable targets |
| Measurements | 180 render samples, renderer CPU only | 600 samples, distinct stage costs, callback gap, long frames and backlog |

## Architecture
```text
Offline packaged assets -> existing persistent WebGL2 renderer
                                     ^
Input -> 60 Hz bounded simulation -> presentation snapshots -> display cadence
              |                      |                       |
              |                      +-- presentation clock  +-- optional GPU timing
              +-- trusted study events                       |
                         |                                   v
                     StudyVerse host                 local telemetry ring
                         |                                   |
                         +-- accessible DOM HUD <------------+
                             (no audio path)
```

## Implementation sequence and UI
1. Delete audio module, audio unlock and cue calls, Sound settings and associated layout column. Retain phase, shield, feedback and completion visual/accessibility signals.
2. Carry short foreground simulation debt between callbacks without changing fixed-step duration, motion speed or host authority.
3. Stabilize refresh detection and maintain independent elapsed presentation time for camera, pose and victory visuals.
4. Cache canvas size via ResizeObserver, disable native multisampling and simplify Low lighting; preserve the existing scene and HUD art, no geometry generator.
5. Disable GPU query sampling by default. Optional diagnostic switch reuses a small pool and clears pending resources on disable or context recovery.
6. Reduce hot-loop allocations, quantize live ring updates and reduce HUD polling. Existing UI design, controls, menu and accessibility preserved, with three categories instead of four.
7. Expand local timing history and show it under existing Display menu; do not display asset filenames.
8. Update manual and regression coverage; validate bounded catch-up, pause, stable refresh, no audio, opt-in timing, viewport lifecycle and existing deterministic asset regeneration.

## Acceptance and tradeoffs
Verify on the same physical mobile device after importing the complete updated module, comparing Low and High under matching camera and encounter conditions. Use default GPU diagnostics off initially; enable briefly if needed. Measure p95, worst frame, simulation cost, renderer submission, callback gap, HUD and lost time. Native antialiasing removal can produce jagged edges; coarse ring updates can appear less continuous; retaining debt can temporarily catch simulation up after a stall, but work remains capped. GPU timing is not guaranteed on every browser. Synthetic browser results are not physical-device FPS measurements.
