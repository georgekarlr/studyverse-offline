# P05 — representative device and live-account acceptance

Status: DEFERRED for P06 foundation; manual checks remain OPEN. Automated evidence: Actions run 47153359849 passed 150 tests, 20 development probes and a separate production-build synthetic-account full browser restart with both saved installed 3D projects and exact PNGs recovered. The CI renderer is software WebGL. These results must not be relabelled as physical-device results or real server entitlement verification.

## Goals and decisions

- Use the normal deployed application and an authorized test account with existing valid membership. Do not request, transmit, log or collect credentials or tokens. No production access bypass, external test APIs or user-data deletion.
- Preserve the current HoloSpace UI, Vanilla JavaScript source authoring, offline PWA, per-account SQLite/IndexedDB, exact asset caps and separate Delete Code / Delete App. No new app UI or production settings are required for acceptance.
- Use a disposable browser profile and synthetic study items/projects. Export a library backup before testing any destructive action; never deliberately fill the real device's storage or clear an existing profile.
- CI evidence establishes functional behavior under a controlled browser, not device capacity. Record measured results without inventing throughput targets or promising a frame rate.

## Step-by-step manual verification

1. Record date/time, production commit (from deployment), OS/version, browser/version, device model/class and GPU/WebGL2 availability. Avoid identifying serial numbers or account data. Suggested coverage: a representative desktop/laptop and a representative mobile device with WebGL2; record unsupported devices and Study Standard fallback.
2. Open StudyVerse Offline from its normal URL. Sign in using the test account directly in the app; verify active membership. Wait for the existing offline-ready indicator. Verify standard Practice works. Do not expose private learning content in evidence.
3. In Standard Study Games create one synthetic Vanilla JavaScript game for native WebGL, one using Three.js Starter, and one using Babylon.js Starter. Import a small synthetic static PNG at assets/texture.png; use a supported local texture API if testing actual textured rendering. Save each project, install via the module library, and launch Live Test and Practice. Confirm the expected canvas and study controls, one graded result, no console/runtime errors, and correct display at normal and narrow widths.
4. With a stopwatch or browser Performance tools, measure each engine's first Live Test preparation-to-usable-stage time, warm reopen time, and visible responsiveness when resizing/answering; repeat three times and report median/range. If feasible, measure frame intervals for an intentionally animated bounded fixture (do not report FPS for static starters); note GPU/context loss, memory pressure, stalls or fallback. Record library size and texture sizes. Never run uncontrolled stress or fill storage.
5. Download runnable HTML from each project. Open the actual local file offline in the browser; confirm study controls work, texture is visible for the textured fixture, and Play Again resets resources/controls. Import a copy and test Practice; verify same source project remains intact. In a disposable copy, choose Delete Code, cancel once, then confirm Delete Code & Keep App. Check same card remains, Edit in IDE no longer offered, and retained game plays. Delete App/full deletion only on the disposable copy after backup.
6. Save synthetic study progress and project assets, close every test browser window, disconnect network, restart the same profile and open the app from its installed PWA or normal URL. Confirm cached membership admits the intended test account, study data/progress survives, installed games and retained runnable games play, asset paths remain valid, and no CDN requests are needed. Reconnect to check normal membership refresh. Use only normal sign-out/account-switch paths; never edit encrypted access records to grant access.
7. Verify a signed-out fresh offline profile does not gain access. If an authorized expired/inactive test account exists, verify denial/backup access according to the current policy, without changing live entitlements or clocks. Record not tested if no suitable test account exists.
8. Export the synthetic library backup. Restore only into another disposable compatible library; check editable source and PNGs, reinstallation requirements, compiled HTML and grade history. Never restore over a real user's library.
9. Record failures with steps, expected/observed results, browser console messages stripped of tokens/private data, and screenshots of synthetic content only. Preserve failed evidence; do not claim P05 complete without an explicit decision on remaining failures or untested coverage.

## Evidence matrix (fill with actual observations)

| Device / OS / browser | WebGL2 | Native WebGL | Three.js | Babylon.js | Full offline restart | Actual standalone file | Notes |
|---|---|---|---|---|---|---|---|
| Representative desktop | Not tested | Not tested | Not tested | Not tested | Not tested | Not tested | |
| Representative mobile | Not tested | Not tested | Not tested | Not tested | Not tested | Not tested | |

| Engine / device | Cold stage ms (3 runs) | Warm stage ms (3 runs) | Animated frame interval if applicable | Resize/answer observations | Pass/fail |
|---|---|---|---|---|---|
| Native WebGL | | | | | Not tested |
| Three.js | | | | | Not tested |
| Babylon.js | | | | | Not tested |

Live-account membership verification, denial and account isolation: not yet tested outside synthetic CI. Keep this status separate from automated acceptance.

## Architecture and acceptance boundary

Normal account sign-in and membership -> encrypted verified access -> account SQLite/IndexedDB workspace -> saved source/PNG -> shared engine/compiler -> sandboxed Live Test/Practice or embedded runnable HTML. Production service worker caches only the public shell, engine bundles and WASM, not authenticated responses or user data. After restart, the normal offline access gate reads the encrypted record and the account workspace reopens durable local data. Device acceptance checks this complete flow; do not use a developer bypass.

No new P06 game category is enabled by this checklist. The owner can explicitly decide to defer live-account/device acceptance while beginning P06 foundation work, but pending checks must remain listed.


### P05 extended offline recovery verified — 2026-12-03 UTC

Run [47153359849](https://github.com/georgekarlr/studyverse-offline/actions/runs/47153359849) on 41edacf passed both independent jobs. Job 144420598023 passed frozen install, typecheck, 150/150 tests, production build and 20/20 browser probes including real quota rollback. Job 144420598214 created, saved and installed both external-engine projects with distinct PNGs in the actual production fixture, stopped the server, restarted Chrome with the same profile, recovered the synthetic account and SQLite study set, verified exact cached engine/WASM bytes, then reopened each installed Three.js/Babylon.js source with exact PNG bytes, actual WebGL2 canvas and study controls offline. This establishes automated P05 browser acceptance, not physical-device or live-account acceptance. Extend the same offline job with real Chrome filesystem downloads from the saved module cards, open each actual file:// runnable without network, assert exact embedded PNG and WebGL2 canvas/controls, submit and Play Again remount/submit again. Standalone smoke evidence does not establish physical GPU cleanup or texture pixel readback; the earlier isolated engine probes cover pixel readback/disposal. New file-launch results pending. No application changes or manual changes. Remaining non-automatable gates: real authorized account and representative physical-device/performance evidence. Do not silently waive or mark P05 formally accepted; the owner must explicitly accept/defer outstanding gates before activating P06.


Run [47154546377](https://github.com/georgekarlr/studyverse-offline/actions/runs/47154546377) at d3d7dcb: both jobs successful. Job 144424852476 passed 150/150 tests, 20/20 browser probes including real quota rollback; job 144424851724 passed built-PWA offline restart, saved Three.js/Babylon.js PNG source recovery, actual offline filesystem Download App, open file, exact embedded PNG, WebGL2 stage, submit and Play Again remount/resubmit for both engines. Physical-device/live-account acceptance explicitly deferred for P06 foundation based on owner's proceed after deferral proposal; not waived or represented as passed. Keep checklist open before final release.
