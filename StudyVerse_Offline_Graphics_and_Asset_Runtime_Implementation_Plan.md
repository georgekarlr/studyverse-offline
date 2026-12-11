# StudyVerse Offline — Graphics, Asset and Game Runtime Improvement Plan

Status: implementation present for phases 1–9; targeted Phase 10 source hardening in progress. Browser execution, mobile performance and complete import/backup/portable integration are unverified. Baseline: main at 6d5559b8d26d758b2400c1b29d46d816942944a7. Commit directly to main in bounded phases; no feature branches, PRs, CI, automated tests, test files or benchmarks. Preserve runtime validation. This plan is a development document, not a user-facing screen.

## 1. Goals and design decisions

- Make offline game launch, asset transfer, repeated game transitions and context recovery more predictable, including future streamed 3D parkour environments.
- Distinguish invalid graphics operations from real allocation pressure, missing assets and unsupported capabilities. The Boss Arena report 1282 is INVALID_OPERATION, not OUT_OF_MEMORY (1285). Its likely cause was a tightly packed R8 texture uploaded with default row alignment; the game-side correction is already committed in the games repository. One-byte UNPACK_ALIGNMENT is not a capacity restriction. Do not impose global pixel-store alignment or monkey-patch WebGL methods.
- Extend the existing universal runtime and optional studyverse/sdk, not a new game engine. Support Standard Study, Study Session, Study Adventure and Independent through their existing category contracts, with legacy/portable compatibility preserved. Native WebGL2, Three.js and Babylon.js games remain responsible for rendering, shader compilation, allocation, LOD, physics and reconstruction. Respect a game's required renderer; never silently substitute Canvas2D or another renderer for a WebGL2-only game. Existing explicit fallbacks in other games remain unchanged.
- Keep storage quota, import limits, per-transfer limits, CPU decoded memory estimates and game-reported GPU allocations separate. Browser memory hints and GPU estimates are not actual VRAM readings. Do not infer capability from device model or collect hardware fingerprints.
- Preserve offline operation, project revision/digest integrity, atomic save/import, strict source/origin/token isolation, category capabilities, answer validation, host-owned grading, single submission and existing backups. No new external dependency or remote telemetry.
- Build shared policies and small composable modules. Avoid duplicated lifecycle state machines, repeated full asset copies and unbounded queues; do not rename or remove public SDK methods. Add optional versioned features and negotiate capabilities. Existing games can continue using their old APIs.
- No filenames, asset paths, shader source, stack traces or raw exception text in player-facing app messages. IDE source editor/project tree retains its existing essential file navigation; new diagnostics use friendly resource categories, error code and remediation instead of filenames. Source-level detail may remain local developer tooling, not new application status messages.
- Adapt existing StudyVerse design: current Holo cards, spacing, type scale, colors, accessibility and IDE Problems/Console/Preview surfaces. Do not create a new design system or change the player HUD. Add contextual diagnostics only; no compulsory device setting or permission prompt.
- Do not change study item types or build Rift Escape itself here. Continuous cross-item game state is an optional later architecture decision; existing Standard Study is one item per launch. Do not pretend a persistent multi-card world can be achieved by the asset broker alone.

## 2. Current source review and specific problems

These are source observations and risks, not measured runtime failures.

| Existing component | Current behavior / limitation | Proposed specific solution |
| --- | --- | --- |
| Universal SDK guestSdkSource.ts and universalSdkContract.ts | SDK 1.0.0 already has detectCapabilities, resource tracker, loop/fixed step, viewport, input, quality and context loss helpers. Capability probing creates a canvas/context; resource policy overlaps host logic. | Consolidate pure policy, reuse a renderer-supplied context or one short-lived cached probe; preserve old export contracts. |
| resourceBudget.ts | Estimates conservative 64/96/160/256 MiB working sets based on hints; asset warnings and decoded estimates. Not actual hardware memory enforcement. | Shared validated policy with separate encoded, decoded, transfer, pinned and tracked GPU categories; checked integer arithmetic; count only owned allocations. |
| scopedAssetBroker.ts | Protocol v1, maximum four concurrent requests, 64 MiB per asset and in flight, whole-file read and copies for SHA-256 and transfer; cancellation waits for backend read to settle. Release notification stateless. | Add bounded scheduler, actual byte reservations and cancellation, explicit ownership of transferred buffers, optional negotiated range/chunk protocol and lifecycle accounting. Keep v1 intact. |
| guestAssetRuntime.ts | Whole-file reads, blob URL cache, per-path release, pending URL requests, disposal and stats already exist. | Opt-in lease cache, coalesced immutable reads, bounded eviction of unpinned entries and release bookkeeping; do not revoke URLs in use. |
| universalProjectAssetSource.ts | Repository reads pinned to revision/digest; draft/candidate reads copy bytes. Current readBytes contract has no ranged read. | Optional range source over verified immutable stored snapshot; immutable descriptors and source adapter capabilities; bounded copy semantics and no arbitrary filesystem access. |
| githubFolderImport.ts | 1 MiB source/file, 8 MiB source total, 4 MiB binary/file, 24 MiB combined total, separate count limits. Registry supports up to 64 MiB universal binary file. | Separate import policy from runtime budget; keep existing caps by default. Evaluate explicitly negotiated larger import only after bounded staging and quota checks; no unbounded raise or new archive format. |
| useSandboxedGameRuntime.ts | Preparation keyed to item identity; scoped broker and message session cleaned up on effect teardown; portable route separate. | Shared generation controller, single teardown ordering, bounded launch state and stale async result rejection. Apply equivalent adapters to all categories and standalone paths. |
| nativeWebGlPreview.ts | Legacy static PNG-specific path with inline URLs and limits. | Preserve existing compatibility; prefer shared broker on supported editable projects without changing legacy saved package semantics. |
| runtimeMessageGate.ts / sandboxBootstrap.ts | Existing token/capability checks and bounded console messages. Raw messages may still be misleading or contain file details. | Add structured, redacted diagnostic messages with strict enum/capability checks, rate limits and stable player-safe translations. |
| Host vs guest graphics | Host cannot observe arbitrary game GPU allocations or determine exact VRAM. | Optional cooperative resource reports; host does not claim to enforce invisible GPU allocations. Game provides real context-specific capability/error reports. |

## 3. Architecture

```mermaid
flowchart TD
  A[Existing IDE and study player] --> B[Category launch adapter]
  B --> C[Launch generation and lifecycle]
  C --> D[Capability and resource policy]
  C --> E[Scoped asset broker v1 and optional v2]
  C --> F[Sandbox message gate]
  E --> G[Revision-pinned byte source]
  G --> H[Existing local asset storage and atomic revisions]
  E --> I[Guest asset API and leases]
  F --> J[Bounded diagnostic store]
  I --> K[Optional studyverse/sdk helpers]
  D --> K
  K --> L[Game-owned renderer and world streamer]
  L --> J
  L --> M[Existing host-owned study submission]
  J --> A
```

Architecture boundaries: policy is pure and host-safe; broker remains persistence- and compiler-independent; source adapters own storage access; guest SDK is bundled only where applicable; game renderer owns its context and allocations. Sandbox messages remain validated against the expected window, allowed origin, launch token, generation, category capabilities and protocol version. Diagnostics are untrusted input, never authority for grading, file access or device support. Standalone/portable modes use a capability adapter and do not acquire host storage privileges.

## 4. General and specific logic

### Launch and capability flow
Resolve installed/draft revision -> validate manifest and declared requirements -> build a conservative budget from known hints -> mount exactly one generation -> attach scoped listeners before startup -> optionally negotiate renderer capabilities from the actual guest context -> become active. Known hard requirement mismatch may block launch with a clear return action; unknown probe result is unknown, not unsupported. Never create a persistent second WebGL context solely for diagnostics. Use optional context parameters and cache per generation. Capture max texture/renderbuffer/viewport dimensions, array layers, vertex attributes, UBO limits and relevant extensions only if available. No debug renderer/vendor collection.

### Asset flow
Manifest descriptor -> canonical path and authorization -> reserve in-flight bytes/slot -> bounded read -> check snapshot length and integrity -> transfer owned buffer -> resolve only matching pending request -> release reservation in finally. Reject malformed paths, unsafe offsets/lengths, stale token/generation, duplicate IDs and excess bytes before allocation. Cancellation stops queued work and aborts supported reads; nonabortable reads keep reservation until settled. Retries only for explicit temporary pressure and bounded count; no endless retries.

For optional v2, manifest declares source supports ranges and immutable revision. Range request contains path, offset, length, request ID and generation, plus version. Validate safe integer end, descriptor bounds and chunk limit before read. Use verified immutable stored bytes or verified chunk digests tied to the full manifest; no unverified partial reads. If source cannot guarantee range integrity, retain v1 and split authored assets into individually hashed files. Default proposed chunk maximum 1 MiB, queue 16 requests, max 4 active and 16 MiB active range transfer, bounded by existing hard caps and per-device policy; tune by source review, not fabricated performance numbers. Whole-file v1 remains supported with its present caps. Count simultaneous original/hash/transfer scratch ownership; use direct transfer only when ownership is exclusive and never detach shared persistence/draft bytes.

### Resource and stream flow
Separate resource categories: encoded cached assets, decoded CPU objects, transfer reservations, URLs and cooperative GPU bytes. Keys include module/revision/digest/type/variant; share only immutable byte data within authorized scope. Explicit acquire/release lease increments/decrements reference count; idempotent release. Coalesce pending reads while respecting independent consumer cancellation. Evict only unpinned idle entries by LRU; release GPU/audio/worker resources via game-provided disposer. On pressure, evict first then reject or ask game to lower quality. No automatic disposal of resources still referenced by a renderer. No double counting across tracker ownership. Whole-game unload still releases all launch-owned resources.

World streaming helper is optional, generic and renderer-neutral: zone manifest (stable IDs, adjacent zones, resource references, bounds, priority); request next zone; keep current zone pinned; commit transition only after required data is ready; unpin old zone once no collision/camera dependency remains. Default active current + bounded next preload; games may request a bounded previous zone for checkpoint. Queue cancellation when route changes; repeated zones share immutable resources. Loading failure pauses at a safe in-game checkpoint rather than silently substituting assets; game owns retry UX. Host does not design obstacles or render terrain.

### Graphics reporting and context loss
Game calls optional SDK reporting with structured code, stage, severity and bounded numeric fields. Map 1280 invalid enum, 1281 invalid value, 1282 invalid operation, 1285 out of memory, 1286 invalid framebuffer operation and 37442 context lost. Stage attribution checked at game-owned upload boundary; host must not consume another renderer's gl.getError or alter pixelStorei. On context loss, stop guest loop and input through cooperating lifecycle, preserve logical study state, cancel obsolete GPU jobs and show restoring state. Same game rebuilds resources for its new context generation; host accepts one bounded recovery outcome. If restoration fails or is unavailable, allow explicit restart or return to Study Standard as category permits. Do not resubmit completed or uncertain academic answers. Browser-hidden pause/resume distinct from disposal; handle bfcache and detached iframe. No promises of automatic recovery for legacy noncooperating games.

### Teardown
Mark generation closing -> reject new work -> cancel requests and invalidate callbacks -> signal optional guest disposal -> release owned resources/listeners/observers/timers -> revoke URLs -> detach frame -> release revision lease. Idempotent; no waiting indefinitely for guest acknowledgement. Preserve save/submit receipt semantics. Unload is not a guarantee that browser has reclaimed physical GPU memory immediately.

## 5. Before and after

| Area | Before | Intended after |
| --- | --- | --- |
| Capability checks | Existing SDK hints and probes | Cached actual-context capabilities with unknown states |
| Errors | Generic strings, sometimes mislabeled by game | Structured code/stage and actionable safe message |
| Asset read | Whole asset, existing copies | Compatible v1 plus optional verified bounded ranges |
| Asset ownership | Existing cache/release helpers | Explicit leases, coalescing and tracked pressure |
| World scale | Game-managed separate asset loads | Optional bounded zone prefetch and release helpers |
| Launch | Category-specific lifecycle | Shared generation policy and category adapters |
| Recovery | Existing helper, game-specific | Cooperative lifecycle, consistent recovery status |
| UI | Existing IDE logs and runtime errors | Same UI with readable diagnostics and resource summary |
| Imports | Fixed size limits | Existing caps retained; explicit bounded policy review |
| Academic results | Host-owned | Exactly the same |

## 6. General and specific UI

Use existing typography, dark/light themes, Holo surfaces and buttons; adapt the environment UI design, not a new theme. Existing IDE Preview and Problems/Console remain the primary developer workflow. Add a compact Runtime diagnostics section beside current preview details, only visible where runtime information exists. Show renderer requirement/support (supported / unsupported / unknown), active launch state, encoded bytes, transfer reservations, cached resource estimates, optional reported GPU bytes and last safe error code. Use IEC units, labels, tooltips explaining estimates and unknown values; do not expose filenames in these new screens. Avoid automatic polling when panel closed; coalesce reports, cap update rate to 1 Hz, ring buffer 50 structured events per generation. Reset on launch. No persistent device telemetry.

Player: preserve game-owned HUD, controls, camera and graphics menus. Existing loading/error surface gains concise statuses (Preparing game, Loading game resources, Restoring graphics, Unable to start graphics). Actions where appropriate: Retry launch, Return to Study Standard, Close. For 1282: Graphics operation failed; update the game and retry. For 1285: Graphics memory allocation failed; close other graphics-heavy apps or try a lower game graphics setting if available. Missing assets: re-import complete game. Unsupported required renderer: return to compatible study mode, not automatic renderer substitution. No technical paths, filenames or forced quality changes. Focus restored to actionable control, keyboard-accessible buttons, non-color-only status, reduced motion and screen reader live region for status changes (not every frame). On category modes without Study Standard exit, use existing category back/close action.

## 7. Step-by-step implementation phases

Each phase: read current main and affected contracts; implement bounded composable changes; review source and runtime guards; update ManualView or relevant developer documentation only when behavior/workflow changes; direct commit with expected head lease; stop if concurrent modification requires rebase/review. No tests, CI, benchmark runs or background work. Do not mark runtime verification complete. Existing unrelated tests and CI files are not modified.

### Phase 1 — Shared diagnostics and error taxonomy
1. Introduce pure graphics diagnostic code/stage schema and safe presentation mapping.
2. Extend existing message gate/diagnostic sink for optional structured events with bounded fields, permission/token/source checks and rate cap; maintain legacy messages.
3. Separate IDE structured summaries from player-facing messages. Redact filenames and raw errors in new UI.
4. Document optional game report contract; no global WebGL interception. Completion: source-level routing and display maps cover known errors, unknown code and invalid payload.

### Phase 2 — Capability and unified policy
1. Extract/align duplicated budget constants and estimators in resourceBudget and guest SDK while respecting bundler boundaries.
2. Extend detectCapabilities with optional supplied context and cached snapshots; avoid repeated probe contexts; dispose probe-owned context when supported.
3. Validate dimensions/byte multiplication and category/renderer requirements; unknown stays unknown.
4. Pass advisory policy into guest helpers via versioned optional metadata. Completion: no fabricated VRAM, no game renderer override, legacy SDK compatibility.

### Phase 3 — Launch lifecycle and cleanup foundation
1. Inventory Standard, Session, Adventure, Independent, preview, practice and portable entry/exit adapters.
2. Add shared launch-generation scope with cancellation and teardown registry.
3. Integrate asset broker and runtime listeners in each applicable host path; prevent stale responses, duplicate launch, duplicate submit and hidden/removed frame leaks.
4. Preserve legacy/standalone behavior and academic receipts. Completion: one idempotent teardown per generation, revision/permission gates retained.

### Phase 4 — Bounded v1 asset broker and source ownership
1. Preserve current path/token/origin/digest checks and request limits; centralize reservation bookkeeping.
2. Add fair bounded queue/backpressure, cancellation and explicit owned vs borrowed byte views; avoid redundant copies only when safe.
3. Bind source to immutable launched revision and prevent cross-revision stale reads.
4. Report active/queued/reserved metrics without filenames. Completion: no unbounded allocation or early release of nonabortable reads.

### Phase 5 — Optional verified range delivery
1. Introduce negotiated v2 range contract and optional source readRange capability; keep all v1 methods.
2. Implement only storage adapters that can guarantee immutable snapshot and integrity; otherwise disable ranges and prefer separately hashed asset segments.
3. Bound chunk length, total pending, offset arithmetic, retries and assembly.
4. Preserve archive/import semantics and standalone compatibility. Completion: capability-specific range or explicit v1 behavior, no new filesystem/network bridge.

### Phase 6 — Leases and working-set cache
1. Extend existing guest URL/cache and resource tracker helpers rather than replace them.
2. Implement immutable read coalescing, reference-counted leases, pin/unpin, idle LRU and bounded disposal callbacks.
3. Distinguish host-owned transfer memory from decoded/guest-reported GPU estimates; clamp metrics and never trust them for security.
4. Integrate context generation and teardown. Completion: no eviction of live referenced resources, no duplicate ownership.

### Phase 7 — Renderer-neutral streamed world helper
1. Add optional zone manifest validator, stable zone IDs and resource dependency graph.
2. Add bounded current/next/optional previous-zone lifecycle with priority and cancellation.
3. Allow incremental assets or full-file segments; preserve collision/checkpoint dependencies and prohibit transition until required resources ready.
4. Provide game-owned hooks for allocation, activation, checkpoint and release; no new game-specific rendering. Completion: bounded active zones independent of flashcard count, subject to game integration.

### Phase 8 — Cooperative graphics recovery and quality
1. Extend existing context-loss and quality helpers with actual context generation, stop/resume and resource rebuild hooks.
2. Keep render budget advisory; use actual measured frame intervals and optional nonblocking GPU timing, hysteresis and no pause-time samples.
3. Use game-owned reconstruction and optional render quality choices; preserve same renderer, no automatic fallback.
4. Add recoverable/fatal outcome messages and restart/exit actions. Completion: explicit recovery route, no duplicate submit, no hidden game resumes.

### Phase 9 — Existing IDE UI integration
1. Add compact runtime diagnostics to existing IDE preview/log surface and reuse established visual components.
2. Wire safe loading, memory pressure, context restore and error states through shared mapping.
3. Add accessible focus/live status, rate-limited metrics and clear unknown labels; no filenames in new statuses.
4. Update manual for new diagnostics and recovery workflow only. Completion: same UI design, no change to game HUD or grading.

### Phase 10 — Import/package and cross-category integration review
1. Compare folder/drop/GitHub/package limits and staging; preserve atomic revisions and rollback, quota and digest validation.
2. If larger projects need it, propose explicit policy change separately with bounded staging and no cap bypass; do not raise limits as part of this plan by default.
3. Review compatibility of saved/legacy projects, backup/restore, portable/standalone mode, all category contracts and existing SDK exports.
4. Update developer authoring guidance for chunked offline assets, leases, optional requirements and error reporting. Update user manual only for actual changed behavior. Completion: documented source-level compatibility and limitations, no new external dependency.

## 8. Dependencies, boundaries and risks

Phases 1–3 are foundations; 4 before 5; 4–6 before 7; 3 and 6 before 8; UI after diagnostic/recovery contracts; final review last. Prefer additive protocol and SDK fields. Keep runtime validators active. Browser context loss can be nondeterministic; physical memory reclamation, FPS and actual performance are not guaranteed. Legacy games that do not use the optional SDK cannot automatically report GPU allocations or reconstruct on host demand. Larger assets and continuous multi-card parkour may require additional game-side architecture. The future game's category choice (Standard single-item versus Study Session/Adventure continuous world) requires explicit design based on existing contracts, not a host change hidden in this work.

Definition of done: planned source changes committed directly to main, no new feature branches or CI; API compatibility documented, security/academic boundaries preserved by source review, user manual updated where required, known limitations disclosed. Device compatibility, end-to-end behavior and measured performance remain unverified unless separately authorized. This roadmap records implementation and known gaps; it is not proof of end-to-end verification.


## 9. Implementation reconciliation — December 11, 2026

Main implementation: `1aa69e458734eb599e102487775e9cc272aa870d`. Targeted hardening: `f3085565e24359d9dd9abda8c2fdaae4caac506d` and `3c583caa6404a193d8a757b7f5974727c5a0d277`, followed by the commit updating this section.

| Phase | Source implementation status |
| --- | --- |
| 1 Diagnostics | Present: safe taxonomy, bounded diagnostic history, host/guest integration. |
| 2 Capability policy | Present: advisory budgets and renderer requirements. Actual device limits remain device-dependent. |
| 3 Lifecycle | Present: monotonic launch generations; teardown now retains prior disposal promises and abort reentrancy is fenced. |
| 4 Broker | Present: bounded queue, cancellation reservations, full-file integrity and source/origin/token checks. |
| 5 Range reads | Present: 1 MiB broker range limit, pinned project revision/digest, verified backend reads. Legacy IndexedDB objects without chunk hashes and non-range backends require full delivery. OPFS now derives a bounded digest-keyed chunk hash table on first verified read and verifies each intersecting chunk on subsequent reads. Eight tables per backend instance; no full asset or File snapshot retained. |
| 6 Resource ownership | Present: leases and cache eviction; independent URL cancellation and stale GPU load invalidation corrected. |
| 7 World streaming | Present: one shared load per path, four active loader calls, bounded active/checkpoint/neighbor horizon, required-before-entry and optional-after-entry loading. |
| 8 Recovery | Present: duplicate restore events fenced, stale generations rejected, visibility resume guarded, invalid/long frame samples excluded. |
| 9 IDE | Present: existing preview diagnostics surface and safe messages. |
| 10 Integration | Partial source review and targeted fixes. Full cross-category import, standalone/portable export, backup/restore and real-device validation not performed. |

World-streamer authoring: at most 256 zones, 128 distinct asset references per zone, 32 neighbors, four prefetched neighbors and four concurrent loader calls. Use canonical relative asset paths. Checkpoints must reference a loaded zone. The streamer owns one resource acquisition per shared path and calls releaseAsset once when no retained zone needs it; a loader must clean up any partial allocation when it rejects. Optional assets are best-effort and do not block transition. Game-owned renderer integration remains necessary. Zone and resource limits are advisory or local bounds, not exact GPU memory guarantees.

Preserved public SDK names, existing UI design, category contracts, storage/import caps and backup formats. No CI, automated tests, benchmarks, new dependency or external telemetry added. The existing ManualView diagnostics workflow is unchanged; this developer roadmap and SDK service description document the new behavior. Remaining review: verify all launch consumers await their prior disposal, inspect range capability negotiation per asset, verify standalone bundle size and device behavior, audit cross-category imports and restore. No claim of full roadmap completion.

Follow-up: OPFS range verification uses 256 KiB chunks and at most eight digest-keyed verification tables per backend instance. Guest readBytes/readArrayBuffer accept optional `cache: false` for a caller-owned allocation without retaining a duplicate encoded guest cache. Full-file integrity and normal cache semantics remain unchanged. This does not change import quotas, persistence formats, or backup behavior.
