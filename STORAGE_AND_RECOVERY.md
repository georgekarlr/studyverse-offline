# StudyVerse Offline — Local Storage & Recovery Architecture

## 1. Offline SQLite Engine
StudyVerse Offline runs an embedded SQLite engine (`sql.js` WebAssembly compiled offline from `public/sql-wasm.wasm` / `public/sql-wasm-browser.wasm`).

- **Browser / Tauri WebView persistence:** Database binary snapshots (`db.export()`) are stored in IndexedDB (`studyverse_offline_db`, store `sqlite_store`, key `main_sqlite_v1`) after every committed write transaction.
- **Test / Node runtime:** Uses an isolated `MemoryPersistenceBackend` with zero browser storage dependencies.

## 2. Versioned Schema Migrations (`src/persistence/migrations.ts`)
Migrations execute inside SQLite transactions tracked by `schema_migrations`:
- **`001_initial_schema`:** `study_sets`, `study_items`, `study_sessions`, `study_attempts`, `game_sessions`, `game_results`.
- **`002_revisions_and_prefs`:** `item_revisions` (before-update item snapshots), `user_preferences` (theme, sound, reduced motion, timer defaults).
- **`003_game_modules_registry`:** `game_modules` (`standard` core Study Standard plus user-created custom IDE modules).
- **`004_game_module_framework`:** Adds `framework` (`vanilla`, `react`, `canvas2d`, `web_components`) to `game_modules`.

## 3. Data Separation & Transactional Integrity
- **Study Definitions vs. Learner Progress:** `study_sets` and `study_items` are stored independently from `study_sessions`, `study_attempts`, `game_sessions`, and `game_results`. Running **Settings → Reset Progress** clears learner metrics and `last_studied_at` without touching any Study Set or Game Module.
- **Atomic Writes (`runInTransaction`):** All multi-row saves, JSON imports, and full-library restores execute inside `BEGIN TRANSACTION ... COMMIT` with automatic `ROLLBACK` on error, keeping IndexedDB untouched if validation or SQL execution fails.

## 4. Crash Recovery, Revisions & Portable Backups
- **Autosave Draft Buffer:** Editor mutations immediately write a crash-recovery draft to `localStorage` (`studyverse_draft_v1_<studySetId>`) and clear it only once SQLite commits. Reopening a set with a newer draft offers one-click **Restore Draft** or **Discard**.
- **Item Revision History:** Every item modification stored via `saveStudySetAndItems` appends a prior JSON snapshot into `item_revisions`, inspectable and restorable from the editor **History** drawer.
- **Full Library Backup & Restore:** `exportFullBackup()` emits a Zod-validated JSON snapshot (`FullLibraryBackupSchema`) containing preferences, all Study Sets, items, revisions, sessions, attempts, game modules, and results. `restoreLibraryFromBackupJson()` validates schema integrity before replacing SQLite tables inside a single transaction.

## Account-scoped storage and authentication

The browser stores account workspaces under `account:<Supabase user ID>` in the existing SQLite IndexedDB store. The original unassigned snapshot is preserved and may be copied once with explicit confirmation. A separate `studyverse_offline_auth_v1` IndexedDB vault stores AES-GCM encrypted session and verified membership records using an origin-local non-extractable key. Authentication is never included in the library backup. Browser storage isolation is not a guarantee against malicious same-origin code or a device owner. Sign-out clears authentication but preserves account workspaces. A new domain has separate browser storage; use an existing library backup to transfer data across origins.

## Independent repository imports

Imported folders become ordinary local game modules. Migration 008 clears legacy GitHub source associations without deleting source or game records. New saves and backup restores ignore old GitHub metadata; the legacy nullable columns are retained for compatibility. Previously exported backups are not rewritten. No GitHub credentials, revision, baseline or synchronization records are saved with a project.

Explicit push uses only a transient in-memory project snapshot, authorization ticket and review. No destination, remote baseline or commit reference is persisted with the project, and no automatic pull or push is performed. GitHub stores the commit history in the destination repository independently.
