# P07A — Whole-platform portrait/landscape and immersive game rendering

**Active phase:** P07A.1/P07A.2 remaining coverage; scoped Standard layout verified; shared fullscreen lifecycle and Session candidate correction pending verification. P07 accepted with explicit physical-device/live-account deferral; exact activation revision f191ec3 passed 221/221 tests and all five CI jobs in [47352559712](https://github.com/georgekarlr/studyverse-offline/actions/runs/47352559712), Cloudflare canonical deployment verified (see [P07 release acceptance](docs/P07_RELEASE_ACCEPTANCE.md)). P07A does not inherit the deferral. Independent remains disabled. Scope authority: [FULL_IMPLEMENTATION_PLAN.md §7A](FULL_IMPLEMENTATION_PLAN.md), [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md). Baseline source 3526b8d (planning-only atop f191ec3). This plan supersedes the P07 active plan; evidence retained in progress and release acceptance.

## 1. Goals and decisions

- First-class portrait AND landscape for entire browser/PWA application, including Study Standard built-in/paper/custom modules, Session, Adventure, IDE and downloaded runnable apps. Short landscape is prioritized suspected gap, not a claim that portrait or other behavior has been fully verified.
- All game adapters use edge-to-edge available-space immersive rendering comparable to existing Module Gaming; user-initiated native fullscreen when supported, CSS fallback always usable. No forced orientation or zoom restriction. Ordinary pages stay responsive, not forcibly fullscreen.
- Adapt existing HoloSpace, not a new UI. Preserve existing working portrait paths, controls, category gates, study semantics, saved records, offline/auth, sandbox and supported engine combinations. No new dependency, migration, arbitrary imported game rewriting or online service.
- Separate presentation from adapter logic. Rotation/fullscreen must not replace the same active iframe, recompile, discard answers or unsaved edits, reset timers/worlds, write checkpoints or duplicate official results/receipts. Intentional Standard per-item/retry changes retain existing lifecycle. Independent adopts foundation in P08; P09 reruns matrix.

## 2. Specific causes and proposed solutions

These are source observations, not measured bugs unless captured in baseline. Inspect actual app DOM and screenshots before fixes.

| Surface and code | Before / cause | After / solution |
|---|---|---|
| index.html, manifest, App.tsx, AppShell.tsx, index.css | width=device-width; standalone manifest no lock; mix min-h-screen and 100dvh; sidebar width breakpoint | Safe-area-aware dynamic viewport layout with fallback, height AND width responsive navigation, min-w/min-h zero, controlled scroll; viewport-fit=cover only after safe-area implementation; do not lock orientation |
| Dashboard, Library, editor, Manual, Settings, auth/membership, import/export/backup, ConfirmDialog | Long content/forms and width-based layouts; short-height accessibility unmeasured | Fluid grids and wrapping, height-aware headers and dialog bodies, reachable actions and keyboard/focus behavior; preserve HoloSpace |
| PracticePlayerView, ItemPlayer, PracticeSetupModal | Built-in/paper ordinary document flow, potential landscape crowding and long matching/ordering content; existing custom ImmersiveGameHost | Adapt Standard prompt/answer panes by content/height; scrolling content with reachable timer/navigation/review, preserve seven item types, paper and grading |
| ImmersiveGameHost, gameViewport, GeneralModuleGames | Standard custom modules have CSS immersive stage, user native fullscreen and viewport bridge; reuse, not rewrite | Extract composable host presentation, viewport observer and fullscreen lifecycle independent of grading, preserve actual runner instance and existing safe-area bridge |
| SessionGamePracticeView | Height clamp(380px,58dvh,560px), permanent header and controls | Full viewport stage, floating trusted menu, accessible feedback/finish/error/results, same iframe/queue/timer/answer state; ConfirmDialog works inside fullscreen root |
| AdventurePlayView, AdventureLaunchModal | Height clamp(420px,65dvh,680px) plus header; 390px landscape viewport shorter than minimum; fixed overlay dialogs | Full viewport world; Study Activity, Save, Save & Exit and Exit reachable in overlay; scrollable confirmations, feedback and receipt recovery; same world and scope |
| LiveTestWindow, LiveTestViewportControls, SessionLiveTest, AdventureLiveTest, GameModulesIdeView | Existing device presets and Standard fullscreen; Session/Adventure expanded fixed toolbar subtraction | Shared stable preview host, native/CSS fullscreen, compact tools; explicit simulated dimensions and rotate independent of physical device; keep editor draft, diagnostics, console and dock/window/minimize state |
| prepareRuntime, session/adventure sandboxes, standalone hosts/builders, local engines | Different existing protocols, Standard safe-area bridge, varied guest rendering | Reuse compatible viewport contract, bounded presentation-only metadata and observer cleanup; resize DOM/canvas/3D camera/drawing buffer and pointer mapping; preserve versioned artifacts, isolation and legacy letterboxing |

## 3. General and specific UI

Use existing rounded cards, tokens, light/dark, Lucide icons, focus/keyboard/touch support. Portrait vertical flow; landscape columns when content fits, otherwise compact stacked layout. Short wide phone must not become desktop merely from width. No page-wide horizontal overflow, no blanket clipping; intentional editor/code or fixed-aspect preview scrolling only. Ordinary study content remains readable and zoomable.

Immersive game fills actual available viewport without permanent page chrome or fixed minimum taller than screen; safe-area controls float above stage, native fullscreen root contains host controls, dialog, feedback and guest. Use focus trap/restoration, explicit Exit, browser Escape/back and scroll-lock cleanup. Handle unsupported/rejected native fullscreen without disabling gameplay. Host can provide fullscreen; legacy fixed-aspect guest may letterbox rather than stretch. Do not promise arbitrary imported code is responsive.

```mermaid
flowchart TD
 V[Viewport resize, visual viewport, safe area] --> P[Shared layout and measurement]
 P --> A[Platform shell and responsive routes]
 P --> H[Trusted immersive root and fullscreen lifecycle]
 P --> I[Stable IDE preview presentation]
 H --> S[Standard adapter]
 H --> J[Session adapter]
 H --> K[Adventure adapter]
 H --> N[Independent P08]
 I --> R[Existing sandbox lifecycle and presentation bridge]
 S --> R
 J --> R
 K --> R
 N --> R
 R --> G[Responsive DOM Canvas or supported 3D guest]
 S --> T[Host grading and timing]
 J --> T
 K --> T
 K --> D[Durable save and receipts]
 N --> D
```

Implementation boundaries: CSS first; bounded ResizeObserver/window/visualViewport/fullscreenchange handling only as needed, coalesce unchanged sizes, cleanup listeners; no orientation-based React keys or duplicated iframe trees. Use fullscreen API on trusted root from user gesture, never grant arbitrary guest fullscreen or new storage/network capability. Validate bounded presentation payloads, existing instance/token/source guards. No per-frame grading/DB traffic.

## 4. P07A.1 baseline — current increment

Extend maintained ChromeDriver production offline-restart candidate (loopback synthetic account only). Capture actual public Session and Adventure Vanilla source/compiled active stages in initial phone orientation, opposite orientation, and return; capture DOM geometry, visual viewport, document scroll bounds, stage bounds/visible ratio, visible and hit-tested host buttons, fullscreen capability, frame identity and a viewport screenshot. Existing candidate already uses static 390x844/844x390; new probe exercises in-place rotation and retains original orientation before continuing original assertions. Use actual iframe bounds and do not assert fullscreen size yet; record known gaps as observations. Assert same opaque frame identity across rotations and existing exact attempt/save/receipt/history checks remain unchanged. Capture only synthetic data in temporary runner artifact, no credentials/storage/API dumps. Retain existing fixture guard, signed-out denial and all prior CI jobs. This is a bounded first probe, not a whole-platform baseline or physical device test.

First live-rotation baseline completed: [run 47355963037](https://github.com/georgekarlr/studyverse-offline/actions/runs/47355963037) passed all five jobs on 10ff26f. [Raw measured samples](docs/P07A_ORIENTATION_BASELINE.json), [screenshot artifact](https://github.com/georgekarlr/studyverse-offline/actions/runs/47355963037/artifacts/15851652365). At 844x390, Session iframe 810x378 at y=173, 57.4% visible, document 592px tall; Adventure iframe 794x418 at y=139, 60.0% visible, document 598px tall. At 390x844 both are 100% visible but not fullscreen. All 12 samples retained original opaque iframe; sampled enabled host buttons center-hit, no horizontal overflow. Native fullscreen capability present but not exercised. Logs inspected; screenshot artifact exists, not visually inspected. This confirms the fullscreen presentation gap, not inaccessible controls or a runtime remount.

Current second increment extends the same isolated offline candidate to Dashboard, Library, Manual, Settings, Standard game library, Study Standard setup and flashcard/choice in both one-at-a-time and paper mode. Rotate in place, record top-of-page geometry, hit-test observations, screenshots and state identity; check revealed flashcard/selected unsubmitted choice and exact unchanged official history/worlds after abandoning study. No user-visible change. Run 47359470370 at e04a822 reached the populated public Dashboard, but its newly added test awaited the empty-library welcome hero; job 145132947694 failed on that timeout before capturing new platform samples. Actual headings include Continue studying P06 restart library questions and Recent Study Sets. Correct the populated Dashboard marker to Recent Study Sets; add open navigation drawer rotation/close coverage using the real native dialog. Preserve the existing assertions and rerun. At inspection dependency-audit, disposable-browser and offline-restart passed, Session-only still running. No orientation regression inferred from the selector failure. Extend baseline in subsequent increments to Dashboard/Library/Editor/Manual/Settings/account/forms, Standard built-in seven item types/paper/both grading modes, Standard custom source/compiled/3D, IDE and standalone. Capture actual control hit tests and focus/scroll, draft/timer/save/receipt continuity, resize/frame intervals and heap where supported; do not infer success from static emulation. Do not proceed with broad unmeasured layout changes.

## 5. Step-by-step implementation

| Milestone | Deliverable and specific implementation order | Exit evidence |
|---|---|---|
| P07A.1 | Detailed plan + first live-rotation baseline probe, inspect results, expand route matrix and document actual failures | Before screenshots/geometry, source mapping, bounded timing and state snapshots |
| P07A.2 | Reusable CSS/viewport/safe-area layout; AppShell responsive navigation, then dialogs and ordinary pages, account/settings/backup, setup/results | Both orientations, reachable actions and keyboard/focus; no scroll/clipping regression |
| P07A.3 | Built-in Standard seven types/paper/feedback; extract shared immersive presentation from existing custom host, preserve grading callbacks and per-item keys | Actual Standard workflows, native fullscreen and rejection fallback, legacy/3D resize |
| P07A.4 | Session host then Adventure host; stable iframe, floating trusted controls, fullscreen-contained dialogs, recovery paths | Real live rotation across answers, timers, activities, checkpoint/reward transitions; exact records unchanged except explicit actions |
| P07A.5 | IDE dock/window/expand/fullscreen, presets and console; source/compiled and standalone templates, supported local 2D/3D resize and input mapping | Actual offline downloads and imports, resize/exit, no guest remount; compatibility |
| P07A.6 | Complete browser/device matrix and before/after performance; exact revision CI/build/deploy and manual updates | Automated passes, recorded physical checks or explicit P07A-only deferral, canonical production deploy; then P08 |

## 6. Verification and rollback

Use 320x568/568x320, 390x844/844x390, 430x932/932x430, 768x1024/1024x768 and 1440x900 plus short desktop. Initial load, repeated actual live rotation and native fullscreen enter/exit plus unavailable/rejected API; CSS immersive fallback, actual hit testing, keyboard/zoom, focus, light/dark/reduced motion, dynamic chrome/keyboard, offline full restart. Include all public routes and all seven items, supported source/compiled/legacy artifacts and verified engines only, persistent Session and Adventure four frameworks, standalone file:// and restored saves; Independent in P08/P09. Assert stage bounds against actual viewport, pointer mapping and guest dimensions; no duplicate frame/listener, no lost draft/timer/history/save or duplicate receipts. Existing npm install --include=dev --no-package-lock, npm run typecheck/test/build and five CI jobs remain mandatory; add targeted tests. Use no removed Playwright scripts, lockfiles, production fixture flags or real account data in CI. Compare controlled workload/viewport/browser measurements; no FPS/physical claims from emulation. Actual phones/tablets/desktop including iOS Safari/PWA and Android Chrome/PWA where available; explicit P07A deferral required if untested. Update both user manuals only after actual changed behavior. Roll back presentation only if regressions, preserve migrations/data/gates.

**Next action:** inspect exact Session fullscreen candidate CI and diagnose native/CSS fallback; then apply shared presentation to Adventure after verifying Session. Remaining P07A.1/P07A.2 and all seven Standard types/modes/IDE/standalone coverage remain open.

## 7. Measured second baseline and scoped P07A.2 increment (2026-12-04)

[Run 47360134891](https://github.com/georgekarlr/studyverse-offline/actions/runs/47360134891) all five jobs and 221/221 tests passed at 12ad718; [36 raw platform observations](docs/P07A_PLATFORM_BASELINE.json), [screenshot artifact](https://github.com/georgekarlr/studyverse-offline/actions/runs/47360134891/artifacts/15855425460) (exists, not visually inspected). All marker/selected state continuity assertions and unchanged official history/world checks passed. No page horizontal overflow in sampled surfaces. At 844x390 the native drawer Manual/Settings centers were below viewport; single-item flashcard document 628px and choice 562px, Mark as Reviewed/Next and Finish & Review respectively below viewport; paper 1032px requires scrolling. Setup Close/Cancel/Start center-hit at both orientations. Ordinary pages are intentionally scrollable; no claim all off-screen controls are inaccessible.

Decision: start narrowly scoped P07A.2 navigation and viewport work using measured evidence while remaining baseline coverage stays open, rather than block the demonstrated fix on unrelated game/IDE surfaces. Add shared dynamic viewport/safe-area variables, compact short-landscape header, 1280x600 desktop sidebar minimum, two-column short landscape native drawer with same controls/DOM order, short setup/confirmation height/spacing guards. No orientation key, no forced rotation/zoom, no change to grading/storage/runtime. Keep viewport-fit=cover deferred until all auth/portal/safe-area surfaces audited. Existing HoloSpace/workflows retained, no manual content change necessary. Add real browser regression assertions for 844x390 drawer control hit-test, setup actions, horizontal page bounds and 1366x390 drawer route. CI pending; full P07A.2 not complete. Standard control visibility changes belong to P07A.3, game stages P07A.4; expand baseline before those changes.

## 8. Navigation verification and first Standard rendering increment (2026-12-04)

[Run 47361443570](https://github.com/georgekarlr/studyverse-offline/actions/runs/47361443570) all five jobs passed on 1f5e86b. 36 platform observations preserved in docs/P07A_PLATFORM_FOUNDATION_VERIFICATION.json. At 844x390 navigation marker height fell 457 to 289px and all ten enabled controls center-hit; compact header reduces ordinary page heights 16px; short-wide 1366x390 drawer and setup actions passed, all existing history/receipt/runtime checks passed. This is bounded synthetic browser verification, not physical device or full P07A.2 acceptance.

Begin scoped P07A.3 based on measured single-item 628/562px and paper 1032px document heights. Consolidate duplicate Standard navigation bars into one shared footer with exact prior visibility predicates, preserve React item keys/grade callbacks/timer; on short landscape make question region scroll independently while header/footer remain in view, reset inner scroll only on intentional navigation; flashcard side-by-side actions and two-column choice fields at >=640px, normal document scrolling at extreme short/zoomed sizes and portrait. Reuse HoloSpace. New footer is a separate card in portrait too; same action labels/logic. Tests require actual center hits in 844x390, real touch Next during landscape, existing rotation/draft/history invariants. This only addresses Standard built-in presentation; no custom immersive/Session/Adventure/standalone changes, remaining five item types and both modes still require verification. No user-facing workflow change, manuals unchanged. Exact new CI/deployment pending.

## 9. Standard layout candidate correction (2026-12-04)

Run 47362678636 at dfadb48 passed dependency audit, disposable browser, Session-only and closed-gate restart; Adventure candidate job 145144118613 failed at Standard choice Previous center-hit assertion. Flashcard at 844x390 had exact 390px document height (previously 628px) and End Session/Reveal Answer/Mark as Reviewed/Next hit. Choice failed before its rotated sample was logged; portrait Next and Finish also not center-hit. Source inspection found global OfflineIndicator fixed bottom-left z-50 over the new footer (likely cause, not proven by failed sample geometry). Move status into the existing Standard header via composable inline variant with full accessible cache message, hide only the floating indicator while visible Standard layout active, retain global behavior elsewhere. Preserve screenshots and hit target diagnostics before assertions; add inline status/no overlay and portrait single-item controls to checks. No grade/state changes or manual workflow change. Full exact CI required; shared immersive host extraction deferred until this regression cleared.

## 10. Standard verification, shared presentation, Session fullscreen (2026-12-05)

Run 47365584978 at 85b6e1d all five jobs passed; 36 samples preserved in docs/P07A_STANDARD_VERIFICATION.json. At 844x390 single flashcard 628→390px, choice 562→390px, paper 1032→390px document heights; separate scrollable content, applicable navigation/actions center-hit, portrait assertions and offline status passed. Other five item types/both grading modes remain open.

Extract useImmersivePresentation from Standard: trusted root, CSS immersive scroll lock, native user gesture, fullscreenchange, rejection notice and cleanup. Session first consumer: same persistent iframe div, fixed viewport root, floating compact menu, native modal controls and trusted feedback, explicit resume/previous/next/edit/finish/exit and fullscreen, normal error/recovery/results. No guest capability or grading/controller/storage change. Native modal is a descendant of fullscreen root. Immediate feedback opens menu only on new accepted response, not on ordinary navigation; deferred grading remains hidden. Update both manuals for new menu workflow. Adapt actual public/fixture candidate to menu actions, assert exact stage bounds and same frame in 390x844↔844x390, exercise synthetic native rejection then real native request/exit when successful. Exact CI pending, no device/native success claim yet. Adventure remains unchanged until Session passes; further baseline work remains open.

## 11. Session candidate test correction

Run 47377290588 at 3987106: dependency audit passed, production typecheck/test/build passed (unit tests 0 failures), three offline-restart variants failed at newly malformed JavaScript finish-dialog selector (missing closing parenthesis); disposable development browser compiled Practice fixture selected the open Session controls menu instead of trusted confirmation when guest requested finish. No completed full-viewport rotation/native sample in that failed run. Use precise dialog selectors and visible menu actions in development fixture, preserve existing isolation, edit, cancel, controlled-save-failure/retry and record assertions. Close Session menu synchronously before guest-requested trusted confirmation so the two native dialogs do not compete. Re-run all five jobs; no new user workflow or manual update. Adventure stays unchanged pending Session acceptance.
