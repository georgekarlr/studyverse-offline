# Phase 5 — transactional settings and paused renderer preparation

## Goals and decisions
The user reports lag when enabling or changing settings. Avoid repeated renderer reconfiguration while the menu is visible; keep the same High default, silent asset-first game, visuals, existing menu/control design and authoritative study rules. Direct stage-1 production commit. Preserve live camera preview as a separate interaction.

## Specific causes and solutions
| Cause | Before | After |
| --- | --- | --- |
| Settings editing | Every select/toggle applies immediately | Session-local draft, one final apply |
| Paused rendering | Up to 8 FPS behind menu | Zero ordinary arena draws during settings editing |
| Resize | Each preset can change backing dimensions | One logical final target preparation; unchanged dimensions are not assigned |
| HUD/controller | Every slider or toggle writes live UI | Clamped draft; commit changed styles once |
| GPU timing | Query toggle changes immediately | Suspend queries while menu is open; restore selected mode on resume |
| Resume | Immediate unpause | Apply, prepare, settle, then reset clock and resume on later callbacks |
| Auto | Single pressure window and rapid size changes | Two sustained pressure windows; minimum 1.5s downgrade spacing, 5s stable recovery |
| Diagnostics | Resume overhead mixed with live data | Separate preparation CPU time and cumulative backing-size change count |

## Architecture
```text
Menu editing -> session-local settings draft (display, difficulty, control layout)
    | last composed frame retained; simulation and ordinary drawing frozen
    v Resume request
Host / visibility / graphics readiness gate
    -> apply final values -> next callback: prepare one renderer frame
    -> intervening presentation callback -> clean fixed-clock reset -> live gameplay
    -> existing HUD + local diagnostics
```

## Implementation sequence and UI
1. Create composable draft/transition controller. Keep native menu controls and keyboard navigation; show existing status region "Applying settings…" and disable repeated Resume while pending.
2. Stage all menu values, including controller layout and difficulty; apply only final values. Don't change assets, grading, progression or storage. No filenames in UI.
3. Freeze ordinary drawing and simulation while editing, keep the last composited frame. Camera panel retains intentional live preview.
4. Gate prepare on live renderer, compatible host state and visibility. Apply once, draw one paused frame on the next callback, yield an intervening callback, restore selected GPU diagnostics and resume cleanly. Context interruption invalidates the prepared frame; no synchronous GPU fence or unbounded catch-up.
5. Add Auto hysteresis, avoid assigning unchanged canvas attributes, report logical resize count and separate preparation timing.
6. Adapt existing guide and graphics manual. Unit-test transaction, pause, invalidation, draft clamping and sustained pressure. Chromium smoke test edits multiple presets/toggles/sliders, asserts zero editing draws, one paused preparation draw, host pause gate and successful repeated resume.

## Limitations
Preparation is CPU submission, not measured GPU completion. Browser compositing and physical-device driver costs remain unverified. Resizing a canvas can still internally reallocate its drawing buffer for width and height changes, even with a single logical target. A resize due to actual orientation/layout change can require another preparation. Opt-in GPU timing still adds query overhead during active play. No actual phone FPS claim.
