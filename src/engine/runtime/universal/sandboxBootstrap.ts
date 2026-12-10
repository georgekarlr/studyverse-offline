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
  window.__STUDYVERSE_REGISTER_CLEANUP__ = fn => {
    if (typeof fn === 'function') __sdkCleanups.add(fn);
  };
  function runRegisteredSdkCleanups() {
    const pending = Array.from(__sdkCleanups).reverse();
    __sdkCleanups.clear();
    for (let i = 0; i < pending.length; i++) {
      try { pending[i](); } catch (_e) {}
    }
  }`;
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
