# Offline Study parity and Word export — 2026-11-28

Owner instruction; Agent 1 SV-A1-20261128-OFFLINE-PARITY-01. Baseline 9c65acc26f81fdb967a1ca1c68b397e7864d3a35. Online CStudyVerse remains the reference for seven active Study types and direct question numbering. Offline remains independent.

## Goals, cause, decisions, before and after
Offline previously had eight creator choices, no short_answer and only JSON export. Add Question and Answer (private exact_text expected and accepted alternatives), select the same seven formats for new-item picker and AI JSON prompt; retain Math Numeric and Connect Dots schema/runtime/import/edit/backup/export compatibility without data deletion. Preserve existing custom Game IDE and runtime; Q&A uses Standard only. No account, billing, sync, server or SQLite schema changes. Word export is independent of practice; local editor includes current snapshot, Library selects one or up to ten sets and 2,000 questions. Optional answer key default off, mixed grouping default, no repeated type labels, grouping by sets/type/both, original/custom/random order and exact matching labels. Reject invalid selected items. Offline does not store Online image attachment bytes; no network image fetch or fake media support. Preserve JSON backup.

## General and specific UI / logic
Adapt HoloSpace controls, dark/light colors, native modal and existing Study item labels. Add Word action to library cards, multi-set library toolbar and editor next to JSON. Set and type checkboxes, include/exclude, filter/search, up/down and move-to-position; local download only, unencrypted warning. Q&A editor uses question, private correct answer and equivalent text; standard player uses existing exact_text answer shape, normalization, review-at-end and after-answering modes. Existing legacy schemas and saved rows stay intact. Existing built-in Standard metadata reflects supported types on read, no schema migration. The DOCX package implementation mirrors the existing Online dependency-free OOXML/ZIP generator; adapt typed local data rather than online entitlement/download APIs.

```mermaid
flowchart TD
 A[Local editor snapshot] --> C[Shared export configuration]
 B[Account-scoped SQLite library] --> C
 C --> D[Select, group, arrange]
 D --> E[Type-specific question and reference formatting]
 E --> F[Local DOCX package]
 G[Seven active types plus legacy readers] --> H[Schema, validator, editor and Standard grading]
 H --> A
```

## Steps, verification and rollback
1. Inspect exact Online, Offline and Worker heads and coordination; claim owner-authorized Offline scope. 2. Add short_answer schema, validator, evaluator, player, picker, prompt and compatible built-in metadata. 3. Reuse local Word package and add shared export dialog and sources. 4. Update both Manual surfaces and related fixture assertions. 5. Commit by non-force exact-head CAS; verify the native production Pages deployment. 6. Record provider evidence and remaining acceptance. Rollback exact feature paths with a new CAS commit; preserve local data and compatibility for already created Q&A. Signed-in browser, real Word opening and native Tauri acceptance are separate. No unrelated Game, membership, synchronization or database changes.

## Actual release evidence

**RELEASED — verified production 2026-11-28 Manila.** Feature [3a65f6e1d4b177c35652d2ba23a561b0d036ad75](https://github.com/georgekarlr/studyverse-offline/commit/3a65f6e1d4b177c35652d2ba23a561b0d036ad75). Cloudflare project `studyverse-offline`, production deployment `72f24527-f52a-43a2-8f64-5b3ce40aca27`, exact feature hash, all five stages successful, not skipped; production alias https://offline-studyverse.ceintelly.com, deployed 2026-11-28 05:42:47.658404 UTC. Native provider configured build includes frozen-lockfile install, TypeScript check and Vite/PWA build. Automatic production builds are disabled, so this was explicitly triggered without changing project configuration. Seven active authoring types with two preserved legacy formats, local single/multi-set DOCX and editor snapshot, manuals updated. No database, Worker, membership, sync or existing game runtime changes. No separate local tests, authenticated browser export, Microsoft Word rendering or native desktop verification performed. Offline does not have Online attachment byte storage; no image import/embed parity claimed.
