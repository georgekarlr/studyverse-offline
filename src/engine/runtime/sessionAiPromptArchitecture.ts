import type { GameFrameworkId } from '../../types/study';
import {
  getUniversalAssetCapabilities,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
  UNIVERSAL_ASSET_MAX_IMAGE_PIXELS,
  UNIVERSAL_ASSET_MAX_TEXT_BYTES,
} from './assets/assetFormatRegistry';
import { UNIVERSAL_PROJECT_DRAFT_BUDGET } from './assets/universalSessionDraft';
import { listRegisteredPackages } from './universal/packageRegistry';
import { UNIVERSAL_SDK_SERVICES, UNIVERSAL_SDK_VERSION } from './universal/universalSdkContract';

/** Shared authoring guidance generated dynamically from the live capability registries. */
interface SessionFrameworkGuide {
  label: string;
  supports: string;
  restrictions: string;
  rendering: string;
}

const VANILLA_GUIDE: SessionFrameworkGuide = {
  label: 'Vanilla JavaScript (DOM / Canvas 2D / WebGL2 / Shadow DOM / Custom Elements)',
  supports:
    'Multi-file local ES modules (.js, .css, .json), DOM/Shadow DOM/native custom elements, Canvas 2D, WebGL2 (plus conditional WebGPU), optional studyverse/sdk utilities, pinned offline packages (Three.js + curated addons, Babylon.js + loaders/GUI/materials, PixiJS, Matter.js, Howler.js, Rapier 2D/3D WASM), and scoped on-demand assets via window.StudyVerseAssets.',
  restrictions:
    'Vanilla JS only (no JSX, TypeScript transpilation, removed React/Canvas2D/Web Components game adapters, remote CDNs, network fetches, or unregistered npm packages). Choose at most one 3D WebGL engine and at most one Rapier physics variant per project.',
  rendering:
    'Mount one cohesive root inside ctx.container, pause active simulation when hidden or blocked by overlays, release held inputs on blur, and dispose all loops, listeners, GPU objects, AudioNodes, Blob URLs, and Blob Workers cleanly on teardown.',
};

export function getSessionFrameworkGuide(_framework: GameFrameworkId = 'vanilla'): SessionFrameworkGuide {
  return VANILLA_GUIDE;
}

export function buildUniversalPackageCapabilityText(options?: { isHtmlEntry?: boolean }): string {
  const packages = listRegisteredPackages();
  const sdkLines = UNIVERSAL_SDK_SERVICES.map((svc) => `  - \`${svc.name}\`: ${svc.summary}`).join('\n');

  if (options?.isHtmlEntry) {
    return [
      '### Offline packages and optional SDK (`index.html` profile)',
      '- Static `index.html` + `./main.js` uses native browser APIs directly (DOM, Canvas 2D, WebGL2, Web Audio) and relative ES modules. Pinned bundled packages (`three`, `@babylonjs/core`, `pixi.js`, `matter-js`, `howler`, `@dimforge/rapier*-compat`) require a `.js` entry profile rather than an `index.html` entry.',
      `- Optional inline \`studyverse/sdk\` v${UNIVERSAL_SDK_VERSION} utilities remain compatible in \`.js\` entry projects; select only what your concept needs without asking the user to pick frameworks or engines.`,
    ].join('\n');
  }

  const pkgLines = packages
    .map((pkg) => {
      const entrypoints = Object.entries(pkg.exportMap)
        .map(([sub, names]) => {
          const id = sub === '.' ? pkg.name : `${pkg.name}/${sub.slice(2)}`;
          const preview = names.length > 10 ? `${names.slice(0, 10).join(', ')}, … (${names.length} total)` : names.join(', ');
          return `${id} (${preview})`;
        })
        .join('; ');
      const notes: string[] = [];
      if (pkg.peerDependencies.length) notes.push(`auto-loads peer: ${pkg.peerDependencies.join(', ')}`);
      if (pkg.mutuallyExclusiveGroup) notes.push(`exclusive group: ${pkg.mutuallyExclusiveGroup}`);
      if (pkg.webgpuSupport === 'conditional') notes.push('conditional WebGPU');
      if (pkg.workerSupport === 'optional_blob') notes.push('supports in-memory Blob Worker');
      if (pkg.limitations.length) notes.push(`notes: ${pkg.limitations[0]}`);
      return `- **${pkg.name}@${pkg.version}** (${pkg.license}): ${pkg.summary} Entrypoints: ${entrypoints}.${notes.length ? ` [${notes.join(' | ')}]` : ''}`;
    })
    .join('\n');

  return [
    '### Pinned offline dependencies & optional `studyverse/sdk` (code-resolved)',
    '- Write standard ES `import` statements; StudyVerse resolves supported local packages automatically from your code and generates deterministic dependency locks with zero CDN calls or user engine checkboxes.',
    '- Do NOT mix `three` and `@babylonjs/core` (including Babylon loaders/gui/materials) in the same project, and do NOT mix `@dimforge/rapier2d-compat` with `@dimforge/rapier3d-compat`.',
    '- Rapier WASM packages require `await RAPIER.init()` before constructing a `World` and automatically enable narrowly scoped `wasm-unsafe-eval` CSP only when imported.',
    `- **Optional \`studyverse/sdk\` v${UNIVERSAL_SDK_VERSION}** (import only what helps; never forces a game template):`,
    sdkLines,
    '- **Registered offline package catalog**:',
    pkgLines,
  ].join('\n\n');
}

export function buildUniversalAssetCapabilityText(): string {
  const caps = getUniversalAssetCapabilities();
  const byCategory = new Map<string, string[]>();
  for (const cap of caps) {
    const list = byCategory.get(cap.category) ?? [];
    const tag = cap.browserVerified ? `.${cap.extension}` : `.${cap.extension} (header/transcoder needed)`;
    list.push(tag);
    byCategory.set(cap.category, list);
  }
  const formatSummary = Array.from(byCategory.entries())
    .map(([cat, exts]) => `- **${cat}**: ${exts.join(', ')}`)
    .join('\n');

  const maxAssetMiB = Math.round(UNIVERSAL_ASSET_MAX_FILE_BYTES / (1024 * 1024));
  const maxTextMiB = Math.round(UNIVERSAL_ASSET_MAX_TEXT_BYTES / (1024 * 1024));
  const maxDraftFiles = UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles;
  const maxDraftMiB = Math.round(UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes / (1024 * 1024));
  const maxImageDim = Math.round(Math.sqrt(UNIVERSAL_ASSET_MAX_IMAGE_PIXELS));

  return [
    '### Scoped local project assets (`window.StudyVerseAssets`) & quota vs runtime capacity',
    '- Attach project resources via IDE Explorer using canonical relative paths (e.g. `assets/sprite.png`, `models/hero.glb`, `audio/hit.ogg`). Never fetch external URLs or assume filesystem paths via `fetch()` — request project assets exclusively through `window.StudyVerseAssets`.',
    '- **On-demand async API (recommended across all categories)**: `window.StudyVerseAssets.list()`, `has(path)`, `getMediaType(path)`, `getMetadata(path)`, `resolvePath(basePath, relativeUri)`, `await getObjectUrl(path)`, `await readArrayBuffer(path)`, `await readBytes(path)`, `await readRange(path, offset, length, opts?)`, `await readText(path)`, `await readJson(path)`, `acquireLease(path)` / `releaseLease(tokenOrPath)`, `pin(path)` / `unpin(path)`, and `release(path)`. Requests coalesce identically per kind/path/range with independent `AbortSignal` support, scoped to the launched project revision with at most 4 concurrent transfers, 64 MiB combined in flight, ' +
      `${maxTextMiB} MiB max text read, and a 30s timeout. Acquire or pin active-scene assets while decoding/rendering, release/unpin off-screen URLs so bounded LRU eviction can reclaim cache safely, and handle rejections cleanly.`,
    '- Use the platform Graphics menu. Never generate a second quality selector. Bundled Three.js setAnimationLoop, Babylon.js runRenderLoop and private PixiJS tickers support automatic frame caps. Use elapsed time for movement. For custom loops use createLoop and observeViewport from studyverse/sdk. Use only one resolution multiplier and dispose both helpers on exit.',
    '- For live, adjustable effects use registerGraphicsEffects from studyverse/sdk with shadows (off/low/medium/high) and/or antiAliasing (off/low/high) callbacks. Handle null by restoring defaults, register only supported effects, and call the returned unregister function on cleanup. Use a configurable post-processing pass for live anti-aliasing.',
    '- For GPU resources, pair each createResourceTracker acquire or retain with release. Pass category: "gpu", bytes and a disposer for raw handles. Reacquire after release because idle resources can be unloaded. For disposable GPU-only zone assets, use createWorldStreamer with manageGpuAssets: true, gpuBytes(path) and getResource(path), omitting releaseAsset.',
    '- For large scenes await StudyVerseAssets.loadProgressive({required,background,load,signal}) with declared path arrays. Store results in load(path,options) and forward options to the reader. Start gameplay after required assets, handle optional failures via stage.finished and cancel on disposal. Use loadTextureBitmap for scalable raster maps and close bitmaps after use. Keep exact sizes for atlases, pixel art and data maps with {original:true}.',
    '- For larger worlds use the SDK. Call predictNext on the createWorldStreamer instance for adjacent areas. Batch repeated objects with createInstanceBatch. Choose SIMD only when supportsWasmSimd() succeeds and keep a scalar fallback.',
    '- Use the project asset picker to convert PLY/OFF meshes to GLB and BMP/TGA textures to PNG. Reference the converted paths. For declared WebAssembly use await StudyVerseAssets.compileWasm(path) or await StudyVerseAssets.instantiateWasm(path, imports) for {module, instance}. Published modules allow 16 MiB each and 256 MiB combined, with explicit memory maxima and no shared memory. Pass {qualityHelper} to createLoop for automatic frame sampling and use qualityHelper.subscribe to apply graphics changes. Stream large data with for await over StudyVerseAssets.streamBytes(path, {signal}). Use StudyVerseAssets.createLod(levels, {load,show,unload}) with ascending {distance,path} levels from zero, update(distance,tier) and dispose(). For supported GPUs await StudyVerseAssets.loadDds(gl,path,{maxSize}) with a fallback texture. Directly call StudyVerseAssets.runWasm(path, exportName, args) for self-contained numeric work without imports. Release unused resources.',
    '- **Supported asset extensions validated offline**:',
    formatSummary,
    '- **Format safeguards**: SVG markup is sanitized before storage; self-contained `.glb` models accept up to 8 embedded PNG or JPEG bufferView textures (`image/png`, `image/jpeg`, up to 4 MiB / 2048 px each and 32 MiB decoded RGBA in Universal projects, or 512 KiB / 1024 px / 16 MiB decoded RGBA in legacy Session assets — separate raw R8/PNG mask textures remain supported; KTX2/Basis/Draco/meshopt/WebP inside strict GLB and external URIs remain rejected); `.obj`/`.mtl` and `.stl` import directly or bake to `.glb`; `.3mf` and bounded `.usdz` inspect and convert to `.glb` in the IDE (`ModelConversionModal` converts Z-up/units cleanly); `.fbx` and `.blend` are guided through offline Blender `.glb` 2.0 export without script execution. Standalone `.ktx2`/`.dds` validate container bytes offline and require a compatible bundled GPU transcoder or WebGL extension at runtime; `.dae`, `.exr`, `.m4a`, `.aac`, `.gif`, `.apng` are rejected clearly.',
    `- **Storage quota vs active runtime memory**: Persistent CAS storage (OPFS streaming or chunked IndexedDB fallback) scales with device/browser quota while keeping safe bounds (editor working set up to ${maxDraftFiles} files, ${maxAssetMiB} MiB per resource, ${maxDraftMiB} MiB working set; Standalone raster resolution bound ${maxImageDim}x${maxImageDim} / 64 MP; Universal GLB cap 128 MiB / 8M decoded scalars / 500k scene triangles). Browser quota does not guarantee unlimited RAM/GPU VRAM: keep the active working set conservative (64–256 MiB via \`createResourceTracker\` with \`pin\`/\`unpin\`/\`invalidateGpu\`, \`createQualityHelper\` with \`notifyPaused\` & cooldown, and \`createWorldStreamer\` for zone-based streaming), unload off-screen zones, check explicit capabilities with \`detectCapabilities\` (never fall back silently to Canvas 2D), and wire cooperative context recovery via \`attachContextLossHandler\`.`,
  ].join('\n\n');
}

export function buildSessionFrameworkCapabilities(_framework: GameFrameworkId = 'vanilla'): string {
  const selected = VANILLA_GUIDE;
  return [
    '## Runtime capability profile (Vanilla JavaScript)',
    `- **${selected.label}**: ${selected.supports}`,
    `- **Boundaries**: ${selected.restrictions}`,
    `**Lifecycle & rendering expectation:** ${selected.rendering}`,
    buildUniversalPackageCapabilityText({ isHtmlEntry: false }),
    buildUniversalAssetCapabilityText(),
    'Notes: Native-only session bundles target a 2 MiB inline host doc budget while bundled engine/addon documents expand up to 12 MiB; larger projects transfer cleanly via `.studyverse-package.zip` (up to 512 MiB archive / 512 assets / 64 MiB per asset), bounded v2 JSON (64 MiB binary / 96 MiB JSON), or GitHub import/pull/push (4 MiB per binary asset, 24 MiB total push; Git LFS pointers rejected). Standalone `.html` export (14 MiB limit) remains available for compatible self-contained builds.',
  ].join('\n\n');
}

/** Boss Arena-inspired composable architecture, adaptable to any concept. */
export function buildSessionArchitectureGuide(_framework: GameFrameworkId = 'vanilla'): string {
  const call = 'ctx.';
  return [
    '## Composable architecture and responsibilities (Boss Arena 3D reference pattern)',
    'Use this architecture as a clean composable pattern without copying Boss Arena themes, combat, or forced templates. Separate host-owned academic state from guest-owned game state. Data flow: host snapshot -> study controller -> pure game state -> renderer/HUD; input -> input controller -> gameplay actions -> pure game state; explicit answer -> host submit -> acknowledged snapshot -> feedback -> next/return to gameplay. Game settings configure input, camera, audio, and presentation only; they must never alter host grading or progress.',
    '- Entry/composition root (`src/main.js`): initialize dependencies, mount once inside `ctx.container`, subscribe cleanly, coordinate overlays and one update loop, and expose synchronous `dispose()`. Keep it thin.\n- Pure game state (`src/game-state.js`): explicit phases, abstract game resources, eligibility gates, clamped state transitions.\n- Mechanics (`src/mechanics.js`): movement, collisions, cooldowns, rules or puzzles kept pure and decoupled from DOM/host.\n- Study controller (`src/study-flow.js`): tracks `state.revision`, pending acknowledgments, timeouts/retries, and question/feedback transitions.\n- Input controller (`src/controls.js`) & settings (`src/control-settings.js`): normalize keyboard, pointer, touch, and capture (`createInput` or custom listeners), releasing held keys/pointers on blur/visibility/overlay changes.\n- Renderer (`src/renderer.js`) & HUD/dialogs (`src/hud.js`, `src/questions.js`, `src/menu.js`): render snapshots only; keep CSS modular in `src/styles.css` and never hardcode filenames or debug paths in learner UI.',
    '## Gameplay controller, settings and layout',
    '- Provide keyboard + multi-pointer/touch controls tailored to the concept (on-screen controls only where helpful, ~44–48 CSS px touch targets), handle `pointercancel`/`lostpointercapture`/`blur`/`visibilitychange`, and pause game time/actions whenever an overlay or host pause state (`state.encounter.paused`) is active.',
    '- Keep controller/accessibility settings local to the run (hand layout, sensitivity, opacity/scale, reduced motion honor, audio volume/mute unlocked after user gesture) with Restore Defaults and zero `localStorage`/`IndexedDB` writes.',
    '- Adapt to phone portrait/landscape (320px+ width, short 390px heights), tablet, desktop, IDE Dock/Window/Expand, and standalone viewport without horizontal scrolling or parent fullscreen calls; keep the host floating control area at right-center unobstructed.',
    '## Question, feedback, and terminal lifecycle',
    '- Model explicit `gameplay -> question -> waiting for ack -> feedback -> waiting for next ack -> gameplay`, plus pause, victory, and terminal defeat states without rebuilding the 3D/2D world after every answer.',
    '- Render questions in a centered accessible dialog (`role="dialog"`, focus trap + restore, scrollable inside short viewports) using `textContent` / safe `el()` builders (never raw `innerHTML` injection). Escape must never skip a required answer.',
    `- Capture \`state.revision\` on the rendered prompt; call \`${call}submit(answer, revision)\` at most once per pending round, lock controls cleanly, wait for newer host acknowledgment before unlocking feedback/rewards, and provide an explicit safe retry path preserving learner input on timeout/false return.`,
    `- Gate victory strictly on \`encounter.eligible\` (and perfect shortcuts only on \`encounter.perfect\`), calling \`${call}requestFinish(revision)\` once when ready. For terminal defeat (e.g. HP reaches zero in continuous mode), stop gameplay and call \`${call}requestDefeatReview(revision)\` once; once \`encounter.defeatPending\` is acknowledged, keep the run locked (no Resume, Cancel, or bypass) so the host Finish & Review flow owns closure. Voluntary exits use \`${call}requestExit(revision)\`.`,
    '## Rendering, performance and disposal',
    '- Clamp per-frame delta (`<= 0.05s`), reuse buffers/pools (`createObjectPool`), track decoded GPU resources with `createResourceTracker` (`pin`/`unpin`/`invalidateGpu`), stream multi-zone worlds safely with `createWorldStreamer`, use `createLoop` (which automatically coalesces bounded p50/p95/worst frame intervals, long frames, CPU submission duration, and optional `getGpuElapsedMs` telemetry at <= 1 Hz when visible without calling `gl.getError`), and handle WebGL/WebGPU context loss cooperatively via `attachContextLossHandler` (`onStopLoop`, `onSuspendInput`, `onRestoring`, `onRebuildResources`, `onResumeLoop`, `onRestoreFailed`) without wiping study state or exposing file paths in learner UI. Return an idempotent synchronous `dispose()` cleanup releasing timers, listeners, animation frames, audio nodes, custom elements, GPU objects, released `StudyVerseAssets` leases/URLs, and Workers.',
  ].join('\n\n');
}
