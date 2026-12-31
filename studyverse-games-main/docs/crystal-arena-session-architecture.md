# Session implementation notes

The new runtime is independent from the Standard Study module. The host controls item projection, answer validation, feedback, deadline and progression. The session request adapter locks one revision-bound request and reconciles host snapshots before retry. The question registry builds mode specifications and serializers; crystal ownership and holder placement are shared and transactional. Adaptive layout selects existing baked radii and keeps mobility and the GPU backend resident. The original wave/ball timing is retained across question boundaries, with obsolete in-flight effects retired. The renderer displays complete baked models and clips; it does not own study responses.

New assets are authored offline in the session asset generator; the complete holder, central crystal (with pedestal) and carried collectible are separate logical objects. Pose palettes contain baked readiness, golden completion, float and transition curves. Retire/emerge samples drive whole-object presentation, while the copied transfer curve handles ownership changes. All required copied and new variants load at startup, excluding the removed pillar package and its six variants. The open perimeter retains the existing floor seals and facets. Rendering uses a single immutable Medium configuration (75% resolution scale, 1.2-million-pixel cap, 512 shadow map refreshed every second rendered frame, lower-detail scenery and screen-coverage-based actor mesh selection). Native-resolution DOM UI and world-label positioning remain independent of the canvas backing size; frame and GPU timing are diagnostic only, not quality inputs; only layout-dependent draw commands and lighting/shadow cache change at question transitions.

Runtime package contents should be imported as a Study Session game, not as the original Standard Study HTML entry. Only the game metadata, source and offline assets are inside the import folder; documentation, tests and asset authoring tools are maintained at repository level. The Vanilla Session IDE accepts JavaScript, CSS and JSON source, plus registered assets; Markdown and Node .mjs files are not valid session source. The former single-question entry and contract were removed from the copy. No changes to StudyVerse Offline, Boss Arena or the Standard Study Crystal Arena are required.

## Regression command

From the repository root, use Node with ES module support:
```sh
node --experimental-default-type=module --test tests/crystal-arena-session.test.mjs
```

The tests verify data and simulation invariants. The actual StudyVerse module compiler, mobile touch/visual presentation, real WebGL 2 startup/context restore, full session execution and device performance must be tested in the application. Mock/structural tests are not a substitute.

Verification hardening: pending requests are superseded by host navigation, stale modal submissions are rejected against the displayed revision, and final-state hazard indicators are disabled. Host compiler defaults are assigned in the function body to avoid named import rewriting limitations.

Rendering hot paths reuse frustum planes, culling bounds, grouped command lists, label membership and palette scratch buffers. Viewport measurements are cached until resize, with direct reads when ResizeObserver is unavailable. Frame percentiles are computed on diagnostic reads instead of every frame; GPU queries sample periodically and reuse query objects. These optimizations preserve the existing fixed Medium configuration and visual behavior.
