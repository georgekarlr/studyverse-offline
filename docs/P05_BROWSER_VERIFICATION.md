# Phase 5 — developer browser verification

This is a development-only probe, not a released game feature. It imports the actual existing runtime preparation, runtime message gate and experimental IndexedDB asset revision backend. It does not use authentication, modify a real library, change the live database or enable WebGL in the game editor. It does not load Three.js or Babylon.js.

## Run in a normal development checkout

Install dependencies with `npm install --include=dev --no-package-lock` and run `npm run verify:p05:browser`. In a browser that can access the local development server, open the URL printed by Vite with `/tests/browser/p05.html` appended, and click **Run verification**. Use the same path on your existing Vite development preview if it already serves the project. Do not bypass network or browser access controls.

The page reports actual pass/fail results, not prefilled success. Copy the report into implementation progress along with browser/device, date and commit. Run on representative desktop and mobile browsers. The development page is not an app entrypoint and is not included in the normal production build.

## Automated browser execution

The **P05 browser verification** GitHub Actions workflow runs the same development-only page in a disposable Chrome session on Ubuntu, with an eight-minute job limit, read-only repository permission, path-limited main pushes and manual dispatch. It uses the runner's Chrome/ChromeDriver, software WebGL, Node.js and npm, not a user profile or real account. This may use GitHub Actions minutes; it does not modify Cloudflare deployment settings. The Node runner is `node scripts/verify-p05-browser.mjs` on an environment with Node.js/npm and compatible Chrome/ChromeDriver. A nonzero result is a failed check. Inspect the workflow job report; do not infer success merely from creating the workflow. No physical GPU performance claim follows from software rendering.

## What the probe verifies

- A real tiny PNG is encoded and decoded. The asset backend writes and reads exact bytes through IndexedDB, reopens a connection, verifies owner/module separation, explicitly aborts a deletion and checks the previous revision, races two writes against the same expected revision, and removes the disposable revision. It cleans up only its own unique experiment database.
- A disposable WebGL source project compiles through the existing P04 runtime. Inside an opaque-origin iframe, it draws a triangle with native GPU APIs and checks a pixel readback, detects resizing, checks denial of parent DOM/local storage access and a synthetic local data URL under connect-src, submits one sample response through the existing message gate at startup, and explicitly deletes its GPU objects. No real study attempt is recorded. Final GPU memory reclamation is browser-owned, not measured here.
- A separate experimental workspace database uses actual SQL.js snapshots and asset bytes in two IndexedDB stores, commits them in one transaction, checks reopen, aborts both deletions, and races account-level revision updates. Only synthetic reference-table metadata is used; no live SQLite integration.
- The actual application SQLite persistence classes run against a disposable v1 IndexedDB database: preserve legacy/account snapshots, reject a stale tab write, verify independent account preferences and reopen after a real aborted write. No actual user database or account is opened.
- Browser storage estimate and OPFS API availability are informational only.

## Verified CI checkpoint

[Run 47097574958](https://github.com/georgekarlr/studyverse-offline/actions/runs/47097574958), commit 03715c6, succeeded on December 3, 2026. Actual logs show Chrome 158.0.8127.88 and all three development browser checks passed, including real IndexedDB and two-store rollback, WebGL pixel readback, resize and the limited sandbox checks. Software rendering only; no physical GPU benchmark or production acceptance claim.

## Live persistence checkpoint

[Run 47101433352](https://github.com/georgekarlr/studyverse-offline/actions/runs/47101433352) on d9d4e6 succeeded on December 3, 2026. Actual Chrome 158.0.8127.36 logs confirm all four checks, including the actual application SQLite persistence classes using a disposable v1 IndexedDB database. Legacy and other account records preserved, stale tab write rejected, and reopened after real aborted write. This does not establish migration of actual production binary assets or authenticated/offline acceptance.

## Coordinated asset storage verification

The fifth browser check uses the application persistence classes and additive SQLite asset reference migration in a disposable account database. It tests exact binary roundtrip, account separation, aborted deletion of both records, coordinated removal, and refusal to export an incomplete legacy backup. It does not enable binary imports or prove complete asset-bearing backup/restore.

## Asset-library backup verification

The sixth browser check exports a complete version 2 library wrapper with two asset-bearing projects, restores it to a separate disposable account containing an old asset-bearing project, checks exact reopened bytes, and rejects a corrupted digest without changing the restored revision. Version 1 readers reject the wrapper; the existing visible backup controls still use v1. Explicit limits in the probe are test budgets, not production quotas.

## Backup checkpoint

GitHub Actions run 47105268891, job 144249298425, succeeded; actual logs confirm all six disposable browser checks including exact multi-project asset restoration, removal of old references, and corrupted digest rejection.

## Coordinated source and asset saves

The seventh browser check seeds a genuine version 1 database, upgrades through the application backend, verifies legacy bytes are unchanged and a v1 client receives VersionError, then creates and replaces source plus binary data atomically, rejects a stale token, and reopens exact bytes. The version barrier protects known older clients that explicitly open v1; it is not a security boundary against arbitrary same-origin code. No public asset editor or engine selector is enabled.

## Coordinated source/version barrier checkpoint

[Run 47106406013](https://github.com/georgekarlr/studyverse-offline/actions/runs/47106406013) on 69f85b9 succeeded on December 3, 2026. Actual browser logs confirm all seven disposable checks, including additive v1-to-v2 IndexedDB upgrade preserving legacy bytes, rejecting explicit v1 reopen, and coordinated source/asset persistence. Known old clients are blocked by the version barrier, not by a general same-origin security boundary. Software WebGL and disposable data only.

## Native texture preview verification

The eighth check uses the actual shared React game renderer and P04 host hook with a verified native WebGL texture bundle, not a separate application runtime. A decoded synthetic static PNG is passed as an iframe-local data URL with unchanged CSP. The fixture draws the texture, verifies pixel values, rejects an unknown texture path, deletes its GPU objects and submits a disposable response. The path is internal and preview-only; no public engine or asset controls enabled. Limits are probe values, not production storage quotas.

## Native texture preview checkpoint

[Run 47107646611](https://github.com/georgekarlr/studyverse-offline/actions/runs/47107646611) on 9713321 succeeded on December 3, 2026. Actual Chrome 158.0.8127.36 logs confirm all eight probes, including the shared game renderer decoding and drawing a local PNG texture, rejecting a missing lookup, deleting GPU objects and sending a disposable answer through the host gate. Existing CSP and sandbox unchanged. Software graphics only, no physical GPU benchmark or production practice/asset editor acceptance.

## Temporary texture editor verification

The ninth check opens the actual Game Module IDE with a disposable repository, selects a PNG using its explicit logical project path, mounts the shared preview, checks that the original upload name is not displayed, confirms save rejection and unsaved-change dialog, replaces and removes the draft texture. Caps are provisional preview limits, not production storage quotas. The test does not enable persistent assets or installed games.

## Temporary texture editor checkpoint

[Run 47109191102](https://github.com/georgekarlr/studyverse-offline/actions/runs/47109191102) on d9412f9 succeeded on December 3, 2026. All nine probes passed, including actual IDE temporary texture import, replace, preview mount, save guard, dirty transition and removal. The first run failed to mount the editor; the closed GitHub import modal was unnecessarily mounted and required the authentication context. It now mounts only when opened; real GitHub authentication requirements are unchanged. Software graphics/disposable data only. This ninth probe does not independently exercise manual-mode preview or stale asynchronous import timing.

## Public backup controls verification

The tenth check uses the actual Settings view and disposable account IndexedDB libraries. It checks v2 file review, cancel without mutation, confirmed exact asset restoration, corrupt digest rejection and confirmed complete v1 replacement. Public export uses shared service; the UI probe uses its output as input. No real account, hardware quota or production offline claim.

## Public backup checkpoint

GitHub Actions run 47110572081, job 144267931296, succeeded; actual logs confirm all ten disposable browser probes including Settings version 2 review/cancel, confirmed restoration, corrupted digest rejection and complete version 1 replacement. Initial build failed typecheck due to the browser test counter assertion; corrected at b858940 and production deployment succeeded. Actual download clicks, authenticated expired-account export and production offline restore remain unverified.

## Persistent PNG editing verification

The IDE browser probe now saves a real PNG to a disposable account IndexedDB workspace, closes/reopens the SQLite backend, edits the saved texture, verifies replacement bytes, checks the unsaved-change dialog, and saves removal. The earlier temporary-only save guard no longer applies. Separate regression tests cover staged backup capacity and deletion rollback. No installed gameplay, real account or device benchmark claim.

## Persistent PNG checkpoint

[Run 47112611495](https://github.com/georgekarlr/studyverse-offline/actions/runs/47112611495) on 3ec9f76 succeeded on December 3, 2026. Actual Chrome 158.0.8127.36 logs confirm all ten development probes, including persistent IDE import/save/reopen/replacement/preview mount/dirty transition/removal in disposable IndexedDB. Database reopen is not full browser restart. Manual mode, stale asynchronous load timing and actual IDE deletion confirmation still require dedicated browser checks. Cloudflare configured production gate succeeded. Software graphics and synthetic data only.

## Saved texture Practice verification

The eleventh probe uses the actual PracticePlayerView and immersive host, with a saved PNG project and invalid PNG project in disposable IndexedDB. It seeds installed flags solely in the test database while application installation remains gated. Checks sandbox isolation, deferred feedback, exact single host-recorded answer and explicit Study Standard fallback on invalid texture. No actual account or public install claim.

## Saved texture Practice checkpoint

[Run 47114177652](https://github.com/georgekarlr/studyverse-offline/actions/runs/47114177652) on 4b1f4b3 succeeded on December 3, 2026. Actual Chrome 158.0.8127.36 logs confirmed eleven probes, including actual PracticePlayerView with saved local PNG WebGL texture, deferred feedback and exactly one host-persisted result, plus explicit Study Standard fallback on invalid PNG. Disposable test-only installed flags; application installation remains gated. No authenticated production run, physical GPU benchmark or full browser restart. Cloudflare production 143/143 tests passed and deployment succeeded.

## Validated saved PNG installation verification

The saved Practice probe now installs a valid saved PNG project through the actual module library and rejects an invalid texture via the real repository API. It verifies v2 export retains assets while resetting only the exported install flag, Practice grading, confirmed restoration with local installation reset, reinstall and uninstall. Only the invalid fixture flag is seeded to test a damaged previously installed game. The additive storage barrier now blocks v1 and v2 clients; production uses v3 with the same store and keys. No actual user account or physical GPU claim.

## Validated PNG installation checkpoint

[Run 47115744412](https://github.com/georgekarlr/studyverse-offline/actions/runs/47115744412) on 10c9dce passed all eleven probes on December 3, 2026. Actual logs confirm real module library install, invalid texture rejection, Practice host grading, v2 backup flag reset without changing live installation, restore/reinstall/uninstall and rejection of older v1/v2 opens. Invalid fixture alone uses a test-seeded flag for fallback. Additive barrier probe starts with v1 records; dedicated v2 binary migration fixture remains open. Cloudflare configured gate and deployment succeeded; individual test count unavailable. No physical device or authenticated offline claim.

## PNG runnable distribution verification

The new path embeds validated PNG entries in existing runnable HTML v1 with restrictive CSP and fixed local resolver. Marked import and backup restore validate the exact canonical block, byte/digest limits and actual decoding. No claim of trustworthiness for arbitrary guest code. Existing compiled HTML storage includes the embedded bytes.

The twelfth probe uses actual module-card Download App (intercepts the generated browser Blob link instead of writing a physical file), actual file-selection import, digest-corrupted rejection, compiled copy separation, v2/v1 backup roundtrip and actual Practice host submission. No standalone top-level filesystem launch or real account tested.

## PNG runnable distribution checkpoint

[Run 47116962330](https://github.com/georgekarlr/studyverse-offline/actions/runs/47116962330) on 7b0c3f3 passed all twelve probes on December 3, 2026. Actual library Download App Blob capture, import rejection on corrupt digest, separate compiled game install, exact v2/v1 backup roundtrip and host grading in actual Practice verified. Cloudflare deployment f9a14e0e-773d-4e56-bee7-f9b72c02515f succeeded at 2026-12-03T13:34:20.33523Z; canonical production commit 7b0c3f3 and configured frozen install/typecheck/test/build gate verified. Detailed production logs confirm 144 tests, 144 passed, zero failed. Standalone top-level file launch, physical download filesystem, draft export click, real accounts and hardware GPU remain unverified.

## Native runtime hardening verification

The IDE probe now checks Manual mode keeps the committed texture snapshot across draft edits and Save, explicit Run Stage, discarded delayed read and actual deletion confirmation/cancel. A separate v2 fixture uses exact SQL.js and PNG records and tests the production v3 open path without real user data. Database connection reopen is not full browser restart.

## Native runtime hardening checkpoint

Cloudflare deployment 581e5cc6-a785-4737-b1e4-291e18c0a491 succeeded at 2026-12-03 13:56:06 UTC. Prior runs 47120288828 and 47120636644 confirmed v2 migration, but could not locate Manual controls rendered in the body portal. The latest test explicitly queries the portal. Run 47120920382 passed all thirteen browser probes, including Manual texture stage, stale delayed import and deletion cancel/confirm, and dedicated v2 binary migration. No actual account, full restart, quota or physical GPU claim.

## What remains unverified

A passing probe is not an actual production game, production CSP audit, performance benchmark, full graphics context loss/recovery test, actual storage-quota failure test, browser restart persistence test, atomic SQLite/asset transaction, full media validation, native asset import/export, or authenticated/offline production test. Do not select a production storage budget or enable an engine from this probe alone. Do not fill real browser storage to force a quota failure. Use a disposable controlled profile for further tests.

Run the existing production test gate independently; its fixture compilation test does not execute WebGL or IndexedDB in a browser.

## Three.js isolated candidate verification

Before manually running the full development probe, run `node scripts/prepare-p05-three-probe.mjs` after the normal frozen Bun install. The automated runner performs this step itself. It uses a separate integrity-locked npm package (Three.js 0.183.2, MIT), the existing esbuild, and an ignored development-only text output under `tests/browser/three-probe/`. It requires registry access at preparation time only. The probe embeds the bounded local bundle after the real runtime CSP in a disposable opaque-origin Standard preview, then checks a textured WebGL 2 draw, resize, missing asset rejection, host DOM/storage and connect denial, host-gated sample submission and explicit geometry/texture disposal. This does not enable Three.js in the application, prove general engine imports, verify the shared React renderer, production caching, installed gameplay or physical GPU performance. Existing production Bun lock and user manuals are unchanged. 
[GitHub Actions run 47126657914](https://github.com/georgekarlr/studyverse-offline/actions/runs/47126657914), job 144324818322, succeeded on 2026-12-03 (Chrome 158.0.8127.88, software WebGL). Actual logs confirm the integrity-locked npm install and 505,073-byte inline Three.js 0.183.2 bundle, all fourteen browser probes (sixteen PASS report lines, including subchecks), actual textured WebGL 2 pixel readback, resize, missing texture rejection, opaque-origin and connect-src denial, sample host-gated submission, and explicit geometry/texture disposal. No physical GPU, installed Three.js game, full production PWA or authenticated/offline acceptance claim. Production frozen Bun install succeeded in CI; production typecheck/test/build/deployment status was not independently verified in this increment.

## Delete Code / Keep App

The runnable distribution browser probe additionally opens the actual module card, cancels and confirms Delete Code & Keep App for an installed saved PNG source. It checks the same ID/installation state, cleared SQLite editable fields, removed separate asset reference, embedded digest, database reopen, v1 backup and actual Practice submission. This is a disposable test; no real user library is modified. Node regression covers text conversion, stale token and invalid source rejection. 
[GitHub Actions run 47127886742](https://github.com/georgekarlr/studyverse-offline/actions/runs/47127886742), job 144329205767, succeeded. Actual logs confirm all fourteen browser probes including the real Delete Code cancel/confirm, same-ID installed PNG conversion, exact reopen, v1 backup and retained Practice submission. The existing isolated Three.js fixture also passed. Fresh production typecheck/test/build/deployment has not been independently confirmed.

## Three.js production compiler foundation

The verified Bun-generated lock is now adopted. The automated browser probe loads the local Vite-served engine asset through the actual bounded loader, compiles static `three` import through the shared module compiler, and runs both source and asset-inclusive compiled HTML through the actual host message gate. The browser workflow runs typecheck, complete tests and PWA build first. Manual verification now uses the normal frozen root Bun install and dev page; the isolated npm preparation script is historical and no longer required. Engine remains hidden from public UI; actual installation, offline restart, device performance and Delete Code integration for Three.js remain pending.


Previous compiler foundation passed run 47129260575 (146/146 tests, 14 browser probes, typecheck and production PWA build; 72 precache entries, 4744.40 KiB, engine 505.07 kB) and Cloudflare canonical production deployment caf4bc9a-e503-48ce-b1cb-f25dff3e68b5 at 2026-12-03 14:40:23 UTC, commit de134f8. Earlier TS2339 confirmation selector failure corrected at de134f8.

## Three.js authoring lifecycle

Actual disposable source install, Practice, Live Test, saved download, compiled import, v1/v2 backup and Delete Code / Keep App use the shared local engine. GitHub Actions [47131017384](https://github.com/georgekarlr/studyverse-offline/actions/runs/47131017384), job 144340403694, passed frozen install, typecheck, 147/147 tests, PWA build and all fifteen browser probes, including actual Three.js saved source installation, Practice, IDE Live Test, Download App, import, backup and retained compiled gameplay after Delete Code. Cloudflare canonical deployment 4f9917a2-47ff-4300-8e34-286264a8d75c at dfe9f72 succeeded 2026-12-03 14:49:15 UTC with configured production gate. GitHub Actions [47131602411](https://github.com/georgekarlr/studyverse-offline/actions/runs/47131602411), job 144342494508, succeeded: frozen install, typecheck, 148/148 tests, PWA build and sixteen browser probes; actual starter UI source-only save/installation and prior full Three.js lifecycle passed. Standalone cleanup compiler regression passed; physical standalone browser restart remains unverified. No device/offline acceptance yet. Follow-up tests cover actual Three.js Starter button, source-only save/install, and capture of standalone cleanup; physical standalone restart remains unverified.

## Babylon.js isolated candidate (pending)

The read-only workflow temporarily generates and frozen-installs the exact `@babylonjs/core` 9.32.0 candidate lock, prints the actual diff, builds an ignored engine text with license/notice, and restores the tracked root manifests. Run `node scripts/verify-p05-browser.mjs --babylon-candidate` only after preparing the candidate with that verified dependency in a disposable checkout. The ordinary command still runs the existing sixteen probes. The optional seventeenth probe uses actual PNG validation and sandboxed Standard preview compiler, injects the candidate after the existing CSP, and checks green pixel readback, resize, missing texture rejection, opaque origin/storage and connect denial, sample host submission and scene/mesh/engine disposal. The candidate is not production-enabled; no standalone export or full saved lifecycle claim. Same 1.5 MiB engine and 2 MiB document bounds. Actual candidate gate pending.

Run 47132512030: root frozen install, typecheck, 148/148 tests and PWA build succeeded; candidate Bun 1.4.4 lock generation and frozen install succeeded. The actual candidate is 1,463,287 bytes (438 inputs), within 1.5 MiB. Browser failed before session creation returned (20-second HTTP timeout in WebDriver POST /session), so no candidate rendering result. Increase only the session creation request timeout to 60 seconds, keep regular command timeout and existing security settings, and rerun.

Run 47133015064 attempt 1 was cancelled during dependency installation; rerun of job 144347551312 succeeded in starting Chrome 158 (job 144355617572). Frozen installs, 148/148 tests, typecheck, PWA build and all sixteen existing browser probes passed. Candidate size stayed 1,463,287 bytes. The new Babylon fixture failed its unchanged green-pixel assertion: actual RGBA 255,255,255,255. StandardMaterial's default fragment shader adds emissive texture contribution to the emissive color; the fixture supplied white, saturating the output. Change only the candidate base emissive color to black (upstream default.fragment.fx); retain the original PNG, green-pixel threshold, CSP, opaque origin and budgets. Candidate re-verification pending; do not adopt production dependency until passed.


### P05 Babylon.js production compiler foundation — 2026-12-03

Run [47135587290](https://github.com/georgekarlr/studyverse-offline/actions/runs/47135587290), job 144356668045, passed frozen installs, 148/148 tests, typecheck, PWA build and all seventeen browser probes including corrected Babylon.js green-pixel readback, resize, isolation, network denial, host submission and disposal. Candidate 1,463,287 bytes, 438 inputs, Chrome 158 software WebGL.

Adopt the actual frozen-verified Bun lock diff for exact @babylonjs/core 9.32.0. Produce a separate versioned local Vite asset and verify PWA precache inclusion; retain legal notice. Factor the host-only bounded loader and module factory into a reusable capability with separate verified identities for Three.js and Babylon.js. Exact static imports select a capability, never a generic package resolver. One external engine per Vanilla JavaScript project; same 1.5 MiB engine and 2 MiB document bounds. Shared source and runnable builders accept explicit Babylon bundle, preserve CSP and returned cleanup. Replace isolated injection with actual source/compiled textured runtime test; gate every CI run on it. No public Babylon starter, saved installation, Practice wiring or Delete Code lifecycle yet; no user manual change. New CI/build/deployment pending. Next wire shared project preparation and lifecycle after verified foundation.


### P05 Babylon.js authoring and saved-game lifecycle — 2026-12-03

Run [47139896396](https://github.com/georgekarlr/studyverse-offline/actions/runs/47139896396), job 144372179196, passed frozen installation, typecheck, 149/149 tests, PWA build and all seventeen browser probes; actual Babylon.js source and compiled runnable textured pixel draw, resize, missing asset rejection, sandbox isolation, network denial, host submission and disposal passed. Engine 1,463,288 bytes; precache 73 entries (6181.83 KiB).

Shared local-engine project preparation selects one of two verified capabilities from exact static imports, rejects mixed engines before save/compile, and keeps the 2 MiB document limit. Add Babylon.js starter using the existing Vanilla JavaScript controls and HoloSpace design. No separate project schema, backup version, engine selector or remote dependencies. Library labels the selected engine, save requires validated reinstall, the shared game runner loads it only on demand, and the same runnable builder embeds engine and assets for Download App and Delete Code & Keep App. Existing Three.js compatibility exports remain. Both manuals updated for this user-facing workflow. Parameterized actual library/Practice/IDE/Download/import/backup/Delete Code browser probe and actual starter button/save/install probe for both external engines. New production and CI gates pending. Physical GPU, built-PWA restart, controlled quota and authenticated offline acceptance remain open; no P05 completion claim.


### P05 consolidated browser acceptance — 2026-12-03

Run [47140628886](https://github.com/georgekarlr/studyverse-offline/actions/runs/47140628886), job 144374806080: frozen install, typecheck, 150/150 tests, PWA build (73 entries / 6185.62 KiB), nineteen browser probes including actual Babylon.js starter, installed source Practice, IDE Live Test, Download/Import, backup and same-ID Delete Code retained gameplay all passed.

Add a real Chrome CDP quota override probe against the actual coordinated SQL.js/IndexedDB save; assert QuotaExceededError, unchanged durable bytes and asset revision, reopen and retry after resetting quota. Add a CI-only second production build with loopback synthetic auth endpoints; no production auth bypass, deployed account, or configuration changes. Use actual login and membership API responses, full PWA cache verification, persistent local study set, full browser session shutdown/restart with same disposable profile and HTTP server stopped, offline auth gate, and SHA-256 equality of both cached engine bundles and SQLite WASM. Scope is synthetic local membership and software Chrome, not real service or physical GPU; real authenticated production acceptance and physical-device measurements still pending. Both manuals unchanged (no product behavior change). New CI results pending.


Run 47144426637 (job 144388420720) passed frozen install, typecheck, 150/150 tests, production PWA build and all nineteen previous browser probes. The real quota probe failed because its replacement write succeeded (no QuotaExceededError). Chromium caches available IndexedDB bucket space for up to 30 seconds (https://chromium.googlesource.com/chromium/src/+/a668925e87ffe57a69e638abf5a7683f66a220a3/content/browser/indexed_db/instance/bucket_context.h); the immediate write can reuse an earlier free-space estimate. Keep strict quota/error/rollback checks, confirm CDP override state, wait 32 seconds with no writes before attempting replacement, and enlarge only the CI report timeout. Run the production offline restart on its own fresh runner so a quota failure cannot skip it. Correct the restart dashboard assertion to the nonempty-library heading. No product code, auth policy, storage budget or manual change. New verification pending.


### P05 consolidated verification passed — 2026-12-03 UTC

Run [47147531055](https://github.com/georgekarlr/studyverse-offline/actions/runs/47147531055) passed both independent jobs: disposable-browser 144399584706 (150/150 tests, 20/20 browser probes, production build/precache 73 entries 6185.62 KiB, confirmed CDP quota override and reset, genuine QuotaExceededError, exact rollback/reopen/retry) and offline-restart 144399583715 (loopback synthetic sign-in/membership, full Chrome process restart on same disposable profile with HTTP server stopped, exact engine/WASM bytes, persisted SQLite study set). No physical GPU or live-account claim. Extend the actual built-PWA test to create, save and install both external-engine starter projects with generated local PNGs before shutdown, then reopen the installed projects and assert exact texture data URLs, live WebGL2 canvas and study controls through WebDriver frame inspection offline. This is a source-stage recovery smoke test, not an additional textured pixel readback or hardware benchmark. New CI results pending. Add manual representative-device acceptance checklist; P05 remains open until real-account/device acceptance is recorded or explicitly deferred by the owner. No runtime changes or user manual changes.

Manual evidence checklist: [P05 device and live-account acceptance](P05_DEVICE_ACCEPTANCE.md).


Run [47152841682](https://github.com/georgekarlr/studyverse-offline/actions/runs/47152841682): disposable-browser job 144418718469 succeeded (150/150 tests, 20/20 probes, frozen install, typecheck, PWA build, real quota rollback); offline-restart job 144418718849 built successfully but timed out at Create Game in IDE. Inspection confirms the button is an empty-library-only card (`customModulesCount === 0`); the extended fixture creates two projects. Use the existing persistent New Game Module toolbar action instead, log preparation and offline-reopen checkpoints per engine and bounded synthetic UI diagnostics on failure. New run pending. This is a test navigation correction, not a product defect; do not claim extended recovery until the actual job passes.


### P05 extended offline recovery verified — 2026-12-03 UTC

Run [47153359849](https://github.com/georgekarlr/studyverse-offline/actions/runs/47153359849) on 41edacf passed both independent jobs. Job 144420598023 passed frozen install, typecheck, 150/150 tests, production build and 20/20 browser probes including real quota rollback. Job 144420598214 created, saved and installed both external-engine projects with distinct PNGs in the actual production fixture, stopped the server, restarted Chrome with the same profile, recovered the synthetic account and SQLite study set, verified exact cached engine/WASM bytes, then reopened each installed Three.js/Babylon.js source with exact PNG bytes, actual WebGL2 canvas and study controls offline. This establishes automated P05 browser acceptance, not physical-device or live-account acceptance. Extend the same offline job with real Chrome filesystem downloads from the saved module cards, open each actual file:// runnable without network, assert exact embedded PNG and WebGL2 canvas/controls, submit and Play Again remount/submit again. Standalone smoke evidence does not establish physical GPU cleanup or texture pixel readback; the earlier isolated engine probes cover pixel readback/disposal. New file-launch results pending. No application changes or manual changes. Remaining non-automatable gates: real authorized account and representative physical-device/performance evidence. Do not silently waive or mark P05 formally accepted; the owner must explicitly accept/defer outstanding gates before activating P06.


Run [47154546377](https://github.com/georgekarlr/studyverse-offline/actions/runs/47154546377) at d3d7dcb: both jobs successful. Job 144424852476 passed 150/150 tests, 20/20 browser probes including real quota rollback; job 144424851724 passed built-PWA offline restart, saved Three.js/Babylon.js PNG source recovery, actual offline filesystem Download App, open file, exact embedded PNG, WebGL2 stage, submit and Play Again remount/resubmit for both engines. Physical-device/live-account acceptance explicitly deferred for P06 foundation based on owner's proceed after deferral proposal; not waived or represented as passed. Keep checklist open before final release.


**Current toolchain policy:** npm without a committed lockfile supersedes the historical Bun installation and temporary engine candidate preparation commands above. Use the current browser verification runner and root npm install. Do not regenerate historical candidate lockfiles. Full npm CI is pending; earlier verified results remain historical evidence.
