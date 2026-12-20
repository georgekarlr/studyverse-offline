import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, Maximize2, Minimize2, PanelRight } from 'lucide-react';
import { normalizeSaveStateVersion } from '../../engine/runtime/gameSaveCodec';
import type { GameSaveRecord } from '../../engine/runtime/gameSaveTypes';
import type { PublicIndependentState } from '../../engine/runtime/independentTypes';
import {
  mountIndependentSandbox, mountImportedIndependentSandbox, mountPackagedIndependentSandbox,
  type MountedIndependentSandbox,
} from '../../engine/runtime/independentSandbox';
import {
  prepareLocalEngineSource,
  type LocalEngineSourceProject,
} from '../../engine/runtime/localEngineProject';
import type { RuntimeConsoleLevel } from '../../engine/runtime/runtimeTypes';
import type { AssetByteSource } from '../../engine/runtime/assets/scopedAssetBroker';
import { createLaunchGenerationCoordinator } from '../../engine/runtime/launchGeneration';
import {
  createRuntimeDiagnosticsStore,
  summarizeAssetInventory,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import { InMemoryGameSaveStore } from '../../persistence/gameSaveService';
import type { GameDevicePreset } from '../games/gameViewport';
import { LiveTestViewportControls, resolveLiveTestSize } from './LiveTestViewportControls';
import { RuntimeDiagnosticsBar } from './RuntimeDiagnosticsBar';
import { useImmersivePresentation } from '../games/useImmersivePresentation';

import type { GameIdeLiveTestConfig } from '../../services/ideDraftRecovery';

interface Props {
  source: LocalEngineSourceProject;
  preparedHtml?: string;
  preparedPackage?:OpenedRunnablePackage;
  onPreviewStatus?: (status:'starting'|'ready'|'failed')=>void;
  assetSource?: AssetByteSource;
  assetSignature?: string;
  moduleName: string;
  stateVersion: number;
  runRequest?: number;
  initialConfig?: GameIdeLiveTestConfig;
  configSyncTick?: number;
  onConfigChange?: (config: GameIdeLiveTestConfig) => void;
  onRunStart?: () => void;
  onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
}

const PREVIEW_MODULE_ID = 'independent-preview';
const PREVIEW_SCOPE = {
  moduleId: PREVIEW_MODULE_ID,
  integrationType: 'independent' as const,
};

const secondary =
  'holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
const primary =
  'holo-btn-primary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';

/** Disposable study-free Independent Game Live Test with isolated in-memory saves only. */
export function IndependentLiveTest(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<MountedIndependentSandbox | null>(null);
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
  if (!saveStoreRef.current) saveStoreRef.current = new InMemoryGameSaveStore();

  const [allowSave, setAllowSave] = useState(
    () => props.initialConfig?.allowSave ?? true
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
  const { root: panelRef, nativeFullscreen, fullscreenSupported, fullscreenNotice, toggleFullscreen } =
    useImmersivePresentation<HTMLElement>(display === 'fullscreen');

  const [state, setState] = useState<PublicIndependentState | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [runKey, setRunKey] = useState('');

  useEffect(() => {
    const cfg = latest.current.initialConfig;
    if (!cfg || !props.configSyncTick) return;
    if (typeof cfg.allowSave === 'boolean') setAllowSave(cfg.allowSave);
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
      allowSave,
    });
  }, [display, minimized, preset, customSize, allowSave]);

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
        props.moduleName,
        normalizedVersion,
        props.assetSignature ?? '',
      ]),
    [props.source, props.moduleName, normalizedVersion, props.assetSignature]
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

    const { source, moduleName } = latest.current;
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
      moduleName,
      version,
    };
    const assetSource = snapshot.preparedPackage?.assetSource??latest.current.assetSource;
    const assetSignature = latest.current.assetSignature ?? '';
    latest.current.onRunStart?.();
    latest.current.onPreviewStatus?.('starting');
    setRunKey(JSON.stringify([snapshot.source, snapshot.moduleName, snapshot.version, assetSignature]));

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
        saveStore.registerModule(PREVIEW_MODULE_ID, 'independent', snapshot.version, null);

        const validationStartMs = performance.now();
        const [bundles, existingSave] = await Promise.all([
          (snapshot.preparedHtml||snapshot.preparedPackage)?Promise.resolve(undefined):prepareLocalEngineSource(snapshot.source),
          allowSave ? saveStore.read(PREVIEW_SCOPE) : Promise.resolve(null),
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
        const options:Parameters<typeof mountIndependentSandbox>[1] = {
          source: { ...snapshot.source, ...bundles },
          savePort: allowSave ? saveStore : null,
          assetSource,
          independent: {
            moduleId: PREVIEW_MODULE_ID,
            moduleName: snapshot.moduleName || 'Independent preview',
            allowSave,
            stateVersion: snapshot.version,
            resumedFromSave: Boolean(initialRecord),
            initialSavedState: initialRecord?.state ?? null,
            initialSaveRevision: initialRecord?.revision ?? null,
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
          onCapabilityDenied: (msg) => {
            if (handle.isCurrent()) setStatusNote(msg);
          },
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
        const mounted=snapshot.preparedPackage?mountPackagedIndependentSandbox(host.current,snapshot.preparedPackage,importedOptions):snapshot.preparedHtml?mountImportedIndependentSandbox(host.current,snapshot.preparedHtml,importedOptions):mountIndependentSandbox(host.current,options);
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
        fail(e instanceof Error ? e.message : 'Independent preview failed.');
      }
    }

    void start();
    return () => {
      void handle.dispose();
    };
  }, [run, allowSave, props.runRequest, props.preparedHtml, props.preparedPackage, launchCoordinator, diagnosticsStore]);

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
    setStatusNote('Disposable preview save cleared.');
    setRun((v) => v + 1);
  }

  const panelClass =
    display === 'docked'
      ? 'holo-card min-w-0 rounded-2xl p-4 space-y-3'
      : display === 'fullscreen'
      ? 'holo-canvas persistent-preview-expanded fixed inset-0 z-40'
      : 'holo-modal fixed right-3 bottom-3 z-40 w-[min(680px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-auto rounded-2xl p-4 space-y-3';

  return (
    <div className="min-w-0" data-independent-preview-display={display}>
      {display !== 'docked' && (
        <div className="holo-card rounded-2xl p-3 text-xs">
          Independent preview is open in {display === 'fullscreen' ? 'expanded view' : 'a floating panel'}.{' '}
          <button type="button" className={secondary} onClick={dock}>
            Dock preview
          </button>
        </div>
      )}
      <aside ref={panelRef} aria-label="Independent Live Test" className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Independent Live Test</h2>
          <div className="flex flex-wrap gap-1">
            {display !== 'window' && (
              <button
                type="button"
                className={secondary}
                aria-label="Open Independent Live Test in Second Window"
                onClick={() => show('window')}
              >
                <AppWindow size={16} aria-hidden="true" /> Window
              </button>
            )}
            {display !== 'fullscreen' && (
              <button
                type="button"
                className={secondary}
                aria-label="Full Screen Independent Live Test"
                onClick={() => show('fullscreen')}
              >
                <Maximize2 size={16} aria-hidden="true" /> Expand
              </button>
            )}
            {display === 'fullscreen' && fullscreenSupported && (
              <button
                type="button"
                className={secondary}
                aria-label={
                  nativeFullscreen
                    ? 'Exit Independent device fullscreen'
                    : 'Independent device fullscreen'
                }
                onClick={() => void toggleFullscreen()}
              >
                {nativeFullscreen ? 'Exit device fullscreen' : 'Device fullscreen'}
              </button>
            )}
            {display !== 'docked' && (
              <button
                type="button"
                className={secondary}
                aria-label="Dock Independent Live Test"
                onClick={dock}
              >
                <PanelRight size={16} aria-hidden="true" /> Dock
              </button>
            )}
            {display === 'window' && (
              <button
                type="button"
                className={secondary}
                aria-label={
                  minimized ? 'Restore Independent Live Test' : 'Minimize Independent Live Test'
                }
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
          <div
            className="persistent-preview-tools space-y-3"
            role="region"
            aria-label="Independent preview controls"
            tabIndex={0}
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Study-free disposable runtime with optional in-memory saves. Runs with zero Study Sets, grading, or account records.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700/60">
                <input
                  type="checkbox"
                  checked={allowSave}
                  onChange={(e) => setAllowSave(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                <span>Allow optional local saves</span>
              </label>
              <button type="button" className={secondary} onClick={() => setRun((v) => v + 1)}>
                Run Game
              </button>
              <button
                type="button"
                className={secondary}
                disabled={!active || !allowSave}
                onClick={() => void handleSaveCheckpoint()}
              >
                Save Checkpoint
              </button>
              <button
                type="button"
                className={secondary}
                disabled={!active || !allowSave}
                onClick={() => void handleReloadSave()}
              >
                Reload from Save
              </button>
              <button
                type="button"
                className={secondary}
                disabled={!allowSave}
                onClick={() => void handleResetPreviewSave()}
              >
                Reset Preview Save
              </button>
            </div>

            <LiveTestViewportControls
              id="independent-device-viewport"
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
                Draft changed. Run Game to test the current source.
              </p>
            )}

            {state && (
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                Phase: {state.phase} · Schema v{state.stateVersion} · Save:{' '}
                {!state.allowSave
                  ? 'Off'
                  : state.saveRevision !== null
                  ? `rev ${state.saveRevision} (${state.saveStatus})`
                  : state.saveStatus}
                {state.resumedFromSave ? ' · Resumed' : ''}
              </p>
            )}

            {state?.phase === 'exit_confirm' && (
              <div className="holo-card-subtle rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold">Game requested exit preview confirmation.</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => runtime.current?.cancelExitConfirm()}
                  >
                    Stay in Game
                  </button>
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      const shouldSave =
                        allowSave && runtime.current?.getLatestGuestState() !== null;
                      const prep = shouldSave ? handleSaveCheckpoint() : Promise.resolve();
                      void prep.then(() => {
                        setRun((v) => v + 1);
                      });
                    }}
                  >
                    {allowSave ? 'Save & Restart Preview' : 'Restart Preview'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            hidden={Boolean(error)}
            className="persistent-preview-stage min-w-0 max-w-full overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80"
            data-size={stageSize ? 'device' : 'available'}
          >
            <div
              ref={host}
              aria-label="Independent game viewport"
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

          <div className="persistent-preview-status space-y-2">
            {fullscreenNotice && display === 'fullscreen' && (
              <p role="status" className="text-xs">
                {fullscreenNotice}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {statusNote && (
              <p role="status" className="text-xs">
                {statusNote}
              </p>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
