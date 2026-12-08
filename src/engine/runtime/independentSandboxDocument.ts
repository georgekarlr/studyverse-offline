import { compileMultiFileRuntime, normalizeProjectFiles, validateProjectFiles } from '../multiFileBundler';
import type { LocalEngineBundles, LocalEngineSourceProject } from './localEngineProject';
import { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';
import {
  isIndependentEntryPath,
  isIndependentRuntimeCandidate,
  isIndependentSourcePath,
} from './independentFrameworkPolicy';
import { SANDBOX_CSP_POLICY } from './sandboxPolicy';
import { SESSION_CANVAS_GUEST_SOURCE } from './sessionCanvasGuest';

export const MAX_INDEPENDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const INDEPENDENT_DOCUMENT_PREFIX = `<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">`;
export type IndependentSourceOptions = LocalEngineSourceProject & LocalEngineBundles;

const INDEPENDENT_ELEMENT_GUEST_SOURCE = String.raw`
function mountIndependentElement(container, ctx, entry) {
  const ElementClass = entry.StudyIndependentElement;
  if (typeof ElementClass !== 'function' || !(ElementClass.prototype instanceof HTMLElement)) {
    throw Error('Export a named StudyIndependentElement class extending HTMLElement.');
  }
  const tag = 'study-independent-game';
  if (customElements.get(tag)) {
    throw Error('The independent element tag is reserved by StudyVerse.');
  }
  customElements.define(tag, ElementClass);
  const element = document.createElement(tag);
  if (!(element instanceof ElementClass)) {
    throw Error('Unable to construct the independent game element.');
  }
  Object.defineProperty(element, 'ctx', {
    value: ctx,
    writable: false,
    configurable: false,
    enumerable: false,
  });
  element.style.display = 'block';
  container.append(element);
  return () => element.remove();
}
`;

const INDEPENDENT_PREVIEW_CONSOLE_SOURCE = `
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
        send('STUDYVERSE_INDEPENDENT_CONSOLE', { level, text });
      }
      original(...args);
    };
  }
`;

export function buildIndependentSandboxDocument(
  source: IndependentSourceOptions,
  token: string,
  captureConsole = false
): string {
  if (!isIndependentRuntimeCandidate(source.framework) || !token) {
    throw new Error('Unsupported independent runtime framework or missing token.');
  }
  const react = source.framework === 'react';
  const canvas2d = source.framework === 'canvas2d';
  const webComponents = source.framework === 'web_components';

  const project = normalizeProjectFiles(source.framework, source.files, source.entryFile, source.sourceCode);
  if (
    !isIndependentEntryPath(source.framework, project.entryFile) ||
    project.files.some((f) => !isIndependentSourcePath(source.framework, f.path))
  ) {
    throw new Error('Invalid source files for the selected independent runtime.');
  }
  if (
    validateProjectFiles(
      source.framework,
      project.files,
      project.entryFile,
      Boolean(source.threeBundle),
      Boolean(source.babylonBundle)
    ).some((d) => d.severity === 'error')
  ) {
    throw new Error('Fix independent game project diagnostics before running.');
  }

  const compiled = compileMultiFileRuntime({
    ...source,
    files: project.files,
    entryFile: project.entryFile,
    opaqueModuleIds: true,
  });
  const factories = compiled.moduleFactories.join(',\n');
  if (/<\/script/i.test(factories) || compiled.cssTags.some((tag) => /<\/style/i.test(tag.slice(0, -8)))) {
    throw new Error('Invalid inline independent project content.');
  }

  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const html = `${INDEPENDENT_DOCUMENT_PREFIX}
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;min-height:100%;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif}*{box-sizing:border-box}button:focus-visible,input:focus-visible{outline:2px solid #818cf8;outline-offset:2px}</style>
${compiled.cssTags.join('\n')}
</head><body><div id="game-root"></div>${compiled.reactRuntimeScript}<script>
(function(){
  'use strict';
  const token = ${json(token)}, version = ${INDEPENDENT_PROTOCOL_VERSION}, container = document.getElementById('game-root');
  let state = null, started = false, disposed = false, cleanup = null, renderUpdate = null, canvasRuntime = null;
  let nextReqId = 1;
  ${canvas2d ? SESSION_CANVAS_GUEST_SOURCE : ''}
  ${webComponents ? INDEPENDENT_ELEMENT_GUEST_SOURCE : ''}
  ${compiled.reactHelpers}
  const listeners = new Set();
  const send = (type, fields = {}) => window.parent.postMessage({ version, token, type, ...fields }, '*');
  const sendReq = (type, fields = {}) => {
    if (disposed || !state) return false;
    const requestId = nextReqId++;
    send(type, { requestId, ...fields });
    return true;
  };
  const report = error => send('STUDYVERSE_INDEPENDENT_ERROR', { message: String(error && error.message || error).slice(0, 1000) });
  ${captureConsole ? INDEPENDENT_PREVIEW_CONSOLE_SOURCE : ''}
  function close() {
    if (disposed) return;
    disposed = true;
    listeners.clear();
    window.removeEventListener('message', receive);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('pagehide', close);
    try { if (typeof cleanup === 'function') cleanup(); } catch (e) { report(e); }
    finally { canvasRuntime?.dispose(); }
    container.replaceChildren();
    send('STUDYVERSE_INDEPENDENT_DISPOSED');
  }
  function onError(e) { report(e.error || e.message); }
  function onRejection(e) { report(e.reason); }
  const ctx = Object.freeze({
    container,
    getState: () => state ? structuredClone(state) : null,
    subscribe(listener) {
      if (disposed || typeof listener !== 'function') throw Error('Invalid subscription.');
      listeners.add(listener);
      if (state) listener(structuredClone(state));
      return () => listeners.delete(listener);
    },
    requestSaveCheckpoint: gameState => sendReq('STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT', { state: gameState }),
    requestExit: () => sendReq('STUDYVERSE_INDEPENDENT_REQUEST_EXIT')
  });
  window.__STUDYVERSE_CSS__ = ${json(compiled.cssMap)};
  const modules = {${factories}}, cache = Object.create(null);
  function load(id) {
    ${react ? "if(id==='__builtin:react')return window.React; if(id==='__builtin:react-dom'||id==='__builtin:react-dom/client')return window.ReactDOM;" : ''}
    if (Object.hasOwn(cache, id)) return cache[id].exports;
    if (!Object.hasOwn(modules, id)) throw Error('Independent game module unavailable.');
    const m = { exports: {} }; cache[id] = m;
    modules[id](m, m.exports, load);
    return m.exports;
  }
  function receive(event) {
    const d = event.data;
    if (event.source !== window.parent || !d || d.token !== token || d.version !== version || disposed) return;
    if (d.type === 'STUDYVERSE_INDEPENDENT_DISPOSE') { close(); return; }
    if (d.type !== 'STUDYVERSE_INDEPENDENT_STATE' || !d.state || d.state.version !== version || !Number.isSafeInteger(d.state.worldRevision) || (state && d.state.worldRevision < state.worldRevision)) return;
    state = structuredClone(d.state);
    try {
      if (!started) {
        started = true;
        const entry = load(${json(compiled.entryModuleId)});
        ${react ? `if (typeof entry.IndependentGame !== 'function') throw Error('Export a named IndependentGame component from the React entry.');
        const root = ReactDOM.createRoot(container, { onUncaughtError: report });
        cleanup = () => root.unmount();
        let ready = false;
        const actions = Object.freeze({
          requestSaveCheckpoint: ctx.requestSaveCheckpoint,
          requestExit: ctx.requestExit
        });
        function IndependentRoot({ snapshot }) {
          React.useEffect(() => { if (!ready && !disposed) { ready = true; send('STUDYVERSE_INDEPENDENT_STARTED'); } }, []);
          return React.createElement(entry.IndependentGame, { state: snapshot, actions });
        }
        renderUpdate = () => root.render(React.createElement(IndependentRoot, { snapshot: structuredClone(state) }));
        renderUpdate();` : webComponents ? `cleanup = mountIndependentElement(container, ctx, entry);
        send('STUDYVERSE_INDEPENDENT_STARTED');` : `if (typeof entry.renderIndependent !== 'function') throw Error('Export renderIndependent(ctx) from the game entry.');
        ${canvas2d ? 'canvasRuntime = createSessionCanvas(container, report);' : ''}
        cleanup = entry.renderIndependent(${canvas2d ? 'Object.freeze({...ctx, ...canvasRuntime.api})' : 'ctx'});
        if (cleanup !== undefined && typeof cleanup !== 'function') throw Error('renderIndependent must return a cleanup function or nothing.');
        send('STUDYVERSE_INDEPENDENT_STARTED');`}
      } else {
        if (renderUpdate) renderUpdate();
        for (const listener of [...listeners]) listener(structuredClone(state));
      }
    } catch (e) { report(e); }
  }
  window.addEventListener('message', receive);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('pagehide', close, { once: true });
  send('STUDYVERSE_INDEPENDENT_READY');
})();
</script></body></html>`;

  if (new TextEncoder().encode(html).byteLength > MAX_INDEPENDENT_DOCUMENT_BYTES) {
    throw new Error('Independent runtime exceeds the 2 MiB document budget.');
  }
  return html;
}
