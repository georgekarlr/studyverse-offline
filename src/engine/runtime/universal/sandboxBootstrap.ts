import { engineFactoryPrefix, PLAYCANVAS_BUILTIN_ID } from '../localEngineBundle';
import { workloadFields } from '../workloadMetrics';
import { buildSandboxCspPolicy, SANDBOX_CSP_POLICY, type SandboxCspOptions } from '../sandboxPolicy';

export const SANDBOX_DOCUMENT_PREFIX = `<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">`;

const MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES = 12 * 1024 * 1024;
const MAX_PLAIN_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const PLAYCANVAS_FACTORY = engineFactoryPrefix(PLAYCANVAS_BUILTIN_ID);
export const PLAYCANVAS_HEADER = '\n<meta name="studyverse-engine" content="playcanvas">';

// Fixed compiler opt-out in the prologue, before all project markup. A
// document can decline delivery, never enable a source or grant permissions.
export const METADATA_ONLY_HEADER='\n<meta name="studyverse-assets" content="metadata">';
export function acceptsAssetBytes(html:string):boolean {
  // Standard Live Test also injects a bounded console bridge before the marker.
  const head=html.slice(0,4096);
  const charset=head.indexOf('<meta charset=');
  return charset<0 || !head.endsWith(METADATA_ONLY_HEADER+'\n',charset);
}

export function fitsGuestDocumentBudget(html: string, packaged: boolean): boolean {
  return fitsUtf8Budget(html, packaged ? MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES : MAX_PLAIN_DOCUMENT_BYTES);
}

export function fitsUtf8Budget(html: string, limit: number): boolean {
  // Each UTF-16 unit needs between one and three UTF-8 bytes. Most
  // documents fit even at the upper bound, including the engine itself.
  if (html.length > limit) return false;
  if (html.length * 3 <= limit) return true;
  // Only borderline documents need an exact check. encodeInto consumes
  // whole code points. One extra input unit keeps a pair at the boundary
  // intact even if the output buffer fills in the middle of the string.
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(64 * 1024);
  let offset = 0, remaining = limit;
  while (offset < html.length) {
    const chunk = html.slice(offset, offset + buffer.length + 1);
    const {read, written} = encoder.encodeInto(chunk, buffer);
    offset += read;
    remaining -= written;
    const units = html.length - offset;
    if (units > remaining) return false;
    if (units * 3 <= remaining) return true;
  }
  return true;
}

// The fixed compiler header selects only a byte budget. Never execute the
// imported host or give the guest additional permissions based on this tag.
export function isStandaloneGuestDocument(html: unknown): html is string {
  if (typeof html !== 'string' || !html.endsWith('</script></body></html>')) return false;
  const prefix = html.startsWith(SANDBOX_DOCUMENT_PREFIX) ? SANDBOX_DOCUMENT_PREFIX :
    buildSandboxDocumentPrefix({allowWasm:true,allowWorkerBlob:true});
  if (!html.startsWith(prefix)) return false;
  const packaged = html.startsWith(PLAYCANVAS_HEADER, prefix.length);
  if (prefix!==SANDBOX_DOCUMENT_PREFIX && (!packaged || !html.includes(engineFactoryPrefix('__builtin:basis')))) return false;
  return fitsGuestDocumentBudget(html, packaged) &&
    (!packaged || html.includes(PLAYCANVAS_FACTORY));
}

// A srcdoc also inherits its parent CSP. Keep the player shell in sync
// with the exact compiler-generated WASM policy, without allowing JS eval.
export function standaloneHostPolicy(guest:string) {
  const policy=buildSandboxCspPolicy({allowWasm:true,allowWorkerBlob:true});
  return guest.startsWith(buildSandboxDocumentPrefix({allowWasm:true,allowWorkerBlob:true})) ? policy : SANDBOX_CSP_POLICY;
}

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

export function validateInlineProjectSafety(factories: readonly string[], cssTags: readonly string[]): void {
  if (factories.some(factory => /<\/script/i.test(factory)) || cssTags.some((tag) => /<\/style/i.test(tag.slice(0, -8)))) {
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
  unavailableErrorMessage = 'Game module unavailable.'
): string {
  return `const modules = {${moduleFactories.join(',\n')}}, cache = Object.create(null);
  function load(id) {
    if (Object.hasOwn(cache, id)) return cache[id].exports;
    if (!Object.hasOwn(modules, id)) throw Error(${JSON.stringify(unavailableErrorMessage)});
    const m = { exports: {} }; cache[id] = m;
    modules[id](m, m.exports, load);
    return m.exports;
  }`;
}

const TRACKED_WORKERS=`
  // SDK and direct Blob workers share one termination path. Only an SDK
  // source string gives the sandbox ownership of the constructed URL.
  const __createTrackedWorker=(()=>{
    const NativeWorker=globalThis.Worker;
    function create(scriptURL,options,owned=false) {
      const url=String(scriptURL || '');
      if (!url.startsWith('blob:')) throw Error('Only in-memory Blob Workers (blob:) are permitted inside the StudyVerse sandbox.');
      let worker;
      try {worker=new NativeWorker(url,options);}
      catch (error) {
        if (owned) URL.revokeObjectURL(url);
        throw error;
      }
      const stop=worker.terminate.bind(worker);
      function terminate(){
        if (!worker) return;
        worker=null;
        __sdkCleanups.delete(terminate);
        try {stop();} finally {if (owned) URL.revokeObjectURL(url);}
      }
      worker.terminate=terminate;
      __sdkCleanups.add(terminate);
      return worker;
    }
    if (typeof NativeWorker==='function') {
      function StudyVerseTrackedWorker(url,options){return create(url,options);}
      StudyVerseTrackedWorker.prototype=NativeWorker.prototype;
      globalThis.Worker=StudyVerseTrackedWorker;
    }
    return create;
  })();
`;

// Keep the latest menu state even if the engine loads after the dialog opens.
export const GUEST_MENU_SOURCE = `
  const __menuPause = {
    active:false,
    set(value) {
      if (typeof value!=='boolean' || this.active===value) return;
      this.active=value;
      this.changed?.(value);
    }
  };`;

export function buildGuestCleanupHostScript(workers:boolean): string {
  return `const __sdkCleanups = new Set();
  window.__STUDYVERSE_REGISTER_CLEANUP__ = fn => {
    if (typeof fn !== 'function') return;
    __sdkCleanups.add(fn);
    return () => __sdkCleanups.delete(fn);
  };
  ${workers ? TRACKED_WORKERS : ''}
  function runRegisteredSdkCleanups() {
    const pending = Array.from(__sdkCleanups).reverse();
    __sdkCleanups.clear();
    for (let i = 0; i < pending.length; i++) {
      try { pending[i](); } catch (_e) {}
    }
  }`;
}

// Release SDK users before their assets, even if the game fails during teardown.
export function buildGuestTeardownScript(assetRuntime:string):string {
  return assetRuntime
    ? 'try { runRegisteredSdkCleanups(); } finally { __disposeUniversalAssets(); }'
    : 'runRegisteredSdkCleanups();';
}

export function buildGuestPolicyAndDiagnosticsScript(options: {
  diagnosticEventType: string;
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
  if (!window.name?.endsWith(':quiet')) window.__STUDYVERSE_REPORT_DIAGNOSTIC__ = function(rawPayload) {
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
          if (m.cpuSubmissionMs===null) __pendingFrameStats.values.cpuSubmissionMs=null;
          for (const k of [...${JSON.stringify(workloadFields)},'canvasWidth','canvasHeight','animationMs','fps','frameIntervalP50Ms','frameIntervalP95Ms','worstFrameIntervalMs','longFrameCount','droppedFrames','cpuSubmissionMs','physicsMs','effectsMs','renderMs','gpuElapsedMs','gpuEstimatedBytes','reportedGpuBytes','decodedEstimatedBytes','optimizedTextures','avoidedTextureBytes','trackedBytes','resourceBudgetBytes','gpuEvictions','gpuEvictedBytes','trimmedCacheBytes']) {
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
      ${sendBlock}
      return true;
    } catch (_e) {
      return false;
    }
  };`;
}

export interface ComposeSandboxHtmlOptions {
  assetBytes?:boolean;
  playCanvas?: boolean;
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
  return `${prefix}${opts.playCanvas ? PLAYCANVAS_HEADER : ''}${opts.assetBytes===false ? METADATA_ONLY_HEADER : ''}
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
