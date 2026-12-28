import { buildGameRenderingPrompt, type GameVisuals, type RenderingPromptOptions } from './gameRenderingPrompt';
import { BINARY_WIRE_LIMITS, MiB } from '../../marketplace/binaryPolicy/binary-validation-budget';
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
  label: 'PlayCanvas with Vanilla JavaScript',
  supports:
    'Multi-file local ES modules (.js, .css, .json), PlayCanvas scenes and effects with WebGL 2 or WebGPU, accessible HTML controls and questions, optional studyverse/sdk utilities, pinned offline packages (PlayCanvas, @studyverse/decoders, Matter.js, Howler.js, Rapier 2D/3D WASM), and scoped on-demand assets via window.StudyVerseAssets.',
  restrictions:
    'Vanilla JS only (no JSX, TypeScript transpilation, removed React/Canvas2D/Web Components game adapters, remote CDNs, network fetches, or unregistered npm packages). Use PlayCanvas for game rendering and at most one Rapier physics variant per project.',
  rendering:
    'Mount one cohesive root inside ctx.container, pause active simulation when hidden or blocked by overlays, release held inputs on blur, and dispose all loops, listeners, GPU objects, AudioNodes, Blob URLs, and Blob Workers cleanly on teardown.',
};

export function getSessionFrameworkGuide(_framework: GameFrameworkId = 'vanilla'): SessionFrameworkGuide {
  return VANILLA_GUIDE;
}

export function buildUniversalPackageCapabilityText(options?: { isHtmlEntry?: boolean }): string {
  const packages = listRegisteredPackages();
  const nativeGraphics = new Set(['createGameRenderer', 'prepareWebGLPrograms', 'createGpuCullingBatch', 'createVisibilityQueries']);
  const sdkLines = UNIVERSAL_SDK_SERVICES
    .filter(svc => !options?.isHtmlEntry || !['bindGraphicsEngine', 'createPhysicsSleep'].includes(svc.name))
    .map((svc) => nativeGraphics.has(svc.name)
      ? `  - ${svc.name} is for existing native graphics projects only. Use PlayCanvas for new scenes.`
      : `  - \`${svc.name}\`: ${svc.summary}`).join('\n');

  if (options?.isHtmlEntry) {
    return [
      '### Offline packages and optional SDK (`index.html` profile)',
      '- Use HTML for accessible interfaces and relative ES modules for behavior. In the local external module script you may import `studyverse/sdk` and use `window.StudyVerseAssets`. Keep `window.GameSDK.module` for item access and submission. Bundled game engines require the JavaScript entry profile.',
      `- Optional StudyVerse SDK v${UNIVERSAL_SDK_VERSION} utilities available to this profile:`,
      sdkLines,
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
    '- Use PlayCanvas for game rendering. Do not mix `@dimforge/rapier2d-compat` with `@dimforge/rapier3d-compat`.',
    '- Rapier WASM packages require `await RAPIER.init()` before constructing a `World` and automatically enable narrowly scoped `wasm-unsafe-eval` CSP only when imported.',
    `- **Optional \`studyverse/sdk\` v${UNIVERSAL_SDK_VERSION}** (import only what helps; never forces a game template):`,
    sdkLines,
    '- **Registered offline package catalog**:',
    pkgLines,
  ].join('\n\n');
}

export function buildUniversalAssetCapabilityText(options: RenderingPromptOptions = {}): string {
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
    '- Combine adjacent asset slices with StudyVerseAssets.readRanges(path, ranges, {signal}). For large textures, provide authored mip chains, choose maxBytes for KTX2 output and keep a smaller fallback.',
    '- For large scenes await `window.StudyVerseAssets.loadProgressive({required,background,load,signal})` with declared path arrays. Store results in load(path,options) and forward options to the reader. Start gameplay after required assets, inspect failed and skipped counts via stage.finished, use loadedBytes and totalBytes for declared asset progress and call stage.cancel() on disposal. For large binary data use for await over StudyVerseAssets.streamBytes(path, {signal}).',
    '- Use the project asset picker to convert PLY/OFF meshes to GLB and BMP/TGA textures to PNG. Reference the converted paths.',
    '- **Supported asset extensions validated offline**:',
    formatSummary,
    '- **Format safeguards**: SVG markup is sanitized before storage; self-contained `.glb` models accept up to 8 embedded PNG or JPEG bufferView textures (`image/png`, `image/jpeg`, up to 4 MiB / 2048 px each and 32 MiB decoded RGBA in Universal projects, or 512 KiB / 1024 px / 16 MiB decoded RGBA in legacy Session assets — separate raw R8/PNG mask textures remain supported; KTX2/Basis/Draco/meshopt/WebP inside strict GLB and external URIs remain rejected); `.obj`/`.mtl` and `.stl` import directly or bake to `.glb`; `.3mf` and bounded `.usdz` inspect and convert to `.glb` in the IDE (`ModelConversionModal` converts Z-up/units cleanly); `.fbx` and `.blend` are guided through offline Blender `.glb` 2.0 export without script execution. Standalone `.ktx2`/`.dds` validate container bytes offline and require a compatible bundled GPU transcoder or WebGL extension at runtime; `.dae`, `.exr`, `.m4a`, `.aac`, `.gif`, `.apng` are rejected clearly.',
    `- **Storage quota vs active runtime memory**: Persistent CAS storage (OPFS streaming or chunked IndexedDB fallback) scales with device/browser quota while keeping safe bounds (editor working set up to ${maxDraftFiles} files, ${maxAssetMiB} MiB per resource, ${maxDraftMiB} MiB working set; Standalone raster resolution bound ${maxImageDim}x${maxImageDim} / 64 MP; Universal GLB cap 128 MiB / 8M decoded scalars / 500k scene triangles). Browser quota does not guarantee unlimited RAM/GPU VRAM: keep the active working set conservative (64–256 MiB via \`createResourceTracker\` with \`pin\`/\`unpin\`/\`invalidateGpu\`, \`createQualityHelper\` with \`notifyPaused\` & cooldown, and \`createWorldStreamer\` for zone-based streaming), unload off-screen zones, check explicit capabilities with \`detectCapabilities\` (never fall back silently to Canvas 2D), and wire cooperative context recovery via \`attachContextLossHandler\`.`,
    `- **Transfer limits** — use folder import for large projects. The offline package archive (.studyverse-package.zip) allows 2 GiB including source and metadata and 512 assets up to ${maxAssetMiB} MiB each, subject to editor limits. Bounded v2 JSON allows 64 MiB binary / 96 MiB JSON. IDE GitHub sync permits 4 MiB per binary and 24 MiB per push, with no Git LFS pointers. Compatible standalone HTML exports allow 14 MiB.`,
    `- **Marketplace** — allow at most 2 GiB per packaged game, ${BINARY_WIRE_LIMITS.count} assets totaling ${BINARY_WIRE_LIMITS.totalAssets / MiB} MiB or less and ${BINARY_WIRE_LIMITS.guest / MiB} MiB of compiled code. Check device quota and format-specific limits separately.`,
    buildGameRenderingPrompt(options),
  ].join('\n\n');
}

export function buildSessionFrameworkCapabilities(_framework: GameFrameworkId = 'vanilla', visuals?: GameVisuals): string {
  const selected = VANILLA_GUIDE;
  return [
    '## Runtime capability profile (Vanilla JavaScript)',
    `- **${selected.label}**: ${selected.supports}`,
    `- **Boundaries**: ${selected.restrictions}`,
    `**Lifecycle & rendering expectation:** ${selected.rendering}`,
    buildUniversalPackageCapabilityText({ isHtmlEntry: false }),
    buildUniversalAssetCapabilityText({ visuals, studySetup: true }),
    'Notes: Native-only session bundles target a 2 MiB inline host doc budget while bundled engine/addon documents expand up to 12 MiB.',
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
    '- Adapt to phone portrait/landscape (320px+ width, short 390px heights), tablet, desktop, IDE Dock/Window/Expand, and standalone viewport without horizontal scrolling or parent fullscreen calls; keep both center edges clear for the movable host menu.',
    '## Question, feedback, and terminal lifecycle',
    '- Model explicit `gameplay -> question -> waiting for ack -> feedback -> waiting for next ack -> gameplay`, plus pause, victory, and terminal defeat states without rebuilding the 3D/2D world after every answer.',
    '- Render questions in a centered accessible dialog (`role="dialog"`, focus trap + restore, scrollable inside short viewports) using `textContent` / safe `el()` builders (never raw `innerHTML` injection). Escape must never skip a required answer.',
    `- Capture \`state.revision\` on the rendered prompt; call \`${call}submit(answer, revision)\` at most once per pending round, lock controls cleanly, wait for newer host acknowledgment before unlocking feedback/rewards, and provide an explicit safe retry path preserving learner input on timeout/false return.`,
    `- Gate victory strictly on \`encounter.eligible\` (and perfect shortcuts only on \`encounter.perfect\`), calling \`${call}requestFinish(revision)\` once when ready. For terminal defeat (e.g. HP reaches zero in continuous mode), stop gameplay and call \`${call}requestDefeatReview(revision)\` once; once \`encounter.defeatPending\` is acknowledged, keep the run locked (no Resume, Cancel, or bypass) so the host Finish & Review flow owns closure. Voluntary exits use \`${call}requestExit(revision)\`.`,
    '## Rendering, performance and disposal',
    '- Use getPerformanceProfile for optional detail and createLoop with profile:true to mark physics, animation, effects and render work. For decorative characters use createAnimationScheduler and keep scoring, timing and collisions independent of pose updates. Clamp per-frame delta (`<= 0.05s`), reuse buffers/pools (`createObjectPool`), track decoded GPU resources with `createResourceTracker` (`pin`/`unpin`/`invalidateGpu`), stream multi-zone worlds with `createWorldStreamer`, forward priority and signal to offline decoders and provide alternate models for automatic detail with `StudyVerseAssets.createLod`, use `createLoop` (which automatically coalesces bounded p50/p95/worst frame intervals, long frames, CPU submission duration, and optional `getGpuElapsedMs` telemetry at <= 1 Hz when visible without calling `gl.getError`), and handle WebGL/WebGPU context loss cooperatively via `attachContextLossHandler` (`onStopLoop`, `onSuspendInput`, `onRestoring`, `onRebuildResources`, `onResumeLoop`, `onRestoreFailed`) without wiping study state or exposing file paths in learner UI. Return an idempotent synchronous `dispose()` cleanup releasing timers, listeners, animation frames, audio nodes, custom elements, GPU objects, released `StudyVerseAssets` leases/URLs, and Workers.',
  ].join('\n\n');
}
