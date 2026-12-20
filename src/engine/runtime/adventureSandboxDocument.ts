import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import { compileMultiFileRuntime, normalizeProjectFiles, validateProjectFiles } from '../multiFileBundler';
import { MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES, type LocalEngineBundles, type LocalEngineSourceProject } from './localEngineProject';
import { ADVENTURE_PROTOCOL_VERSION } from './adventureProtocol';
import {
  isAdventureEntryPath,
  isAdventureRuntimeCandidate,
  isAdventureSourcePath,
} from './adventureFrameworkPolicy';
import {
  SANDBOX_DOCUMENT_PREFIX,
  buildGuestCleanupHostScript,
  buildGuestConsoleCaptureScript,
  buildGuestModuleLoaderScript,
  buildGuestPolicyAndDiagnosticsScript,
  composeSandboxHtmlDocument,
  safeJsonForInlineScript,
  validateInlineProjectSafety,
} from './universal/sandboxBootstrap';
import { buildAdvisoryRuntimePolicy, type AdvisoryRuntimePolicy } from './universal/resourceBudget';
import { buildGuestAssetRuntimeScript, hasWasmAsset } from './assets/guestAssetRuntime';
import type { AssetDescriptorEntry } from './assets/scopedAssetBroker';

export const MAX_ADVENTURE_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const ADVENTURE_DOCUMENT_PREFIX = SANDBOX_DOCUMENT_PREFIX;
export type AdventureSourceOptions = LocalEngineSourceProject &
  LocalEngineBundles & {
    readonly codeOptimizer?:RunnableCodeOptimizer;
    readonly assetManifest?: readonly AssetDescriptorEntry[];
    readonly runtimePolicy?: Partial<AdvisoryRuntimePolicy>;
  };

export function buildAdventureSandboxDocument(
  source: AdventureSourceOptions,
  token: string,
  captureConsole = false
): string {
  if (!isAdventureRuntimeCandidate(source.framework) || !token) {
    throw new Error('Unsupported adventure runtime framework or missing token.');
  }

  const project = normalizeProjectFiles(source.framework, source.files, source.entryFile, source.sourceCode);
  if (
    !isAdventureEntryPath(source.framework, project.entryFile) ||
    project.files.some((f) => !isAdventureSourcePath(source.framework, f.path))
  ) {
    throw new Error('Invalid source files for the selected adventure runtime.');
  }
  const allowThree = Boolean(source.threeBundle || source.packageBundles?.has('three'));
  const allowBabylon = Boolean(source.babylonBundle || source.packageBundles?.has('@babylonjs/core'));
  if (
    validateProjectFiles(
      source.framework,
      project.files,
      project.entryFile,
      allowThree,
      allowBabylon,
      true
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
  validateInlineProjectSafety(compiled.moduleFactories.join(',\n'), compiled.cssTags);

  const json = safeJsonForInlineScript;
  const html = composeSandboxHtmlDocument({
    cssTags: compiled.cssTags,
    cspOptions: { allowWasm: compiled.requiresWasm || hasWasmAsset(source.assetManifest), allowWorkerBlob: compiled.requiresWorkerBlob },
    scriptBody: `  const token = ${json(token)}, version = ${ADVENTURE_PROTOCOL_VERSION}, container = document.getElementById('game-root');
  let state = null, started = false, disposed = false, cleanup = null;
  ${buildGuestCleanupHostScript()}
  ${buildGuestAssetRuntimeScript({
    tokenExpr: 'token',
    manifest: source.assetManifest,
    includeLegacyGlbDecoder: true,
  })}
  let nextReqId = 1;
  const listeners = new Set();
  const send = (type, fields = {}) => window.parent.postMessage({ version, token, type, ...fields }, '*');
  const sendReq = (type, fields = {}) => {
    if (disposed || !state) return false;
    const requestId = nextReqId++;
    send(type, { requestId, ...fields });
    return true;
  };
  const report = error => send('STUDYVERSE_ADVENTURE_ERROR', { message: String(error && error.message || error).slice(0, 1000) });
  ${buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType: 'STUDYVERSE_ADVENTURE_DIAGNOSTIC',
    sendExpr: 'send',
    policy: { ...buildAdvisoryRuntimePolicy(), ...(source.runtimePolicy ?? {}) },
  })}
  ${captureConsole ? buildGuestConsoleCaptureScript('STUDYVERSE_ADVENTURE_CONSOLE') : ''}
  function close() {
    if (disposed) return;
    disposed = true;
    listeners.clear();
    window.removeEventListener('message', receive);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('pagehide', onPageHide);
    try { if (typeof cleanup === 'function') cleanup(); } catch (e) { report(e); }
    finally { try { runRegisteredSdkCleanups(); } finally { __disposeUniversalAssets(); } }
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
  ${buildGuestModuleLoaderScript(compiled.moduleFactories, 'Adventure module unavailable.', false)}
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
        if (typeof entry.renderAdventure !== 'function') throw Error('Export renderAdventure(ctx) from the adventure entry.');
        cleanup = entry.renderAdventure(ctx);
        if (cleanup !== undefined && typeof cleanup !== 'function') throw Error('renderAdventure must return a cleanup function or nothing.');
        send('STUDYVERSE_ADVENTURE_STARTED');
      } else {
        for (const listener of [...listeners]) listener(structuredClone(state));
      }
    } catch (e) { report(e); }
  }
  function onPageHide(e) { if (!e || !e.persisted) close(); }
  window.addEventListener('message', receive);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('pagehide', onPageHide);
  send('STUDYVERSE_ADVENTURE_READY');`,
  });

  const maxDocBytes = compiled.resolvedGraph.requiredBundleIds.length > 0
    ? MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES
    : MAX_ADVENTURE_DOCUMENT_BYTES;
  if (new TextEncoder().encode(html).byteLength > maxDocBytes) {
    throw new Error('Adventure runtime exceeds the document budget.');
  }
  return html;
}
