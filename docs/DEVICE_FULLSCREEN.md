# Device Fullscreen — post-roadmap enhancement

**Status:** Implemented; exact CI, canonical deployment and real-device validation pending. P01–P09 remain closed.

## Goals and decisions

- Give the user an explicit reversible app-wide immersive mode that requests hidden browser navigation UI and uses the whole available device display.
- Use the standard Fullscreen API on the document root, not a fixed overlay, fake fullscreen state, forced orientation or a native platform permission bypass.
- System status/navigation bars, gestures, home indicators and browser restrictions are OS/browser controlled. An iPhone or unsupported browser may retain system UI; report actual API availability rather than promise universal hiding.
- Preserve manifest standalone launch, installation/offline readiness, HoloSpace appearance, route state, accessibility/zoom, safe-area behavior and normal scrolling. Do not automatically re-enter fullscreen at launch, navigation, rotation or background return.

## Specific causes and solutions

| Before | After |
|---|---|
| Native fullscreen was scoped to game/preview host roots | Settings explicitly requests document-wide fullscreen |
| No persistent app-level exit control | Settings and active header icon offer an exit; browser/device controls remain available |
| Game host fullscreen could compete with existing app fullscreen | Treat inherited document fullscreen as active; only explicit action exits it, unmount releases only game-owned fullscreen |
| Fullscreen display-mode changes could interfere with PWA installation state | Ignore transient fullscreen media state; resynchronize when leaving |
| Browser rejection or unsupported API could be confused with full display coverage | Read actual fullscreen element and enabled state, report decline/unsupported status |

## Architecture

```mermaid
flowchart TD
 A[Settings display action] --> B[Shared device fullscreen controller]
 C[Header exit icon] --> B
 B --> D[Trusted user action: requestFullscreen or exitFullscreen]
 D --> E[Browser and OS]
 E --> F[fullscreenchange and fullscreenerror]
 F --> B
 B --> G[Subscribed Settings and header state]
 E --> H[Existing game immersive host]
 E --> I[Existing PWA installation detection]
```

## General and specific logic

Use the standard capability flag and actual document.fullscreenElement; no assumption based on screen size, CSS or installation. A pending request prevents double toggles. Request the document root with navigationUI: hide before awaiting. Exit only document-root fullscreen from app-level controls. Other element-owned fullscreen is not taken over. On rejection, report a normal-view fallback; on system exit, synchronize via fullscreenchange. Existing game host recognizes document-root fullscreen and retains it on unmount, while explicit game fullscreen action can exit it. No screen orientation lock, native system-bar permission changes, automatic requests or blocking system gestures. Transient Fullscreen API display mode does not change detected PWA installation.

## General and specific UI

Adapt existing HoloSpace Settings cards/buttons/icons. Add Display section with Device Fullscreen, clear availability/active/rejection text, Enter/Exit Fullscreen and pending disabled state. Show a labeled 44px exit button in the existing header only when app fullscreen is active; focus study continues using its own controls and device exit. No new visual system. Preserve portrait/landscape responsive sizing, safe-area defaults, keyboard access, dialogs and scrolling. Unsupported browsers retain their normal view.

## Implementation and validation sequence

1. Add reusable controller and hook with actual native state and request serialization.
2. Integrate Settings and header controls; preserve app/game ownership and PWA detection.
3. Document user workflow in both manuals; add state tests for entry/exit, external exit, unsupported/rejected calls, overlapping requests and other-owned fullscreen.
4. Run exact main CI/typecheck/build and existing offline/game regressions (expected 256 application + 25 targeted tests).
5. Verify actual Android Chrome, desktop, iPad/iPhone support and system-bar behavior, fullscreen navigation, dialogs, game exit, rotation, keyboard/gestures, offline and installed badge independently. No new P09 closure requirement.

## Deployment correction

The c74985f build failed TS2774 at the fullscreen capability check. Replaced function truthiness with explicit runtime function-type checks and covered missing/invalid API members. The user workflow and native fullscreen ownership behavior are unchanged. The corrected revision requires exact typecheck, tests, build and deployment verification; expected 282 combined tests.
