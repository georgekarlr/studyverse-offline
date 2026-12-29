import {useGamePerformance} from '../games/GamePerformance';
import { ResumeHeading } from '../ui/WorkspaceUi';
import {useRunRecovery} from './useRunRecovery';
import {RecoverySaveNotice} from './RecoverySaveNotice';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, LogOut, Maximize2, Menu, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import {
  adventureGameLaunchEligibility,
  buildAdventureStudySelection,
} from '../../engine/runtime/adventureEligibility';
import type { PublicAdventureState } from '../../engine/runtime/adventureProtocol';
import { mountAdventureSandbox,mountImportedAdventureSandbox,mountPackagedAdventureSandbox, type AdventureSandboxOptions,type MountedAdventureSandbox } from '../../engine/runtime/adventureSandbox';
import { prepareLocalEngineSource } from '../../engine/runtime/localEngineProject';
import type { StudyRepository } from '../../persistence/repository';
import { isReservedMarketplaceModuleId } from '../../marketplace/managedLifecycle';
import {collectCheckpointModuleIds} from '../../marketplace/retiredCheckpointReferences';
import {trackPlaybackWork,useManagedPlaybackTeardown} from '../../marketplace/playbackTeardown';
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
import type {
  ActivityCompletionReceipt,
  AdventureLaunchConfig,
  GameModuleRecord,
  LearnerAnswer,
  StudyQueueItem,
  StudySetWithItems,
} from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useImmersivePresentation } from '../games/useImmersivePresentation';
import { getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';
import { ItemPlayer } from './ItemPlayer';
import { getAppLifecycleCoordinator } from '../../runtime/lifecycleCoordinator';
import {
  type RecoveryCheckpoint,
} from '../../persistence/recoveryStore';
import {
  saveAdventureRunCheckpoint,
  type AdventureRunCheckpointState,
} from '../../services/studyRecovery';

interface AdventurePlayViewProps {
  owner: string;
  runId: string;
  config: AdventureLaunchConfig;
  module: GameModuleRecord;
  sets: StudySetWithItems[];
  repo: StudyRepository;
  initialCheckpoint?: RecoveryCheckpoint<AdventureRunCheckpointState> | null;
  onExit: () => void;
  onActivityRecorded?: () => void;
}

const secondary =
  'holo-btn-secondary rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-50';
const primary =
  'holo-btn-primary rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold disabled:opacity-50';

/**
 * Trusted host view for Study Adventure / RPG.
 * Keeps the sandboxed world iframe mounted continuously across activity overlays,
 * saves, and viewport resizes without exposing repository or answer keys to the guest.
 */
export function AdventurePlayView(props: AdventurePlayViewProps) {
  const [launch] = useState(() => ({
    config: structuredClone(props.config),
    module: structuredClone(props.module),
    selection: buildAdventureStudySelection(
      props.sets,
      props.config.selectedSetIds,
      props.module.supported_types,
      props.module.id
    ),
  }));

  const host = useRef<HTMLDivElement>(null);
  const mounted = useRef<MountedAdventureSandbox | null>(null);
  const alive = useRef(false);
  const launches = useMemo(() => createLaunchGenerationCoordinator(), []);
  const managedTeardown=useManagedPlaybackTeardown(launches);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot>(() =>
    diagnosticsStore.getSnapshot()
  );
  const resetOnce=useRef<ReturnType<StudyRepository['resetGameSave']>|null>(null);
  const launchFence=useRef<string|null>(null);
  const completionBusy=useRef(false);
  const callbacks = useRef(props);
  callbacks.current = props;

  const [state, setState] = useState<PublicAdventureState | null>(null);
  const [active, setActive] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [mountErrorDetail, setMountErrorDetail] = useState<string | null>(null);
  const [activityTopic, setActivityTopic] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, LearnerAnswer>>({});
  const [committedReceipt, setCommittedReceipt] = useState<ActivityCompletionReceipt | null>(null);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [confirmExitNoSave, setConfirmExitNoSave] = useState(false);
  const [saveAndExitBusy, setSaveAndExitBusy] = useState(false);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const recovery = useRunRecovery<AdventureRunCheckpointState>(
    props.owner,props.runId,'adventure_run',props.initialCheckpoint,(owner,state,revision)=>{
      return props.repo.withManagedRecoveryWrite(owner,collectCheckpointModuleIds(state),()=>saveAdventureRunCheckpoint(owner,state,revision));
    }
  );
  const startedAt=useRef(props.initialCheckpoint?.state.startedAt??new Date().toISOString());
  const [retryCounter, setRetryCounter] = useState(0);
  const [recoveryGate, setRecoveryGate] = useState<'prompt' | 'active'>(() =>
    props.initialCheckpoint ? 'prompt' : 'active'
  );
  const [confirmDiscardPrompt, setConfirmDiscardPrompt] = useState(false);

  const immersive = recoveryGate === 'active' && !mountError;
  const {root,nativeFullscreen,fullscreenSupported,fullscreenNotice,toggleFullscreen}=useImmersivePresentation(immersive);
  const activityOverlay=Boolean(state&&['activity_requested','activity_active','review_pending','completion_saving','exit_confirm'].includes(state.phase)||committedReceipt);
  const [menuOpen,setMenuOpen]=useState(false);
  const gamePerformance=useGamePerformance(root,immersive && active,{store:diagnosticsStore},launch.module.id,props.owner,menuOpen || activityOverlay || confirmExitNoSave);
  const menuRef=useRef<HTMLDialogElement>(null);
  const studyButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef=useRef<HTMLButtonElement>(null);
  const overlayRef=useRef<HTMLDivElement>(null);
  const mountErrorRef=useRef<HTMLDivElement>(null);
  const closeMenu=()=>{if(menuRef.current?.open)menuRef.current.close();};
  const openMenu=()=>{const d=menuRef.current;if(d&&!d.open){setMenuOpen(true);d.showModal();}};
  useEffect(()=>{if(activityOverlay||confirmExitNoSave||!immersive)closeMenu();},[activityOverlay,confirmExitNoSave,immersive]);
  useEffect(()=>{if(mountError)mountErrorRef.current?.focus({preventScroll:true});},[mountError]);
  useEffect(()=>{
    if(!activityOverlay||!immersive)return;
    const panel=overlayRef.current?.querySelector<HTMLElement>('[role="dialog"]');
    if(!panel)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    panel.focus({preventScroll:true});
    const trap=(event:KeyboardEvent)=>{
      if(event.key!=='Tab')return;
      const controls=Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [href], [tabindex="0"]')).filter(e=>e.getClientRects().length);
      if(!controls.length){event.preventDefault();return;}
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first.focus();}
    };
    window.addEventListener('keydown',trap);
    return()=>{window.removeEventListener('keydown',trap);if(previous?.isConnected&&previous.getClientRects().length)previous.focus({preventScroll:true});else menuButtonRef.current?.focus({preventScroll:true});};
  },[activityOverlay,immersive,state?.phase,Boolean(committedReceipt)]);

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
          ? await resolveManagedLaunch(props.repo,props.owner,launch.module,'study_adventure',handle.signal) : null;
        if(!handle.isCurrent())return;
        const latest = managed?.module ?? props.repo.getSavedAdventureProject(modId);
        const launchToken = props.repo.getAdventureLaunchToken(modId);
        if (!latest || !launchToken||!latest.installed||(managed===null&&JSON.stringify(latest)!==JSON.stringify(launch.module))) {
          throw new Error('The selected adventure game is no longer available.');
        }

        const existingSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'study_adventure',
        });
        if (!handle.isCurrent()) return;

        launchFence.current=launchToken;
        if (launch.config.resetExistingSave && retryCounter===0) {
          if(!resetOnce.current){
            if(!existingSummary||existingSummary.revision!==launch.config.expectedSaveRevision)throw Error('Saved world changed since confirmation. Return to the Library.');
            resetOnce.current=props.repo.resetGameSave({
            scope: { moduleId: modId, integrationType: 'study_adventure' },
            expectedRevision: existingSummary.revision,
            expectedLaunchToken: launchToken,
          });}
          const resetRes=await resetOnce.current;
          if (!resetRes.ok) {
            throw new Error(resetRes.error);
          }
          if (!handle.isCurrent()) return;
        }

        const currentSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'study_adventure',
        });
        if (!handle.isCurrent()) return;

        const eligibility = adventureGameLaunchEligibility(
          latest,
          currentSummary,
          props.repo.listLegacyAssetBearingModuleIds(),Boolean(managed?.preparedPackage)
        );
        if (!eligibility.ok) {
          throw new Error(eligibility.reason ?? 'Adventure game cannot be launched right now.');
        }

        if(retryCounter===0&&!launch.config.resetExistingSave&&(currentSummary?.revision??null)!==(launch.config.expectedSaveRevision??null))throw Error('Saved world changed since launch setup. Return to Library.');
        const initialRecord = launch.config.resumeFromSave||retryCounter>0
          ? await props.repo.readGameSave({
              moduleId: modId,
              integrationType: 'study_adventure',
            })
          : null;
        if (!handle.isCurrent() || !host.current) return;

        if (initialRecord && initialRecord.stateVersion !== (latest.state_version ?? 1)) {
          throw new Error(
            `Saved world schema v${initialRecord.stateVersion} is incompatible with game v${latest.state_version ?? 1}.`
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
          throw new Error('The adventure game changed while preparing. Return to Library and relaunch.');
        }

        const safeRecoveredConfig: AdventureLaunchConfig = {
          ...launch.config,
          resumeFromSave: Boolean(currentSummary),
          resetExistingSave: false,
          expectedSaveRevision: currentSummary?.revision ?? null,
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

        const pendingReceipts = props.repo.listPendingActivityReceipts(modId);
        const savePort = props.repo.createScopedGameSavePort(launchToken);
        const manifest = !latest.is_compiled_app
          ? props.repo.getUniversalAssetManifest(latest.id)
          : null;
        diagnosticsStore.recordResourceInventory(
          summarizeAssetInventory(manifest?.entries)
        );
        if (manifest && manifest.entries.length > 0) {
          const leaseId = `launch:adventure:${latest.id}:${crypto.randomUUID()}`;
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

        const mountOptions:AdventureSandboxOptions = {
          source: { ...source, ...bundles },
          launchToken,
          settleAcceptedSave:Boolean(managed),
          savePort,
          assetSource,
          adventure: {
            moduleId: latest.id,
            moduleName: latest.name,
            checkMode: launch.config.checkMode,
            supportedTypes: latest.supported_types,
            stateVersion: latest.state_version ?? 1,
            resumedFromSave: Boolean(initialRecord),
            initialSavedState: initialRecord?.state ?? null,
            initialSaveRevision: initialRecord?.revision ?? null,
            pendingReceipts,
            availableQueue: launch.selection.eligibleQueue,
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
          onActivityRequest: (req) => {
            if (handle.isCurrent()) {
              setActivityTopic(req.topicLabel ?? 'Study Encounter');
              setActivityError(null);
            }
          },
          onFinishRequested: () => {
            if (handle.isCurrent()) setActivityError(null);
          },
          onCancelRequested: () => {
            if (handle.isCurrent()) {
              mounted.current?.cancelActivity();
              setActivityError(null);
              menuButtonRef.current?.focus({preventScroll:true});
            }
          },
          onAckReceipt: async (activityId,committedRevision) => Boolean(await trackPlaybackWork(managedTeardown,props.repo.acknowledgeActivityReceipt(latest.id, activityId,{expectedLaunchToken:launchToken,committedRevision}))),
          onSaveResult: (res) => {
            if (!handle.isCurrent()) return;
            if (!res.ok) {
              setHostNotice(res.error);
            } else {
              setHostNotice(null);
              const updatedCfg: AdventureLaunchConfig = {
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
        const {source:preparedSource,...trustedOptions}=mountOptions;
        managed?.assertCurrent();
        const instance=managed?.preparedPackage?mountPackagedAdventureSandbox(host.current,managed.preparedPackage,trustedOptions):latest.is_compiled_app?mountImportedAdventureSandbox(host.current,latest.compiled_html!,trustedOptions):mountAdventureSandbox(host.current,{...trustedOptions,source:preparedSource});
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
          const raw = err instanceof Error ? err.message : 'Unable to start adventure game.';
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

  const activeEntry: StudyQueueItem | null = useMemo(() => {
    void state?.activity?.itemRevision;
    void state?.phase;
    return mounted.current?.getActiveQueueEntry() ?? null;
  }, [state?.activity?.itemRevision, state?.phase]);

  const reviewPreview = useMemo(() => {
    void state?.phase;
    return state?.phase === 'review_pending' || state?.phase === 'completion_saving'
      ? mounted.current?.getActiveActivityEvaluationPreview() ?? []
      : [];
  }, [state?.phase]);

  const act = state?.activity ?? null;

  function currentDraftKey(): string | null {
    if (!act) return null;
    return `${act.activityId}::${act.currentIndex}`;
  }

  function commitPendingDraftIfNeeded(): boolean {
    if (!mounted.current || !act) return true;
    if (act.answer && !act.editing) return true;
    const key = currentDraftKey();
    const pendingAns = key ? draftAnswers[key] : undefined;
    if (!pendingAns) return true;
    const res = mounted.current.submitHostAnswer(pendingAns);
    if (!res.ok) {
      setActivityError(res.error);
      return false;
    }
    setActivityError(null);
    return true;
  }

  function handleOpenHostActivity() {
    if (!mounted.current) return;
    closeMenu();
    setActivityError(null);
    const res = mounted.current.requestHostActivity({ topicLabel: 'Host Study Session' });
    if (res === 'empty') {
      setHostNotice('No eligible study items selected. Return to Library to include Study Sets.');
    }
  }

  function handleNavigate(delta: number) {
    if (!mounted.current || !act) return;
    if (launch.config.checkMode === 'review_at_end' && !commitPendingDraftIfNeeded()) {
      return;
    }
    setActivityError(null);
    mounted.current.navigateActivity(act.currentIndex + delta);
  }

  function handleFinishToReview() {
    if (!mounted.current || !act) return;
    if (launch.config.checkMode === 'review_at_end' && !commitPendingDraftIfNeeded()) {
      return;
    }
    if (!mounted.current.finishHostActivityToReview()) {
      setActivityError('Answer at least one item before finishing the activity.');
      return;
    }
    setActivityError(null);
  }

  async function handleConfirmCommitActivity() {
    const sb = mounted.current;
    if (!sb || completionBusy.current||!launchFence.current) return;
    const snapshot = sb.confirmFinishActivity();
    if (!snapshot) return;
    completionBusy.current=true;
    setSavingCompletion(true);
    setActivityError(null);
    try {
      const receipt = await trackPlaybackWork(managedTeardown,callbacks.current.repo.recordAdventureActivityCompletion({
        expectedLaunchToken:launchFence.current,
        activityId: snapshot.activityId,
        moduleId: snapshot.moduleId,
        completionFingerprint: snapshot.completionFingerprint,
        studySetId: snapshot.studySetId,
        startedAt: snapshot.startedAt,
        summary: snapshot.summary,
        attempts: snapshot.attempts,
      }));
      if (!alive.current||mounted.current!==sb) return;
      sb.applyCompletionCommitted(receipt);
      setCommittedReceipt(receipt);
      callbacks.current.onActivityRecorded?.();
    } catch (err) {
      if (alive.current) {
        setActivityError(
          err instanceof Error ? err.message : 'Unable to save study activity results.'
        );
      }
    } finally {
      completionBusy.current=false;
      if (alive.current) setSavingCompletion(false);
    }
  }

  async function handleSaveCheckpoint() {
    if (!mounted.current) return;
    const res = await mounted.current.saveNow();
    if (!alive.current) return;
    setHostNotice(
      res.ok ? `Progress saved (revision ${res.record.revision}).` : res.error
    );
  }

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

  async function handleSaveAndExit() {
    if (saveAndExitBusy||completionBusy.current) return;
    const sb = mounted.current;
    if (!sb) {
      handleDeliberateExit();
      return;
    }
    closeMenu();
    setSaveAndExitBusy(true);
    setHostNotice(null);
    try {
      const hasGuestState = sb.getLatestGuestState() !== null;
      if (hasGuestState) {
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
    if(completionBusy.current)return;
    if (alive.current) handleDeliberateExit();
  }

  if (recoveryGate === 'prompt' && props.initialCheckpoint) {
    const tokenMismatch =
      props.repo.getAdventureLaunchToken(launch.module.id) !==
      props.initialCheckpoint.state.pinnedLaunchToken;
    const currentSave = props.repo
      .listGameSaveSummaries('study_adventure')
      .find((s) => s.moduleId === launch.module.id);
    const pendingRewards = props.repo.listPendingActivityReceipts(launch.module.id).length;
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="resume-session holo-hero space-y-5 rounded-3xl p-5 sm:p-7">
          <ResumeHeading>
            Continue your adventure?
          </ResumeHeading>
          <div className="holo-card-subtle space-y-2 rounded-2xl p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">{launch.module.name}</p>
            <p>
              {currentSave
                ? `Saved world checkpoint (rev ${currentSave.revision})`
                : 'No saved world yet'}
              {pendingRewards > 0 ? ` · ${pendingRewards} pending reward receipt(s)` : ''}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your saved world and study settings will return. Your exact position may change after restarting the browser.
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
              This Adventure Game changed since this run started. Return to Study Adventure Games to relaunch cleanly.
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
                    resumeFromSave: Boolean(currentSave),
                    resetExistingSave: false,
                    expectedSaveRevision: currentSave?.revision ?? null,
                  };
                  setRecoveryGate('active');
                }}
              >
                Continue Adventure
              </button>
            )}
            <button
              type="button"
              className={secondary}
              onClick={() => setConfirmDiscardPrompt(true)}
            >
              {tokenMismatch ? 'Back to Adventure Games' : 'Discard Run'}
            </button>
          </div>
        </div>
        <ConfirmDialog
          open={confirmDiscardPrompt}
          title="Leave saved adventure run?"
          description="This only closes the recovered launch link. Saved world slots remain in your local library."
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

  const saveLabel = !state
    ? 'Preparing'
    : state.saveStatus === 'saving'
    ? 'Saving…'
    : state.saveStatus === 'error'
    ? 'Save Error'
    : state.saveRevision !== null
    ? `Saved · rev ${state.saveRevision}`
    : 'Unsaved';

  return (
    <div ref={root} className={immersive?'immersive-game-host adventure-immersive-host':'mx-auto max-w-6xl px-3 sm:px-6 py-4 sm:py-6 space-y-4'} aria-label={launch.module.name+' adventure game'}>
      <div ref={host} hidden={!immersive} inert={activityOverlay||confirmExitNoSave} aria-label="Adventure world stage" className="immersive-game-stage adventure-immersive-stage"/>
      {gamePerformance.overlay}
      {immersive&&<>
        <button ref={menuButtonRef} type="button" data-side={gamePerformance.settings.menuSide} className="immersive-game-menu adventure-immersive-menu" aria-label="Adventure game menu" onClick={openMenu} disabled={activityOverlay||confirmExitNoSave||saveAndExitBusy}>
          <Menu size={19} aria-hidden="true"/><span className="session-immersive-title">{launch.module.name}</span>
          <span>{saveLabel}</span><span>{state?.pendingReceipts.length?state.pendingReceipts.length+' reward delivery pending':'Reward delivery complete'}</span>
        </button>
        {!active&&<p role="status" aria-live="polite" className="session-immersive-loading">{diagnostics.launchPhase==='restoring_graphics'?'Restoring graphics…':`${getLaunchPhaseLabel(diagnostics.launchPhase)}…`}</p>}
        {active&&diagnostics.launchPhase==='restoring_graphics'&&<p role="status" aria-live="polite" className="session-immersive-loading">Restoring graphics…</p>}
        <RecoverySaveNotice message={recovery.error} onRetry={recovery.retry} immersive/>
         {hostNotice&&<p role="status" className="adventure-immersive-notice">{hostNotice}</p>}
        <dialog ref={menuRef} onClose={()=>setMenuOpen(false)} aria-label="Adventure game controls" className="adventure-immersive-dialog app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60" onClick={e=>{if(e.target===e.currentTarget)closeMenu();}}>
      <div className="holo-modal rounded-2xl p-4 space-y-3 text-slate-900 dark:text-slate-100">
        <div className="min-w-0 space-y-0.5">
          <RecoverySaveNotice message={recovery.error} onRetry={recovery.retry}/>
           {hostNotice&&<p role="status" className="text-sm break-words">{hostNotice}</p>}
        <button type="button" className={primary+' w-full'} onClick={closeMenu}>Resume Game</button>
        <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {launch.module.name}
            </h1>
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                state?.saveStatus === 'error'
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : state?.saveStatus === 'saving'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {saveLabel}
            </span>
          </div>
          {state&&<p role="status" className="text-xs text-slate-500 dark:text-slate-400">{state.pendingReceipts.length?`${state.pendingReceipts.length} reward delivery pending`:'Reward delivery complete'}</p>}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Schema v{launch.module.state_version ?? 1} ·{' '}
            {launch.selection.explorationOnly
              ? 'Exploration-only mode'
              : `${launch.selection.eligibleItemCount} eligible study item(s) · ${
                  launch.config.checkMode === 'review_at_end' ? 'Review at End' : 'After Answering'
                }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={studyButtonRef}
            type="button"
            disabled={!active || state?.phase !== 'world' || launch.selection.explorationOnly}
            onClick={handleOpenHostActivity}
            className={primary}
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Study Activity</span>
            </span>
          </button>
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
            disabled={saveAndExitBusy||savingCompletion}
            onClick={() => void handleSaveAndExit()}
            className={secondary}
          >
            {saveAndExitBusy ? 'Saving…' : 'Save & Exit'}
          </button>
          <button
            type="button"
            disabled={savingCompletion||saveAndExitBusy}
            onClick={() => {closeMenu();setConfirmExitNoSave(true);}}
            className={secondary}
          >
            <span className="inline-flex items-center gap-1.5">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Exit</span>
            </span>
          </button>
        </div>
        {gamePerformance.controls}
        {fullscreenSupported&&<button type="button" className={secondary+' w-full flex items-center justify-center gap-2'} onClick={()=>{closeMenu();void toggleFullscreen();}}><Maximize2 size={17}/>{nativeFullscreen?'Exit device fullscreen':'Device fullscreen'}</button>}
        {fullscreenNotice&&<p role="status" className="text-xs">{fullscreenNotice}</p>}
      </div>
        </dialog>
      </>}
      <div ref={overlayRef} className="adventure-immersive-overlays">
        {/* Guest Activity Request Confirmation Overlay */}
        {state?.phase === 'activity_requested' && (
          <div
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="adventure-activity-request-title"
            className="adventure-immersive-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="adventure-overlay-panel holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
              <h2 id="adventure-activity-request-title" className="text-base font-bold">
                Start Study Activity?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {launch.selection.explorationOnly
                  ? `${launch.module.name} proposed a study encounter${
                      activityTopic ? ` (${activityTopic})` : ''
                    }, but no compatible Study Sets are selected for this launch.`
                  : `${launch.module.name} is inviting you to complete a study activity${
                      activityTopic ? ` (${activityTopic})` : ''
                    }. StudyVerse evaluates answers and issues verified rewards.`}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={secondary}
                  onClick={() => {
                    mounted.current?.declineActivityRequest();
                    setActivityTopic(null);
                    menuButtonRef.current?.focus({preventScroll:true});
                  }}
                >
                  {launch.selection.explorationOnly ? 'Return to World' : 'Decline'}
                </button>
                {!launch.selection.explorationOnly && (
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      const out = mounted.current?.approveActivityRequest();
                      if (out === 'empty') {
                        setHostNotice('No eligible study items available.');
                      }
                      setActivityTopic(null);
                    }}
                  >
                    Begin Study Activity
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Study Activity Overlay */}
        {(state?.phase === 'activity_active' ||
          state?.phase === 'review_pending' ||
          state?.phase === 'completion_saving') && (
          <div
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="adventure-activity-title"
            className="adventure-immersive-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-5"
          >
            <div className="adventure-activity-panel holo-modal w-full max-w-3xl rounded-2xl overflow-hidden flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-3.5 shrink-0">
                <div>
                  <h2 id="adventure-activity-title" className="text-base font-bold">
                    {state.phase === 'activity_active' && act
                      ? `Study Activity · Item ${act.currentIndex + 1} of ${act.total}`
                      : 'Review Activity Results'}
                  </h2>
                  {act && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {act.answeredCount}/{act.total} answered ·{' '}
                      {launch.config.checkMode === 'review_at_end'
                        ? 'Review at End'
                        : 'After Answering'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={savingCompletion}
                  onClick={() => {
                    mounted.current?.cancelActivity();
                    setActivityError(null);
                    menuButtonRef.current?.focus({preventScroll:true});
                  }}
                  className={secondary}
                >
                  Cancel Activity
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {activityError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-400/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-900 dark:text-rose-200"
                  >
                    {activityError}
                  </div>
                )}

                {state.phase === 'activity_active' && act && activeEntry && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-sky-300">
                        <ItemTypeIcon type={activeEntry.item.item_type} className="h-4 w-4" />
                        <span>{getItemTypeLabel(activeEntry.item.item_type)}</span>
                      </span>
                      <span>{activeEntry.studySetTitle}</span>
                    </div>

                    <ItemPlayer imageSource={{ repo: props.repo, setId: activeEntry.item.study_set_id }}
                      item={activeEntry.item.data}
                      itemKey={`${act.activityId}::${act.currentIndex}::${act.editing ? 'edit' : 'view'}`}
                      mode="practice"
                      checkMode={launch.config.checkMode}
                      initialAnswer={
                        act.answer ?? draftAnswers[`${act.activityId}::${act.currentIndex}`]
                      }
                      savedResult={
                        launch.config.checkMode === 'after_answering' && act.feedback && !act.editing
                          ? {
                              valid: true,
                              isCorrect: act.feedback.isCorrect,
                              isCompletionOnly: act.feedback.isCompletionOnly,
                              score: act.feedback.score,
                              feedback: act.feedback.feedback,
                              correctAnswerDisplay: act.feedback.correctAnswerDisplay,
                              explanation: act.feedback.explanation,
                            }
                          : null
                      }
                      onAnswerChange={(ans) => {
                        const k = `${act.activityId}::${act.currentIndex}`;
                        setDraftAnswers((prev) => ({ ...prev, [k]: ans }));
                      }}
                      onEvaluated={(_res, ans) => {
                        if (!mounted.current) return;
                        if (act.answer && !act.editing) return;
                        const submitted = mounted.current.submitHostAnswer(ans);
                        if (!submitted.ok) {
                          setActivityError(submitted.error);
                        } else {
                          setActivityError(null);
                        }
                      }}
                    />

                    {act.answer && !act.editing && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className={secondary}
                          onClick={() => mounted.current?.reopenActivityAnswer()}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {launch.config.checkMode === 'review_at_end'
                                ? 'Edit Answer'
                                : 'Retry Item'}
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {(state.phase === 'review_pending' || state.phase === 'completion_saving') && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Confirm completion to save official study history and issue your adventure reward receipt.
                    </p>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60 rounded-xl border border-slate-200/70 dark:border-slate-700/60 overflow-hidden">
                      {reviewPreview.map((attempt, idx) => (
                        <div key={`${attempt.studyItemId}_${idx}`} className="p-3 text-sm space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {idx + 1}. {attempt.promptPreview}
                            </span>
                            <span className="font-mono text-xs font-semibold tabular-nums">
                              {attempt.isCompletionOnly
                                ? 'Reviewed'
                                : `${Math.round(attempt.score * 100)}%`}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {attempt.feedback}
                            {!attempt.isCorrect && !attempt.isCompletionOnly
                              ? ` · Expected: ${attempt.correctAnswerDisplay}`
                              : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-3 shrink-0">
                {state.phase === 'activity_active' && act ? (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={act.currentIndex === 0}
                        onClick={() => handleNavigate(-1)}
                        className={secondary}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={act.currentIndex >= act.total - 1}
                        onClick={() => handleNavigate(1)}
                        className={secondary}
                      >
                        Next
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={
                        act.answeredCount === 0 &&
                        !(
                          launch.config.checkMode === 'review_at_end' &&
                          Boolean(draftAnswers[`${act.activityId}::${act.currentIndex}`])
                        )
                      }
                      onClick={handleFinishToReview}
                      className={primary}
                    >
                      Finish &amp; Review
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={savingCompletion}
                      onClick={() => {
                        mounted.current?.abortPendingCompletionToWorld();
                        setActivityError(null);
                      }}
                      className={secondary}
                    >
                      Return to World Without Saving
                    </button>
                    <button
                      type="button"
                      disabled={savingCompletion}
                      onClick={() => void handleConfirmCommitActivity()}
                      className={primary}
                    >
                      {savingCompletion ? 'Recording Results…' : 'Confirm & Claim Rewards'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Guest Exit Confirmation Overlay */}
        {state?.phase === 'exit_confirm' && (
          <div
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="adventure-exit-req-title"
            className="adventure-immersive-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="adventure-overlay-panel holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
              <h2 id="adventure-exit-req-title" className="text-base font-bold">
                Leave adventure world?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Save your current world progress before returning to the Adventure Library.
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
                  Save &amp; Exit
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Trusted Reward Receipt Summary Dialog */}
        {committedReceipt && (
          <div
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="adventure-reward-title"
            className="adventure-immersive-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="adventure-overlay-panel holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-emerald-500 shrink-0" aria-hidden="true" />
                <h2 id="adventure-reward-title" className="text-base font-bold">
                  Study Activity Recorded
                </h2>
              </div>
              <div className="holo-card-subtle rounded-xl p-4 grid grid-cols-2 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Items Completed</div>
                  <div className="text-lg font-bold">{committedReceipt.summary.completedCount}</div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Graded Accuracy</div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {committedReceipt.summary.gradedCount > 0
                      ? `${committedReceipt.summary.avgAccuracy}%`
                      : 'Reviewed'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Completion Units</div>
                  <div className="text-base font-semibold">
                    +{committedReceipt.summary.completionUnits}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Graded Units</div>
                  <div className="text-base font-semibold">
                    +{committedReceipt.summary.gradedUnits}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified learning rewards have been recorded. The world checkpoint saves their delivery; pending rewards can be recovered on Continue.
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  className={primary}
                  onClick={() => {
                    setCommittedReceipt(null);
                    menuButtonRef.current?.focus({preventScroll:true});
                  }}
                >
                  Return to World
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Recovery Panel */}
      {mountError && (
        <div ref={mountErrorRef} tabIndex={-1} className="holo-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-300">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold">Unable to continue adventure</h2>
          </div>
          <p role="alert" className="text-sm">
            {mountError}
          </p>
          {mountErrorDetail && (
            <p className="text-sm text-slate-600 dark:text-slate-300">{mountErrorDetail}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {diagnostics.lastError?.recoverable !== false && (
              <button
                type="button"
                className={primary}
                onClick={() => {
                  setMountError(null);
                  setMountErrorDetail(null);
                  setRetryCounter((c) => c + 1);
                }}
              >
                Reload Last Saved State
              </button>
            )}
            <button type="button" className={secondary} onClick={handleDeliberateExit}>
              Return to Adventure Library
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmExitNoSave}
        title="Exit without saving recent changes?"
        description="Any world progress since your last saved checkpoint will not be preserved."
        confirmLabel="Exit Without Saving"
        destructive
        onConfirm={() => void handleConfirmExitWithoutSaving()}
        onCancel={() => setConfirmExitNoSave(false)}
      />
    </div>
  );
}
