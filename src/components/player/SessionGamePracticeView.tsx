import { SessionPictures } from './LocalStudyImage';
import { useStudyPlatform } from './StudyPlatform';
import {useGamePerformance} from '../games/GamePerformance';
import { ResumeHeading } from '../ui/WorkspaceUi';
import {immutableSessionQueue} from '../../engine/runtime/immutableSessionQueue';
import { RecoverySaveNotice, recoverySaveMessage } from './RecoverySaveNotice';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  mountSessionSandbox,
  mountImportedSessionSandbox,
  mountPackagedSessionSandbox,
  type MountedSessionSandbox,
} from '../../engine/runtime/sessionSandbox';
import type { PreparedSessionSandboxOptions } from '../../engine/runtime/preparedSessionSandbox';
import { prepareLocalEngineSource } from '../../engine/runtime/localEngineProject';
import { sessionGameEligibility } from '../../engine/runtime/sessionEligibility';
import {
  prepareSessionAssetCandidate,
  prepareInlineSessionAssets,
  type InlineSessionAssets,
  assertSessionAssetCandidate,
} from '../../engine/runtime/sessionAssetPreparation';
import { SESSION_ASSET_LIMITS } from '../../engine/runtime/sessionAssetInspection.js';
import { sameProjectSaveToken } from '../../persistence/repository';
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
  PublicSessionState,
  SessionCompletion,
  SessionControllerSnapshot,
} from '../../engine/runtime/sessionController';
import {
  buildSessionQueue,
  buildIncorrectReviewQueue,
  formatRemainingTime,
} from '../../engine/studySessionHelpers';
import { buildSessionReviewPresentation } from '../../engine/sessionReviewModel';
import { createSessionCompletionRecorder } from '../../services/sessionCompletionRecorder';
import type { StudyRepository } from '../../persistence/repository';
import { isReservedMarketplaceModuleId } from '../../marketplace/managedLifecycle';
import {collectCheckpointModuleIds} from '../../marketplace/retiredCheckpointReferences';
import {trackPlaybackWork,useManagedPlaybackTeardown} from '../../marketplace/playbackTeardown';
import { resolveManagedLaunch } from '../../marketplace/launch';
import type { GameModuleRecord, PracticeLaunchConfig, StudyQueueItem } from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SESSION_DEFEAT_TITLE, SESSION_DEFEAT_MESSAGE } from '../../engine/runtime/sessionDefeatPresentation';
import { useImmersivePresentation } from '../games/useImmersivePresentation';
import { Maximize2 } from 'lucide-react';
import { FloatingGameMenu } from '../games/FloatingGameMenu';
import { SessionResultsView } from './SessionResultsView';
import { RuntimeDiagnosticsBar } from '../ide/RuntimeDiagnosticsBar';
import { getAppLifecycleCoordinator } from '../../runtime/lifecycleCoordinator';
import {
  deleteRecoveryCheckpoint,
  registerRecoveryFlushHandler,
  type RecoveryCheckpoint,
} from '../../persistence/recoveryStore';
import {
  capturePinnedModuleRevision,
  createRevisionedStudyCheckpointWriter,
  captureSessionStudyCheckpoint,
  type RevisionedStudyCheckpointWriter,
  isPinnedSessionModuleStillCompatible,
  makeStudyCompletionId,
  saveSessionStudyCheckpoint,
  type SessionStudyCheckpointState,
} from '../../services/studyRecovery';

interface Props {
  owner: string;
  sessionId: string;
  config: PracticeLaunchConfig;
  module: GameModuleRecord;
  repo: StudyRepository;
  initialCheckpoint?: RecoveryCheckpoint<SessionStudyCheckpointState> | null;
  onActiveStudyRoute?: (sessionId: string) => void;
  onResultsRoute?: (sessionId: string) => void;
  onExit: () => void;
  onSessionRecorded: () => void;
  onRestartStandard: (queue?: StudyQueueItem[]) => void;
}
type Confirm = 'finish' | 'exit' | 'standard' | 'defeat' | null;
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
const secondary = 'holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50';
const primary = 'holo-btn-primary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';

/** One mount per review round; never keyed by current item or layout. */
export function SessionGamePracticeView(p: Props) {
  const [round, setRound] = useState(() => p.initialCheckpoint?.state.round ?? 1);
  const [checkpointWriter] = useState(() =>
    createRevisionedStudyCheckpointWriter<SessionStudyCheckpointState>(
      p.initialCheckpoint?.revision ?? 0,
      (snapshot, revision) => {
        return p.repo.withManagedRecoveryWrite(p.owner,collectCheckpointModuleIds(snapshot),()=>saveSessionStudyCheckpoint(p.owner,snapshot,revision,'writer-owned'));
      },
      revision=>deleteRecoveryCheckpoint(p.owner,'session_study',p.sessionId,revision),
      captureSessionStudyCheckpoint
    )
  );
  const [config, setConfig] = useState(() =>
    p.initialCheckpoint?.state.config ? structuredClone(p.initialCheckpoint.state.config) : p.config
  );
  function nextReview(entries: StudyQueueItem[]) {
    const original = new Map(config.queue.map((e) => [e.queueKey, e]));
    // Completion's moduleId is a grading label; retain original assignments and review order.
    const queue = entries.flatMap((e) => {
      const entry = original.get(e.queueKey);
      return entry ? [entry] : [];
    });
    if (!queue.length) return;
    setConfig({ ...config, queue, shuffle: false });
    setRound((n) => n + 1);
    p.onActiveStudyRoute?.(p.sessionId);
  }
  const activeInitialCheckpoint =
    p.initialCheckpoint && p.initialCheckpoint.state.round === round ? p.initialCheckpoint : null;
  return (
    <SessionGameRound
      key={round}
      {...p}
      initialCheckpoint={activeInitialCheckpoint}
      checkpointWriter={checkpointWriter}
      config={config}
      round={round}
      onNextReview={nextReview}
      onRestartStandard={(q) => p.onRestartStandard(q ?? config.queue)}
    />
  );
}

// Only the two clock displays subscribe. A countdown tick must not rebuild
// the surrounding player, question feedback or graphics controls.
function createSessionClock() {
  let seconds: number | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => seconds,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(value: number | null) {
      if (seconds === value) return;
      seconds = value;
      for (const listener of listeners) listener();
    },
  };
}

type SessionClock = ReturnType<typeof createSessionClock>;

function SessionMenuTrigger({clock, description, ...props}: React.ComponentProps<typeof FloatingGameMenu> & {clock: SessionClock}) {
  const seconds = React.useSyncExternalStore(clock.subscribe, clock.read);
  return <FloatingGameMenu {...props}
    description={seconds == null ? description : description + '. Time remaining ' + formatRemainingTime(seconds)}
    remainingSeconds={seconds ?? undefined} />;
}

function MenuCountdown({clock}: {clock: SessionClock}) {
  const seconds = React.useSyncExternalStore(clock.subscribe, clock.read);
  return seconds == null ? null : <p className="text-sm tabular-nums">Time remaining {formatRemainingTime(seconds)}</p>;
}

function SessionGameRound(
  p: Props & {
    round: number;
    checkpointWriter: RevisionedStudyCheckpointWriter<SessionStudyCheckpointState>;
    onNextReview: (entries: StudyQueueItem[]) => void;
  }
) {
  const restored = p.initialCheckpoint?.state ?? null;
  const restoredCompleted = Boolean(restored?.pendingCompletion);
  const [recoveryGate, setRecoveryGate] = useState<'prompt' | 'active'>(() =>
    restored && !restoredCompleted ? 'prompt' : 'active'
  );
  const [confirmDiscardPrompt, setConfirmDiscardPrompt] = useState(false);

  const pinnedMismatch = useMemo(() => {
    if (!restored || restoredCompleted) return false;
    return !isPinnedSessionModuleStillCompatible(p.repo, restored.pinnedModule,p.owner);
  }, [restored, restoredCompleted, p.repo]);

  const [launch] = useState(() => ({
    config: {...structuredClone({...p.config,queue:[]}),queue:immutableSessionQueue(p.config.queue)},
    module: structuredClone(p.module),
    queue: restored
      ? structuredClone(restored.controllerSnapshot.queue)
      : buildSessionQueue(p.config.queue, p.config.shuffle),
  }));
  const pinnedModuleRef = useRef(
    restored?.pinnedModule ?? capturePinnedModuleRevision(p.repo, launch.module)
  );
  const host = useRef<HTMLDivElement>(null),
    mounted = useRef<MountedSessionSandbox | null>(null);
  const alive = useRef(false),
    callbacks = useRef(p);
  callbacks.current = p;
  const recorder = useRef<ReturnType<typeof createSessionCompletionRecorder> | null>(null);
  const startedAt = useRef(restored?.startedAt ?? new Date().toISOString());
  const latestSnapshotRef = useRef<SessionControllerSnapshot | null>(
    restored?.controllerSnapshot ?? null
  );
  const launches = useMemo(() => createLaunchGenerationCoordinator(), []);
  const managedTeardown=useManagedPlaybackTeardown(launches);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  // Live metrics stay in the store; only presentation changes repaint the player.
  const [diagnostics, setDiagnostics] = useState<Pick<RuntimeDiagnosticsSnapshot,'launchPhase'|'lastError'>>(() => diagnosticsStore.getSnapshot());
  const [menuDiagnostics,setMenuDiagnostics]=useState<RuntimeDiagnosticsSnapshot|null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [clock] = useState(createSessionClock);
  const [state, setState] = useState<PublicSessionState | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<SessionCompletion | null>(null);
  const [completion, setCompletion] = useState<SessionCompletion | null>(
    () => restored?.pendingCompletion ?? null
  );
  const [confirm, setConfirm] = useState<Confirm>(null);
  const hasTerminalDefeat = () => Boolean(mounted.current?.getState().encounter?.defeatPending);
  const defeatPending =
    !completion &&
    ((active && Boolean(state?.encounter?.defeatPending)) ||
      confirm === 'defeat' ||
      recovery?.reason === 'defeat');
  const currentConfirm: Confirm = defeatPending ? 'defeat' : confirm;
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(() => {
    if (!restored?.pendingCompletion) return 'idle';
    if (restored.savedToLedger) return 'saved';
    return p.repo.getStudySessionByCompletionId(restored.completionId) ? 'saved' : 'idle';
  });
  const [saveError, setSaveError] = useState('');
  const notified = useRef(
    Boolean(
      restored?.pendingCompletion &&
        (restored.savedToLedger || p.repo.getStudySessionByCompletionId(restored.completionId))
    )
  );
  const saving = useRef(false);
  const savedToLedgerRef = useRef(
    Boolean(
      restored?.pendingCompletion &&
        (restored.savedToLedger || p.repo.getStudySessionByCompletionId(restored.completionId))
    )
  );

  const readPlatform = useStudyPlatform()?.read;
  const [checkpointError, setCheckpointError] = useState<string | null>(null);
  const persistCheckpointState = useCallback(
    (
      snapshot: SessionControllerSnapshot,
      pendingCompletion: SessionCompletion | null,
      savedToLedger: boolean,
      strict = false
    ) => {
      const payload: SessionStudyCheckpointState = {
        sessionId: p.sessionId,
        round: p.round,
        config: readPlatform ? { ...launch.config, platform: readPlatform() } : launch.config,
        moduleId: launch.module.id,
        moduleName: launch.module.name,
        pinnedModule: pinnedModuleRef.current,
        startedAt: startedAt.current,
        controllerSnapshot: snapshot,
        pendingCompletion,
        completionId: makeStudyCompletionId(p.sessionId, p.round),
        savedToLedger,
      };
      return trackPlaybackWork(managedTeardown,p.checkpointWriter.write(payload)).then(()=>setCheckpointError(null)).catch(error => {
        setCheckpointError(recoverySaveMessage(error));
        if (strict) throw error;
      });
    },
    [p.sessionId, p.round, p.checkpointWriter, readPlatform, launch.config, launch.module.id, launch.module.name,managedTeardown]
  );

  const completionRef = useRef(completion);
  completionRef.current = completion;

  const immersive = recoveryGate === 'active' && !error && !completion;
  const { root, nativeFullscreen, fullscreenSupported, fullscreenNotice, toggleFullscreen } =
    useImmersivePresentation(immersive);
  const menu = useRef<HTMLDialogElement>(null);
  const onMenuStats = useCallback((snapshot: RuntimeDiagnosticsSnapshot) => {
    if (menu.current?.open) setMenuDiagnostics(snapshot);
  }, []);
  const gamePerformance=useGamePerformance(root,immersive && active,
    {store:diagnosticsStore,onMenuStats:currentConfirm ? undefined : onMenuStats},
    launch.module.id,undefined,Boolean(menuDiagnostics || currentConfirm));
  const errorPanelRef = useRef<HTMLDivElement>(null);
  const previousState = useRef<PublicSessionState | null>(null);
  const openMenu = () => {
    if (currentConfirm || hasTerminalDefeat()) return;
    const d = menu.current;
    if (d && !d.open) {
      setMenuDiagnostics(diagnosticsStore.getSnapshot());
      mounted.current?.setPaused(true);
      d.showModal();
    }
  };
  const closeMenu = () => {
    if (menu.current?.open) menu.current.close();
  };
  useEffect(() => {
    if (currentConfirm) mounted.current?.setPaused(true);
    else if (!menu.current?.open) mounted.current?.setPaused(false);
  }, [currentConfirm]);
  useEffect(() => {
    const before = previousState.current;
    previousState.current = state;
    // Immediate grading stays visible after a new/replacement response.
    // Merely navigating to a previously answered item does not open a panel.
    if (
      !launch.config.encounterMode &&
      immersive &&
      !currentConfirm &&
      state?.feedback &&
      before?.index === state.index &&
      (!before.answer || before.editing) &&
      !state.editing
    )
      openMenu();
  }, [state, immersive, currentConfirm, launch.config.encounterMode]);
  useEffect(() => {
    if (currentConfirm || !immersive) closeMenu();
  }, [currentConfirm, immersive]);
  useEffect(() => {
    if (!completion && error && !defeatPending) errorPanelRef.current?.focus({ preventScroll: true });
  }, [completion, error, defeatPending]);

  const save = useCallback(async () => {
    if (!recorder.current || saving.current) return;
    saving.current = true;
    setSaveStatus('saving');
    setSaveError('');
    try {
      const saved = await trackPlaybackWork(managedTeardown,recorder.current.save());
      savedToLedgerRef.current = true;
      const snap = latestSnapshotRef.current;
      if (snap) {
        void persistCheckpointState(snap, completionRef.current, true);
      }
      if (alive.current) {
        setSaveStatus('saved');
        if (saved && !notified.current) {
          notified.current = true;
          callbacks.current.onSessionRecorded();
        }
      }
    } catch (e) {
      if (alive.current) {
        setSaveStatus('error');
        setSaveError(e instanceof Error ? e.message : 'Unable to save study results.');
      }
    } finally {
      saving.current = false;
    }
  }, [persistCheckpointState,managedTeardown]);

  function finish(result: SessionCompletion) {
    if (!alive.current || recorder.current) return;
    const completionId = makeStudyCompletionId(p.sessionId, p.round);
    recorder.current = createSessionCompletionRecorder(
      p.repo,
      result,
      launch.config.mode,
      startedAt.current,
      completionId
    );
    completionRef.current = result;
    const snap = mounted.current?.exportSnapshot() ?? latestSnapshotRef.current;
    if (snap) {
      latestSnapshotRef.current = snap;
      void persistCheckpointState(snap, result, false);
    }
    setCompletion(result);
    setActive(false);
    setConfirm(null);
    p.onResultsRoute?.(p.sessionId);
    void save();
  }

  // Ensure recovered completed sessions commit idempotently if previously interrupted mid-save
  useEffect(() => {
    alive.current = true;
    if (!restored?.pendingCompletion) return;
    p.onResultsRoute?.(p.sessionId);
    if (savedToLedgerRef.current || recorder.current) return;
    const existing = p.repo.getStudySessionByCompletionId(restored.completionId);
    if (existing) {
      savedToLedgerRef.current = true;
      notified.current = true;
      setSaveStatus('saved');
      return;
    }
    recorder.current = createSessionCompletionRecorder(
      p.repo,
      restored.pendingCompletion,
      launch.config.mode,
      restored.startedAt,
      restored.completionId
    );
    void save();
  }, [restored, p, launch.config.mode, save]);

  const confirmAndCompletionRef = useRef({ currentConfirm, completion });
  confirmAndCompletionRef.current = { currentConfirm, completion };

  useEffect(() => {
    const flushHandler = (strict: boolean) => {
      if (recoveryGate !== 'active') return Promise.resolve();
      const snap = mounted.current?.exportSnapshot() ?? latestSnapshotRef.current;
      if (!snap) return Promise.resolve();
      latestSnapshotRef.current = snap;
      return persistCheckpointState(snap, completionRef.current, savedToLedgerRef.current, strict);
    };
    const unsubFlush = registerRecoveryFlushHandler(`session-study:${p.sessionId}`, flushHandler);
    let lastPresentation=diagnosticsStore.getSnapshot();
    setDiagnostics(lastPresentation);
    const unsub = diagnosticsStore.subscribe(next=>{
      if(next.launchPhase===lastPresentation.launchPhase&&next.lastError===lastPresentation.lastError)return;
      lastPresentation=next;
      setDiagnostics({launchPhase:next.launchPhase,lastError:next.lastError});
    });
    const lifecycle = getAppLifecycleCoordinator();
    const unsubSuspend = lifecycle.onSuspend((reason) => {
      if (reason === 'pagehide_unload') {
        void launches.disposeAll();
        return;
      }
      if (!confirmAndCompletionRef.current.completion && mounted.current) {
        mounted.current.setPaused(true);
      }
    });
    const unsubResume = lifecycle.onResume(() => {
      if (confirmAndCompletionRef.current.completion || !mounted.current) return;
      if (!confirmAndCompletionRef.current.currentConfirm && !hasTerminalDefeat() && !menu.current?.open) {
        mounted.current.setPaused(false);
      }
    });
    return () => {
      unsubFlush();
      unsubSuspend();
      unsubResume();
      unsub();
      void launches.disposeAll();
    };
  }, [diagnosticsStore, launches, p.sessionId, persistCheckpointState, recoveryGate]);

  useEffect(() => {
    if (recoveryGate !== 'active' || completion) return;
    if(managedTeardown?.closed)return;
    const handle = launches.beginLaunch();
    diagnosticsStore.reset(handle.generation);
    alive.current = true;
    setActive(false);
    setError(null);
    setErrorDetail(null);
    clock.set(null);
    setState(null);
    const selected = launch.module,
      config = launch.config;
    async function start() {
      try {
        const launchStartMs = performance.now();
        diagnosticsStore.setLaunchPhase('preparing');
        await handle.previousDisposed;
        if (!handle.isCurrent()) return;
        const managed=isReservedMarketplaceModuleId(selected.id)
          ? await resolveManagedLaunch(p.repo,p.owner,selected,'study_session',handle.signal):null;
        if(!handle.isCurrent())return;
        const m=managed?.module??selected;
        const eligibility = sessionGameEligibility(
          m,
          launch.queue,
          config.layout,
          p.repo.listAssetBearingModuleIds(),
          { checkMode: config.checkMode, encounterMode: config.encounterMode ?? 'standard',metadataOnlySelection:Boolean(managed?.preparedPackage) }
        );
        if (!eligibility.ok) throw Error(eligibility.reason);
        const saved = p.repo.getSavedSessionProject(m.id);
        const expected = p.repo.getProjectAssetSaveToken(m.id);
        if (!managed && (!saved || !expected || JSON.stringify(saved) !== JSON.stringify(m)))
          throw Error('The saved session project changed. Reopen Practice Setup.');
        const validationStartMs = performance.now();
        let inlineAssets: InlineSessionAssets | undefined;
        if (!m.is_compiled_app && expected?.assetRevision) {
          const loaded = await p.repo.readSavedProjectAssets(m.id, SESSION_ASSET_LIMITS.assets);
          if (!sameProjectSaveToken(loaded.token, expected) || !loaded.revision)
            throw Error('The saved session project changed. Reopen Practice Setup.');
          const candidate = await prepareSessionAssetCandidate(
            loaded.module,
            loaded.revision.assets,
            expected.assetRevision
          );
          assertSessionAssetCandidate(loaded.module, candidate, expected.assetRevision);
          inlineAssets = prepareInlineSessionAssets(candidate.entries);
        }
        const source = {
          framework: m.framework,
          files: m.files,
          entryFile: m.entry_file,
          sourceCode: m.source_code,
        };
        // Compiled artifacts already contain their guest dependencies. Only
        // editable source may request a local engine bundle.
        const bundles = m.is_compiled_app ? undefined : await prepareLocalEngineSource(source);
        if (!handle.isCurrent() || !host.current) return;
        diagnosticsStore.recordStageTimings({
          validationMs: performance.now() - validationStartMs,
        });
        const current = p.repo.getProjectAssetSaveToken(m.id);
        if(managed)await managed.recheck();
        if(!handle.isCurrent()||!host.current)return;
        if (!managed && !sameProjectSaveToken(current, expected))
          throw Error('The saved session project changed while preparing. Reopen Practice Setup.');
        if (!restored?.startedAt) {
          startedAt.current = new Date().toISOString();
        }
        const options: Omit<PreparedSessionSandboxOptions, 'srcdoc' | 'token'> = {
          session: {
            queue: launch.queue,
            supportedTypes: m.supported_types,
            moduleName: m.name,
            checkMode: config.checkMode,
            showCorrectAnswer: config.showCorrectAnswer,
            encounterMode: config.encounterMode,
            repeatIncorrect: config.repeatIncorrect,
            timerSeconds: config.timerEnabled ? config.timerSeconds : undefined,
          },
          ...(latestSnapshotRef.current ? { initialSnapshot: latestSnapshotRef.current } : {}),
          reuseRecoveryQueue:true,
          preserveFailureSnapshot:Boolean(managed),
          onClock: seconds => { if (handle.isCurrent()) clock.set(seconds); },
          onState: (s) => {
            if (handle.isCurrent()) setState(s);
          },
          onSnapshot: (snapshot) => {
            if (handle.isCurrent()) {
              latestSnapshotRef.current = snapshot;
              void persistCheckpointState(snapshot, completionRef.current, savedToLedgerRef.current);
            }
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
          onRequest: (k) => {
            if (handle.isCurrent()) {
              mounted.current?.setPaused(true);
              closeMenu();
              setConfirm((previous) =>
                previous === 'defeat'
                  ? 'defeat'
                  : k === 'finish_requested'
                    ? 'finish'
                    : k === 'defeat_requested'
                      ? 'defeat'
                      : 'exit'
              );
            }
          },
          onComplete: (r) => {
            if (handle.isCurrent()) finish(r);
          },
          onDiagnostic: (payload) => {
            if (handle.isCurrent()) diagnosticsStore.recordGuestDiagnostic(payload);
          },
          bindAssetStats: diagnosticsStore.bindAssetStats,
          onError: (message, snapshot) => {
            if (handle.isCurrent()) {
              const safe = presentPlayerRuntimeFailure({ rawMessage: message });
              diagnosticsStore.recordHostFailure({ rawMessage: message });
              setActive(false);
              setConfirm(null);
              setError(safe.message);
              setErrorDetail(safe.remediation);
              setRecovery(snapshot);
            }
          },
        };
        const manifest =
          !m.is_compiled_app && !inlineAssets ? p.repo.getUniversalAssetManifest(m.id) : null;
        diagnosticsStore.recordResourceInventory(
          summarizeAssetInventory(manifest?.entries ?? inlineAssets?.assets)
        );
        if (manifest && manifest.entries.length > 0) {
          const leaseId = `launch:session:${m.id}:${crypto.randomUUID()}`;
          await acquireLaunchAssetLease(
            leaseId,
            manifest.entries.map((entry) => entry.digest)
          );
          handle.onCleanup(() => releaseLaunchAssetLease(leaseId));
          if (!handle.isCurrent() || !host.current) {
            await handle.dispose();
            return;
          }
        }
        diagnosticsStore.setLaunchPhase(
          manifest?.entries.length ? 'loading_resources' : 'starting'
        );
        const assetSource =
          manifest && manifest.entries.length > 0
            ? createRepositoryAssetByteSource(p.repo, m.id, manifest)
            : undefined;
        managed?.assertCurrent();
        const instance = managed?.preparedPackage?mountPackagedSessionSandbox(host.current,managed.preparedPackage,options):m.is_compiled_app
          ? mountImportedSessionSandbox(host.current, m.compiled_html!, options)
          : mountSessionSandbox(host.current, {
              ...options,
              inlineAssets,
              assetSource,
              source: { ...source, ...bundles },
            });
        handle.onCleanup(async () => {
          if (mounted.current === instance) mounted.current = null;
          await instance.dispose();
        });
        if (!handle.isCurrent()) {
          await handle.dispose();
          return;
        }
        mounted.current = instance;
      } catch (e) {
        if (handle.isCurrent()) {
          const raw = e instanceof Error ? e.message : 'Unable to start session game.';
          const safe = presentPlayerRuntimeFailure({ rawMessage: raw });
          diagnosticsStore.recordHostFailure({ rawMessage: raw });
          setError(safe.message);
          setErrorDetail(safe.remediation);
        }
      }
    }
    const startup=start();
    if(managedTeardown)managedTeardown.track(startup.finally(()=>handle.drainLateCleanup()));
    return () => {
      alive.current = false;
      void handle.dispose();
    };
  }, [
    launch,
    p.repo,
    retryCounter,
    launches,
    managedTeardown,
    diagnosticsStore,
    recoveryGate,
    completion,
    persistCheckpointState,
    restored?.startedAt,
  ]);

  function handleDeliberateExit() {
    void trackPlaybackWork(managedTeardown,p.checkpointWriter.discard()).then(()=>callbacks.current.onExit()).catch(error=>{
      setCheckpointError(recoverySaveMessage(error));
      if(window.confirm('The saved checkpoint could not be discarded. Leave without deleting the stored checkpoint?'))callbacks.current.onExit();
    });
  }
  function restartWithStandard(queue:StudyQueueItem[]){
    void trackPlaybackWork(managedTeardown,p.checkpointWriter.discard()).then(()=>callbacks.current.onRestartStandard(queue)).catch(error=>{
      setCheckpointError(recoverySaveMessage(error));
      window.alert('The saved session changed or could not be removed. Reopen it before switching games.');
    });
  }

  function confirmAction() {
    const action = hasTerminalDefeat() ? 'defeat' : currentConfirm;
    setConfirm(null);
    if (action === 'finish' || action === 'defeat') {
      if (recovery) finish(recovery);
      else mounted.current?.finish(action === 'defeat' ? 'defeat' : 'completed');
    } else if (action === 'exit' || action === 'standard') {
      void (async () => {
        // Keep the runtime available on failed discard; successful navigation
        // owns its normal teardown, with the writer already fenced.
        if (action === 'standard') restartWithStandard(launch.queue);
        else handleDeliberateExit();
      })();
    }
  }

  if (recoveryGate === 'prompt' && p.initialCheckpoint) {
    const snap = p.initialCheckpoint.state.controllerSnapshot;
    const answered = Object.keys(snap.answers).length;
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="resume-session holo-hero space-y-5 rounded-3xl p-5 sm:p-7">
          <ResumeHeading>
            Continue your session game?
          </ResumeHeading>
          <div className="holo-card-subtle space-y-2 rounded-2xl p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {p.initialCheckpoint.state.moduleName}
              {snap.encounterMode ? ` · Pass ${snap.pass}` : ` · Round ${p.round}`}
            </p>
            <p>
              Item {snap.index + 1} of {snap.queue.length} · {answered}/{snap.queue.length} answered
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Session saved on this device · {new Date(p.initialCheckpoint.updatedAt).toLocaleString()}
            </p>
          </div>
          {pinnedMismatch && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 space-y-1"
            >
              <p className="font-semibold">This Session Game changed since it was paused.</p>
              <p>
                Switch to Study Standard using the same study queue, or discard this saved session.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            {pinnedMismatch ? (
              <button
                type="button"
                className={primary}
                onClick={() => restartWithStandard(snap.queue)}
              >
                Restart with Study Standard
              </button>
            ) : (
              <button
                type="button"
                className={primary}
                onClick={() => setRecoveryGate('active')}
              >
                Continue Study
              </button>
            )}
            <button
              type="button"
              className={secondary}
              onClick={() => setConfirmDiscardPrompt(true)}
            >
              Discard Session
            </button>
          </div>
        </div>
        <ConfirmDialog
          open={confirmDiscardPrompt}
          title="Discard saved session game?"
          description="Accepted progress from this interrupted session game will be permanently removed."
          confirmLabel="Discard Session"
          destructive
          onConfirm={() => {
            setConfirmDiscardPrompt(false);
            handleDeliberateExit();
          }}
          onCancel={() => setConfirmDiscardPrompt(false)}
        />
      </div>
    );
  }

  const reviewQueue =
    completion && launch.config.repeatIncorrect && !launch.config.encounterMode
      ? buildIncorrectReviewQueue(completion.attempts)
      : [];
  const reviewModel = completion
    ? buildSessionReviewPresentation({
        title: launch.module.name,
        reason: completion.reason,
        attempts: completion.attempts,
        recordableCount: completion.recordable.length,
        showCorrectAnswer: launch.config.showCorrectAnswer,
        gameName: launch.module.name,
        encounter: completion.encounter,
        isSample: false,
        saveStatus,
        saveError,
        repeatIncorrect: Boolean(launch.config.repeatIncorrect && !launch.config.encounterMode),
        round: p.round,
        retryCount: reviewQueue.length,
      })
    : null;
  const controls = (
    <div className="flex flex-wrap gap-2">
      {!launch.config.encounterMode && (
        <>
          <button
            type="button"
            className={secondary}
            disabled={!active || !state || state.index === 0}
            onClick={() => {
              closeMenu();
              mounted.current?.navigate((state?.index ?? 0) - 1);
            }}
          >
            Previous
          </button>
          <button
            type="button"
            className={secondary}
            disabled={!active || !state || state.index >= state.total - 1}
            onClick={() => {
              closeMenu();
              mounted.current?.navigate((state?.index ?? 0) + 1);
            }}
          >
            Next
          </button>
          <button
            type="button"
            className={secondary}
            disabled={!active || !state?.answer || state.editing}
            onClick={() => {
              closeMenu();
              mounted.current?.reopenAnswer();
            }}
          >
            {launch.config.checkMode === 'review_at_end' ? 'Edit Answer' : 'Retry Item'}
          </button>
        </>
      )}
      <button
        type="button"
        className={primary}
        disabled={!active && !recovery}
        onClick={() => {
          closeMenu();
          setConfirm('finish');
        }}
      >
        Finish &amp; Review
      </button>
      <button
        type="button"
        className={secondary}
        onClick={() => {
          closeMenu();
          setConfirm('exit');
        }}
      >
        Exit Session
      </button>
    </div>
  );
  const feedback = !completion && state?.feedback && (
    <div className="holo-card rounded-xl p-3 text-sm">
      <p role="status">{state.feedback.feedback}</p>
      {launch.config.showCorrectAnswer !== false && !state.feedback.isCompletionOnly && (
        <p>Expected: {state.feedback.correctAnswerDisplay}</p>
      )}
      {launch.config.showCorrectAnswer !== false && state.feedback.explanation && (
        <p>Explanation: {state.feedback.explanation}</p>
      )}
    </div>
  );
  const currentItem = state ? launch.queue[state.index]?.item : undefined;
  const status =
    (state ? 'Item ' + (state.index + 1) + ' of ' + state.total : 'Preparing session game') +
    (state?.encounter
      ? ' · Pass ' + state.encounter.pass
      : launch.config.repeatIncorrect
        ? ' · Round ' + p.round
        : '');
  return (
    <div
      ref={root}
      className={
        immersive
          ? 'immersive-game-host session-immersive-host'
          : 'mx-auto max-w-5xl px-4 py-6 space-y-4'
      }
      aria-label={launch.module.name + ' session game'}
    >
      <RecoverySaveNotice message={checkpointError} immersive={immersive} onRetry={()=>{
        const snapshot=mounted.current?.exportSnapshot()??latestSnapshotRef.current;
        if(snapshot)void persistCheckpointState(snapshot,completionRef.current,savedToLedgerRef.current);
      }}/>
      {!immersive && (
        <div className="holo-card rounded-2xl p-4 space-y-3">
          <h1 className="text-lg font-bold">{launch.module.name}</h1>
          <p className="text-sm">{completion ? 'Session Complete' : status}</p>
          {!completion && !defeatPending && controls}
          {feedback}
        </div>
      )}
      <div
        ref={host}
        hidden={!immersive}
        className="immersive-game-stage session-immersive-stage"
        aria-label="Session game stage"
      />
      {gamePerformance.overlay}
      {immersive && (
        <>
          {!currentConfirm && (
            <SessionMenuTrigger
              clock={clock}
              settings={gamePerformance.settings}
              label="Session game menu"
              description={
                launch.module.name +
                '. ' +
                status +
                (state ? '. ' + state.answeredCount + '/' + state.total + ' answered' : '')
              }
              itemNumber={state ? state.index + 1 : undefined}
              total={state?.total}
              onOpen={openMenu}
            />
          )}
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
          <dialog
            ref={menu}
            aria-label="Session game controls"
            className="session-immersive-dialog app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60"
            onClose={() => {
              setMenuDiagnostics(null);
              if (!currentConfirm && !hasTerminalDefeat()) mounted.current?.setPaused(false);
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeMenu();
            }}
          >
            <div className="holo-modal rounded-2xl p-4 space-y-3 text-slate-900 dark:text-slate-100">
              <h1 className="text-lg font-bold">{launch.module.name}</h1>
              <p className="text-sm tabular-nums">
                {status}
                {state && (
                  <>
                    {' '}
                    · {state.answeredCount}/{state.total} answered
                  </>
                )}
              </p>
              {menuDiagnostics && <MenuCountdown clock={clock} />}
              {menuDiagnostics && currentItem && <SessionPictures key={currentItem.id} repo={p.repo} setId={currentItem.study_set_id} item={currentItem.data} />}
              {feedback}
              {state?.editing && (
                <p className="text-sm">
                  Your previous answer is retained until you submit a replacement.
                </p>
              )}
              {!defeatPending && (
                <button type="button" className={primary + ' w-full'} onClick={closeMenu}>
                  Resume Game
                </button>
              )}
              {!defeatPending && controls}
              {!defeatPending && gamePerformance.controls}
              {!defeatPending && fullscreenSupported && (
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
              {!defeatPending && menuDiagnostics && <RuntimeDiagnosticsBar diagnostics={menuDiagnostics} paused />}
              {fullscreenNotice && (
                <p role="status" className="text-xs">
                  {fullscreenNotice}
                </p>
              )}
            </div>
          </dialog>
        </>
      )}
      {!completion && error && !defeatPending && (
        <div ref={errorPanelRef} tabIndex={-1} className="holo-card rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold">Unable to continue game</h2>
          <p role="alert">{error}</p>
          {errorDetail && <p className="text-sm text-slate-600 dark:text-slate-300">{errorDetail}</p>}
          <p className="text-sm">
            Retry launching the game, finish and review accepted responses, or discard this session
            and start Study Standard.
          </p>
          <div className="flex flex-wrap gap-2">
            {diagnostics.lastError?.recoverable !== false && (
              <button
                type="button"
                className={primary}
                onClick={() => {
                  setError(null);
                  setErrorDetail(null);
                  setRecovery(null);
                  setRetryCounter((c) => c + 1);
                }}
              >
                Retry Launch
              </button>
            )}
            <button type="button" className={secondary} onClick={() => setConfirm('standard')}>
              Restart with Study Standard
            </button>
          </div>
        </div>
      )}
      {completion && reviewModel && (
        <SessionResultsView
          model={reviewModel} media={{ repo: p.repo, attempts: completion.attempts }}
          retryCount={reviewQueue.length}
          retryLabel={`Continue Review (${reviewQueue.length})`}
          retryDisabled={saveStatus !== 'saved'}
          onRetryMissed={() => p.onNextReview(reviewQueue)}
          onRetrySave={() => void save()}
          exitDisabled={saveStatus !== 'saved'}
          onExit={handleDeliberateExit}
        />
      )}
      <ConfirmDialog
        open={currentConfirm !== null}
        title={
          currentConfirm === 'defeat'
            ? SESSION_DEFEAT_TITLE
            : currentConfirm === 'finish'
              ? 'Finish study session?'
              : currentConfirm === 'standard'
                ? 'Restart with Study Standard?'
                : 'Exit study session?'
        }
        description={
          currentConfirm === 'defeat'
            ? SESSION_DEFEAT_MESSAGE + ' Your accepted responses will be saved.'
            : currentConfirm === 'finish'
              ? state?.encounter && !state.encounter.eligible
                ? 'End the encounter early and save accepted responses without completing its study victory requirement.'
                : 'Review and save the accepted responses using StudyVerse grading.'
              : 'Current session responses will be discarded if you continue.'
        }
        confirmOnly={currentConfirm === 'defeat'}
        confirmLabel={
          currentConfirm === 'defeat' || currentConfirm === 'finish'
            ? 'Finish & Review'
            : currentConfirm === 'standard'
              ? 'Discard and Restart'
              : 'Discard and Exit'
        }
        destructive={currentConfirm === 'exit' || currentConfirm === 'standard'}
        onConfirm={confirmAction}
        onCancel={() => {
          if (!hasTerminalDefeat() && !defeatPending) setConfirm(null);
        }}
      />
    </div>
  );
}
