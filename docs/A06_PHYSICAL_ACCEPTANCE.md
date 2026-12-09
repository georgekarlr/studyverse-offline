# A06 physical-device and live-account acceptance

Status: DEFERRED by owner for A06 on 2026-12-09; physical-device/live-account observations NOT TESTED. No production release implied.

## Goals and decisions

Verify the restricted local PNG/GLB Session workflow on actual hardware and through normal authorized account access. Reuse HoloSpace and existing controls; no new design or permissions. Test an authorized candidate environment with recorded exact build SHA; if unavailable, mark blocked rather than test an older deployment and attribute it to this candidate. Never share credentials, tokens, real library content, or private identifiers. Use a separate disposable profile, synthetic questions and harmless bounded assets. Do not deliberately exhaust real device storage, change entitlements, bypass access or restore over a real library.

Before: headless Chromium with synthetic account and software WebGL. After: actual observed device/browser capability, offline access, graphics, lifecycle, accessibility, and persistence; report failures and unsupported combinations separately. General logic: verify access and offline cache, author and install, render and grade, export/import, restart, compare evidence. Specific logic: require Completion default, Check after answering, scoped assets, no duplicate results and preserved source/asset identity.

## Architecture
Normal sign-in / verified membership → normal offline access gate → account SQLite / IndexedDB → public Session library and shared IDE → scoped local assets → opaque Live Test / Practice → trusted completion → durable history and reviewed backup. Download App creates a standalone sample, not an account-history writer.

## Execution

Record exact SHA, environment URL type (not sensitive link), device class/model, OS/browser versions, browser or installed PWA, WebGL2 availability, orientation and date. Cover desktop/laptop and Android Chrome, iOS Safari/PWA where available, and tablet if available. Record unavailable devices as not tested. Follow existing [P05 device checks](P05_DEVICE_ACCEPTANCE.md) and [P07A physical checks](P07A_PHYSICAL_ACCEPTANCE_RUNBOOK.md) for relevant platform details. The P07A deferral is not an A06 deferral.

| ID | Procedure | Required observation |
|---|---|---|
| A06-D01 | Normal sign-in with authorized active test account; wait for offline-ready; check Standard Practice | Intended account and working baseline, no synthetic bypass |
| A06-D02 | Create synthetic Vanilla Session with flashcard and supported bounded PNG and self-contained GLB; use local asset API from current manual; save and install | Both assets listed, validated, persisted, source/compiled actions correct; no remote dependency |
| A06-D03 | Run actual asset-aware Live Test using an authored renderer; render static model and separate PNG, then one-joint LINEAR animation if available | Visible texture and movement, no runtime errors, stable preview during rotation/dock/minimize, no unexpected GPU loss |
| A06-D04 | Configure Study Session with exact synthetic queue and installed source; verify Completion default and locked checking; answer and finish; test Mastery with appropriate authored controls | Trusted completion, exactly one result per completed session, no duplicate history, no hidden answer disclosure |
| A06-D05 | Download App, open actual mixed v3 file offline on supported browser, play sample and replay; import copy and explicitly install | Assets/animation remain usable, sample does not write account history, imported copy starts uninstalled |
| A06-D06 | Close all test browser windows, disconnect network, restart same browser/PWA profile; reopen IDE and source/compiled Practice; finish synthetic attempt | Offline gate works, both assets usable, durable history preserved through second restart; reconnect normally |
| A06-D07 | Export synthetic library backup; restore only in disposable compatible workspace; inspect assets, history and reinstall requirements | No lost assets or accidental installed flags; original workspace unchanged |
| A06-D08 | Fresh signed-out profile with cached public shell, offline | Sign-in unavailable offline and no account workspace or private data |
| A06-D09 | Measure three cold and warm usable-stage times, rotate and answer; record observed frame intervals only for animated workload, GPU/context loss and responsiveness | Actual measured observations, no fabricated FPS targets; report limitations |
| A06-D10 | Confirm invalid/incompatible asset error leaves saved project intact; exercise normal remove/cancel on disposable copy after backup | Clear error, no partial overwrite; no destructive real storage stress |
| A06-D11 | Verify keyboard/touch reachable controls, visible focus, fullscreen fallback, light/dark, narrow viewport and rotation | No lost answer, inaccessible action or unexpected stage remount |

The repository test renderer in tests/browser/p06MixedAssetFixture.ts demonstrates a bounded single-joint animation, not an interactive general model viewer. Use a compatible authored guest with study controls for manual Practice; record which model/renderer was used. Do not represent arbitrary rigs, embedded textures, external resources or unsupported extensions as accepted. If no suitable fixture or device is available, record blocked. The automated eight-file standalone matrix is not evidence of a mixed asset file on physical hardware.

## Evidence record (blank; no results claimed)

| Exact SHA | Device / OS / browser | Check ID | Pass / fail / blocked / not tested | Observation / redacted evidence | Follow-up |
|---|---|---|---|---|---|
| — | — | — | Not tested | — | — |

A06 closure requires actual observations or an explicit A06-specific owner decision identifying deferred rows and remaining risk. Separate merge/deployment decision; no automatic publication. No user workflow changed by this record.

## Manual acceptance preflight — 2026-12-09 UTC

Owner selected physical-device and live-account acceptance, not deferral. Read-only Cloudflare Pages inspection: project source is canonical georgekarlr/studyverse-offline, production branch main, canonical successful production deployment d0a5894d-1acb-4ff8-89e0-6ba2a03e726a at baa7f109f0300465246042c575c8d0153ea99064 (older than A06 candidate). Preview deployment records 23ac9a0d-79d8-488f-aa94-91dc9b11cdba (e4a8efcadd9a41c5f21cedf1b3525470caf9d85e) and 6136c1e5-bf69-454c-960b-102c23b25804 (documentation-only head 91d55ffe7e619d829c3db93c4e51e4e2ddc5f70a) have every stage idle, no successful deployment. Project preview_deployment_setting=none. The synthetic CI fixture environment flag is absent from inspected preview configuration. No settings, deployments, entitlement or production changes were made.

Blocker: no verified candidate preview; no physical device or authorized live account session available through this tool. All A06-D01–D11 physical observations remain not tested. Candidate environment preparation is blocked until an authorized isolated preview is built successfully (or equivalent exact-SHA test environment is provided); do not count tests of older production as candidate evidence. Next: owner authorizes branch-scoped preview or provides verified candidate test environment; use normal authorized test account, follow runbook on actual hardware, record results. A manual kit (small synthetic PNG, bounded one-joint GLB, adapted interactive guest, instructions and evidence template) was prepared separately for the owner; guest syntax and generated asset structure checked only, not physical/host verified. No credentials requested, no new application/manual changes, no deferral or closure.

## A06 owner deferral — 2026-12-09

The owner explicitly chose to defer manual acceptance ("ok defer manual acceptance") after the environment preflight. This applies only to the A06 physical-device/live-account checklist D01–D11, including actual mixed standalone HTML execution on supported devices, performance, accessibility and real membership/offline access. All manual observations remain NOT TESTED; no rows marked passed. Preview deployment remains unavailable as recorded above. The automated acceptance result is unchanged: all five jobs succeeded in run 48234957681 on verification revision 125623a002d97dfce5746e726502ddcb14e3ba7d, code-equivalent to e4a8efcadd9a41c5f21cedf1b3525470caf9d85e except branch trigger. Subsequent revisions are documentation only. Owner deferral satisfies the manual decision gate, not physical evidence, production deployment, or authorization to waive future phases' checks. Proceed to final merge review; preserve the runbook for later execution and disclose remaining risk. No preview configuration, dependency, user manual, application code, account entitlement or production change made by this checkpoint.
