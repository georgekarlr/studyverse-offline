# StudyVerse Offline — Implementation Plan

## 1. Goals, Scope, and Major Decisions

- **Goal:** Build an independent, 100% offline Study Set studio, practice player, and educational game platform inspired by StudyVerse.
- **Scope:**
  - Full CRUD for Study Sets (title, description, subject, tags, search, filter, sort, duplicate, delete with confirmation) with zero mock/auto-seeded Study Sets on startup.
  - Visual + JSON editors and live learner previews for all **8 canonical Study Item types**: `flashcard`, `multiple_choice`, `multiple_select`, `math_numeric`, `fill_blank`, `matching`, `connect_dots`, and `ordering`.
  - **Modular Study & Game Architecture:** **Study Standard** (default module supporting all 8 item types) plus a sandboxed offline **Game Module IDE** (`renderGame(ctx)`) for building and installing custom interactive modules inside Study Standard, all sharing one deterministic grading engine.
  - **Multi-Set Session Configurator & 6 Study Modes:** Combine one or multiple Study Sets, include/exclude items, reorder items, bulk-assign or per-item assign installed game modules, and run Flashcard Review, Standard Practice, Mixed Practice, Review Incorrect Answers, Practice by Item Type, or Custom Modular Sessions.
  - Real local **SQLite** database (`sql.js` WebAssembly bundled locally with IndexedDB persistence for the web/WebView runtime, paired with a `src-tauri/` Tauri 2 desktop shell for native OS packaging).
  - Transactional JSON import/export, full-library backup/restore, autosave with crash-recovery drafts, revision history, undo/redo, and independent progress tracking with reset confirmation.
- **Major Decisions:**
  - Zero external CDN dependencies: fonts (`@fontsource/plus-jakarta-sans`, `@fontsource/dm-sans`, `@fontsource/jetbrains-mono`), icons (`lucide-react`), and SQLite WASM (`public/sql-wasm.wasm`, `public/sql-wasm-browser.wasm`) are bundled directly.
  - Canonical StudyVerse interchange format (`{ items: [{ item_type, content, answer_key }] }`) preserved untouched so imports/exports stay lossless while app metadata lives cleanly alongside or in SQLite columns.

## 2. Existing Problem and Specific Causes Being Addressed

- **Problem:** Online study platforms fail when internet is unavailable, lock learner content behind accounts/subscriptions, and often couple grading logic to remote servers or single-purpose game code.
- **Specific Causes:**
  - Reliance on remote REST APIs, external font/script CDNs, and cloud databases.
  - Duplicated evaluation rules between practice mode and mini-games.
  - Incompatible JSON schemas or destructive imports that overwrite existing sets on malformed input.
  - Drag-only interactive widgets (`matching`, `connect_dots`, `ordering`) that exclude keyboard and touch users.

## 3. General and Specific Logic

- **Shared Deterministic Grading Engine (`src/engine/evaluator.ts`):**
  - `completion`: marks flashcards reviewed (`score: 1`, `isCorrect: true`, `isCompletionOnly: true` so flashcard completions do not inflate auto-graded accuracy metrics).
  - `single_choice`: exact match against `correct_choice_id`.
  - `multiple_select`: deterministic proportional credit `clamp((TP - FP) / totalCorrect, 0, 1)` where selecting every option yields `0` when `FP >= TP`.
  - `numeric`: rejects `NaN`, non-finite, or unparseable inputs; `tolerance === 0` requires exact equality; otherwise `|val - expected| <= tolerance`.
  - `exact_text`: normalizes NFKC Unicode, subscript/superscript digits (`₂`→`2`), whitespace trimming, and case-folding (when configured) against `expected`, `accepted_answers[]`, and multi-blank `blanks_answers[]`.
  - `matching_pairs`: scores `matchedCorrectPairs / totalCorrectPairs` with per-pair feedback.
  - `coordinate_pairs`: derives authoritative `y -> x` relationships from `content.points[]` (`{ id, x, y }`), flags ambiguous duplicate X/Y coordinates in validation, and grades shuffled Y-to-X user pairings proportionally.
  - `sequence_order`: verifies exact match against `correct_order[]` (`isCorrect: true` only on full match) and computes positional accuracy `inPlaceCount / total`.
- **Modular Game Registry & Queue Configurator (`src/engine/gameRegistry.ts`):**
  - Registers `standard` (Study Standard) and user-created custom IDE modules stored in SQLite.
  - Builds multi-set `StudyQueueItem[]` queues, gates compatibility by `installed` + `supported_types`, and supports item ordering, inclusion toggles, bulk module assignment, and per-item module assignment.

## 4. Before-and-After Workflows

- **Before:** Learner needs internet and account login → edits manually without autosave → separate question banks per game → mouse-only drag widgets.
- **After:** Instant offline launch with zero mock clutter → visual editor with live preview, undo/redo, and automatic SQLite persistence → single canonical item bank combined across 1+ Study Sets with per-item Study Standard or general/IDE game modules → mouse, touch, and keyboard parity everywhere.

## 5. General and Specific UI Design

- **Visual Direction:** Adapted StudyVerse aesthetic—deep slate canvas (`#0B1120` dark / `#F8FAFC` light), crisp elevated surfaces (`#151E30` dark / `#FFFFFF` light), focused indigo primary actions (`#4F46E5` / `#6366F1`), hairline borders, zero-pill static metadata (`·` separators), and tabular numerals for all scores/timers.
- **Navigation & Views:**
  - Single-row top bar: Brand wordmark | 5 concise links (`Dashboard`, `Library`, `Games & IDE`, `Manual`, `Settings`) | Primary `Create Study Set` CTA.
  - Views: Dashboard, Study Sets Library, 3-pane Study Set Editor (Item List | Visual/JSON Editor | Live Preview), Multi-Set Study Configurator, Practice/Game Player, Game Modules & IDE, Results Summary, Settings, User Manual.

## 6. Adaptation vs. New Design

- Adapts StudyVerse's dark slate + indigo + rounded card hierarchy while removing all cloud/account/social chrome and introducing a unified studio layout (3-pane editor, distraction-free player, modular per-item game queue, sandboxed IDE, and accessible non-drag controls).

## 7. Complete Architecture Diagram

```text
+-----------------------------------------------------------------------+
|                         React UI Layer (src/components)               |
|  Dashboard | Library | 3-Pane Editor | Multi-Set Configurator | IDE   |
+-----------------------------------+-----------------------------------+
                                    |
+-----------------------------------v-----------------------------------+
|                   Application Services (src/services)                 |
|  StudySetService | Autosave/Drafts | SoundService | Import / Export   |
+-----------------+---------------------------------+-------------------+
                  |                                 |
+-----------------v-----------------+ +-------------v-------------------+
|  Shared Learning Engine           | |  Modular Game Engine            |
|  (src/engine)                     | |  (src/components/games)         |
|  Zod Schemas | Validator          | |  Study Standard (ItemPlayer)    |
|  Evaluators  | ModuleRegistry     | |  Sandboxed IDE Module Runner    |
+-----------------+-----------------+ +-------------+-------------------+
                  |                                 |
+-----------------v---------------------------------v-------------------+
|               Offline Persistence Layer (src/persistence)             |
|  SQLite Migrations | Repositories | Revision History | Backup/Restore |
|  sql.js (WASM + IndexedDB) <---> Tauri 2 Desktop (src-tauri/)         |
+-----------------------------------------------------------------------+
```

## 8. Module Responsibilities and Data Contracts

- `src/types/study.ts`: Canonical StudyVerse item types, `StudySet`, `StudyItemRecord`, `GameModuleRecord`, `StudyQueueItem`, `EvaluationResult`, `StudySessionRecord`, `UserPreferences`.
- `src/engine/schemas.ts`: Strict Zod schemas for all 8 item types, Study Set export payloads, `game_modules`, and full library backups.
- `src/engine/validator.ts`: Semantic validation (choice ID existence, blank count parity, duplicate X/Y coordinate detection, sequence ID parity).
- `src/engine/evaluator.ts`: Pure deterministic grading functions for all 8 strategies.
- `src/engine/gameRegistry.ts`: Built-in module definitions, `DEFAULT_IDE_MODULE_TEMPLATE`, compatibility checks, and multi-set queue manipulation helpers.
- `src/persistence/migrations.ts`: Idempotent versioned SQLite DDL migrations (`001_initial_schema`, `002_revisions_and_prefs`, `003_game_modules_registry`).
- `src/persistence/sqliteDatabase.ts`: `sql.js` engine wrapper with transaction helper (`runInTransaction`), IndexedDB binary persistence, and Node/test in-memory mode.
- `src/persistence/repository.ts`: Typed repository methods across `study_sets`, `study_items`, `item_revisions`, `study_sessions`, `study_attempts`, `game_sessions`, `game_results`, `game_modules`, and `user_preferences`.
- `src/services/studyService.ts`: Orchestrates autosave draft recovery, JSON import/export, and transactional backup/restore.

## 9. Specific Problems and Proposed Solutions

1. **Duplicate X/Y values in `connect_dots`:** Validator detects duplicate `x` or duplicate `y` values in `points[]` and blocks ambiguous auto-grading with clear editor errors.
2. **Unicode equivalence in `fill_blank` (`CO2` vs `CO₂`):** Unicode NFKC + subscript/superscript digit normalization runs before case-folded comparison.
3. **Selecting all options in `multiple_select`:** Formula `(TP - FP) / C` clamped `[0, 1]` guarantees picking all options when distractors exist scores `0` or penalized.
4. **Offline font/WASM loading:** `@fontsource/*` CSS + `public/sql-wasm.wasm` + `public/sql-wasm-browser.wasm` are bundled into `dist/` so zero external URLs are requested.
5. **Custom Game IDE isolation:** User `renderGame(ctx)` JavaScript executes inside `<iframe sandbox="allow-scripts">` without `allow-same-origin` or `answer_key` exposure, submitting answers via `postMessage` to `evaluateStudyItem`.
6. **Corrupt import files:** Zod validation + size checks execute before opening a SQLite transaction; any failure rolls back without touching existing tables.

## 10. Step-by-Step Implementation Sequence

1. **Milestone 1:** Offline foundation, bundled fonts, SQLite WASM + migrations + repository + Tauri 2 desktop config.
2. **Milestone 2:** Study Set management (library, search/filter/sort, create, edit, duplicate, delete, autosave + crash-recovery drafts).
3. **Milestone 3:** All 8 Study Item visual editors, JSON mode, semantic validator, live interactive previews, and canonical test fixtures.
4. **Milestone 4:** Shared grading engine + Multi-Set Configurator + Study Modes + Results screen + local progress tracking & Reset Progress.
5. **Milestone 5:** Study Standard + offline sandboxed Game Module IDE (`renderGame(ctx)`).
6. **Milestone 6:** Transactional Study Set JSON import/export + Full library backup/restore + duplicate resolution.
7. **Milestone 7:** Accessibility polish (keyboard alternatives, reduced motion, WCAG contrast, light/dark themes, responsive mobile views) + User Manual & `STORAGE_AND_RECOVERY.md`.
8. **Milestone 8:** Deterministic unit/integration tests (`npm test`), production build (`npm run build`), and offline browser verification (`playwright-cli`).

## 11. Validation and Testing Strategy

- **Unit Tests:** `evaluator.test.ts`, `validator.test.ts`, `gameRegistry.test.ts` covering every grading strategy, boundary case, and compatibility rule.
- **Integration Tests:** `repository.test.ts` executing real SQLite migrations, CRUD, revision history, transactional import rollback, full backup/restore, and progress reset.
- **End-to-End Browser Verification:** Headless Chromium via `playwright-cli` verifying zero console/network errors, item creation & reload persistence, practice grading, game completion, and responsive mobile layout.

## 12. Risk Handling, Migrations, and Rollback Approach

- **Schema Migrations:** Tracked in `schema_migrations` table; each migration runs inside a SQLite transaction so partial schema states cannot occur.
- **Backup & Import Rollback:** All multi-record writes (`restoreLibrary`, `importStudySet`, `saveStudySetWithItems`) wrap SQL statements in `BEGIN TRANSACTION ... COMMIT` with automatic `ROLLBACK` on exception, preserving prior IndexedDB state.
- **Crash Draft Recovery:** Unsaved editor mutations write immediately to a local draft buffer (`localStorage`) keyed by Study Set ID and clear only after SQLite commit succeeds.

## Shared authentication and billing integration

Reuse production Supabase authentication and StudyVerse API; no backend changes or new automated tests. Separate encrypted auth storage from account SQLite data, verify `/v1/me` and `/v1/billing/status` on startup and reconnection, and use cached effective expiry only when disconnected. Integrate existing QR Ph intent/status/reconciliation endpoints and dynamic pricing. PWA build caches only generated static application assets. Update the existing manual and confirm CORS/configuration and browser acceptance before production deployment. Offline enforcement is best-effort, not a server-signed entitlement.

## GitHub folder import implementation checkpoint

The separate `integration/offline-github-import` branch is stacked on authentication and membership. The IDE now browses a repository URL anonymously, resolves a branch to a tree, and recursively loads the selected folder as an independent, uninstalled project. Source associations are removed on migration and ignored in backups. No remote change tracking, automatic sync, or permanent GitHub connection. Private access and explicit push use a dedicated GitHub App and same-origin server broker; it requires deployment configuration and live acceptance. Current IDE supports JavaScript, JSX, CSS, JSON and HTML source; unsupported entries are reported, and a JavaScript/JSX script is required. No CI or new tests. Manual full build, browser acceptance, private permissions and native packaging remain unverified.

### Explicit push revision

Goal: publish the current independent IDE project to a user-selected repository, existing branch and folder on demand. No repository binding or persistent change metadata. The existing holographic IDE toolbar opens a push dialog; user authorization, preflight review of additions/overwrites, and confirmation precede any mutation. Server validates temporary repository- and owner-scoped push tickets, file/path limits and review digest; uses the remote tree as base; creates a single commit and performs non-forced branch update. Files outside the snapshot remain intact; remote deletions, new/empty repositories and new branches are not implemented. Change in remote head requires review again. GitHub App Contents read/write and Metadata read; all other permissions none. No changes to the shared backend, Supabase, CI or automated tests. Live write acceptance requires configured GitHub App and a disposable authorized repository.
