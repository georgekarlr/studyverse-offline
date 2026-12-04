# P06 — release acceptance and activation checklist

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
6. Confirm source tree registry unchanged. Candidate CI pending.

## Manual/live release gates (not tested)

- [ ] Confirm Cloudflare project linked to canonical repository and main; verified build commit and deployed revision, normal build excludes test fixture. Do not publish a synthetic build.
- [ ] Authorized test account, active membership, normal sign-in and offline-ready indicator; fresh signed-out offline profile denied.
- [ ] Representative desktop and mobile devices, actual touch/keyboard navigation, focus and readable scrolling, rotate/preset/dock/minimize without reset; record device/browser versions and observations.
- [ ] On an authorized release-candidate environment, create, save, install and play at least one representative source and compiled game; check all seven active type controls as applicable; both grading modes and answer replacement.
- [ ] Verify real standalone downloads, import uninstalled then explicit installation, backup and disposable restore, same-ID Delete Code & Keep App; never delete a real library.
- [ ] Complete a full offline device/browser restart and confirm intended local account, saved source and compiled game, persisted answers/history; reconnect normally. No credentials, access tokens or private study content in evidence.
- [ ] Review reported npm audit warnings (CI reports four moderate vulnerabilities; packages and exploitability not yet verified).
- [ ] Record remaining gaps or explicit owner deferral. Update both public manuals only when activation changes behavior; run gated/public regression tests against actual activation commit.

No claim of physical-device, real entitlement, deployed-site or public acceptance solely from synthetic CI. P07 remains gated.
