# Boss Arena 3D — offline starter integration

## Goal and decisions

Make the existing procedural Boss Arena 3D source available as an editable, installable Study Session Game without requiring GitHub access at runtime. Upstream: [stage-1 snapshot](https://github.com/georgekarlr/studyverse-games/tree/9e54fd135433f3a3f1684f3dbf928ca2762cf7a9/study-session-games/boss-arena-3d). Keep the host's existing continuous encounter controller and current sandbox, project storage, export and installation lifecycle. No new privileged game interface, renderer dependency, binary asset support or global progression defaults.

## Before / after and cause / solution

| Before | After |
| --- | --- |
| Host already supports continuous encounter state, but users must acquire the source separately. Session IDE has no GitHub source import action. | A bundled starter opens a fresh editable seven-file Vanilla JS project, even offline. |
| Normal mode is the default for generic games. | Normal mode remains unchanged; Boss Arena instructions explicitly require immediate checking and Completion or Mastery. |
| No premium asset pipeline is implemented for this game. | Retain the original procedural WebGL 2 scene. Premium models, audio and large-asset installation remain separate. |

## Architecture and logic

```mermaid
flowchart TD
  A[Session library / framework picker] --> B[Fresh Boss Arena starter draft]
  B --> C[Existing editor and sample Live Test]
  B --> D[Existing validated save and install]
  D --> E[Configure Study Session]
  E --> F[Persistent opaque sandbox]
  F --> G[Trusted session controller and evaluator]
  G --> F
  G --> H[Existing completion recorder]
```

General logic: use normal source project validation, account-local persistence and sandbox launch. Specific logic: copy each source file into a new draft; initialize Vanilla JS and every active study type; clear the prior saved-project token; respect the existing dirty-draft guard; do not auto-install or overwrite saved games. The upstream game consumes public encounter eligibility and feedback only. The host owns grading, timer, repeat scheduling, victory authorization and official records.

## UI

Adapt existing holo-card and button design for the starter in the library and framework picker. Keep the upstream original arena-specific HUD, touch controls, quality settings and question dialogs. Show a descriptive title rather than a source filename in the selection card. Preview and production session selection retain existing controls and explicitly documented progression settings.

## Implementation and verification

1. Vendor the pinned upstream virtual source modules as an immutable starter snapshot.
2. Add a fresh draft factory and link it to the guarded authoring workflow.
3. Reuse existing save, install, launch and completion routes; no automatic install.
4. Update both manuals only for the new starter workflow.
5. Add regression coverage to the existing session authoring test suite for source validation, sandbox compilation, clone isolation and trusted victory/feedback behavior.
6. Run npm test, npm run typecheck and npm run build; manually verify WebGL 2 preview, all seven answer types, Completion/Mastery, offline restart, touch controls and saved results. Browser/device verification is required before release; no claim of premium asset completion.

## Verification evidence — 2026-12-08

- Four upstream encounter/geometry test cases executed against the pinned vendored JavaScript: **34 assertions passed** using a dependency-free isolated JavaScript harness (not the application's npm test runner).
- The host's actual module transformation and static validation functions were executed with TypeScript annotations removed: **zero diagnostics**, all seven module factories loaded, and the entry exported a callable renderSession. This is not a TypeScript check or complete sandbox document build.
- Seven synthetic public-item question forms were exercised using a minimal mock DOM and the host's answer normalizer: all seven response shapes accepted. Added a regression test using the canonical sample queue to the application test suite; that suite remains unexecuted here.
- The local environment could not resolve GitHub for a checkout and no CI workflow is active for the branch. Full npm tests, typecheck, build, GPU/shader compilation, real browser input, persistence and offline restart remain open. Do not treat isolated checks as a release acceptance result.

## Browser question-control compatibility fix — 2026-12-08

**Cause:** The existing opaque session iframe grants allow-scripts but intentionally omits allow-forms. The original game used native form submission for every answer, which a real Chromium browser blocked. The earlier mock-DOM test had manually dispatched submit events and did not expose this defect.

**Solution:** Preserve sandbox permissions; the vendored question module now uses explicit button callbacks, with Enter support for text fields and the prevented native submit event as an optional fallback. Buttons keep their existing labels and appearance. The host still owns normalization, grading and revision checks. The existing user workflow and manuals do not change. When refreshing from upstream, retain this compatibility patch until incorporated there.

**Evidence:** Three exact upstream module files were recovered and their Git blob hashes verified before the browser harness ran. After the compatibility fix, Chromium 144 in an allow-scripts-only srcdoc iframe passed all seven question types at 960×540, 390×844 and 844×390 (21 form/viewport cases), blank-response rejection, duplicate-match rejection, ordering changes, flashcard reveal, Enter-key text submission, feedback detail visibility and the missing-WebGL error message. No page errors occurred in these cases. The harness used synthetic public items and a local submission callback, not the complete host or its stylesheet.

WebGL 2 context creation failed even on a blank canvas in this container across multiple rendering configurations. Shader compilation, live 3D rendering, physical GPU performance, full npm suite, typecheck, build, persistence and offline restart remain unverified. A renderer environment failure is not a confirmed game rendering defect. Full release checks are required before merge.

## Trusted controller integration check — 2026-12-08

- Re-executed the committed direct-click regression against the repository's seven canonical sample items and actual public-item projection/answer normalizer: 21 assertions passed.
- Exercised the committed encounter state with the actual host controller, evaluator and feedback projection in an isolated JavaScript harness: 221 assertions passed. Completion: 7 attempts, pass 1, perfect eligibility, 7 recordable results. Mastery: 8 attempts (one intentional miss), pass 2, non-perfect eligibility, 7 recordable results. Premature finish, paused submissions, stale revisions, duplicate feedback, and hidden correct-answer checks passed.
- The harness removed TypeScript annotations and supplied a JSON clone substitute; it did not run the full app, its npm test runner, browser messaging or persistent storage. Added equivalent mixed-queue regression cases to the normal test suite. No user-visible behavior changed; manuals remain unchanged.
- GitHub reported the branch mergeable without conflicts before this verification commit, but repository checkout and dependency registry resolution still fail in the local environment. Release checks remain open.

## Graphics verification and review handoff

- Rechecked the local environment: Chromium still cannot create a WebGL 2 context on a blank canvas under four graphics configurations; GitHub and npm registry hostname resolution still fails.
- Independently verified both exact committed GLSL ES 300 shader strings (FNV-1a vertex 471e217b, fragment ed591bf9) using an EGL 1.5 pbuffer and OpenGL ES 3.2 Mesa 25.0.7-2 llvmpipe software renderer. Both compiled and linked successfully. A 32×32 offscreen triangle using the program, position/normal attributes and all shader uniforms produced a nonblack center pixel (26,74,110,255), black background pixel, and GL_NO_ERROR.
- This confirms shader compilation, program linking and a minimal draw in a GLES implementation, not Chromium WebGL 2, complete arena geometry/rendering, or device performance. Full npm tests, TypeScript checking, production build and database/offline lifecycle tests remain release gates.
- The PR may be reviewed without representing release approval. Do not merge on the strength of isolated tests alone. Reviewers should check out the exact PR revision in a network-enabled environment, run npm install --include=dev --no-package-lock, npm run typecheck, npm run test, npm run build, and complete the browser/device checks above. No application or manual behavior changed in this verification step.

## Release command correction and build availability

The repository intentionally omits a committed lockfile; follow README and `.npmrc`, not `npm ci`. Cloudflare Pages production build uses `npm install --include=dev --no-package-lock && npm run typecheck && npm run test && npm run build`. The preview for commit 13ff2d6 (deployment 6804e966-8617-4667-8536-a86bfb74806e) is queued/idle with all build stages unstarted; project preview branch builds are disabled. No CI or production configuration changes. Manual browser rendering and persistence acceptance remain open.

## Preview build correction — 2026-12-08

Cloudflare preview `906a4ed2-002a-4903-807e-b88039a48eaa` cloned exact revision `5ae8636` and installed dependencies successfully. Typecheck failed with TS2657 and TS1005 at lines 170 and 172 of SessionGamePracticeView.tsx. The same blob exists on main: the conditional encounter summary paragraph lacks its closing JSX expression brace. Add the missing brace; retain the existing conditional rendering, text, layout, grading and workflow. No manual changes. Full checks must rerun on the corrected revision.
