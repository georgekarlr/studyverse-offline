# P06 — release acceptance and activation checklist

**Release status: Live.** Activation commit 40ffe23 passed all four CI jobs and was deployed successfully. Manual physical-device/live-account checks are explicitly deferred, not passed. Historical candidate notes below are retained; the latest verification section supersedes earlier pending statuses.

## Evidence: 2026-12-04 UTC

[Run 47295713342](https://github.com/georgekarlr/studyverse-offline/actions/runs/47295713342) at 146e7c4 passed both jobs. Disposable-browser: 188/188 tests, production build and actual sandbox, editor, import/export, standalone file and Practice probes. Offline-restart: all eight installed projects (source and compiled, four frameworks), exact cached host/engine/WASM and project/item digests, real mixed queue, host grading and replacement, eight saved sessions/16 attempts survived second offline restart. Standard Three/Babylon recovery and standalone downloads passed. Synthetic loopback account and headless Chrome only.

## Goal and decisions

Verify the actual public navigation and Practice route before switching the production readiness descriptor. Keep the committed registry false until acceptance is complete or the owner explicitly accepts/defer remaining risks. No runtime feature switch, public test page, access bypass, deployment publication, database migration or new dependencies. Preserve HoloSpace and Standard item-level games. No filenames as application titles.

## Before and after

| Gap | Candidate solution |
| --- | --- |
| Internal acceptance page directly mounts the candidate components | Separate disposable CI build temporarily enables the same registry descriptor; tests use AppShell, real session library, actual Practice setup and player dispatcher |
| Gated registry hides saved projects from public catalog | Verify catalog matches the descriptor and only correct source/compiled actions appear |
| Headless tests do not establish physical-device or live-account readiness | Record actual observations using a disposable profile and authorized account; do not change membership or use real study data |
| Deployment linkage and source revision not confirmed | Verify linked repository, production branch and deployed commit before release |

## Architecture

Normal AppShell -> category registry -> session library/shared IDE -> account repository -> Practice Setup -> PracticePlayerView -> isolated session iframe -> host evaluator -> account SQLite/IndexedDB. The service worker serves cached app/runtime bytes offline. CI patches exactly one readiness literal in its disposable checkout for the candidate build, restores the original source in finally, and never uploads the build. Normal CI separately checks the closed gate.

## Automated release candidate

1. Build the ordinary application and gated isolated recovery fixture; retain all existing checks.
2. In a separate CI job, require the synthetic loopback environment, temporarily enable only study_session, build with the isolated fixture, restore registry source before launch.
3. Seed eight projects via the authenticated fixture, stop HTTP server, restart profile offline, compare digests.
4. Use actual public sidebar category, installed source/compiled cards and shared offline Live Test. Check Standard isolation, source-only actions and future categories remain hidden.
5. Launch all eight from actual Configure Study Session and Practice Setup; verify answers, check modes, replacement, cancel/finish, host grading and persistent history; second offline restart.
6. Confirm source tree registry unchanged. Candidate CI passed in 47297212407 and subsequent runs.

## Manual/live release gates (not tested)

- [x] Cloudflare project linked to canonical repository/main; production deployment fd179e5 verified successful, fixture environment flag absent, normal CI build excludes fixture.
- [ ] Authorized test account, active membership, normal sign-in and offline-ready indicator; fresh signed-out offline profile denied.
- [ ] Representative desktop and mobile devices, actual touch/keyboard navigation, focus and readable scrolling, rotate/preset/dock/minimize without reset; record device/browser versions and observations.
- [ ] On an authorized release-candidate environment, create, save, install and play at least one representative source and compiled game; check all seven active type controls as applicable; both grading modes and answer replacement.
- [ ] Verify real standalone downloads, import uninstalled then explicit installation, backup and disposable restore, same-ID Delete Code & Keep App; never delete a real library.
- [ ] Complete a full offline device/browser restart and confirm intended local account, saved source and compiled game, persisted answers/history; reconnect normally. No credentials, access tokens or private study content in evidence.
- [x] Review npm audit warnings and verify remediation: run 47298697272 reports zero findings in both independent full and production-only resolutions, and normal install logs report zero vulnerabilities.
- [ ] Record remaining gaps or explicit owner deferral. Update both public manuals only when activation changes behavior; run gated/public regression tests against actual activation commit.

No claim of physical-device, real entitlement, deployed-site or public acceptance solely from synthetic CI. P07 remains gated.


## Release-candidate evidence — 2026-12-04 UTC

[Run 47297212407](https://github.com/georgekarlr/studyverse-offline/actions/runs/47297212407) at ef699a3 passed all three independent jobs. The candidate log confirms real AppShell session navigation, eight source/compiled cards and source-only actions, shared offline IDE Live Test, Standard isolation, eight sessions via actual public Practice Setup, exact 16 persisted attempts after second restart, server stopped and exact cached runtime/WASM. Normal gate-off job also passed. Automated public-route acceptance is complete; physical-device/live-account acceptance remains untested.

Cloudflare Pages read-only inspection confirmed `studyverse-offline` project linked to the different GitHub repository `georgekarlr/studyverse-offline1` (ID 1470561567), not canonical `georgekarlr/studyverse-offline` (ID 1482519509). Production branch main, build command `npm install --include=dev --no-package-lock && npm run typecheck && npm run test && npm run build`, output dist, no fixture flag in deployment environment. Latest attempted deploy 480d267 failed clone_repo, canonical still a18fc28. A source-only API update preserving other settings returned successfully but independent read-back remained the old repository and ID. Linkage is NOT repaired; do not delete/recreate Pages, change domains, trigger deployment or claim deployed current code. Reauthorize the canonical repository in the Cloudflare GitHub integration and verify source ID/read-back before deployment. Existing site remains untouched by us except the unsuccessful linkage attempt.

Added separate dependency-audit CI job using disposable npm lock-only resolution, full and production-only JSON advisory summaries, no install scripts, no automatic fixes, root lock removed in finally. Existing npm install/test/build remain lockfile-free. Its graph is a separate resolution, not guaranteed identical to other jobs. Four moderate warnings from earlier install are not yet classified; new report pending. No public activation/manual change.


## Build-tool dependency remediation — 2026-12-04 UTC

Run [47297940944](https://github.com/georgekarlr/studyverse-offline/actions/runs/47297940944) passed all four jobs. Audit independently resolved 4 moderate development-only findings (`glob`, `minimatch`, `workbox-build`, `vite-plugin-pwa`), 0 production-only findings; no high/critical. Advisory chain: GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4. npm proposes a major plugin downgrade; avoid force-fix. Existing worker is self-contained and only uses build-time manifest injection. Replace PWA plugin/Workbox dependency with small Node filesystem/hash build step at the end of Vite production closeBundle; static manifest preserves identity, icons and colors, explicit manifest link, deterministic exact SHA-256 revisions, same cacheable extensions and 16 MiB per-asset bound (oversized required/cacheable output now fails build), exclude private/API paths, hidden files, maps, worker, unrelated tests; reject symlinks. Existing worker behavior/registration/cache prefix unchanged except injection marker; new revision hashes may cause a one-time cache refresh. CI unit tests for determinism, path exclusion, size, fixture fence and injection, plus existing offline recovery/candidate jobs and fresh audit. Removal not yet proven clean until new CI. Cloudflare read-back still old repo 1470561567 and a18fc28, no further configuration change. Device/live-account and linkage gates remain open; no activation or user manual changes.


## Verified remediation and deployment linkage — 2026-12-04 UTC

[Run 47298697272](https://github.com/georgekarlr/studyverse-offline/actions/runs/47298697272) at e233819 passed all four jobs: 195/195 tests, ordinary build (66 revisioned assets), isolated builds (69 assets), real eight-session offline recovery and 16 persisted attempts after second restart in both gated and public-route candidate jobs, actual four-framework standalone file checks. Both disposable audit scopes report zero known findings; independent lockfile-free installs also report zero vulnerabilities. This verifies removal of the previously reported build-tool chain, not a guarantee against future vulnerabilities.

Cloudflare's current [Git reconnect guidance](https://developers.cloudflare.com/pages/configuration/git-integration/troubleshooting/#reconnect-a-github-repository) and dedicated Pages source connect/disconnect API support replacement repositories. After confirming the old source name/ID, disconnected only the existing project's Git source, then connected the canonical GitHub repository `georgekarlr/studyverse-offline` ID 1482519509; independent project read-back confirmed the correct source. Existing Pages project, main production branch, npm build command, dist output and both domains preserved. No project deletion, domain changes, environment secret changes or explicit deployment trigger. At immediate read-back canonical deployed revision still a18fc28; new deployment not yet verified. A normal main push may now trigger a production build, with Study Session Games still gated.

Remaining release gates: confirm a successful deployment from the correct main revision with ordinary build (no fixture); obtain actual physical-device and authorized live-account observations or an explicit owner decision to defer those manual checks. Do not silently relabel synthetic CI as physical/live evidence. Activation is a separate source change and must update both user manuals and public regression expectations. No feature flag or user manual changes in this evidence-only increment.


## Production deployment verified; responsive acceptance extension

Cloudflare deployment 46aba97d-e8d8-4b3e-8bd0-c34af3e3bc5c succeeded at 2026-12-04T08:39:45Z; canonical and latest production deployment both fd179e5, correct repo ID 1482519509, main, no fixture environment flag. Public category remains gated. Cloudflare deployment status is verified, not an authenticated live browser test.

Specific UI risk: Practice Setup footer was a single flex row containing a long status string and two action buttons, reducing available width on phones; modal body had no explicit min-height zero. Adapt existing HoloSpace design with mobile-first stacked/wrapping footer, compact spacing, dynamic viewport max-height and shrinkable scrolling body. Desktop row remains unchanged in intent. Add release-candidate mobile emulation for existing Vanilla compiled portrait 390x844 and editable landscape 844x390 sessions: real AppShell drawer, active category and close, host control hit-testing and CDP trusted touch, no horizontal page overflow, visible setup actions, finish/cancel initial focus, same grading and durable records. Guest interactions and selection remain automated DOM-based checks; not physical touch hardware or physical device evidence. Existing eight sessions/16 attempts remain exact. New CI pending. No activation, schema, dependency or user-manual change; manual physical/live-account checks remain open or require explicit owner deferral.


## Mobile acceptance and offline unauthenticated denial — 2026-12-04 UTC

Run [47300547878](https://github.com/georgekarlr/studyverse-offline/actions/runs/47300547878) on 03ee937 passed all four jobs. Candidate job 144930709585 explicitly passed 390x844 portrait (compiled Vanilla) and 844x390 landscape (source Vanilla), real mobile drawer, trusted host touch hit tests, setup footer bounds, no horizontal page overflow, finish/cancel focus and results; eight sessions, 16 attempts after second restart. Cloudflare canonical deployment 343e8f9a-7195-47a1-9ac5-eb1579672c0d successfully deployed 03ee937 at 08:48:01 UTC from repo ID 1482519509, main, no fixture environment flag. Production gate still false.

Remaining automated gap: prior offline restart used an authorized synthetic profile only. Add a separate never-authenticated profile; online prime only the public shell with no login or membership API calls, close browser, after server stop and successful authorized-profile recovery restart the separate profile offline. Verify complete cached shell and disabled sign-in, no workspace navigation/fixture snapshot/private study content, and identical denial on direct cached fixture URL. No new auth bypass or production behavior; both existing isolated build variants use this check. Separate disposable profiles cleaned up. New denial CI pending. Physical-device and authorized live-account verification cannot be inferred from automated emulation; final release requires actual evidence or explicit owner deferral, not further arbitrary implementation milestones. P07 stays gated. No user manual changes.


## Final automated P06 acceptance — 2026-12-04 UTC

[Run 47303441363](https://github.com/georgekarlr/studyverse-offline/actions/runs/47303441363) at 6274ce5 passed all four jobs: 195/195 tests, ordinary production build (66 revisioned static assets), full and production-only independent npm audits with zero known findings, disposable browser checks, gated offline restart, public-route candidate restart and both emulated mobile layouts. Jobs 144940422654 and 144940422659 both explicitly verified a separate never-authenticated profile with a complete cached public shell denied offline access to both the normal workspace and direct isolated fixture page after restart, sign-in disabled. Both recovery jobs retained exact eight installed session games and 16 attempts through second restart. Cloudflare independently reported canonical/latest production commit 6274ce5 successful at 2026-12-04T09:07:36Z from canonical repository ID 1482519509/main, no fixture environment flag. Automated acceptance is complete; no known automated blocker remains. This is not evidence of a real account or representative physical device.

Release decision required: obtain actual physical-device/live-account evidence, or the owner's explicit authorization to defer those two manual acceptance checks and activate Study Session Games. Keep the readiness registry false until that decision. Do not add unrelated milestones to substitute for the remaining decision. Activation requires coordinated registry, policy, public regression expectations, both public manuals and post-deployment verification; P07 and Independent Games remain gated. This evidence-only documentation change does not activate the feature.


## P06 public activation — 2026-12-04

Owner explicitly authorized deferring physical-device and live-account testing and activating P06, with P07 gated. Prior final run 47303441363 passed all four jobs, 195/195 tests, both audit scopes zero findings, real public-route and mobile-emulated offline recovery, exact 16 attempts and denied never-authenticated offline access. Cloudflare deployed 6274ce5 successfully. Manual checks are DEFERRED, not passed. Activate only study_session; Standard unchanged, study_adventure/independent false. Reuse current HoloSpace shared workspace and distinct persistent session runtime. Catalog validates source/artifact contract and excludes asset associations, generic install delegates to session-specific exact revision validation, generic Standard save/import remains separate. Registry/navigation, backup and editor tests now assert public visibility and explicit install; CI tests the committed enabled registry and an isolated temporary closed-gate rollback build restored before tests, no production fixture. Both manuals document the new workflow and constraints. No schema or dependency changes. New activation CI and deployment verification pending; continue manual follow-up when authorized device/account is available. P07 remains gated.


## P06 release verified — 2026-12-04 UTC

Activation [40ffe23](https://github.com/georgekarlr/studyverse-offline/commit/40ffe23be4020b627935f01e930dfdb1ecfec34e) passed [CI 47307625498](https://github.com/georgekarlr/studyverse-offline/actions/runs/47307625498) in all four jobs. 195/195 tests, typecheck and ordinary 66-asset production build; independently resolved full and production-only audits report zero known findings. Disposable browser verifies the actual enabled shared IDE and library, source/compiled distribution, standalone files and persistent preview. Public-route recovery tests the committed registry, all four frameworks in source and compiled form, emulated 390x844 portrait and 844x390 landscape, trusted grading, replacement, eight sessions and 16 attempts retained across second server-stopped restart, and never-authenticated offline denial. Separate isolated closed-gate rollback build passed; registry source restored. Cloudflare canonical and latest production deploy 8ac29a1e-556f-4506-accc-9b0f77c8a40a succeeded at 09:34:26 UTC from 40ffe23, correct repo ID 1482519509/main and fixture env flag absent. Both manuals updated in activation. P06 is live with explicit manual acceptance deferral; no known automated blocker. Real physical-device/live-account checks remain deferred and should be performed when available. P07 and Independent Games remain gated. This evidence-only commit does not change user-facing behavior or start another phase.
