import { workloadFields } from '../workloadMetrics';
import { buildSandboxCspPolicy, SANDBOX_CSP_POLICY, type SandboxCspOptions } from '../sandboxPolicy';
import { createGuestSdkModuleFactoryProperty } from './guestSdkSource';

export const SANDBOX_DOCUMENT_PREFIX = `<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">`;

export function buildSandboxDocumentPrefix(cspOptions?: SandboxCspOptions): string {
  const policy = cspOptions ? buildSandboxCspPolicy(cspOptions) : SANDBOX_CSP_POLICY;
  return `<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${policy}">`;
}

export const DEFAULT_SANDBOX_BASE_STYLE =
  '<style>html,body{margin:0;min-height:100%;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif}*{box-sizing:border-box}button:focus-visible,input:focus-visible{outline:2px solid #818cf8;outline-offset:2px}</style>';

export function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function validateInlineProjectSafety(factories: string, cssTags: readonly string[]): void {
  if (/<\/script/i.test(factories) || cssTags.some((tag) => /<\/style/i.test(tag.slice(0, -8)))) {
    throw new Error('Invalid inline sandbox project content.');
  }
}

export function buildGuestConsoleCaptureScript(consoleEventType: string, sendCall = 'send'): string {
  return `
  let consoleCount = 0;
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      if (!disposed && consoleCount < 200) {
        consoleCount++;
        const text = args
          .slice(0, 16)
          .map(v => v === null ? 'null' : typeof v === 'object' ? '[object]' : typeof v === 'function' ? '[function]' : String(v).slice(0, 2000))
          .join(' ')
          .slice(0, 2000);
        ${sendCall}(${JSON.stringify(consoleEventType)}, { level, text });
      }
      original(...args);
    };
  }`;
}

export function buildGuestModuleLoaderScript(
  moduleFactories: readonly string[],
  unavailableErrorMessage = 'Game module unavailable.',
  includeSdk = true
): string {
  const allFactories = includeSdk
    ? [...moduleFactories.filter(Boolean), createGuestSdkModuleFactoryProperty()]
    : moduleFactories.filter(Boolean);
  return `const modules = {${allFactories.join(',\n')}}, cache = Object.create(null);
  function load(id) {
    if (Object.hasOwn(cache, id)) return cache[id].exports;
    if (!Object.hasOwn(modules, id)) throw Error(${JSON.stringify(unavailableErrorMessage)});
    const m = { exports: {} }; cache[id] = m;
    modules[id](m, m.exports, load);
    return m.exports;
  }`;
}

export function buildGuestCleanupHostScript(): string {
  return `const __sdkCleanups = new Set();
  const __trackedWorkers = new Set();
  const __trackedBlobUrls = new Set();
  window.__STUDYVERSE_REGISTER_CLEANUP__ = fn => {
    if (typeof fn !== 'function') return;
    __sdkCleanups.add(fn);
    return () => __sdkCleanups.delete(fn);
  };
  window.__STUDYVERSE_TRACK_WORKER__ = w => {
    if (w && typeof w.terminate === 'function') __trackedWorkers.add(w);
    return w;
  };
  window.__STUDYVERSE_TRACK_BLOB_URL__ = url => {
    if (typeof url === 'string' && url.startsWith('blob:')) __trackedBlobUrls.add(url);
    return url;
  };
  if (typeof globalThis.Worker === 'function' && !globalThis.Worker.__studyverseWrapped) {
    const OriginalWorker = globalThis.Worker;
    const WrappedWorker = function StudyVerseTrackedWorker(scriptURL, options) {
      const urlStr = String(scriptURL || '');
      if (!urlStr.startsWith('blob:')) {
        throw new Error('Only in-memory Blob Workers (blob:) are permitted inside the StudyVerse sandbox.');
      }
      const instance = options !== undefined ? new OriginalWorker(scriptURL, options) : new OriginalWorker(scriptURL);
      __trackedWorkers.add(instance);
      const origTerminate = typeof instance.terminate === 'function' ? instance.terminate.bind(instance) : null;
      if (origTerminate) {
        instance.terminate = function() {
          __trackedWorkers.delete(instance);
          return origTerminate();
        };
      }
      return instance;
    };
    WrappedWorker.prototype = OriginalWorker.prototype;
    Object.defineProperty(WrappedWorker, '__studyverseWrapped', { value: true });
    try { globalThis.Worker = WrappedWorker; } catch (_e) {}
  }
  function runRegisteredSdkCleanups() {
    const pending = Array.from(__sdkCleanups).reverse();
    __sdkCleanups.clear();
    for (let i = 0; i < pending.length; i++) {
      try { pending[i](); } catch (_e) {}
    }
    const workers = Array.from(__trackedWorkers);
    __trackedWorkers.clear();
    for (let i = 0; i < workers.length; i++) {
      try { workers[i].terminate(); } catch (_e) {}
    }
    const blobUrls = Array.from(__trackedBlobUrls);
    __trackedBlobUrls.clear();
    for (let i = 0; i < blobUrls.length; i++) {
      if (typeof URL !== 'undefined' && URL && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(blobUrls[i]); } catch (_e) {}
      }
    }
  }`;
}

export function buildGuestPolicyAndDiagnosticsScript(options: {
  diagnosticEventType: string;
  sampleCanvasDimensions?: boolean;
  sendExpr?: string;
  policy?: Record<string, unknown>;
}): string {
  const policyJson = safeJsonForInlineScript(options.policy ?? {});
  const eventTypeLiteral = JSON.stringify(options.diagnosticEventType);
  const sendBlock = options.sendExpr
    ? `${options.sendExpr}(${eventTypeLiteral}, { payload: clean });`
    : `window.parent.postMessage({ type: ${eventTypeLiteral}, token: __token, payload: clean }, '*');`;
  return `  if (!Object.prototype.hasOwnProperty.call(window, '__STUDYVERSE_POLICY__')) {
    Object.defineProperty(window, '__STUDYVERSE_POLICY__', {
      configurable: false,
      writable: false,
      value: Object.freeze(${policyJson}),
    });
  }
  let __lastDiagPostMs = -Infinity;
  let __pendingFrameStats = null;
  window.__STUDYVERSE_REPORT_DIAGNOSTIC__ = function(rawPayload) {
    try {
      if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) return false;
      const sev = rawPayload.severity === 'warn' || rawPayload.severity === 'error' || rawPayload.severity === 'fatal' ? rawPayload.severity : 'info';
      const now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
      // Keep one small frame sample if asset telemetry used the current slot.
      // Merge it into the next informational post without raising the rate.
      if (sev === 'info' && !rawPayload.recoveryStatus && now - __lastDiagPostMs < 1000) {
        const m = rawPayload.metrics;
        if (rawPayload.stage === 'render' && m && Number.isFinite(m.fps)) {
          __pendingFrameStats = { at: now, values: {} };
          if (typeof m.memoryPressure==='boolean') __pendingFrameStats.values.memoryPressure=m.memoryPressure;
          for (const k of [...${JSON.stringify(workloadFields)},'canvasWidth','canvasHeight','animationMs','fps','frameIntervalP50Ms','frameIntervalP95Ms','cpuSubmissionMs','physicsMs','effectsMs','renderMs','gpuElapsedMs','gpuEstimatedBytes','reportedGpuBytes','decodedEstimatedBytes','optimizedTextures','avoidedTextureBytes','trackedBytes','resourceBudgetBytes','gpuEvictions','gpuEvictedBytes','trimmedCacheBytes']) {
            if (Number.isFinite(m[k])) __pendingFrameStats.values[k] = m[k];
          }
        }
        return false;
      }
      __lastDiagPostMs = now;
      const clean = {
        code: typeof rawPayload.code === 'number' || typeof rawPayload.code === 'string' ? rawPayload.code : 'unknown_error',
        stage: typeof rawPayload.stage === 'string' ? rawPayload.stage : 'render',
        severity: sev,
      };
      if (typeof rawPayload.rendererKind === 'string') clean.rendererKind = rawPayload.rendererKind;
      if (typeof rawPayload.rendererSupport === 'string') clean.rendererSupport = rawPayload.rendererSupport;
      if (typeof rawPayload.recoveryStatus === 'string') clean.recoveryStatus = rawPayload.recoveryStatus;
      if (typeof rawPayload.activeZoneId === 'string') clean.activeZoneId = rawPayload.activeZoneId;
      if (typeof rawPayload.safeNote === 'string') clean.safeNote = rawPayload.safeNote.slice(0, 240);
      if (rawPayload.metrics && typeof rawPayload.metrics === 'object' && !Array.isArray(rawPayload.metrics)) {
        clean.metrics = rawPayload.metrics;
      }
      if (sev === 'info' && __pendingFrameStats) {
        if (now - __pendingFrameStats.at <= 2000 && !Number.isFinite(clean.metrics?.fps)) {
          clean.metrics = { ...__pendingFrameStats.values, ...clean.metrics };
        }
        __pendingFrameStats = null;
      }
      ${options.sampleCanvasDimensions ? `// Older projects can report a renderer without a PlayCanvas device.
      if (clean.metrics && !(clean.metrics.canvasWidth>0 && clean.metrics.canvasHeight>0) &&
          (clean.rendererKind === 'webgl2' || clean.rendererKind === 'webgl' || clean.rendererKind === 'webgpu' || clean.rendererKind === 'canvas2d')) {
        const canvases = document.querySelectorAll('canvas');
        let largest = null, area = 0;
        for (let i = 0; i < Math.min(canvases.length, 32); i++) {
          const canvas = canvases[i], pixels = canvas.width * canvas.height;
          if (pixels > area) { largest = canvas; area = pixels; }
        }
        if (largest) clean.metrics = {...clean.metrics, canvasWidth: largest.width, canvasHeight: largest.height};
      }` : ''}
      ${sendBlock}
      return true;
    } catch (_e) {
      return false;
    }
  };`;
}

export interface ComposeSandboxHtmlOptions {
  cssTags: readonly string[];
  bodyMarkup?: string;
  baseStyle?: string;
  cspOptions?: SandboxCspOptions;
  headExtra?: string;
  scriptBody: string;
}

export function composeSandboxHtmlDocument(opts: ComposeSandboxHtmlOptions): string {
  const prefix = buildSandboxDocumentPrefix(opts.cspOptions);
  const styleTag = opts.baseStyle ?? DEFAULT_SANDBOX_BASE_STYLE;
  const body = opts.bodyMarkup ?? '<div id="game-root"></div>';
  const headExtra = opts.headExtra ? `\n${opts.headExtra}` : '';
  return `${prefix}
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${styleTag}
${opts.cssTags.join('\n')}${headExtra}
</head><body>${body}<script>
(function(){
  'use strict';
${opts.scriptBody}
})();
</script></body></html>`;
}
