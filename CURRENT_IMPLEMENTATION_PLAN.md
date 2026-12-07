# P08 — Independent Games

**Active increment:** P08.1 study-free protocol foundation; committed implementation requires CI. P07A closed on owner decision 2026-12-08 with physical/actual accessibility/live-account acceptance explicitly deferred, not passed. [P07A acceptance](docs/P07A_RELEASE_ACCEPTANCE.md). Scope authority: [Full plan](FULL_IMPLEMENTATION_PLAN.md), [progress](IMPLEMENTATION_PROGRESS.md). Independent registry readiness remains false until complete verified adapter/authoring/launch paths.

## 1. Goals and decisions

- Play independent local games without a Study Set, study queue, question, answer, grade, reward receipt or official learning record. Optional versioned local saves use the existing account-scoped service; no new database or backend.
- Adapt shared HoloSpace Games workspace, IDE, runtime preparation, offline sandbox and P07A immersive presentation. No new editor, filename-derived app title or parallel shell. Framework options only after verified adapter support.
- Keep existing Standard, Session and Adventure behavior, backups, offline access and gating. Start with Vanilla DOM, then evaluate React, Canvas2D and Web Components using existing supported patterns; no promise of unsupported engines.
- Least privilege: independent guest protocol is separate, exact and typed, with no study capability. Host owns source/origin/instance token, lifecycle, save scope, CAS, launch token, rate limits and exit confirmation. Guest cannot choose account/module scope or bypass save policy. Live Test and downloaded sample state remain disposable.

## 2. Specific causes, before and after

| Existing gap | Target |
|---|---|
| Registry already knows independent but readiness is false | Keep disabled until verified public workflow |
| Study adapters require study data and messages | Separate zero-study host/guest protocol and adapter |
| Shared save scope already recognizes independent | Reuse versioned bounded JSON/CAS/coalescing; no study receipt dependency |
| Shared IDE uses Standard/Session/Adventure-specific policy | Independent policy with no study fields and optional saves |
| Public launch and standalone not available | Play/Continue, immersive fullscreen and sample-only export, tested offline |

## 3. Architecture

```mermaid
flowchart TD
 A[Shared Games workspace and IDE] --> B[Independent authoring and preparation]
 B --> C[Independent launch host]
 C --> D[Shared immersive presentation]
 D --> E[Opaque sandbox guest]
 E --> F[Independent protocol gate]
 F --> G[Host lifecycle / diagnostics]
 F --> H[Optional scoped checkpoint coordinator]
 H --> I[Existing GameSavePort / account SQLite]
 J[Live Test and standalone] --> C
 J --> K[Disposable save port]
```

No edges to study queue, evaluator, practice completion, official attempts or adventure receipts. Host selects persistent versus disposable save port; guest messages cannot select it.

## 4. General and specific logic and UI

- P08.1: pure Independent message gate accepts only ready/started/disposed, bounded console/error, monotonic exit and optional save checkpoint. Strict opaque origin, exact source/token/version and own data keys; deny cross-category commands and extra fields; clone bounded state with existing codec. It validates messages only; future host controls lifecycle and request counter. No public UI change in this increment.
- P08.2: implement study-free controller and sandbox lifecycle, host-approved public projection (save status/version/state only), scoped compare-and-swap saves and coalescing, reset/exit decisions and cleanup; no repo or account handle in guest. Use existing CSP and offline asset preparation.
- P08.3: independent authoring configuration, validated zero supported types, optional save capability and state version, starter templates, shared IDE Live Test and disposable port. Preserve source/runnable distinction and draft handling.
- P08.4: game library installed Play/Continue, confirmed reset, noneditable runnable import/export, backup restore and independent saves. Display names, not file names. Existing HoloSpace surfaces, keyboard focus, safe areas and portrait/landscape controls; reuse shared immersive stage without remounting. No study picker or grading UI.
- P08.5: public navigation enable only after candidate gate, complete offline empty-library source/compiled launches, security/privacy, version/restore, rotation/fullscreen, standalone and regression acceptance. Update USER_MANUAL.md and ManualView only for actual visible workflow changes. Exact main CI and canonical deployment; P08 physical/live-account acceptance separate from P07A.

## 5. Step-by-step P08.1 implementation and verification

1. Add composable independentProtocol.ts, depending only on shared gameSaveCodec. Strict fail-closed discriminated message validation; no study imports.
2. Add seven focused tests: lifecycle/diagnostics, source/origin/token/version, prohibited study/host operations, replay, optional save/clone, invalid state, malformed envelopes.
3. Add the test to npm test for local, CI and Cloudflare build. Preserve the pinned P07A package comparison for every manifest field except the test script (which necessarily evolves); no dependency or build-script change.
4. Guard direct main update, keep registry readiness false and all existing browser verification. Run typecheck, 253 expected combined tests (228 application + 25 targeted), PWA build and five jobs; inspect exact CI and deployment.
5. Proceed to controller only after foundation verification; no user-facing workflow change yet, so manuals remain unchanged.

## 6. Acceptance constraints

P08 is in progress, not released. Existing P07A diagnostics remain bounded; recurring first-frame timing tails remain a performance follow-up, not a proven code bottleneck. No real-device or live-account evidence for P08; no P08 deferral. Preserve all earlier test and deployment requirements. Do not enable category until full implementation and acceptance.
