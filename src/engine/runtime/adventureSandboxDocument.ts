import { compileMultiFileRuntime, normalizeProjectFiles, validateProjectFiles } from '../multiFileBundler';
import type { LocalEngineBundles, LocalEngineSourceProject } from './localEngineProject';
import { ADVENTURE_PROTOCOL_VERSION } from './adventureProtocol';
import {
  isAdventureEntryPath,
  isAdventureRuntimeCandidate,
  isAdventureSourcePath,
} from './adventureFrameworkPolicy';
import { SANDBOX_CSP_POLICY } from './sandboxPolicy';
import { SESSION_CANVAS_GUEST_SOURCE } from './sessionCanvasGuest';

export const MAX_ADVENTURE_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const ADVENTURE_DOCUMENT_PREFIX = `<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">`;
export type AdventureSourceOptions = LocalEngineSourceProject & LocalEngineBundles;

const ADVENTURE_ELEMENT_GUEST_SOURCE = String.raw`
function mountAdventureElement(container, ctx, entry) {
  const ElementClass = entry.StudyAdventureElement;
  if (typeof ElementClass !== 'function' || !(ElementClass.prototype instanceof HTMLElement)) {
    throw Error('Export a named StudyAdventureElement class extending HTMLElement.');
  }
  const tag = 'study-adventure-game';
  if (customElements.get(tag)) {
    throw Error('The adventure element tag is reserved by StudyVerse.');
  }
  customElements.define(tag, ElementClass);
  const element = document.createElement(tag);
  if (!(element instanceof ElementClass)) {
    throw Error('Unable to construct the adventure element.');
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

const ADVENTURE_PREVIEW_CONSOLE_SOURCE = `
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
        send('STUDYVERSE_ADVENTURE_CONSOLE', { level, text });
      }
      original(...args);
    };
  }
`;

export function buildAdventureSandboxDocument(
  source: AdventureSourceOptions,
  token: string,
  captureConsole = false
): string {
  if (!isAdventureRuntimeCandidate(source.framework) || !token) {
    throw new Error('Unsupported adventure runtime framework or missing token.');
  }
  const react = source.framework === 'react';
  const canvas2d = source.framework === 'canvas2d';
  const webComponents = source.framework === 'web_components';

  const project = normalizeProjectFiles(source.framework, source.files, source.entryFile, source.sourceCode);
  if (
    !isAdventureEntryPath(source.framework, project.entryFile) ||
    project.files.some((f) => !isAdventureSourcePath(source.framework, f.path))
  ) {
    throw new Error('Invalid source files for the selected adventure runtime.');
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
    throw new Error('Fix adventure project diagnostics before running.');
  }

  const compiled = compileMultiFileRuntime({
    ...source,
    files: project.files,
    entryFile: project.entryFile,
    opaqueModuleIds: true,
  });
  const factories = compiled.moduleFactories.join(',\n');
  if (/<\/script/i.test(factories) || compiled.cssTags.some((tag) => /<\/style/i.test(tag.slice(0, -8)))) {
    throw new Error('Invalid inline adventure project content.');
  }

  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const html = `${ADVENTURE_DOCUMENT_PREFIX}
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;min-height:100%;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif}*{box-sizing:border-box}button:focus-visible,input:focus-visible{outline:2px solid #818cf8;outline-offset:2px}</style>
${compiled.cssTags.join('\n')}
</head><body><div id="game-root"></div>${compiled.reactRuntimeScript}<script>
(function(){
  'use strict';
  const token = ${json(token)}, version = ${ADVENTURE_PROTOCOL_VERSION}, container = document.getElementById('game-root');
  let state = null, started = false, disposed = false, cleanup = null, renderUpdate = null, canvasRuntime = null;
  let nextReqId = 1;
  ${canvas2d ? SESSION_CANVAS_GUEST_SOURCE : ''}
  ${webComponents ? ADVENTURE_ELEMENT_GUEST_SOURCE : ''}
  ${compiled.reactHelpers}
  const listeners = new Set();
  const send = (type, fields = {}) => window.parent.postMessage({ version, token, type, ...fields }, '*');
  const sendReq = (type, fields = {}) => {
    if (disposed || !state) return false;
    const requestId = nextReqId++;
    send(type, { requestId, ...fields });
    return true;
  };
  const report = error => send('STUDYVERSE_ADVENTURE_ERROR', { message: String(error && error.message || error).slice(0, 1000) });
  ${captureConsole ? ADVENTURE_PREVIEW_CONSOLE_SOURCE : ''}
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
    send('STUDYVERSE_ADVENTURE_DISPOSED');
  }
  function onError(e) { report(e.error || e.message); }
  function onRejection(e) { report(e.reason); }
  const ctx = Object.freeze({
    container,
    getState: () => state ? structuredClone(state) : null,
    subscribe(listener) {
      if (disposed || typeof listener !== 'function') throw Error('Invalid adventure subscription.');
      listeners.add(listener);
      if (state) listener(structuredClone(state));
      return () => listeners.delete(listener);
    },
    requestSaveCheckpoint: worldState => sendReq('STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT', { state: worldState }),
    requestActivity: (options = {}) => {
      const payload = {};
      if (Array.isArray(options?.preferredTypes)) payload.preferredTypes = options.preferredTypes;
      if (typeof options?.topicLabel === 'string' && options.topicLabel.trim()) payload.topicLabel = options.topicLabel.trim();
      return sendReq('STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY', payload);
    },
    submitAnswer: (activityId, itemRevision, answer) =>
      sendReq('STUDYVERSE_ADVENTURE_SUBMIT_ANSWER', { activityId, itemRevision, answer }),
    nextItem: (activityId, itemRevision) =>
      sendReq('STUDYVERSE_ADVENTURE_NEXT_ITEM', { activityId, itemRevision }),
    previousItem: (activityId, itemRevision) =>
      sendReq('STUDYVERSE_ADVENTURE_PREVIOUS_ITEM', { activityId, itemRevision }),
    reopenAnswer: (activityId, itemRevision) =>
      sendReq('STUDYVERSE_ADVENTURE_REOPEN_ANSWER', { activityId, itemRevision }),
    requestFinishActivity: (activityId, itemRevision) =>
      sendReq('STUDYVERSE_ADVENTURE_FINISH_ACTIVITY', { activityId, itemRevision }),
    requestCancelActivity: (activityId, itemRevision) =>
      sendReq('STUDYVERSE_ADVENTURE_CANCEL_ACTIVITY', { activityId, itemRevision }),
    acknowledgeReceipt: activityId =>
      sendReq('STUDYVERSE_ADVENTURE_ACK_RECEIPT', { activityId }),
    requestExit: () => sendReq('STUDYVERSE_ADVENTURE_REQUEST_EXIT')
  });
  window.__STUDYVERSE_CSS__ = ${json(compiled.cssMap)};
  const modules = {${factories}}, cache = Object.create(null);
  function load(id) {
    ${react ? "if(id==='__builtin:react')return window.React; if(id==='__builtin:react-dom'||id==='__builtin:react-dom/client')return window.ReactDOM;" : ''}
    if (Object.hasOwn(cache, id)) return cache[id].exports;
    if (!Object.hasOwn(modules, id)) throw Error('Adventure module unavailable.');
    const m = { exports: {} }; cache[id] = m;
    modules[id](m, m.exports, load);
    return m.exports;
  }
  function receive(event) {
    const d = event.data;
    if (event.source !== window.parent || !d || d.token !== token || d.version !== version || disposed) return;
    if (d.type === 'STUDYVERSE_ADVENTURE_DISPOSE') { close(); return; }
    if (d.type !== 'STUDYVERSE_ADVENTURE_STATE' || !d.state || d.state.version !== version || !Number.isSafeInteger(d.state.worldRevision) || (state && d.state.worldRevision < state.worldRevision)) return;
    state = structuredClone(d.state);
    try {
      if (!started) {
        started = true;
        const entry = load(${json(compiled.entryModuleId)});
        ${react ? `if (typeof entry.AdventureGame !== 'function') throw Error('Export a named AdventureGame component from the React adventure entry.');
        const root = ReactDOM.createRoot(container, { onUncaughtError: report });
        cleanup = () => root.unmount();
        let ready = false;
        const actions = Object.freeze({
          requestSaveCheckpoint: ctx.requestSaveCheckpoint,
          requestActivity: ctx.requestActivity,
          submitAnswer: ctx.submitAnswer,
          nextItem: ctx.nextItem,
          previousItem: ctx.previousItem,
          reopenAnswer: ctx.reopenAnswer,
          requestFinishActivity: ctx.requestFinishActivity,
          requestCancelActivity: ctx.requestCancelActivity,
          acknowledgeReceipt: ctx.acknowledgeReceipt,
          requestExit: ctx.requestExit
        });
        function AdventureRoot({ snapshot }) {
          React.useEffect(() => { if (!ready && !disposed) { ready = true; send('STUDYVERSE_ADVENTURE_STARTED'); } }, []);
          return React.createElement(entry.AdventureGame, { state: snapshot, actions });
        }
        renderUpdate = () => root.render(React.createElement(AdventureRoot, { snapshot: structuredClone(state) }));
        renderUpdate();` : webComponents ? `cleanup = mountAdventureElement(container, ctx, entry);
        send('STUDYVERSE_ADVENTURE_STARTED');` : `if (typeof entry.renderAdventure !== 'function') throw Error('Export renderAdventure(ctx) from the adventure entry.');
        ${canvas2d ? 'canvasRuntime = createSessionCanvas(container, report);' : ''}
        cleanup = entry.renderAdventure(${canvas2d ? 'Object.freeze({...ctx, ...canvasRuntime.api})' : 'ctx'});
        if (cleanup !== undefined && typeof cleanup !== 'function') throw Error('renderAdventure must return a cleanup function or nothing.');
        send('STUDYVERSE_ADVENTURE_STARTED');`}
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
  send('STUDYVERSE_ADVENTURE_READY');
})();
</script></body></html>`;

  if (new TextEncoder().encode(html).byteLength > MAX_ADVENTURE_DOCUMENT_BYTES) {
    throw new Error('Adventure runtime exceeds the 2 MiB document budget.');
  }
  return html;
}
