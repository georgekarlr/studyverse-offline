import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { prepareInlineSessionAssets } from '../../engine/runtime/sessionAssetPreparation';
import { createSessionSampleQueue } from '../../engine/runtime/sessionAuthoring';
import { mountSessionSandbox, mountImportedSessionSandbox, mountPackagedSessionSandbox, type MountedSessionSandbox } from '../../engine/runtime/sessionSandbox';
import { prepareLocalEngineSource, type LocalEngineSourceProject } from '../../engine/runtime/localEngineProject';
import type { PublicSessionState, SessionCompletion, SessionRequestKind } from '../../engine/runtime/sessionController';
import { SESSION_DEFEAT_TITLE, SESSION_DEFEAT_MESSAGE } from '../../engine/runtime/sessionDefeatPresentation';
import { createLaunchGenerationCoordinator } from '../../engine/runtime/launchGeneration';
import {
  createRuntimeDiagnosticsStore,
  summarizeAssetInventory,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import { RuntimeDiagnosticsBar } from './RuntimeDiagnosticsBar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import {
  resolveSessionSelectionDefaults,
  serializeSessionRequirements,
} from '../../engine/runtime/sessionCompatibility';
import { buildSessionReviewPresentation } from '../../engine/sessionReviewModel';
import { SessionResultsView } from '../player/SessionResultsView';
import type { RuntimeConsoleLevel } from '../../engine/runtime/runtimeTypes';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import type { AssetByteSource } from '../../engine/runtime/assets/scopedAssetBroker';
import { encodeAssetBackupEntries } from '../../engine/runtime/assetBackupEntries';
import { inspectSessionAssetEntries, SESSION_ASSET_LIMITS } from '../../engine/runtime/sessionAssetInspection.js';
import type {
  AnswerCheckMode,
  SessionEncounterOption,
  SessionRequirements,
  StudyItemType,
} from '../../types/study';
import { validateProjectTreeForSaveOrRun, SESSION_IDE_FILE_POLICY } from '../../engine/sharedIdeProject';

interface SessionLiveTestStageProps {
  source: LocalEngineSourceProject;
  preparedHtml?:string;
  preparedPackage?:OpenedRunnablePackage;
  onPreviewStatus?: (status:'starting'|'ready'|'failed')=>void;
  textures?: readonly PreparedCandidateAsset[];
  assetSource?: AssetByteSource;
  supportedTypes: readonly StudyItemType[];
  moduleName: string;
  sessionRequirements?: SessionRequirements | null;
  requirementsError?: string;
  checkMode?: AnswerCheckMode;
  encounterMode?: SessionEncounterOption;
  runRequest: number;
  expanded: boolean;
  minimized: boolean;
  stageSize: { width: number; height: number } | null;
  hasPendingDraftChanges?: boolean;
  onRunStart?: () => void;
  onRequestRun?: () => void;
  onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
  onDiagnosticsChange?: (snapshot: RuntimeDiagnosticsSnapshot) => void;
}

const controlBtn =
  'holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50';

/** Session runtime stage rendered inside the shared LiveTestWindow shell.
 * Disposable sample-only execution; zero persistence or official history writes. */
export function SessionLiveTestStage({
  source,
  preparedHtml,
  preparedPackage,
  onPreviewStatus,
  textures = [],
  assetSource,
  supportedTypes,
  moduleName,
  sessionRequirements,
  requirementsError = '',
  checkMode: controlledCheckMode,
  encounterMode: controlledEncounterMode,
  runRequest,
  expanded,
  minimized,
  stageSize,
  hasPendingDraftChanges = false,
  onRunStart,
  onRequestRun,
  onConsole,
  onDiagnosticsChange,
}: SessionLiveTestStageProps) {
  const controlledMode =
    controlledCheckMode !== undefined && controlledEncounterMode !== undefined;
  const latest = useRef({
    source,
    preparedHtml,
    preparedPackage,
    onPreviewStatus,
    textures,
    assetSource,
    supportedTypes,
    moduleName,
    sessionRequirements,
    onRunStart,
    onConsole,
    onDiagnosticsChange,
  });
  latest.current = {
    source,
    preparedHtml,
    preparedPackage,
    onPreviewStatus,
    textures,
    assetSource,
    supportedTypes,
    moduleName,
    sessionRequirements,
    onRunStart,
    onConsole,
    onDiagnosticsChange,
  };

  const hostRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<MountedSessionSandbox | null>(null);
  const launchCoordinator = useMemo(() => createLaunchGenerationCoordinator(), []);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot>(() =>
    diagnosticsStore.getSnapshot()
  );
  const [documentHidden, setDocumentHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );

  useEffect(() => {
    const onVisibility = () => {
      setDocumentHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const initialDefaults = resolveSessionSelectionDefaults({
    requirements: sessionRequirements,
    context: 'selected_session',
    currentCheckMode: 'after_answering',
    preferDefault: true,
  });
  const [mode, setMode] = useState<AnswerCheckMode>(initialDefaults.checkMode);
  const [encounter, setEncounter] = useState<SessionEncounterOption>(initialDefaults.encounterMode);
  const [localRun, setLocalRun] = useState(0);

  const reqKey = serializeSessionRequirements(sessionRequirements) ?? '';
  const compatibility = resolveSessionSelectionDefaults({
    requirements: sessionRequirements,
    context: 'selected_session',
    currentCheckMode: controlledCheckMode ?? mode,
    currentEncounterMode: controlledEncounterMode ?? encounter,
  });

  useEffect(() => {
    if (controlledMode) return;
    const resolved = resolveSessionSelectionDefaults({
      requirements: latest.current.sessionRequirements,
      context: 'selected_session',
      currentCheckMode: mode,
      currentEncounterMode: encounter,
      preferDefault: true,
    });
    setMode(resolved.checkMode);
    setEncounter(resolved.encounterMode);
  }, [controlledMode, reqKey]);

  const [state, setState] = useState<PublicSessionState | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<SessionCompletion | null>(null);
  const [request, setRequest] = useState<SessionRequestKind | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTitleId = useId();
  const defeatPending = active && (request === 'defeat_requested' || Boolean(state?.encounter?.defeatPending));
  const currentRequest = defeatPending ? 'defeat_requested' : request;
  const hasTerminalDefeat = () => Boolean(runtimeRef.current?.getState().encounter?.defeatPending);
  const openMenu = () => {
    if (!active || minimized || currentRequest || hasTerminalDefeat()) return;
    runtimeRef.current?.setPaused(true);
    setMenuOpen(true);
  };
  const closeMenu = () => setMenuOpen(false);
  const requestFinish = () => {
    if (hasTerminalDefeat()) { setMenuOpen(false); setRequest('defeat_requested'); return; }
    runtimeRef.current?.setPaused(true);
    setMenuOpen(false);
    setRequest('finish_requested');
  };

  const previewValidation = useMemo(
    () =>
      (preparedHtml||preparedPackage)?{ok:true as const}:validateProjectTreeForSaveOrRun(
        {
          framework: source.framework,
          files: source.files ?? [],
          entryFile: source.entryFile ?? '',
        },
        SESSION_IDE_FILE_POLICY
      ),
    [source,preparedHtml,preparedPackage]
  );
  const previewRunnable = previewValidation.ok && !requirementsError;
  const assetKey = useMemo(
    () =>
      JSON.stringify([
        textures.map((asset) => [asset.descriptor.path, asset.descriptor.sha256]),
        assetSource?.list().map((asset) => [asset.path, asset.digest, asset.byteLength]) ?? [],
      ]),
    [textures, assetSource]
  );
  const sourceKey = useMemo(
    () => JSON.stringify([source, supportedTypes, moduleName, reqKey, assetKey]),
    [source, supportedTypes, moduleName, reqKey, assetKey]
  );
  const diagnosticsPaused = minimized || documentHidden;

  useEffect(() => {
    if (diagnosticsPaused) return;
    const current = diagnosticsStore.getSnapshot();
    setDiagnostics(current);
    latest.current.onDiagnosticsChange?.(current);
    return diagnosticsStore.subscribe((snap) => {
      setDiagnostics(snap);
      latest.current.onDiagnosticsChange?.(snap);
    });
  }, [diagnosticsStore, diagnosticsPaused]);

  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        void launchCoordinator.disposeAll();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      void launchCoordinator.disposeAll();
    };
  }, [launchCoordinator]);

  useEffect(() => {
    const handle = launchCoordinator.beginLaunch();
    diagnosticsStore.reset(handle.generation);
    setState(null);
    setActive(false);
    setDone(null);
    setRequest(null);
    setMenuOpen(false);

    if (requirementsError) {
      diagnosticsStore.recordHostFailure({ rawMessage: requirementsError });
      setError(requirementsError);
      return () => {
        void handle.dispose();
      };
    }

    if (!previewRunnable) {
      setError('');
      return () => {
        void handle.dispose();
      };
    }

    setError('');
    const src = latest.current.source;
    const snap = {
      preparedHtml:latest.current.preparedHtml,
      preparedPackage:latest.current.preparedPackage,
      source: {
        ...src,
        files: src.files?.map((file) => ({ path: file.path, content: file.content })),
      },
      assetSource: latest.current.preparedPackage?.assetSource??latest.current.assetSource,
      textures: latest.current.textures.map((asset) => ({
        descriptor: { ...asset.descriptor },
        bytes: asset.bytes,
      })),
      supportedTypes: [...latest.current.supportedTypes],
      moduleName: latest.current.moduleName,
      sessionRequirements: latest.current.sessionRequirements
        ? structuredClone(latest.current.sessionRequirements)
        : undefined,
    };
    const resolved = resolveSessionSelectionDefaults({
      requirements: snap.sessionRequirements,
      context: 'selected_session',
      currentCheckMode: compatibility.checkMode,
      currentEncounterMode: compatibility.encounterMode,
    });

    latest.current.onRunStart?.();
    latest.current.onPreviewStatus?.('starting');

    const fail = (message: string) => {
      if (handle.isCurrent()) {
        diagnosticsStore.recordHostFailure({ rawMessage: message });
        setActive(false);
        setError(message);
        latest.current.onPreviewStatus?.('failed');
        setRequest(null);
        setMenuOpen(false);
        latest.current.onConsole?.('error', message);
      }
    };

    async function start() {
      try {
        const launchStartMs = performance.now();
        diagnosticsStore.setLaunchPhase('preparing');
        if (snap.textures.length > 0 && snap.source.framework !== 'vanilla') {
          throw Error('Binary assets require a Vanilla JS session game.');
        }
        const textPaths=new Set((snap.source.files??[]).map(f=>f.path.normalize('NFC').toLowerCase()));
        if(snap.assetSource?.list().some(a=>textPaths.has(a.path.normalize('NFC').toLowerCase())))throw Error('Asset path conflicts with a source file.');
        diagnosticsStore.recordResourceInventory(
          summarizeAssetInventory(
            snap.assetSource ? snap.assetSource.list() : snap.textures.map((item) => item.descriptor), true
          )
        );
        const validationStartMs = performance.now();
        const preparedAssetsPromise = snap.textures.length
          ? encodeAssetBackupEntries(
              snap.textures,
              (snap.source.files ?? []).map((f) => f.path),
              SESSION_ASSET_LIMITS.assets
            ).then((encoded) => inspectSessionAssetEntries(encoded))
          : Promise.resolve(undefined);
        const [queue, bundles, inspectedAssets] = await Promise.all([
          Promise.resolve(createSessionSampleQueue(snap.supportedTypes)),
          (snap.preparedHtml||snap.preparedPackage)?Promise.resolve(undefined):prepareLocalEngineSource(snap.source),
          preparedAssetsPromise,
          handle.previousDisposed,
        ]);
        if (!handle.isCurrent() || !hostRef.current) return;
        diagnosticsStore.recordStageTimings({
          validationMs: performance.now() - validationStartMs,
        });
        diagnosticsStore.setLaunchPhase(snap.assetSource ? 'loading_resources' : 'starting');
        const options:Parameters<typeof mountSessionSandbox>[1]={
          source: { ...snap.source, ...bundles },
          inlineAssets: inspectedAssets && prepareInlineSessionAssets(inspectedAssets),
          assetSource: snap.assetSource,
          session: {
            queue,
            supportedTypes: snap.supportedTypes,
            moduleName: snap.moduleName,
            checkMode: resolved.checkMode,
            encounterMode:
              resolved.encounterMode === 'standard' ? undefined : resolved.encounterMode,
            repeatIncorrect: resolved.encounterMode === 'completion',
          },
          onStarted: () => {
            if (handle.isCurrent()) {
              diagnosticsStore.recordStageTimings({
                launchMs: performance.now() - launchStartMs,
              });
              diagnosticsStore.setLaunchPhase('active');
              setActive(true);
              latest.current.onPreviewStatus?.('ready');
            }
          },
          onState: (nextState) => {
            if (handle.isCurrent()) setState(nextState);
          },
          onRequest: (req) => {
            if (handle.isCurrent()) {
              runtimeRef.current?.setPaused(true);
              setMenuOpen(false);
              setRequest(previous => previous === 'defeat_requested' ? previous : req);
            }
          },
          onComplete: (result) => {
            if (handle.isCurrent()) {
              setActive(false);
              setDone(result);
              setRequest(null);
              setMenuOpen(false);
            }
          },
          onDiagnostic: (payload) => {
            if (handle.isCurrent()) {
              diagnosticsStore.recordGuestDiagnostic(payload);
            }
          },
          onAssetBrokerStats: (stats) => {
            if (handle.isCurrent()) {
              diagnosticsStore.updateBrokerStats({
                activeRequests: stats.activeCount,
                queuedRequests: stats.queuedCount,
                reservedBytes: stats.inFlightBytes,
                v2RangeSupported: stats.supportsRanges,
              });
            }
          },
          onConsole: latest.current.onConsole
            ? (level, text) => {
                if (handle.isCurrent()) latest.current.onConsole?.(level, text);
              }
            : undefined,
          onError: fail,
        };
        const {source:_source,inlineAssets:_assets,...importedOptions}=options;
        const mounted=snap.preparedPackage?mountPackagedSessionSandbox(hostRef.current,snap.preparedPackage,importedOptions):snap.preparedHtml?mountImportedSessionSandbox(hostRef.current,snap.preparedHtml,importedOptions):mountSessionSandbox(hostRef.current,options);
        handle.onCleanup(async () => {
          if (runtimeRef.current === mounted) runtimeRef.current = null;
          await mounted.dispose();
        });
        if (!handle.isCurrent()) {
          await handle.dispose();
          return;
        }
        runtimeRef.current = mounted;
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Preview failed.');
      }
    }

    void start();

    return () => {
      void handle.dispose();
    };
  }, [
    previewRunnable,
    requirementsError,
    sourceKey,
    preparedHtml,
    preparedPackage,
    compatibility.checkMode,
    compatibility.encounterMode,
    runRequest,
    localRun,
    launchCoordinator,
    diagnosticsStore,
  ]);

  useEffect(() => {
    if (active) {
      runtimeRef.current?.setPaused(
        Boolean(currentRequest) || menuOpen || minimized || documentHidden
      );
    }
  }, [active, currentRequest, menuOpen, minimized, documentHidden]);

  useEffect(() => {
    if (minimized) setMenuOpen(false);
  }, [minimized]);

  const sampleReview = done
    ? buildSessionReviewPresentation({
        title: moduleName,
        reason: done.reason,
        attempts: done.attempts,
        showCorrectAnswer: true,
        gameName: moduleName,
        encounter: done.encounter,
        isSample: true,
      })
    : null;

  return (
    <div className="space-y-2.5 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Disposable sample session · No study history saved
        </p>
      </div>

      {!controlledMode && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs flex items-center gap-1.5">
            <span className="text-slate-600 dark:text-slate-300">Answer checking</span>
            <select
              className="holo-input rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              value={compatibility.checkMode}
              disabled={compatibility.lockedCheckMode !== null}
              onChange={(e) => setMode(e.target.value as AnswerCheckMode)}
            >
              {compatibility.allowedCheckModes.includes('review_at_end') && (
                <option value="review_at_end">Review at End</option>
              )}
              <option value="after_answering">After Answering</option>
            </select>
          </label>

          <label className="text-xs flex items-center gap-1.5">
            <span className="text-slate-600 dark:text-slate-300">Progression</span>
            <select
              className="holo-input rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              value={compatibility.encounterMode}
              onChange={(e) => {
                const next = e.target.value as SessionEncounterOption;
                setEncounter(next);
                if (next !== 'standard') setMode('after_answering');
              }}
            >
              {compatibility.allowedEncounterModes.includes('completion') && (
                <option value="completion">Continuous Completion</option>
              )}
              {compatibility.allowedEncounterModes.includes('mastery') && (
                <option value="mastery">Continuous Mastery</option>
              )}
              {compatibility.allowedEncounterModes.includes('standard') && (
                <option value="standard">Normal (legacy compatible)</option>
              )}
            </select>
          </label>

          <button
            type="button"
            className={controlBtn}
            onClick={() => {
              if (onRequestRun) onRequestRun();
              else setLocalRun((v) => v + 1);
            }}
          >
            Run Session
          </button>
        </div>
      )}

      {hasPendingDraftChanges && (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
          Draft changed. Click Run Stage or Run Session to test the current source.
        </p>
      )}

      {menuOpen && active && !minimized && !currentRequest && (
        <TopLayerDialog titleId={menuTitleId} onCancel={closeMenu} compact>
          <section className="app-top-layer-panel holo-modal w-full rounded-2xl text-center">
            <header className="app-top-layer-heading px-4 py-3">
              <h2 id={menuTitleId} className="text-lg font-semibold">Sample session</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Disposable sample · No study history saved
              </p>
            </header>
            <div className="app-top-layer-body p-4 space-y-3">
              {state && (
                <p className="text-sm font-medium tabular-nums">
                  Item {state.index + 1} of {state.total} · {state.answeredCount} answered
                  {state.encounter && <span className="block text-xs text-slate-600 dark:text-slate-300">Pass {state.encounter.pass}</span>}
                </p>
              )}
              <button type="button" autoFocus className="holo-btn-primary w-full rounded-xl px-4 py-2 text-sm font-semibold" onClick={closeMenu}>
                Resume Game
              </button>
              {compatibility.encounterMode === 'standard' && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className={controlBtn} disabled={!active || !state || Boolean(state.encounter) || state.index === 0}
                    onClick={() => { closeMenu(); runtimeRef.current?.navigate((state?.index ?? 0) - 1); }}>
                    Previous
                  </button>
                  <button type="button" className={controlBtn} disabled={!active || !state || Boolean(state.encounter) || state.index >= state.total - 1}
                    onClick={() => { closeMenu(); runtimeRef.current?.navigate((state?.index ?? 0) + 1); }}>
                    Next
                  </button>
                  <button type="button" className={controlBtn + ' col-span-2'} disabled={!active || !state?.answer || Boolean(state.encounter) || state.editing}
                    onClick={() => { closeMenu(); runtimeRef.current?.reopenAnswer(); }}>
                    {compatibility.checkMode === 'review_at_end' ? 'Edit Answer' : 'Retry Item'}
                  </button>
                </div>
              )}
              <button type="button" className={controlBtn + ' w-full'} disabled={!active} onClick={requestFinish}>
                Finish Preview
              </button>
            </div>
          </section>
        </TopLayerDialog>
      )}

      <ConfirmDialog
        open={currentRequest !== null}
        title={currentRequest === 'defeat_requested' ? SESSION_DEFEAT_TITLE : currentRequest === 'finish_requested' ? 'Review sample results?' : 'Exit sample session?'}
        description={currentRequest === 'defeat_requested' ? SESSION_DEFEAT_MESSAGE : currentRequest === 'finish_requested' ? 'Finish the preview and review accepted sample responses. No study history will be saved.' : 'The current sample session will end without saving study history.'}
        confirmLabel={currentRequest === 'defeat_requested' ? 'Finish & Review' : 'Confirm'}
        confirmOnly={currentRequest === 'defeat_requested'}
        centered
        onCancel={() => { if (currentRequest !== 'defeat_requested' && !hasTerminalDefeat()) setRequest(null); }}
        onConfirm={() => {
          if (hasTerminalDefeat() || currentRequest === 'defeat_requested') {
            runtimeRef.current?.finish('defeat');
          } else if (currentRequest === 'finish_requested') {
            runtimeRef.current?.finish();
          } else if (currentRequest === 'exit_requested') {
            void runtimeRef.current?.dispose();
            setActive(false);
            setRequest(null);
          }
        }}
      />

      {requirementsError || !previewValidation.ok ? (
        <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700/80 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {requirementsError
            ? requirementsError
            : (source.files?.length ?? 0) === 0
            ? 'Project is empty. Add files, drop a folder, or click Generate Starter to preview this session game.'
            : !previewValidation.ok
            ? previewValidation.error
            : ''}
        </div>
      ) : (
        <div
          hidden={Boolean(done || error)}
          className="min-w-0 max-w-full overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80"
        >
          <div
            className="relative overflow-hidden rounded-xl bg-[#0f172a]"
            style={
              stageSize
                ? { width: stageSize.width, height: stageSize.height, flexShrink: 0 }
                : { width: '100%', height: expanded ? '100%' : 360 }
            }
          >
            <div ref={hostRef} aria-label="Session game viewport" className="h-full w-full min-h-[240px] overflow-hidden" />
            {active && !done && !error && !minimized && !currentRequest && (
              <button
                type="button"
                className="immersive-game-menu"
                aria-label="Sample session game menu"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                onClick={openMenu}
              >
                <Menu size={19} aria-hidden="true" />
                <span>Menu</span>
              </button>
            )}
          </div>
        </div>
      )}

      {!onDiagnosticsChange && (
        <RuntimeDiagnosticsBar analyzer diagnostics={diagnostics} paused={diagnosticsPaused} />
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}
      {sampleReview && (
        <SessionResultsView
          model={sampleReview}
          compact={true}
          practiceAgainLabel="Run Sample Again"
          onPracticeAgain={() => {
            if (onRequestRun) onRequestRun();
            else setLocalRun((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
