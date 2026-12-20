import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, Maximize2, Minimize2, PanelRight } from 'lucide-react';
import { createAdventureSampleQueue } from '../../engine/runtime/adventureAuthoring';
import { normalizeSaveStateVersion } from '../../engine/runtime/gameSaveCodec';
import type { GameSaveRecord } from '../../engine/runtime/gameSaveTypes';
import type { PublicAdventureState } from '../../engine/runtime/adventureProtocol';
import { mountAdventureSandbox, mountImportedAdventureSandbox, mountPackagedAdventureSandbox, type MountedAdventureSandbox } from '../../engine/runtime/adventureSandbox';
import { prepareLocalEngineSource, type LocalEngineSourceProject } from '../../engine/runtime/localEngineProject';
import type { RuntimeConsoleLevel } from '../../engine/runtime/runtimeTypes';
import type { AssetByteSource } from '../../engine/runtime/assets/scopedAssetBroker';
import { createLaunchGenerationCoordinator } from '../../engine/runtime/launchGeneration';
import {
  createRuntimeDiagnosticsStore,
  summarizeAssetInventory,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import {
  InMemoryActivityReceiptStore,
  InMemoryGameSaveStore,
} from '../../persistence/gameSaveService';
import type { ActivityCompletionReceipt, AnswerCheckMode, StudyItemType } from '../../types/study';
import type { GameDevicePreset } from '../games/gameViewport';
import { LiveTestViewportControls, resolveLiveTestSize } from './LiveTestViewportControls';
import { RuntimeDiagnosticsBar } from './RuntimeDiagnosticsBar';
import {useImmersivePresentation} from '../games/useImmersivePresentation';

import type { GameIdeLiveTestConfig } from '../../services/ideDraftRecovery';

interface Props {
  source: LocalEngineSourceProject;
  preparedHtml?: string;
  preparedPackage?:OpenedRunnablePackage;
  onPreviewStatus?: (status:'starting'|'ready'|'failed')=>void;
  assetSource?: AssetByteSource;
  assetSignature?: string;
  supportedTypes: readonly StudyItemType[];
  moduleName: string;
  stateVersion: number;
  runRequest?: number;
  initialConfig?: GameIdeLiveTestConfig;
  configSyncTick?: number;
  onConfigChange?: (config: GameIdeLiveTestConfig) => void;
  onRunStart?: () => void;
  onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
}

const PREVIEW_MODULE_ID = 'adventure-preview';
const PREVIEW_SCOPE = {
  moduleId: PREVIEW_MODULE_ID,
  integrationType: 'study_adventure' as const,
};

const secondary =
  'holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
const primary =
  'holo-btn-primary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';

/** Disposable adventure world Live Test using isolated in-memory saves and receipts only. */
export function AdventureLiveTest(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<MountedAdventureSandbox | null>(null);
  const launchCoordinator = useMemo(() => createLaunchGenerationCoordinator(), []);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot>(() =>
    diagnosticsStore.getSnapshot()
  );
  const [documentHidden, setDocumentHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );

  useEffect(() => {
    const onVisibility = () => setDocumentHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const saveStoreRef = useRef<InMemoryGameSaveStore | null>(null);
  const receiptStoreRef = useRef<InMemoryActivityReceiptStore | null>(null);
  if (!saveStoreRef.current) saveStoreRef.current = new InMemoryGameSaveStore();
  if (!receiptStoreRef.current) receiptStoreRef.current = new InMemoryActivityReceiptStore();

  const [mode, setMode] = useState<AnswerCheckMode>(
    () => props.initialConfig?.answerCheckMode ?? 'review_at_end'
  );
  const [run, setRun] = useState(0);
  const [preset, setPreset] = useState<GameDevicePreset>(
    () => props.initialConfig?.stageViewport ?? 'full'
  );
  const [customSize, setCustomSize] = useState(
    () => props.initialConfig?.customSize ?? { width: 390, height: 844 }
  );
  const [display, setDisplay] = useState<'docked' | 'window' | 'fullscreen'>(
    () => props.initialConfig?.mode ?? 'docked'
  );
  const [minimized, setMinimized] = useState(
    () => props.initialConfig?.windowMinimized ?? false
  );
  const stageSize = resolveLiveTestSize(preset, customSize);
  const {root:panelRef,nativeFullscreen,fullscreenSupported,fullscreenNotice,toggleFullscreen}=useImmersivePresentation<HTMLElement>(display==='fullscreen');

  const [state, setState] = useState<PublicAdventureState | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [activityTopic, setActivityTopic] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ActivityCompletionReceipt | null>(null);
  const [runKey, setRunKey] = useState('');

  useEffect(() => {
    const cfg = latest.current.initialConfig;
    if (!cfg || !props.configSyncTick) return;
    if (cfg.answerCheckMode) setMode(cfg.answerCheckMode);
    if (cfg.stageViewport) setPreset(cfg.stageViewport);
    if (cfg.customSize) setCustomSize(cfg.customSize);
    if (cfg.mode) setDisplay(cfg.mode);
    if (typeof cfg.windowMinimized === 'boolean') setMinimized(cfg.windowMinimized);
  }, [props.configSyncTick]);

  useEffect(() => {
    latest.current.onConfigChange?.({
      mode: display,
      windowMinimized: minimized,
      stageViewport: preset,
      customSize,
      answerCheckMode: mode,
    });
  }, [display, minimized, preset, customSize, mode]);

  const normalizedVersion = useMemo(() => {
    try {
      return normalizeSaveStateVersion(props.stateVersion);
    } catch {
      return 1;
    }
  }, [props.stateVersion]);
  const key = useMemo(
    () =>
      JSON.stringify([
        props.source,
        props.supportedTypes,
        props.moduleName,
        normalizedVersion,
        props.assetSignature ?? '',
      ]),
    [props.source, props.supportedTypes, props.moduleName, normalizedVersion, props.assetSignature]
  );
  const diagnosticsPaused = minimized || documentHidden;

  function dock() {
    setDisplay('docked');
    setMinimized(false);
  }
  function show(next: 'window' | 'fullscreen') {
    setDisplay(next);
    setMinimized(false);
  }

  useEffect(() => {
    if (display === 'docked') return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('dialog[open], [aria-modal="true"]')
      ) {
        event.preventDefault();
        dock();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [display]);

  useEffect(() => {
    if (diagnosticsPaused) return;
    setDiagnostics(diagnosticsStore.getSnapshot());
    return diagnosticsStore.subscribe(setDiagnostics);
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
    setError('');
    setStatusNote('');
    setActivityTopic(null);

    const { source, supportedTypes, moduleName } = latest.current;
    const version = (() => {
      try {
        return normalizeSaveStateVersion(latest.current.stateVersion);
      } catch {
        return 1;
      }
    })();
    const snapshot = {
      preparedHtml: latest.current.preparedHtml,
      preparedPackage: latest.current.preparedPackage,
      source: {
        ...source,
        files: source.files?.map((file) => ({ path: file.path, content: file.content })),
      },
      supportedTypes: [...supportedTypes],
      moduleName,
      version,
    };
    const assetSource = snapshot.preparedPackage?.assetSource??latest.current.assetSource;
    const assetSignature = latest.current.assetSignature ?? '';
    latest.current.onRunStart?.();
    latest.current.onPreviewStatus?.('starting');
    setRunKey(
      JSON.stringify([snapshot.source, snapshot.supportedTypes, snapshot.moduleName, snapshot.version, assetSignature])
    );

    function fail(message: string) {
      if (handle.isCurrent()) {
        diagnosticsStore.recordHostFailure({ rawMessage: message });
        setActive(false);
        setError(message);
        latest.current.onPreviewStatus?.('failed');
        latest.current.onConsole?.('error', message);
      }
    }

    async function start() {
      try {
        const launchStartMs = performance.now();
        diagnosticsStore.setLaunchPhase('preparing');
        diagnosticsStore.recordResourceInventory(
          summarizeAssetInventory(assetSource?.list(), true)
        );
        const saveStore = saveStoreRef.current!;
        const receiptStore = receiptStoreRef.current!;
        saveStore.registerModule(PREVIEW_MODULE_ID, 'study_adventure', snapshot.version, null);

        const validationStartMs = performance.now();
        const [queue, bundles, existingSave] = await Promise.all([
          Promise.resolve(createAdventureSampleQueue(snapshot.supportedTypes)),
          (snapshot.preparedHtml||snapshot.preparedPackage)?Promise.resolve(undefined):prepareLocalEngineSource(snapshot.source),
          saveStore.read(PREVIEW_SCOPE),
          handle.previousDisposed,
        ]);
        if (!handle.isCurrent() || !host.current) return;
        diagnosticsStore.recordStageTimings({
          validationMs: performance.now() - validationStartMs,
        });

        let initialRecord: GameSaveRecord | null = existingSave;
        if (initialRecord && initialRecord.stateVersion !== snapshot.version) {
          setStatusNote(
            `Preview save uses schema v${initialRecord.stateVersion}, which differs from v${snapshot.version}. Reset Preview Save or restore v${initialRecord.stateVersion} to resume it.`
          );
          initialRecord = null;
        }

        diagnosticsStore.setLaunchPhase(assetSource ? 'loading_resources' : 'starting');
        const pendingReceipts = receiptStore.listPendingReceipts(PREVIEW_MODULE_ID);
        const options:Parameters<typeof mountAdventureSandbox>[1] = {
          source: { ...snapshot.source, ...bundles },
          savePort: saveStore,
          assetSource,
          adventure: {
            moduleId: PREVIEW_MODULE_ID,
            moduleName: snapshot.moduleName || 'Adventure preview',
            checkMode: mode,
            supportedTypes: snapshot.supportedTypes,
            stateVersion: snapshot.version,
            resumedFromSave: Boolean(initialRecord),
            initialSavedState: initialRecord?.state ?? null,
            initialSaveRevision: initialRecord?.revision ?? null,
            pendingReceipts,
            availableQueue: queue,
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
          onState: (s) => {
            if (handle.isCurrent()) setState(s);
          },
          onActivityRequest: (req) => {
            if (handle.isCurrent()) setActivityTopic(req.topicLabel ?? 'Study Encounter');
          },
          onCancelRequested: () => {
            if (handle.isCurrent()) {
              runtime.current?.cancelActivity();
              setStatusNote('Sample study activity cancelled.');
            }
          },
          onAckReceipt: async (activityId) => Boolean(await receiptStore.acknowledgeReceipt(PREVIEW_MODULE_ID, activityId)),
          onSaveResult: (res) => {
            if (!handle.isCurrent()) return;
            if (res.ok) {
              setStatusNote(`Preview checkpoint saved (revision ${res.record.revision}).`);
            } else {
              setStatusNote(res.error);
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
        const {source: _source,...importedOptions}=options;
        const mounted=snapshot.preparedPackage?mountPackagedAdventureSandbox(host.current,snapshot.preparedPackage,importedOptions):snapshot.preparedHtml?mountImportedAdventureSandbox(host.current,snapshot.preparedHtml,importedOptions):mountAdventureSandbox(host.current,options);
        handle.onCleanup(async () => {
          if (runtime.current === mounted) runtime.current = null;
          await mounted.dispose();
        });
        if (!handle.isCurrent()) {
          await handle.dispose();
          return;
        }
        runtime.current = mounted;
      } catch (e) {
        fail(e instanceof Error ? e.message : 'Adventure preview failed.');
      }
    }

    void start();
    return () => {
      void handle.dispose();
    };
  }, [run, mode, props.runRequest, props.preparedHtml, props.preparedPackage, launchCoordinator, diagnosticsStore]);

  async function handleSaveCheckpoint() {
    const sb = runtime.current;
    if (!sb) return;
    const res = await sb.saveNow();
    if (!res.ok) {
      setStatusNote(res.error);
    }
  }

  async function handleReloadSave() {
    const sb = runtime.current;
    if (!sb) return;
    const loaded = await sb.reloadFromSave();
    setStatusNote(loaded ? 'Reloaded committed preview save.' : 'No compatible preview save found.');
  }

  async function handleResetPreviewSave() {
    saveStoreRef.current = new InMemoryGameSaveStore();
    receiptStoreRef.current = new InMemoryActivityReceiptStore();
    setLastReceipt(null);
    setStatusNote('Disposable preview save and receipt ledger reset.');
    setRun((v) => v + 1);
  }

  async function handleConfirmRewardClaim() {
    const sb = runtime.current;
    if (!sb) return;
    const snapshot = sb.confirmFinishActivity();
    if (!snapshot) return;
    const receipt = await receiptStoreRef.current!.recordCompletion({
      activityId: snapshot.activityId,
      moduleId: PREVIEW_MODULE_ID,
      completionFingerprint: snapshot.completionFingerprint,
      studySetId: snapshot.studySetId,
      startedAt: snapshot.startedAt,
      summary: snapshot.summary,
      attempts: snapshot.attempts,
    });
    sb.applyCompletionCommitted(receipt);
    setLastReceipt(receipt);
    setStatusNote(
      `Preview activity recorded in-memory (+${receipt.summary.completionUnits} completion, +${receipt.summary.gradedUnits} graded).`
    );
  }

  // Keep the iframe container mounted in place across docked / window / fullscreen switches.
  const panelClass =
    display === 'docked'
      ? 'holo-card min-w-0 rounded-2xl p-4 space-y-3'
      : display === 'fullscreen'
      ? 'holo-canvas persistent-preview-expanded fixed inset-0 z-40'
      : 'holo-modal fixed right-3 bottom-3 z-40 w-[min(680px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-auto rounded-2xl p-4 space-y-3';

  const act = state?.activity ?? null;
  const reviewPreview =
    state?.phase === 'review_pending'
      ? runtime.current?.getActiveActivityEvaluationPreview() ?? []
      : [];

  return (
    <div className="min-w-0" data-adventure-preview-display={display}>
      {display !== 'docked' && (
        <div className="holo-card rounded-2xl p-3 text-xs">
          Adventure preview is open in {display === 'fullscreen' ? 'expanded view' : 'a floating panel'}.{' '}
          <button type="button" className={secondary} onClick={dock}>
            Dock preview
          </button>
        </div>
      )}
      <aside ref={panelRef} aria-label="Adventure Live Test" className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Adventure Live Test</h2>
          <div className="flex flex-wrap gap-1">
            {display !== 'window' && (
              <button
                type="button"
                className={secondary}
                aria-label="Open Adventure Live Test in Second Window"
                onClick={() => show('window')}
              >
                <AppWindow size={16} aria-hidden="true" /> Window
              </button>
            )}
            {display !== 'fullscreen' && (
              <button
                type="button"
                className={secondary}
                aria-label="Full Screen Adventure Live Test"
                onClick={() => show('fullscreen')}
              >
                <Maximize2 size={16} aria-hidden="true" /> Expand
              </button>
            )}
{display==='fullscreen'&&fullscreenSupported&&<button type="button" className={secondary} aria-label={nativeFullscreen?'Exit Adventure device fullscreen':'Adventure device fullscreen'} onClick={()=>void toggleFullscreen()}>{nativeFullscreen?'Exit device fullscreen':'Device fullscreen'}</button>}
            {display !== 'docked' && (
              <button
                type="button"
                className={secondary}
                aria-label="Dock Adventure Live Test"
                onClick={dock}
              >
                <PanelRight size={16} aria-hidden="true" /> Dock
              </button>
            )}
            {display === 'window' && (
              <button
                type="button"
                className={secondary}
                aria-label={minimized ? 'Restore Adventure Live Test' : 'Minimize Adventure Live Test'}
                onClick={() => setMinimized((v) => !v)}
              >
                {minimized ? (
                  'Restore'
                ) : (
                  <>
                    <Minimize2 size={16} aria-hidden="true" /> Minimize
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div hidden={minimized} className="persistent-preview-body space-y-3">
          <div className="persistent-preview-tools space-y-3" role="region" aria-label="Adventure preview controls" tabIndex={0}>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Disposable adventure runtime with isolated in-memory saves and sample study items. No account history or real saves are modified.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs">
              Answer checking{' '}
              <select
                className="holo-input rounded-lg p-2"
                value={mode}
                onChange={(e) => setMode(e.target.value as AnswerCheckMode)}
              >
                <option value="review_at_end">Review at End</option>
                <option value="after_answering">After Answering</option>
              </select>
            </label>
            <button type="button" className={secondary} onClick={() => setRun((v) => v + 1)}>
              Run World
            </button>
            <button
              type="button"
              className={secondary}
              disabled={!active || state?.phase !== 'world'}
              onClick={() => {
                const outcome = runtime.current?.requestHostActivity({ topicLabel: 'Sample Encounter' });
                if (outcome === 'empty') setStatusNote('No sample study items match the supported types.');
              }}
            >
              Sample Study Activity
            </button>
            <button
              type="button"
              className={secondary}
              disabled={!active}
              onClick={() => void handleSaveCheckpoint()}
            >
              Save Checkpoint
            </button>
            <button
              type="button"
              className={secondary}
              disabled={!active}
              onClick={() => void handleReloadSave()}
            >
              Reload from Save
            </button>
            <button type="button" className={secondary} onClick={() => void handleResetPreviewSave()}>
              Reset Preview Save
            </button>
          </div>

          <LiveTestViewportControls
            id="adventure-device-viewport"
            preset={preset}
            customSize={customSize}
            onPreset={setPreset}
            onCustomSize={setCustomSize}
            onRotate={() => {
              if (stageSize) {
                setCustomSize({ width: stageSize.height, height: stageSize.width });
                setPreset('custom');
              }
            }}
          />
          {stageSize && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {stageSize.width} × {stageSize.height} CSS pixels · Scroll to view oversized previews.
            </p>
          )}
          {runKey !== key && (
            <p role="status" className="text-xs">
              Draft changed. Run World to test the current source.
            </p>
          )}

          {state && (
            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Phase: {state.phase} · Schema v{state.stateVersion} · Save:{' '}
              {state.saveRevision !== null ? `rev ${state.saveRevision}` : 'New'} ({state.saveStatus})
              {state.resumedFromSave ? ' · Resumed' : ''}
            </p>
          )}

          {state?.phase === 'activity_requested' && (
            <div className="holo-card-subtle rounded-xl p-3 space-y-2">
              <p className="text-xs font-semibold">
                World requested a study activity{activityTopic ? `: ${activityTopic}` : '.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primary}
                  onClick={() => {
                    runtime.current?.approveActivityRequest();
                    setActivityTopic(null);
                  }}
                >
                  Start Sample Activity
                </button>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => {
                    runtime.current?.declineActivityRequest();
                    setActivityTopic(null);
                  }}
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {act && state?.phase === 'activity_active' && (
            <div className="holo-card-subtle rounded-xl p-3 space-y-2">
              <p className="text-xs font-semibold">
                Activity Item {act.currentIndex + 1} of {act.total} · {act.answeredCount} answered
              </p>
              {act.feedback && (
                <p role="status" className="text-xs">
                  {act.feedback.feedback}
                  {!act.feedback.isCompletionOnly ? ` · Expected: ${act.feedback.correctAnswerDisplay}` : ''}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={secondary}
                  disabled={act.currentIndex === 0}
                  onClick={() => runtime.current?.navigateActivity(act.currentIndex - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={act.currentIndex >= act.total - 1}
                  onClick={() => runtime.current?.navigateActivity(act.currentIndex + 1)}
                >
                  Next
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={!act.answer || act.editing}
                  onClick={() => runtime.current?.reopenActivityAnswer()}
                >
                  {mode === 'review_at_end' ? 'Edit Answer' : 'Retry Item'}
                </button>
                <button
                  type="button"
                  className={primary}
                  disabled={act.answeredCount === 0}
                  onClick={() => runtime.current?.finishHostActivityToReview()}
                >
                  Finish &amp; Review
                </button>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => runtime.current?.cancelActivity()}
                >
                  Cancel Activity
                </button>
              </div>
            </div>
          )}

          {state?.phase === 'review_pending' && (
            <div className="holo-card-subtle rounded-xl p-3 space-y-2">
              <h3 className="text-xs font-semibold">Sample Activity Review</h3>
              <ul className="space-y-1 text-xs">
                {reviewPreview.map((item, idx) => (
                  <li key={`${item.studyItemId}_${idx}`}>
                    {idx + 1}. {item.promptPreview} — {item.feedback}
                    {!item.isCorrect && !item.isCompletionOnly
                      ? ` (Expected: ${item.correctAnswerDisplay})`
                      : ''}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} onClick={() => void handleConfirmRewardClaim()}>
                  Confirm &amp; Issue Preview Reward
                </button>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => runtime.current?.cancelActivity()}
                >
                  Discard Activity
                </button>
              </div>
            </div>
          )}

          {state?.phase === 'exit_confirm' && (
            <div className="holo-card-subtle rounded-xl p-3 space-y-2">
              <p className="text-xs font-semibold">World requested exit preview confirmation.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={secondary}
                  onClick={() => runtime.current?.cancelExitConfirm()}
                >
                  Stay in World
                </button>
                <button
                  type="button"
                  className={primary}
                  onClick={() => {
                    void handleSaveCheckpoint().then(() => {
                      setRun((v) => v + 1);
                    });
                  }}
                >
                  Save &amp; Restart Preview
                </button>
              </div>
            </div>
          )}

          </div>
          <div
            hidden={Boolean(error)}
            className="persistent-preview-stage min-w-0 max-w-full overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80"
            data-size={stageSize?'device':'available'}
          >
            <div
              ref={host}
              aria-label="Adventure game viewport"
              style={
                stageSize
                  ? { width: stageSize.width, height: stageSize.height, flexShrink: 0 }
                  : {
                      width: '100%',
                      height: display === 'fullscreen' ? '100%' : 380,
                    }
              }
              className="overflow-hidden rounded-xl bg-[#0f172a]"
            />
          </div>

          <RuntimeDiagnosticsBar analyzer diagnostics={diagnostics} paused={diagnosticsPaused} />

    <div className="persistent-preview-status space-y-2">{fullscreenNotice&&display==='fullscreen'&&<p role="status" className="text-xs">{fullscreenNotice}</p>}
          {error && <p role="alert">{error}</p>}
          {statusNote && <p role="status" className="text-xs">{statusNote}</p>}
          {lastReceipt && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest preview receipt: +{lastReceipt.summary.completionUnits} completion unit(s), +
              {lastReceipt.summary.gradedUnits} graded unit(s).
            </p>
          )}
          </div>
        </div>
      </aside>
    </div>
  );
}
