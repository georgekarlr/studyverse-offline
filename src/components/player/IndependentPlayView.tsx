import {useGamePerformance} from '../games/GamePerformance';
import { ResumeHeading } from '../ui/WorkspaceUi';
import {useRunRecovery} from './useRunRecovery';
import {RecoverySaveNotice} from './RecoverySaveNotice';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Maximize2, Menu, Save, ShieldAlert } from 'lucide-react';
import { independentGameLaunchEligibility } from '../../engine/runtime/independentEligibility';
import {
  mountImportedIndependentSandbox,
  mountPackagedIndependentSandbox,
  mountIndependentSandbox,
  type IndependentSandboxOptions,
  type MountedIndependentSandbox,
} from '../../engine/runtime/independentSandbox';
import type { PublicIndependentState } from '../../engine/runtime/independentTypes';
import { prepareLocalEngineSource } from '../../engine/runtime/localEngineProject';
import type { StudyRepository } from '../../persistence/repository';
import { isReservedMarketplaceModuleId } from '../../marketplace/managedLifecycle';
import {collectCheckpointModuleIds} from '../../marketplace/retiredCheckpointReferences';
import {useManagedPlaybackTeardown} from '../../marketplace/playbackTeardown';
import { resolveManagedLaunch } from '../../marketplace/launch';
import {
  acquireLaunchAssetLease,
  releaseLaunchAssetLease,
} from '../../persistence/projectContent/casLeaseRegistry';
import { createRepositoryAssetByteSource } from '../../services/universalProjectAssetSource';
import { createLaunchGenerationCoordinator } from '../../engine/runtime/launchGeneration';
import {
  createRuntimeDiagnosticsStore,
  getLaunchPhaseLabel,
  presentPlayerRuntimeFailure,
  summarizeAssetInventory,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import type { GameModuleRecord, IndependentLaunchConfig } from '../../types/study';
import { useImmersivePresentation } from '../games/useImmersivePresentation';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getAppLifecycleCoordinator } from '../../runtime/lifecycleCoordinator';
import {
  type RecoveryCheckpoint,
} from '../../persistence/recoveryStore';
import {
  saveIndependentRunCheckpoint,
  type IndependentRunCheckpointState,
} from '../../services/studyRecovery';

interface IndependentPlayViewProps {
  owner: string;
  runId: string;
  config: IndependentLaunchConfig;
  module: GameModuleRecord;
  repo: StudyRepository;
  initialCheckpoint?: RecoveryCheckpoint<IndependentRunCheckpointState> | null;
  onExit: () => void;
}

const secondary =
  'holo-btn-secondary rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-50';
const primary =
  'holo-btn-primary rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold disabled:opacity-50';

/**
 * Trusted study-free host view for Independent Games.
 * Keeps the sandboxed iframe mounted continuously across menus, optional saves, and viewport changes
 * with zero access to Study Sets, queues, grading, or official learning records.
 */
export function IndependentPlayView(props: IndependentPlayViewProps) {
  const [launch] = useState(() => ({
    config: structuredClone(props.config),
    module: structuredClone(props.module),
  }));

  const host = useRef<HTMLDivElement>(null);
  const mounted = useRef<MountedIndependentSandbox | null>(null);
  const alive = useRef(false);
  const launches = useMemo(() => createLaunchGenerationCoordinator(), []);
  const managedTeardown=useManagedPlaybackTeardown(launches);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot>(() =>
    diagnosticsStore.getSnapshot()
  );
  const resetOnce = useRef<ReturnType<StudyRepository['resetGameSave']> | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  const [state, setState] = useState<PublicIndependentState | null>(null);
  const [active, setActive] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [mountErrorDetail, setMountErrorDetail] = useState<string | null>(null);
  const [confirmExitNoSave, setConfirmExitNoSave] = useState(false);
  const [saveAndExitBusy, setSaveAndExitBusy] = useState(false);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const recovery = useRunRecovery<IndependentRunCheckpointState>(
    props.owner,props.runId,'independent_run',props.initialCheckpoint,(owner,state,revision)=>{
      return props.repo.withManagedRecoveryWrite(owner,collectCheckpointModuleIds(state),()=>saveIndependentRunCheckpoint(owner,state,revision));
    }
  );
  const startedAt=useRef(props.initialCheckpoint?.state.startedAt??new Date().toISOString());
  const [retryCounter, setRetryCounter] = useState(0);
  const [recoveryGate, setRecoveryGate] = useState<'prompt' | 'active'>(() =>
    props.initialCheckpoint ? 'prompt' : 'active'
  );
  const [confirmDiscardPrompt, setConfirmDiscardPrompt] = useState(false);

  const immersive = recoveryGate === 'active' && !mountError;
  const { root, nativeFullscreen, fullscreenSupported, fullscreenNotice, toggleFullscreen } =
    useImmersivePresentation(immersive);
  const overlayOpen = state?.phase === 'exit_confirm';
  const [menuOpen,setMenuOpen]=useState(false);
  const gamePerformance=useGamePerformance(root,immersive && active,{store:diagnosticsStore},launch.module.id,props.owner,menuOpen || overlayOpen || confirmExitNoSave);
  const menuRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const mountErrorRef = useRef<HTMLDivElement>(null);
  const closeMenu = () => {
    if (menuRef.current?.open) menuRef.current.close();
  };
  const openMenu = () => {
    const d = menuRef.current;
    if (d && !d.open) { setMenuOpen(true); d.showModal(); }
  };

  useEffect(() => {
    if (overlayOpen || confirmExitNoSave || !immersive) closeMenu();
  }, [overlayOpen, confirmExitNoSave, immersive]);

  useEffect(() => {
    if (mountError) mountErrorRef.current?.focus({ preventScroll: true });
  }, [mountError]);

  useEffect(() => {
    if (!overlayOpen || !immersive) return;
    const panel = overlayRef.current?.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.focus({ preventScroll: true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [href], [tabindex="0"]'
        )
      ).filter((e) => e.getClientRects().length);
      if (!controls.length) {
        event.preventDefault();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', trap);
    return () => {
      window.removeEventListener('keydown', trap);
      if (previous?.isConnected && previous.getClientRects().length) {
        previous.focus({ preventScroll: true });
      } else {
        menuButtonRef.current?.focus({ preventScroll: true });
      }
    };
  }, [overlayOpen, immersive, state?.phase]);

  useEffect(() => {
    const unsub = diagnosticsStore.subscribe(setDiagnostics);
    const unsubLifecycle = getAppLifecycleCoordinator().onSuspend((reason) => {
      if (reason === 'pagehide_unload') {
        void launches.disposeAll();
      }
    });
    return () => {
      unsubLifecycle();
      unsub();
      void launches.disposeAll();
    };
  }, [diagnosticsStore, launches]);

  useEffect(() => {
    if (recoveryGate !== 'active') return;
    if(managedTeardown?.closed)return;
    const handle = launches.beginLaunch();
    diagnosticsStore.reset(handle.generation);
    alive.current = true;
    setMountError(null);
    setMountErrorDetail(null);
    setActive(false);
    setState(null);
    setHostNotice(null);

    async function start() {
      try {
        const launchStartMs = performance.now();
        diagnosticsStore.setLaunchPhase('preparing');
        await handle.previousDisposed;
        if (!handle.isCurrent()) return;
        const modId = launch.module.id;
        const managed = isReservedMarketplaceModuleId(modId)
          ? await resolveManagedLaunch(props.repo,props.owner,launch.module,'independent',handle.signal) : null;
        if(!handle.isCurrent())return;
        const latest = managed?.module ?? props.repo.getSavedIndependentProject(modId);
        const launchToken = props.repo.getAdventureLaunchToken(modId);
        if (!latest || !launchToken || !latest.installed || (managed===null&&JSON.stringify(latest)!==JSON.stringify(launch.module))) {
          throw new Error('The selected independent game is no longer available.');
        }

        const existingSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'independent',
        });
        if (!handle.isCurrent()) return;

        if (launch.config.allowSave && launch.config.resetExistingSave && retryCounter === 0) {
          if (!resetOnce.current) {
            if (!existingSummary || existingSummary.revision !== launch.config.expectedSaveRevision) {
              throw Error('Saved state changed since confirmation. Return to the Library.');
            }
            resetOnce.current = props.repo.resetGameSave({
              scope: { moduleId: modId, integrationType: 'independent' },
              expectedRevision: existingSummary.revision,
              expectedLaunchToken: launchToken,
            });
          }
          const resetRes = await resetOnce.current;
          if (!resetRes.ok) {
            throw new Error(resetRes.error);
          }
          if (!handle.isCurrent()) return;
        }

        const currentSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'independent',
        });
        if (!handle.isCurrent()) return;

        const eligibility = independentGameLaunchEligibility(
          latest,
          currentSummary,
          props.repo.listLegacyAssetBearingModuleIds(),Boolean(managed?.preparedPackage)
        );
        if (!eligibility.ok && launch.config.allowSave) {
          throw new Error(eligibility.reason ?? 'Independent game cannot be launched right now.');
        }
        if (!launch.config.allowSave && (!latest.installed || latest.game_type !== 'independent')) {
          throw new Error('Independent game cannot be launched right now.');
        }

        if (
          launch.config.allowSave &&
          retryCounter === 0 &&
          !launch.config.resetExistingSave &&
          (currentSummary?.revision ?? null) !== (launch.config.expectedSaveRevision ?? null)
        ) {
          throw Error('Saved state changed since launch setup. Return to Library.');
        }

        const initialRecord =
          launch.config.allowSave && (launch.config.resumeFromSave || retryCounter > 0)
            ? await props.repo.readGameSave({
                moduleId: modId,
                integrationType: 'independent',
              })
            : null;
        if (!handle.isCurrent() || !host.current) return;

        if (initialRecord && initialRecord.stateVersion !== (latest.state_version ?? 1)) {
          throw new Error(
            `Saved state schema v${initialRecord.stateVersion} is incompatible with game v${latest.state_version ?? 1}.`
          );
        }

        const source = {
          framework: latest.framework,
          files: latest.files,
          entryFile: latest.entry_file,
          sourceCode: latest.source_code,
        };
        const validationStartMs = performance.now();
        const bundles = latest.is_compiled_app
          ? undefined
          : await prepareLocalEngineSource(source);
        if (!handle.isCurrent() || !host.current) return;
        diagnosticsStore.recordStageTimings({
          validationMs: performance.now() - validationStartMs,
        });

        if(managed)await managed.recheck();
        if(!handle.isCurrent()||!host.current)return;
        if (props.repo.getAdventureLaunchToken(modId) !== launchToken) {
          throw new Error('The independent game changed while preparing. Return to Library and relaunch.');
        }

        const safeRecoveredConfig: IndependentLaunchConfig = {
          ...launch.config,
          resumeFromSave: Boolean(launch.config.allowSave && currentSummary),
          resetExistingSave: false,
          expectedSaveRevision: launch.config.allowSave ? currentSummary?.revision ?? null : null,
        };
        launch.config = safeRecoveredConfig;
        recovery.capture({
          runId: props.runId,
          config: safeRecoveredConfig,
          moduleId: latest.id,
          moduleName: latest.name,
          pinnedLaunchToken: launchToken,
          startedAt: startedAt.current,
        });

        const savePort = launch.config.allowSave
          ? props.repo.createScopedGameSavePort(launchToken)
          : null;
        const manifest = !latest.is_compiled_app
          ? props.repo.getUniversalAssetManifest(latest.id)
          : null;
        diagnosticsStore.recordResourceInventory(
          summarizeAssetInventory(manifest?.entries)
        );
        if (manifest && manifest.entries.length > 0) {
          const leaseId = `launch:independent:${latest.id}:${crypto.randomUUID()}`;
          await acquireLaunchAssetLease(leaseId, manifest.entries.map((entry) => entry.digest));
          handle.onCleanup(() => releaseLaunchAssetLease(leaseId));
          if (!handle.isCurrent() || !host.current) {
            await handle.dispose();
            return;
          }
        }
        diagnosticsStore.setLaunchPhase(manifest?.entries.length ? 'loading_resources' : 'starting');
        const assetSource =
          manifest && manifest.entries.length > 0
            ? createRepositoryAssetByteSource(props.repo, latest.id, manifest)
            : undefined;

        const mountOptions: IndependentSandboxOptions = {
          source: { ...source, ...bundles },
          launchToken,
          settleAcceptedSave:Boolean(managed),
          savePort,
          assetSource,
          independent: {
            moduleId: latest.id,
            moduleName: latest.name,
            allowSave: launch.config.allowSave,
            stateVersion: latest.state_version ?? 1,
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
            }
          },
          onState: (nextState) => {
            if (handle.isCurrent()) setState(nextState);
          },
          onCapabilityDenied: (msg) => {
            if (handle.isCurrent()) setHostNotice(msg);
          },
          onSaveResult: (res) => {
            if (!handle.isCurrent()) return;
            if (!res.ok) {
              setHostNotice(res.error);
            } else {
              setHostNotice(null);
              const updatedCfg: IndependentLaunchConfig = {
                ...launch.config,
                resumeFromSave: true,
                resetExistingSave: false,
                expectedSaveRevision: res.record.revision,
              };
              launch.config = updatedCfg;
              recovery.capture({
                runId: props.runId,
                config: updatedCfg,
                moduleId: latest.id,
                moduleName: latest.name,
                pinnedLaunchToken: launchToken,
                startedAt: startedAt.current,
              });
            }
          },
          onDiagnostic: (payload) => {
            if (handle.isCurrent()) diagnosticsStore.recordGuestDiagnostic(payload);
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
          onError: (msg) => {
            if (handle.isCurrent()) {
              const safe = presentPlayerRuntimeFailure({ rawMessage: msg });
              diagnosticsStore.recordHostFailure({ rawMessage: msg });
              setActive(false);
              setMountError(safe.message);
              setMountErrorDetail(safe.remediation);
            }
          },
        };
        const { source: preparedSource, ...trustedOptions } = mountOptions;
        managed?.assertCurrent();
        const instance = managed?.preparedPackage?mountPackagedIndependentSandbox(host.current,managed.preparedPackage,trustedOptions):latest.is_compiled_app
          ? mountImportedIndependentSandbox(host.current, latest.compiled_html!, trustedOptions)
          : mountIndependentSandbox(host.current, { ...trustedOptions, source: preparedSource });
        handle.onCleanup(async () => {
          if (mounted.current === instance) mounted.current = null;
          await instance.dispose();
        });
        if (!handle.isCurrent()) {
          await handle.dispose();
          return;
        }
        mounted.current = instance;
      } catch (err) {
        if (handle.isCurrent()) {
          const raw = err instanceof Error ? err.message : 'Unable to start independent game.';
          const safe = presentPlayerRuntimeFailure({ rawMessage: raw });
          diagnosticsStore.recordHostFailure({ rawMessage: raw });
          setMountError(safe.message);
          setMountErrorDetail(safe.remediation);
        }
      }
    }

    const startup=start();
    if(managedTeardown)managedTeardown.track(startup.finally(()=>handle.drainLateCleanup()));
    return () => {
      alive.current = false;
      void handle.dispose();
    };
  }, [launch, props.repo, retryCounter, launches, managedTeardown, diagnosticsStore, recoveryGate, props.owner, props.runId, props.initialCheckpoint]);

  function handleDeliberateExit() {
    // Failure recovery must not discard the run checkpoint while an accepted
    // managed save is still settling. Existing deliberate active-run exit is unchanged.
    const settled=isReservedMarketplaceModuleId(launch.module.id)&&mountError
      ? mounted.current?.dispose()??Promise.resolve():Promise.resolve();
    void settled.then(()=>recovery.discard()).then(()=>callbacks.current.onExit()).catch(()=>{
      setSaveAndExitBusy(false);
      if(window.confirm('The saved run changed in another window or could not be discarded. Leave without deleting its recovery checkpoint?'))callbacks.current.onExit();
      else setHostNotice('Recovery checkpoint retained. You can continue or retry exit.');
    });
  }

  async function handleSaveCheckpoint() {
    if (!mounted.current || !launch.config.allowSave) return;
    const res = await mounted.current.saveNow();
    if (!alive.current) return;
    setHostNotice(res.ok ? `Progress saved (revision ${res.record.revision}).` : res.error);
  }

  async function handleSaveAndExit() {
    if (saveAndExitBusy) return;
    const sb = mounted.current;
    if (!sb) {
      handleDeliberateExit();
      return;
    }
    closeMenu();
    setSaveAndExitBusy(true);
    setHostNotice(null);
    try {
      if (launch.config.allowSave && sb.getLatestGuestState() !== null) {
        const res = await sb.saveNow();
        if (!res.ok) {
          if (alive.current) {
            setHostNotice(res.error);
            setSaveAndExitBusy(false);
          }
          return;
        }
      }
      if (alive.current) handleDeliberateExit();
    } catch (err) {
      if (alive.current) {
        setHostNotice(err instanceof Error ? err.message : 'Unable to save before exiting.');
        setSaveAndExitBusy(false);
      }
    }
  }

  async function handleConfirmExitWithoutSaving() {
    setConfirmExitNoSave(false);
    if (alive.current) handleDeliberateExit();
  }

  if (recoveryGate === 'prompt' && props.initialCheckpoint) {
    const tokenMismatch =
      props.repo.getAdventureLaunchToken(launch.module.id) !==
      props.initialCheckpoint.state.pinnedLaunchToken;
    const currentSave = launch.config.allowSave
      ? props.repo
          .listGameSaveSummaries('independent')
          .find((s) => s.moduleId === launch.module.id)
      : null;
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="resume-session holo-hero space-y-5 rounded-3xl p-5 sm:p-7">
          <ResumeHeading>
            Continue your game?
          </ResumeHeading>
          <div className="holo-card-subtle space-y-2 rounded-2xl p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">{launch.module.name}</p>
            <p>
              {!launch.config.allowSave
                ? 'Saves are disabled for this run.'
                : currentSave
                  ? `Saved game state (rev ${currentSave.revision})`
                  : 'No saved game yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              If saving is enabled, you’ll return to the last compatible save. Unsaved changes in the scene will be lost.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Session saved on this device · {new Date(props.initialCheckpoint.updatedAt).toLocaleString()}
            </p>
          </div>
          {tokenMismatch && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
            >
              This Independent Game changed since this run started. Return to Independent Games to relaunch cleanly.
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            {!tokenMismatch && (
              <button
                type="button"
                className={primary}
                onClick={() => {
                  launch.config = {
                    ...launch.config,
                    resumeFromSave: Boolean(launch.config.allowSave && currentSave),
                    resetExistingSave: false,
                    expectedSaveRevision: launch.config.allowSave
                      ? currentSave?.revision ?? null
                      : null,
                  };
                  setRecoveryGate('active');
                }}
              >
                Continue Game
              </button>
            )}
            <button
              type="button"
              className={secondary}
              onClick={() => setConfirmDiscardPrompt(true)}
            >
              {tokenMismatch ? 'Back to Independent Games' : 'Discard Run'}
            </button>
          </div>
        </div>
        <ConfirmDialog
          open={confirmDiscardPrompt}
          title="Leave independent run?"
          description="This closes the recovered run address. Any committed save slots remain untouched."
          confirmLabel="Leave Run"
          onConfirm={() => {
            setConfirmDiscardPrompt(false);
            handleDeliberateExit();
          }}
          onCancel={() => setConfirmDiscardPrompt(false)}
        />
      </div>
    );
  }

  const saveLabel = !launch.config.allowSave
    ? 'Saves Off'
    : !state
    ? 'Preparing'
    : state.saveStatus === 'saving'
    ? 'Saving…'
    : state.saveStatus === 'error'
    ? 'Save Error'
    : state.saveRevision !== null
    ? `Saved · rev ${state.saveRevision}`
    : 'Unsaved';

  return (
    <div
      ref={root}
      className={
        immersive
          ? 'immersive-game-host independent-immersive-host'
          : 'mx-auto max-w-6xl px-3 sm:px-6 py-4 sm:py-6 space-y-4'
      }
      aria-label={launch.module.name + ' independent game'}
    >
      <div
        ref={host}
        hidden={!immersive}
        inert={overlayOpen || confirmExitNoSave}
        aria-label="Independent game stage"
        className="immersive-game-stage independent-immersive-stage"
      />
      {gamePerformance.overlay}
      {immersive && (
        <>
          <button
            ref={menuButtonRef}
            type="button"
            data-side={gamePerformance.settings.menuSide} className="immersive-game-menu independent-immersive-menu"
            aria-label="Independent game menu"
            onClick={openMenu}
            disabled={overlayOpen || confirmExitNoSave || saveAndExitBusy}
          >
            <Menu size={19} aria-hidden="true" />
            <span className="session-immersive-title">{launch.module.name}</span>
            <span>{saveLabel}</span>
          </button>
          {!active && (
            <p role="status" aria-live="polite" className="session-immersive-loading">
              {diagnostics.launchPhase === 'restoring_graphics'
                ? 'Restoring graphics…'
                : `${getLaunchPhaseLabel(diagnostics.launchPhase)}…`}
            </p>
          )}
          {active && diagnostics.launchPhase === 'restoring_graphics' && (
            <p role="status" aria-live="polite" className="session-immersive-loading">
              Restoring graphics…
            </p>
          )}
          <RecoverySaveNotice message={recovery.error} onRetry={recovery.retry} immersive/>
          {hostNotice && (
            <p role="status" className="independent-immersive-notice">
              {hostNotice}
            </p>
          )}
          <dialog
            ref={menuRef} onClose={()=>setMenuOpen(false)}
            aria-label="Independent game controls"
            className="adventure-immersive-dialog app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeMenu();
            }}
          >
            <div className="holo-modal rounded-2xl p-4 space-y-3 text-slate-900 dark:text-slate-100">
              <div className="min-w-0 space-y-1">
                <RecoverySaveNotice message={recovery.error} onRetry={recovery.retry}/>
                {hostNotice && (
                  <p role="status" className="text-sm break-words">
                    {hostNotice}
                  </p>
                )}
                <button type="button" className={primary + ' w-full'} onClick={closeMenu}>
                  Resume Game
                </button>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                    {launch.module.name}
                  </h1>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      !launch.config.allowSave
                        ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                        : state?.saveStatus === 'error'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : state?.saveStatus === 'saving'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {saveLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Schema v{launch.module.state_version ?? 1} · Study-free independent game
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {launch.config.allowSave && (
                  <>
                    <button
                      type="button"
                      disabled={!active}
                      onClick={() => void handleSaveCheckpoint()}
                      className={secondary}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>Save</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={saveAndExitBusy}
                      onClick={() => void handleSaveAndExit()}
                      className={secondary}
                    >
                      {saveAndExitBusy ? 'Saving…' : 'Save & Exit'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={saveAndExitBusy}
                  onClick={() => {
                    closeMenu();
                    if (launch.config.allowSave) {
                      setConfirmExitNoSave(true);
                    } else {
                      void handleConfirmExitWithoutSaving();
                    }
                  }}
                  className={secondary}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Exit</span>
                  </span>
                </button>
              </div>
              {gamePerformance.controls}
              {fullscreenSupported && (
                <button
                  type="button"
                  className={secondary + ' w-full flex items-center justify-center gap-2'}
                  onClick={() => {
                    closeMenu();
                    void toggleFullscreen();
                  }}
                >
                  <Maximize2 size={17} />
                  {nativeFullscreen ? 'Exit device fullscreen' : 'Device fullscreen'}
                </button>
              )}
              {fullscreenNotice && (
                <p role="status" className="text-xs">
                  {fullscreenNotice}
                </p>
              )}
            </div>
          </dialog>
        </>
      )}

      <div ref={overlayRef} className="independent-immersive-overlays">
        {state?.phase === 'exit_confirm' && (
          <div
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="independent-exit-req-title"
            className="independent-immersive-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="independent-overlay-panel holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
              <h2 id="independent-exit-req-title" className="text-base font-bold">
                Leave independent game?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {launch.config.allowSave
                  ? 'Save your current progress before returning to the Independent Games Library.'
                  : 'Return to the Independent Games Library.'}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={secondary}
                  onClick={() => mounted.current?.cancelExitConfirm()}
                >
                  Continue Playing
                </button>
                <button
                  type="button"
                  className={primary}
                  onClick={() => void handleSaveAndExit()}
                >
                  {launch.config.allowSave ? 'Save & Exit' : 'Exit Game'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {mountError && (
        <div ref={mountErrorRef} tabIndex={-1} className="holo-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-300">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold">Unable to continue game</h2>
          </div>
          <p role="alert" className="text-sm">
            {mountError}
          </p>
          {mountErrorDetail && (
            <p className="text-sm text-slate-600 dark:text-slate-300">{mountErrorDetail}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {(launch.config.allowSave || diagnostics.lastError?.recoverable !== false) && (
              <button
                type="button"
                className={primary}
                onClick={() => {
                  setMountError(null);
                  setMountErrorDetail(null);
                  setRetryCounter((c) => c + 1);
                }}
              >
                {launch.config.allowSave ? 'Reload Last Saved State' : 'Retry Launch'}
              </button>
            )}
            <button type="button" className={secondary} onClick={handleDeliberateExit}>
              Return to Independent Games Library
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmExitNoSave}
        title="Exit without saving recent changes?"
        description="Any progress since your last saved checkpoint will not be preserved."
        confirmLabel="Exit Without Saving"
        destructive
        onConfirm={() => void handleConfirmExitWithoutSaving()}
        onCancel={() => setConfirmExitNoSave(false)}
      />
    </div>
  );
}
