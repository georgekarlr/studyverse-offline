# StudyVerse Offline

An offline-first Study Set studio, interactive practice workspace, and educational game engine powered by React, TypeScript, Tailwind CSS, bundled Fontsource typography, and local SQLite (`sql.js` WebAssembly + IndexedDB persistence) with Tauri 2 desktop packaging.

## Running Locally (Offline-Ready Web & Dev Mode)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The study runtime uses bundled local assets; sign-in, membership verification and payment operations require internet access.

## Running Automated Tests & Typecheck

```bash
npm test
npm run typecheck
```

## Production Web Build

```bash
npm run build
```

All bundled assets including `dist/sql-wasm.wasm`, `dist/sql-wasm-browser.wasm`, and local `@fontsource/*` fonts are emitted into `dist/`.

## Tauri 2 Desktop Packaging (Windows, macOS, Linux)

Prerequisites on target build machine: Rust toolchain (`rustup`), system WebView prerequisites (WebView2 on Windows, Xcode Command Line Tools on macOS, `libwebkit2gtk-4.1-dev` on Linux), and `@tauri-apps/cli` (`npm i -D @tauri-apps/cli`).

```bash
npm run tauri dev
npm run tauri build
```

This launches the native window (`src-tauri/tauri.conf.json`) or bundles `dist/` into native desktop installers with a strict offline Content Security Policy. See `STORAGE_AND_RECOVERY.md` for local SQLite schema and recovery details.

## Documented Known Limitations

1. **Container Toolchain:** The AI Studio container runs Node.js without Rust/Cargo or `@tauri-apps/cli` installed, so native `.msi`/`.dmg`/`.AppImage` Tauri binaries cannot be compiled inside this sandbox; `src-tauri/` configuration and Rust entrypoint are provided ready for native host builds.
2. **Browser Storage Quota:** In browser/WebView mode, SQLite binary snapshots persist to IndexedDB, subject to standard browser origin storage quotas (typically hundreds of MBs—more than sufficient for thousands of Study Sets). Use **Settings → Export Full Library Backup** for portable long-term archives.

## Shared StudyVerse account

Configure the same production Supabase publishable key and API URL in the frontend build environment (see `.env.example`). First sign-in and membership verification require internet access. The website at `https://offline-studyverse.ceintelly.com` reuses existing account and billing services. Confirm the Worker CORS allowlist before deployment. Study data stays local; authentication is encrypted in a separate IndexedDB vault. No backend or schema changes are included. The web production build generates a self-contained, revisioned application-shell service worker and installable manifest. The worker precaches the root launch URL, static app resources and both SQLite WASM binaries, validates response types, and serves navigation from its completed cache. First launch requires downloading its assets. Offline readiness is verified by a message from the controlling worker, not merely an existing registration. API and authorization requests are excluded. The build validates required PWA artifacts. No development service worker is registered. Registration and account recovery link to the existing online site.

### Release verification

Before merging or deploying, run `npm install --include=dev --no-package-lock`, `npm run typecheck`, `npm run test`, and `npm run build`; then check first-time sign-in, offline reopening, expiry, sign-out, account isolation, QR Ph payment confirmation and existing library recovery manually. Do not make a real production payment merely to verify the build. The integration has no new automated test files. Existing Worker source uses unrestricted CORS; confirm the deployed origin response and Supabase configuration. PWA caching is web-only; native Tauri packaging still requires native acceptance verification. Browser tabs on the same account share the SQLite snapshot; use one active editing tab to avoid conflicting writes.

## GitHub folder import and explicit push

Public repository import uses the GitHub REST API anonymously and downloads supported text files from the selected tree. Files are saved as a separate local project, without repository tracking. Private imports use a same-origin authorization broker and a dedicated GitHub App. Set the server-only GITHUB_IMPORT_CLIENT_ID, GITHUB_IMPORT_CLIENT_SECRET, GITHUB_IMPORT_TICKET_KEY (32 random bytes, base64url), and GITHUB_IMPORT_ORIGIN. Register the callback at https://offline-studyverse.ceintelly.com/auth/github/callback. The App requires Metadata(read) and Contents(read/write) for explicit push; no organization, account, enterprise, workflow or administration permissions. Use selected-repository installations and expiring user tokens. Import grants can only read; separate push grants require write authorization and current StudyVerse membership. The user or repository administrator must grant access. The broker verifies live StudyVerse membership before issuing a 10-minute encrypted, repository-scoped ticket; it never stores a GitHub token or identity in the study database. The authorization window supports a state-scoped same-origin callback channel if browser isolation removes its opener; errors remain visible and users can retry. On close, change or successful import, the browser discards the ticket and requests best-effort token revocation. GitHub may retain consent until revoked in GitHub settings. Private authorization is implemented for same-origin Pages Functions, not standalone local Express or native Tauri. The App and production host must be configured before private import works. The previous shared-server-token and broad OAuth endpoints are retired. The importer is subject to GitHub API rate limits and its file-count and byte limits.

Explicit push is available from the code editor for public or private repositories with the user's GitHub permission. Each operation chooses a repository, existing branch, folder and commit message, reviews the current editor snapshot, then confirms. The broker validates the snapshot and branch against a short-lived encrypted review, creates a tree using the existing remote tree as its base, creates one commit, and updates the branch without force. Files not included in the snapshot are preserved. Branch protection and GitHub permissions apply; empty repositories/new branches, remote deletions and automatic sync are not supported. No repository association, remote revision history or credentials are stored with the local project. The GitHub App must be configured before hosted push or private import can work.

Cloudflare Pages production binds `STUDYVERSE_API` to the existing `studyverse-hyperdrive-worker` service for the GitHub authorization membership check. The Worker continues to enforce its own authentication. The Pages Function uses the public StudyVerse HTTPS API if the binding is unavailable or a read-only verification request encounters a transport failure, non-JSON success, or retryable upstream status. The production Pages runtime enables `global_fetch_strictly_public` for the HTTPS fallback. Account denials are never retried to obtain access. Both paths use the current bearer token and require the same authoritative membership response. Sanitized diagnostics identify the failed verification endpoint and transport. Only GitHub authorization and callback paths invoke Pages Functions. The authorization endpoint provides a credential-free readiness response and returns sanitized error references without logging OAuth codes, tokens, or project source.

The OAuth callback is processed in three stages: online StudyVerse membership verification, one-time GitHub token exchange, and repository permission verification. A short-lived encrypted exchange permit binds the original owner, repository, purpose, exact session and PKCE challenge/code; a pending encrypted token is not usable for repository reads or pushes until permission is verified. The same-session pending token is revoked on failure where possible. No extra repository metadata is persisted. Errors identify the failed stage. OAuth codes are never automatically retried.

Custom single-question practice uses the immersive game host, with trusted answer overlays and a floating session menu. The iframe remains sandboxed and receives only the learner-visible item and non-sensitive viewport insets. The host never passes correct answers into the game. Device preview presets use actual CSS viewport sizes, not scaled fixed artwork. Older compiled games retain their authored internal styling; responsive source updates may be required.

## Universal game renderer

Offline uses seven active Study Item types: Flashcard, Multiple Choice, Multiple Select, Question and Answer, Fill in the Blank, Matching, and Ordering. All local entry frameworks and the HTML Module SDK share host answer validation. Compatible portable packages use the same validation with explicit host confirmation. Math Numeric and Connect Dots are retired; existing records are preserved only in full-library backups. See [implementation plan](docs/UNIVERSAL_GAME_RENDERER.md).

### Package manager policy

Use npm for installation, development, verification and build scripts. The project intentionally does not maintain a committed lockfile; `.npmrc` prevents root package-lock generation. Dependency ranges can resolve differently between installs, so verify each fresh install with typecheck, tests and production build. Do not use Bun, npm ci, --force or --legacy-peer-deps to work around dependency resolution errors.
