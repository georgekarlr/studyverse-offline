import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import { compileMultiFileRuntime, normalizeProjectFiles, validateProjectFiles } from '../multiFileBundler';
import { MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES, type LocalEngineBundles, type LocalEngineSourceProject } from './localEngineProject';
import { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';
import {
  isIndependentEntryPath,
  isIndependentRuntimeCandidate,
  isIndependentSourcePath,
} from './independentFrameworkPolicy';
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

export const MAX_INDEPENDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const INDEPENDENT_DOCUMENT_PREFIX = SANDBOX_DOCUMENT_PREFIX;
export type IndependentSourceOptions = LocalEngineSourceProject &
  LocalEngineBundles & {
    readonly codeOptimizer?:RunnableCodeOptimizer;
    readonly assetManifest?: readonly AssetDescriptorEntry[];
    readonly runtimePolicy?: Partial<AdvisoryRuntimePolicy>;
  };

export function buildIndependentSandboxDocument(
  source: IndependentSourceOptions,
  token: string,
  captureConsole = false
): string {
  if (!isIndependentRuntimeCandidate(source.framework) || !token) {
    throw new Error('Unsupported independent runtime framework or missing token.');
  }

  const project = normalizeProjectFiles(source.framework, source.files, source.entryFile, source.sourceCode);
  if (
    !isIndependentEntryPath(source.framework, project.entryFile) ||
    project.files.some((f) => !isIndependentSourcePath(source.framework, f.path))
  ) {
    throw new Error('Invalid source files for the selected independent runtime.');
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
    throw new Error('Fix independent game project diagnostics before running.');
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
    scriptBody: `  const token = ${json(token)}, version = ${INDEPENDENT_PROTOCOL_VERSION}, container = document.getElementById('game-root');
  let state = null, started = false, disposed = false, cleanup = null;
  ${buildGuestCleanupHostScript()}
  let nextReqId = 1;
  const listeners = new Set();
  const send = (type, fields = {}) => window.parent.postMessage({ version, token, type, ...fields }, '*');
  const sendReq = (type, fields = {}) => {
    if (disposed || !state) return false;
    const requestId = nextReqId++;
    send(type, { requestId, ...fields });
    return true;
  };
  const report = error => send('STUDYVERSE_INDEPENDENT_ERROR', { message: String(error && error.message || error).slice(0, 1000) });
  ${buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType: 'STUDYVERSE_INDEPENDENT_DIAGNOSTIC',
    sendExpr: 'send',
    policy: { ...buildAdvisoryRuntimePolicy(), ...(source.runtimePolicy ?? {}) },
  })}
  ${buildGuestAssetRuntimeScript({
    tokenExpr: 'token',
    manifest: source.assetManifest,
    includeLegacyGlbDecoder: true,
  })}
  ${captureConsole ? buildGuestConsoleCaptureScript('STUDYVERSE_INDEPENDENT_CONSOLE') : ''}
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
  ${buildGuestModuleLoaderScript(compiled.moduleFactories, 'Independent game module unavailable.', false)}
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
        if (typeof entry.renderIndependent !== 'function') throw Error('Export renderIndependent(ctx) from the game entry.');
        cleanup = entry.renderIndependent(ctx);
        if (cleanup !== undefined && typeof cleanup !== 'function') throw Error('renderIndependent must return a cleanup function or nothing.');
        send('STUDYVERSE_INDEPENDENT_STARTED');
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
  send('STUDYVERSE_INDEPENDENT_READY');`,
  });

  const maxDocBytes = compiled.resolvedGraph.requiredBundleIds.length > 0
    ? MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES
    : MAX_INDEPENDENT_DOCUMENT_BYTES;
  if (new TextEncoder().encode(html).byteLength > maxDocBytes) {
    throw new Error('Independent runtime exceeds the document budget.');
  }
  return html;
}
