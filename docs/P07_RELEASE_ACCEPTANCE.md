# P07 — Study Adventure / RPG release acceptance

**Status: accepted and live; exact activated CI and production deployment verified.** Owner explicitly deferred P07 physical-device and live-account acceptance on 2026-12-04 and authorized activation. Independent remains gated.

## 1. Verification evidence

**Activated revision [f191ec3](https://github.com/georgekarlr/studyverse-offline/commit/f191ec3285845a63fbce853ea60bbed8f5532835): [run 47352559712](https://github.com/georgekarlr/studyverse-offline/actions/runs/47352559712) completed successfully, all five jobs.** Disposable-browser 145108725104: 221 tests passed, zero failures; typecheck, production PWA build, runtime/backup browser checks passed. Dependency audit 145108725798: total 0 findings in separately resolved full/production graphs. Adventure candidate 145108725833 logs confirm eight real public Session flows, eight real public Adventure flows, emulated mobile, exact three-restart history/world/receipt recovery, all eight real downloaded Adventure file:// workflows, signed-out cache denial. Session-only and closed-gate jobs passed. Cloudflare production deployment f191ec3 succeeded 2026-12-04 14:19:26 UTC; subsequent planning-only 3526b8d canonical deployment succeeded 14:23:03 UTC, correct repo ID 1482519509/main, fixture flag absent. No physical-device/live-account claims. P07A now active; its acceptance is separate.

Gated application revision [8545b1b](https://github.com/georgekarlr/studyverse-offline/commit/8545b1be9770300bd35a5007662073d00b54f5cd) successfully deployed to canonical Cloudflare Pages 2026-12-04 14:00:52 UTC; correct repository ID 1482519509/main, fixture environment flag absent. This is not activation.

- [47346372300](https://github.com/georgekarlr/studyverse-offline/actions/runs/47346372300): four-framework runtime source/compiled, seven item types, both check modes, recovery, v3 roundtrip and three full offline restarts passed.
- [47347962791](https://github.com/georgekarlr/studyverse-offline/actions/runs/47347962791): actual public navigation, IDE, eight Continue launches and 390x844/844x390 mobile layouts passed inside candidate; full candidate failed native standalone confirmation automation.
- [47349261632](https://github.com/georgekarlr/studyverse-offline/actions/runs/47349261632): dependency-audit: success; disposable-browser: success; adventure-release-candidate: success; session-release-candidate: success; offline-restart: success. All five jobs completed successfully on gated revision 8545b1be9770300bd35a5007662073d00b54f5cd. Full and production-only independent dependency audit graphs zero known findings. Separate resolution, not proof of exact installed graph.
- [Adventure candidate job 145097085261](https://github.com/georgekarlr/studyverse-offline/actions/runs/47349261632/job/145097085261): inspected successful logs for actual AppShell/library/IDE, all eight source/compiled Continue flows and both grading modes, two mobile emulated viewports, exact combined study history and eight worlds/receipts after three offline Chrome restarts, all eight real Download App file:// workflows with sample reward, Continue and Reset, and never-authenticated cached profile denial. This resolves the prior native confirmation automation failure. Standalone sample progress is disposable within the page; not account persistence. Synthetic login and mobile emulation are not real-account or physical-device tests.

## 2. Measured performance baseline

[Disposable-browser job 145097085072](https://github.com/georgekarlr/studyverse-offline/actions/runs/47349261632/job/145097085072) passed 221/221 tests and mandatory P07 runtime/backup acceptance. [Raw structured performance observations](P07_PERFORMANCE_BASELINE.json) preserved exactly from the report.

| Framework | Source startup median / max (ms) | Compiled startup median / max (ms) | Runnable bytes |
|---|---:|---:|---:|
| vanilla | 53.3 / 60.3 | 79.9 / 82.1 | 79776 |
| react | 62.2 / 71.7 | 140.2 / 167.1 | 308161 |
| canvas2d | 34.4 / 44 | 91.4 / 98.9 | 84940 |
| web_components | 40.2 / 42.6 | 48.2 / 56.1 | 81574 |

Three startup and disposal observations per format, seven host answer observations per format; other operation groups n=1. Overall maximum observed startup 167.1 ms; disposal 22.9 ms; official receipt transaction 55 ms; durable acknowledgement transaction 43.7 ms; recovery mount-to-durable-ack 255.3 ms; IndexedDB reopen 21.2 ms. V3 backup 695904 bytes, export 96.6 ms, validation 25.7 ms, restore 109.1 ms. Largest runnable 308161 bytes, below 10 MiB limit; backup below 20 MiB. Observed startup/cleanup inside existing functional timeouts. No claim of throughput, long-run memory stability, physical device capacity, GPU FPS or maximum library performance. Same seven canonical items and viewport but growing database, fixed execution order and different source/compiled checking modes confound comparative timings. No earlier comparable baseline or claim of a speedup. Keep functional budgets unchanged. Frame timing/heap and physical tests remain unmeasured. This is a bounded software-browser baseline, not a universal performance guarantee.

## 3. Manual/live-device acceptance (explicitly deferred, not performed)

Owner decision on 2026-12-04: “Explicitly defer P07 physical-device and live-account acceptance. Continue with P07 activation, manual updates, automated verification and deployment verification.” The following checks remain open, not passed.

Use authorized disposable test profile and synthetic data only. No deletion of real study libraries, private content or credentials in evidence.

- [ ] Real account, active membership, normal online sign-in/offline-ready state, offline denial of fresh signed-out profile, reconnect.
- [ ] Representative actual desktop/phone/tablet, portrait/landscape, touch/keyboard, focus, readable controls, light/dark/reduced motion.
- [ ] Source/compiled library and IDE, create/save/install/Play/Continue, exploration, selected study sets, cancel/confirm, both grading modes, rewards, recovery.
- [ ] Download/import/explicit install, Delete Code & Keep App, reset/uninstall/delete in disposable projects, exact world/history semantics.
- [ ] Full offline device restart, v3 reviewed backup and disposable restore.
- [ ] Record device/browser and observed outcomes, or explicit P07-specific deferral. Generic proceed and previous P06 deferral do not constitute P07 deferral.

## 4. Activation sequence (completed)

1. Completed on gated code 8545b1b: all five CI jobs passed, including eight actual standalone file workflows. Later 484537e records documentation only. Revalidate if runtime/test code changes before activation.
2. Completed: bounded performance evidence reviewed; explicit P07-specific deferral and activation authorization recorded above.
3. Implemented: enable only study_adventure; update registry/navigation/authoring tests and policies; preserve Independent gating, Standard/Session behavior and legacy backup protections.
4. Implemented: adapt isolated candidate script to committed enabled Adventure and temporarily close Adventure for closed/Session-only builds; restore source in finally. Keep loopback environment guard and fixture exclusion. Do not publish test build.
5. Implemented: update both manuals for actual Adventure navigation, source/compiled actions, exploration, activity grading/rewards, Continue/reset/version mismatch, standalone disposable samples and v3 restore.
6. Completed: exact activated revision f191ec3 typecheck/test/build and all five CI jobs plus canonical Cloudflare deployment verified above. P07 closed with recorded manual deferral.
7. If release fails, restore readiness gate and docs, preserve all migrations and saves/receipts, no destructive downgrade. P08 remains gated.

Architecture: AppShell -> category registry -> shared library/IDE -> launch modal -> trusted Play view -> persistent opaque iframe. Host grading -> atomic official history and receipt -> versioned world checkpoint -> durable acknowledgement. SQLite/IndexedDB account scoped, PWA offline cached assets, standalone in-memory sample only.
