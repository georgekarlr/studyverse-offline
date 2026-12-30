import type {RunnableCodeOptimizer} from './runtime/runnableCodeOptimizer';
import {
  detectCrossCategoryRunnableMismatch,
  STANDARD_MANIFEST_START_MARKER,
  STANDARD_MANIFEST_END_MARKER,
  STANDARD_CONFIG_START_MARKER,
  STANDARD_CONFIG_END_MARKER,
} from './runtime/runnableCrossCategoryGuard';
import { LOCAL_GAME_RESPONSE_NORMALIZER } from './localHtmlModuleSdk';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import type {
  CanonicalStudyItem,
  GameFrameworkId,
  GameModuleFile,
  RunnableAppManifest,
  StudyItemType,
} from '../types/study';
import { compileMultiFileRuntime } from './multiFileBundler';
import type { LocalEngineBundle } from './runtime/localEngineBundle';
import type { PackageBundleId } from './runtime/localPackageBundles';
import { buildSandboxCspPolicy, type SandboxCspOptions } from './runtime/sandboxPolicy';
import { buildGuestAssetRuntimeScript } from './runtime/assets/guestAssetRuntime';
import type { AssetDescriptorEntry } from './runtime/assets/scopedAssetBroker';
import { buildGuestCleanupHostScript, PLAYCANVAS_HEADER } from './runtime/universal/sandboxBootstrap';
import {STANDARD_STANDALONE_CSS,STANDARD_STANDALONE_SETUP} from './runtime/standardStandalonePresentation';
import { RunnableAppManifestSchema } from './schemas';

export const MAX_RUNNABLE_APP_BYTES = 14 * 1024 * 1024;

export const MANIFEST_START_MARKER = STANDARD_MANIFEST_START_MARKER;
export const MANIFEST_END_MARKER = STANDARD_MANIFEST_END_MARKER;
export const CONFIG_START_MARKER = STANDARD_CONFIG_START_MARKER;
export const CONFIG_END_MARKER = STANDARD_CONFIG_END_MARKER;

const SAMPLE_BY_TYPE = new Map<StudyItemType, CanonicalStudyItem>(
  CANONICAL_SEED_FIXTURE.items.map((item) => [item.item_type, item])
);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serializeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value).replace(/<\/script>/gi, '<\\/script>');
}

export interface BuildRunnableAppOptions {
  name: string;
  bundle_name?: string | null;
  description?: string;
  framework: GameFrameworkId;
  supportedType: StudyItemType;
  files?: GameModuleFile[];
  entryFile?: string;
  sourceCode: string;
  codeOptimizer?:RunnableCodeOptimizer;
  sampleItem?: CanonicalStudyItem;
  analysis?:import('./runtime/universal/moduleGraphResolver').ResolvedModuleGraph;
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
}

export function standardRunnableHead(policy: SandboxCspOptions, playCanvas: boolean): string {
  const csp = buildSandboxCspPolicy(policy);
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta http-equiv="Content-Security-Policy" content="${csp}" />${playCanvas ? PLAYCANVAS_HEADER : ''}\n<meta charset="utf-8" />\n`;
}

export function buildRunnableAppHtml(opts: BuildRunnableAppOptions, inline?: {
  block: () => string;
  manifest: readonly AssetDescriptorEntry[];
}): string {
  const supportedType = opts.supportedType;
  const fallbackSample =
    opts.sampleItem ??
    SAMPLE_BY_TYPE.get(supportedType) ??
    CANONICAL_SEED_FIXTURE.items[1];

  const publicSamplePayload = {
    item_type: fallbackSample.item_type,
    content: fallbackSample.content,
  };

  const manifest: RunnableAppManifest = {
    format: 'studyverse-runnable-app',
    version: 1,
    name: opts.name.trim() || 'StudyVerse Game App',
    bundle_name: opts.bundle_name?.trim() || null,
    description: opts.description?.trim() || '',
    framework: opts.framework,
    supported_types: [supportedType],
    built_at: new Date().toISOString(),
  };

  const compiled = compileMultiFileRuntime({
    framework: opts.framework,
    files: opts.files,
    entryFile: opts.entryFile,
    sourceCode: opts.sourceCode,
    opaqueModuleIds: true,
    codeOptimizer:opts.codeOptimizer,
    standaloneResponsive: true,
    assetManifest:inline?.manifest,
    analysis:opts.analysis,
    packageBundles:opts.packageBundles,
  });

  const manifestBlock = `${MANIFEST_START_MARKER}<script id="studyverse-app-manifest" type="application/json">${serializeJsonForScriptTag(
    manifest
  )}</script>${MANIFEST_END_MARKER}`;

  const configBlock = `${CONFIG_START_MARKER}<script id="studyverse-runtime-config" type="application/json">${serializeJsonForScriptTag(
    {
      token: '__STANDALONE__',
      item: publicSamplePayload,
    }
  )}</script>${CONFIG_END_MARKER}`;

  const {
    entryModuleId,
    htmlEntry,
    beforeEntry,
    cssTags,
    cssMap,
    moduleFactories,
    mountCode,
    resolvedGraph,
    requiresWasm,
    requiresWorkerBlob,
  } = compiled;
  const playCanvas = resolvedGraph.requiredBundleIds.includes('playcanvas');
  const deliver=compiled.assetBytes && inline;
  const assetRuntime=resolvedGraph.assetMethods?.length===0 && !inline ? '' :
    buildGuestAssetRuntimeScript({tokenExpr:'__token',manifest:inline?.manifest,
      methods:resolvedGraph.assetMethods,basis:resolvedGraph.requiredBundleIds.includes('basis')});
  const useHost = playCanvas || requiresWorkerBlob || !!inline;
  const head = useHost
    ? standardRunnableHead({allowWasm: requiresWasm, allowWorkerBlob: requiresWorkerBlob}, playCanvas)
    : '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n';

  return `${head}${deliver ? deliver.block() : ''}
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(manifest.name)} — StudyVerse Runnable App</title>
<style>
  ${htmlEntry?'':`* { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  html, body { margin: 0; padding: 14px; background: #0f172a; color: #f8fafc; min-height: 100%; }
  button:focus-visible, input:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }`}
  #sv-standalone-banner {
    display: none;
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid #334155;
    background: #1e293b;
    color: #e2e8f0;
    font-size: 13px;
  }
  #sv-standalone-banner.visible { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
  #sv-standalone-reset {
    padding: 6px 12px;
    border-radius: 6px;
    border: 0;
    background: #4f46e5;
    color: #ffffff;
    font-weight: 600;
    cursor: pointer;
  }
  ${STANDARD_STANDALONE_CSS}
</style>
${cssTags.join('\n')}
${manifestBlock}
${configBlock}
</head>
<body>
<div id="game-root"></div>
<div id="sv-standalone-banner" role="status">
  <span id="sv-standalone-text"></span>
  <button type="button" id="sv-standalone-reset">Play Again</button>
</div>
<script>
(function() {
  var __submitted = false;
  var __cfgEl = document.getElementById('studyverse-runtime-config');
  var __cfg = {};
  try {
    __cfg = __cfgEl && __cfgEl.textContent ? JSON.parse(__cfgEl.textContent) : {};
  } catch (_e) {}

  var __token = __cfg.token || '__STANDALONE__';
  var __item = __cfg.item || {};
  var __container = document.getElementById('game-root');
  var __banner = document.getElementById('sv-standalone-banner');
  var __bannerText = document.getElementById('sv-standalone-text');
  var __resetBtn = document.getElementById('sv-standalone-reset');
  window.__STUDYVERSE_CSS__ = ${serializeJsonForScriptTag(cssMap)};
  ${STANDARD_STANDALONE_SETUP}
  ${htmlEntry?"if(__standalonePresentation)document.documentElement.classList.add('sv-html-entry');":''}

  function __reportError(err) {
    var msg = err && err.message ? err.message : String(err);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'STUDYVERSE_ERROR', token: __token, message: msg }, '*');
    } else if (__banner && __bannerText) {
      __bannerText.textContent = 'Error: ' + msg;
      __banner.classList.add('visible');
    }
  }

  function __formatArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return arg.message || String(arg);
    try { return JSON.stringify(arg); } catch (_e) { return String(arg); }
  }

  ['log', 'info', 'warn', 'error'].forEach(function(level) {
    var orig = console[level];
    console[level] = function() {
      var args = Array.prototype.slice.call(arguments);
      if (orig) orig.apply(console, args);
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'STUDYVERSE_CONSOLE',
          token: __token,
          level: level,
          text: args.map(__formatArg).join(' ')
        }, '*');
      }
    };
  });

  window.addEventListener('error', function(ev) {
    __reportError(ev.error || ev.message || 'Runtime error in runnable app');
  });

  var ctx = {
    item: __item,
    container: __container,
    submit: function(answer) {
      if (__submitted) return;
      answer = (${LOCAL_GAME_RESPONSE_NORMALIZER})(__item, answer);
      __submitted = true;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'STUDYVERSE_SUBMIT', token: __token, answer: answer }, '*');
      } else if (__banner && __bannerText) {
        __bannerText.textContent = 'Response submitted: ' + JSON.stringify(answer);
        __banner.classList.add('visible');
      }
    }
  };

  ${useHost ? buildGuestCleanupHostScript(compiled.requiresWorkerBlob) : ''}
  ${assetRuntime}
  ${deliver ? `{
    const block = document.getElementById('studyverse-inline-assets');
    __installInlineAssets(JSON.parse(block.textContent));
    block.remove();
  }` : ''}
  var __cleanupFn = null;

  function __mountApp() {
    if (typeof __cleanupFn === 'function') {
      try { __cleanupFn(); } catch (_e) {}
      __cleanupFn = null;
    }
    ${useHost ? 'runRegisteredSdkCleanups();' : ''}
    __submitted = false;
    if (__banner) __banner.classList.remove('visible');
    __container.innerHTML = '';
    try {
      var __modules = {
        ${moduleFactories.join(',\n        ')}
      };
      var __cache = {};

      function __requireFrom(_fromPath, request) {
        if (__cache[request]) return __cache[request].exports;
        var mod = { exports: {} };
        __cache[request] = mod;
        var factory = __modules[request];
        if (!factory) throw new Error('Runtime module not found: ' + request);
        factory(mod, mod.exports, function(nextReq) { return __requireFrom(request, nextReq); });
        return mod.exports;
      }

      ${beforeEntry}
      var __entryPath = ${JSON.stringify(entryModuleId)};
      var __entryExports = __requireFrom(__entryPath, __entryPath);
      ${mountCode}
    } catch (err) {
      __reportError(err);
    }
  }

  if (__resetBtn) {
    __resetBtn.addEventListener('click', ${htmlEntry?'function(){window.location.reload();}':'__mountApp'});
  }
  ${useHost ? `function __onAppPageHide(ev){
    if (ev && ev.persisted) return;
    window.removeEventListener('pagehide',__onAppPageHide);
    if (typeof __cleanupFn==='function') {try {__cleanupFn();} catch(_e) {} __cleanupFn=null;}
    runRegisteredSdkCleanups();
    ${assetRuntime ? '__disposeUniversalAssets();' : ''}
  }
  window.addEventListener('pagehide',__onAppPageHide);` : ''}
  __mountApp();
})();
</script>
</body>
</html>`;
}

export function injectItemIntoCompiledAppHtml(
  compiledHtml: string,
  publicItemPayload: unknown,
  token: string
): string {
  const startIdx = compiledHtml.indexOf(CONFIG_START_MARKER);
  const endIdx = compiledHtml.indexOf(CONFIG_END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return compiledHtml;
  }

  const replacement = `${CONFIG_START_MARKER}<script id="studyverse-runtime-config" type="application/json">${serializeJsonForScriptTag(
    {
      token,
      item: publicItemPayload,
    }
  )}</script>${CONFIG_END_MARKER}`;

  return (
    compiledHtml.slice(0, startIdx) +
    replacement +
    compiledHtml.slice(endIdx + CONFIG_END_MARKER.length)
  );
}

export function parseRunnableAppHtml(rawContent: string):
  | {
      ok: true;
      manifest: RunnableAppManifest;
      compiled_html: string;
    }
  | {
      ok: false;
      error: string;
    } {
  if (!rawContent || rawContent.trim().length === 0) {
    return { ok: false, error: 'The selected file is empty.' };
  }

  if (rawContent.length > MAX_RUNNABLE_APP_BYTES ||
      new TextEncoder().encode(rawContent).byteLength > MAX_RUNNABLE_APP_BYTES) {
    return {
      ok: false,
      error: 'Runnable application file exceeds the 14 MB safety limit.',
    };
  }

  const crossCategoryError = detectCrossCategoryRunnableMismatch(rawContent, 'standard_study');
  if (crossCategoryError) {
    return {
      ok: false,
      error: crossCategoryError,
    };
  }

  const manifestStart = rawContent.indexOf(MANIFEST_START_MARKER);
  const manifestEnd = rawContent.indexOf(MANIFEST_END_MARKER);
  if (manifestStart === -1 || manifestEnd === -1 || manifestEnd <= manifestStart) {
    return {
      ok: false,
      error:
        'Not a valid StudyVerse Runnable Application (.studyverse-app.html). Missing runnable app manifest.',
    };
  }

  const configStart = rawContent.indexOf(CONFIG_START_MARKER);
  const configEnd = rawContent.indexOf(CONFIG_END_MARKER);
  if (configStart === -1 || configEnd === -1 || configEnd <= configStart) {
    return {
      ok: false,
      error:
        'Runnable application is missing its StudyVerse runtime configuration slot.',
    };
  }

  const manifestRegion = rawContent.slice(
    manifestStart + MANIFEST_START_MARKER.length,
    manifestEnd
  );
  const scriptMatch = manifestRegion.match(
    /<script[^>]*id=["']studyverse-app-manifest["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!scriptMatch) {
    return {
      ok: false,
      error: 'Runnable application manifest script tag is missing or malformed.',
    };
  }

  let parsedJson: unknown;
  try {
    const rawJson = scriptMatch[1].replace(/<\\\/script>/gi, '</script>');
    parsedJson = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'Runnable application manifest contains invalid JSON.',
    };
  }

  const validated = RunnableAppManifestSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      error:
        validated.error.issues[0]?.message ??
        'Runnable application manifest failed validation.',
    };
  }

  const manifest: RunnableAppManifest = {
    format: validated.data.format,
    version: validated.data.version,
    name: validated.data.name,
    bundle_name: validated.data.bundle_name ?? null,
    description: validated.data.description ?? '',
    framework: validated.data.framework,
    supported_types: validated.data.supported_types,
    built_at: validated.data.built_at ?? new Date().toISOString(),
  };

  return {
    ok: true,
    manifest,
    compiled_html: rawContent,
  };
}
