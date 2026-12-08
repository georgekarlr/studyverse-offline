# Implementation progress — C01: Shared Completion-first session policy

Status: Historical C01–A02 records retained; A06 integration repair implemented with isolated evidence, full acceptance open · 2026-12-09
Repository: studyverse-offline only
Baseline: 7c1724ea9857692c4630e0bccc89da327e7fd04e
Active plan: [CURRENT_IMPLEMENTATION_PLAN.md](CURRENT_IMPLEMENTATION_PLAN.md)
Overall roadmap: [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md)
Previous completed cycle: [S01–S05 closure evidence](https://github.com/georgekarlr/studyverse-offline/blob/7c1724ea9857692c4630e0bccc89da327e7fd04e/IMPLEMENTATION_PROGRESS.md)

## Confirmed baseline and owner request
- Owner requests default Continuous Completion in both Session Games IDE and Configure Study Session; Mastery available, incompatible Normal option removed from the default continuous workflow. Reports progression controls missing in IDE and incorrect Normal choice in study configuration. Earlier reported submit/continue issue remains a separate integration verification item.
- Inspected actual main sessionCompatibility.ts: absent declaration allows standard/completion/mastery and defaults standard; preferDefault takes that fallback. SessionLiveTestStage initializes review_at_end/standard. PracticeSetupModal starts encounterMode standard and resolves new selection using preferDefault, then uses raw state for launch.
- Actual main includes conditional Completion/Mastery options in SessionLiveTestStage and LiveTestWindow delegates to this stage. The reported missing visible controls are not yet reproduced in browser; do not claim source lacks options altogether. C02 will verify exact deployed build and UI visibility, then adapt shared controls.
- Shared IDE Details and missing-metadata import modal already have continuous presets. Folder transfer confirmation currently tests missing supported types, not missing progression metadata alone. Default policy must cover old unmarked projects and imports without guessing from name or source.
- Existing main's prior S01–S05 closure records 286 tests passed, typecheck and production/PWA build passed. Browser/Cloudflare preview omitted for that previous cycle. These are historical results, not verification of this new correction.
- Existing Boss Arena guest source uses native form submit in allow-scripts-only opaque iframe; separate game-side issue, not permission to modify sandbox. New Offline plan verifies ctx.submit/feedback/next via trusted host and records upstream dependencies separately.

## C01 active checklist
- [x] Baseline source inspection and owner-requested policy/roadmap decisions.
- [ ] Complete callsite audit and add reproducing regression.
- [ ] Implement effective Completion-first policy in shared resolver.
- [ ] Implement strict selected-session launch validation and explicit compatibility exceptions.
- [ ] Add and run default/invalid/legacy/transition/Standard non-regression tests.
- [ ] Run typecheck and record exact test evidence.
- [ ] Close C01 only after verified gates; rotate current/progress to C02.

## Actual changes and blockers
Planning documents only. No application code, game repository, manual, deployment settings or test changes. No new tests executed. Previous roadmap retained by pinned baseline links and Git history. Old PR #5 is superseded by main and is not a code source for this plan. Implementation next: C01 shared compatibility policy and regression tests. User-visible controls and installed behavior remain unverified. Overall progress 0/4 verified phases.

## Separate workstream — Session Games binary asset foundation (A01)

Owner approved proceeding from Boss Arena's source-authored assets. See [Session asset implementation plan](SESSION_ASSET_IMPLEMENTATION_PLAN.md). Main's earlier Completion-first implementation is present at f8470419e91853efd87dafd30728ab43013f43a5, while the C01–C04 plan status is stale; this increment does not close or regrade those prior verification gates.

Added bounded conservative self-contained GLB 2.0 structural preflight, including exact chunk/buffer bounds, no external URIs/extensions/embedded images, bounded accessors and indices, node hierarchy, skin and animation reference checks. Added explicit rejection for supplied Session binary assets in shared save, draft runnable export and saved runnable export before persistence/build. Public policy and runtime eligibility remain disabled; this is staged infrastructure, not model import or a decoder. Existing PNG decoder is Standard-only. Full model semantic and decoder validation, atomic storage, asset delivery, backup, UI/export, actual host/device acceptance remain open.

Exact preflight candidate a8cabe09d14740de36d8ff63936f21b8d780b702 passed 36 isolated browser fixture checks. Adapter tests added in f99fe68e6833ce3b95329935f1c9f28f5aa6bd6f but not run; no full Node suite, typecheck, production build or installed host verification. No CI invoked or deployment requested; no manual changes because workflow unchanged. No Games repository change. A01 source implemented, integration verification pending; A02–A06 pending.

## Session asset workstream — A02 staged mixed preparation

Implemented shared static PNG inspection and browser decoder extracted from Standard's native WebGL preview, conservative GLB semantic numeric decoding layered on A01, aggregate mixed-media resource checks, and a typed immutable prepared candidate tied to exact normalized source, supported types, requirements, renderer selection and asset revision. Uses the existing asset backup codec for integrity and path validation; no new storage or runtime permission. Conservative candidate limits and rejected model features recorded in [Session asset plan](SESSION_ASSET_IMPLEMENTATION_PLAN.md). Public `binaryAssets` stays false. Native/Three/Babylon detection is not engine-loader validation. Embedded images and general GLTF/GLB conformance remain unsupported. Exact candidate aba936b15163756634cb22abb1bc650d9530bb0e passed 36 structural + 36 decode fixture checks (72 total), including real browser PNG decode, numeric geometry/skin/animation tests, aggregate limits and async snapshot behavior. Typed adapter tests and Node test wrapper are registered but unexecuted, along with full Standard parity tests, typecheck and production build. No CI invocation, deployment, installed-platform acceptance, GPU model loader validation or Games repository changes. Manual unchanged. A02 staged source implemented; full integration gate open. Next A03: atomic persistence and installation, with public activation gated until A06.

## Latest checkpoint — owner binary asset implementation and A06 integration repair

Owner db97c084724e552374a42ac05741942b0f5ace88 adds 35-file restricted PNG/GLB support, including shared IDE, atomic persistence, backup, runtime guest API and v3 standalone exports. Existing workflow 48150969620: typecheck, 323 tests and production/PWA build passed on that owner revision; nine development browser failures and Three durable-save restart timeouts remain. Read actual logs and source. Fixed common bundled-engine validation (separate from starter visibility), allowed guarded new-project discard during pending asset read (no bypass of save lock), added generated Continue/Finish controls from host state for all four frameworks, corrected explicit legacy fixtures and added real-host continuous browser fixture. Kept Completion-first, sandbox and grading unchanged; manuals updated for generated starter behavior. Exact candidate 002e141a62bd98cdbc7b0305b6eb4cf2fde6fa23 passed 26 isolated browser checks using extracted Vanilla templates and synthetic host callbacks. Added engine validation unit and four-framework continuous browser tests not executed; full typecheck/build, original failing browser suite, offline restart, asset-bearing actual installed session, real device and renderer acceptance still open. Plan synchronized without claiming completed release gates. No manual CI rerun/deployment, new dependency, Games repository or saved user data changes.
