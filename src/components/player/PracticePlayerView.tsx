import { needsVisualPlayer } from '../../engine/studyImages';
import { LocalStudyImage } from './LocalStudyImage';
import { defaultStudyPlatform } from '../../engine/studyPlatform';
import { StudyPlatformProvider, useStudyPlatform } from './StudyPlatform';
import { ResumeHeading } from '../ui/WorkspaceUi';
import { RecoverySaveNotice, recoverySaveMessage } from './RecoverySaveNotice';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  EyeOff,
  FileText,
  Gamepad2,
  RotateCcw,
} from 'lucide-react';
import { isModuleCompatibleWithItem } from '../../engine/gameRegistry';
import {
  buildSessionQueue,
  buildIncorrectReviewQueue,
  evaluateSessionResponses,
  formatRemainingTime,
  paginateQueue,
  type EvaluatedSessionAttempt,
} from '../../engine/studySessionHelpers';
import { buildSessionReviewPresentation } from '../../engine/sessionReviewModel';
import type { StudyRepository } from '../../persistence/repository';
import { createSessionCompletionRecorder } from '../../services/sessionCompletionRecorder';
import { usePracticeLaunchSnapshot } from '../games/usePracticeLaunchSnapshot';
import { useManagedPracticeLaunch } from '../../marketplace/useManagedPracticeLaunch';
import { isReservedMarketplaceModuleId } from '../../marketplace/managedLifecycle';
import {collectCheckpointModuleIds} from '../../marketplace/retiredCheckpointReferences';
import {trackPlaybackWork,useManagedPlaybackScope} from '../../marketplace/playbackTeardown';
import { presentPlayerRuntimeFailure } from '../../engine/runtime/graphicsDiagnostics';
import { playFeedbackTone } from '../../services/soundService';
import type {
  EvaluationResult,
  GameModuleRecord,
  LearnerAnswer,
  PracticeLaunchConfig,
  StudyQueueItem,
  UserPreferences,
} from '../../types/study';
import { GeneralModulePlayer } from '../games/GeneralModuleGames';
import { ImmersiveGameHost } from '../games/ImmersiveGameHost';
import { useSavedPracticeAssets } from '../games/useSavedPracticeAssets';
import { getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ItemPlayer } from './ItemPlayer';
import { SessionGamePracticeView } from './SessionGamePracticeView';
import { SessionResultsView } from './SessionResultsView';
import { isIntegrationTypeEnabled } from '../../engine/gameIntegrationTypes';
import { RunnableLaunch } from '../../engine/runtime/runnableLaunch';
import { sessionGameEligibility } from '../../engine/runtime/sessionEligibility';
import {
  deleteRecoveryCheckpoint,
  registerRecoveryFlushHandler,
  type RecoveryCheckpoint,
} from '../../persistence/recoveryStore';
import {
  capturePinnedModuleRevision,
  computeRemainingAndAdjustDeadline,
  createRevisionedStudyCheckpointWriter,
  findChangedPinnedModules,
  makeStudyCompletionId,
  saveStandardStudyCheckpoint,
  type PinnedModuleRevision,
  type SessionStudyCheckpointState,
  type StandardStudyCheckpointState,
} from '../../services/studyRecovery';
import { getAppLifecycleCoordinator } from '../../runtime/lifecycleCoordinator';

interface PracticePlayerViewProps {
  owner: string;
  sessionId: string;
  config: PracticeLaunchConfig;
  modules: GameModuleRecord[];
  prefs: UserPreferences;
  repo: StudyRepository;
  initialStandardCheckpoint?: RecoveryCheckpoint<StandardStudyCheckpointState> | null;
  initialSessionCheckpoint?: RecoveryCheckpoint<SessionStudyCheckpointState> | null;
  onActiveStudyRoute?: (sessionId: string) => void;
  onResultsRoute?: (sessionId: string) => void;
  onExit: () => void;
  onSessionRecorded: () => void;
}

export function PracticePlayerView(props: PracticePlayerViewProps) {
  const [fallbackQueue, setFallbackQueue] = useState<StudyQueueItem[] | null>(null);
  const effectiveConfig = props.initialSessionCheckpoint
    ? props.initialSessionCheckpoint.state.config
    : props.initialStandardCheckpoint
      ? props.initialStandardCheckpoint.state.config
      : props.config;
  const fallbackConfig = useMemo(
    () => ({
      ...effectiveConfig,
      sessionModuleId: undefined,
      queue: (fallbackQueue ?? effectiveConfig.queue).map((q) => ({
        ...q,
        moduleId: 'standard',
      })),
    }),
    [effectiveConfig, fallbackQueue]
  );

  const platform = effectiveConfig.platform ?? defaultStudyPlatform(props.prefs.sound_enabled);
  return (
    <StudyPlatformProvider owner={props.owner} key={props.sessionId} initial={platform}>
      {!fallbackQueue && (props.initialSessionCheckpoint || effectiveConfig.sessionModuleId) ? (
        <SessionPracticeLaunchView
          {...props}
          config={effectiveConfig}
          sessionEnabled={isIntegrationTypeEnabled('study_session')}
          onRestartStandard={(queue) => {
            setFallbackQueue(queue ?? effectiveConfig.queue);
          }}
        />
      ) : (
        <StandardPracticePlayerView
          {...props}
          config={fallbackQueue ? fallbackConfig : effectiveConfig}
        />
      )}
    </StudyPlatformProvider>
  );
}

/** Shared production launch boundary, also exercised with internal fixtures.
 * A missing or invalid session game never silently becomes a Standard game. */
export function SessionPracticeLaunchView(
  props: PracticePlayerViewProps & {
    sessionEnabled: boolean;
    onRestartStandard: (queue?: StudyQueueItem[]) => void;
  }
) {
  const [launch] = useState(() => {
    const selectedId=props.config.sessionModuleId;
    const managed=Boolean(selectedId&&isReservedMarketplaceModuleId(selectedId));
    const selected = props.sessionEnabled
      ? managed&&selectedId?props.repo.getManagedLaunchProjection(props.owner,selectedId)??undefined:props.repo.getSavedSessionProject(selectedId)
      : undefined;
    const queueForEligibility = props.initialSessionCheckpoint
      ? props.initialSessionCheckpoint.state.controllerSnapshot.queue
      : props.config.queue;
    // Managed projection has no HTML until the child launch boundary resolves it.
    // Full existing eligibility runs there on the actual validated runtime.
    const runnable = new RunnableLaunch();
    const result = sessionGameEligibility(
      selected,
      queueForEligibility,
      props.config.layout,
      props.repo.listAssetBearingModuleIds(),
      {
        checkMode: props.config.checkMode,
        encounterMode: props.config.encounterMode ?? 'standard',
        metadataOnlySelection:managed,
        launch: runnable,
      }
    );
    return {
      selected,
      runnable,
      error: result.ok
        ? null
        : props.sessionEnabled
          ? result.reason
          : 'Study Session Games are not enabled.',
    };
  });
  const [fallbackError,setFallbackError]=useState<string|null>(null);
  if (launch.selected && !launch.error) {
    return (
      <SessionGamePracticeView
        owner={props.owner}
        sessionId={props.sessionId}
        config={props.config}
        module={launch.selected}
        runnable={launch.runnable}
        repo={props.repo}
        initialCheckpoint={props.initialSessionCheckpoint}
        onActiveStudyRoute={props.onActiveStudyRoute}
        onResultsRoute={props.onResultsRoute}
        onExit={props.onExit}
        onSessionRecorded={props.onSessionRecorded}
        onRestartStandard={props.onRestartStandard}
      />
    );
  }
  return (
    <div className="holo-card mx-auto max-w-xl rounded-2xl p-6 space-y-4">
      <h1 className="text-lg font-bold">Unable to start session game</h1>
      <p role="alert">{launch.error}</p>
      {fallbackError&&<p role="alert">{fallbackError}</p>}
      <button
        type="button"
        className="holo-btn-primary rounded-xl px-4 py-2"
        onClick={()=>{
          void deleteRecoveryCheckpoint(props.owner,'session_study',props.sessionId,props.initialSessionCheckpoint?.revision??0)
            .then(()=>props.onRestartStandard())
            .catch(()=>setFallbackError('The saved session changed or could not be removed. Reopen it before switching games.'));
        }}
      >
        Start with Study Standard
      </button>{' '}
      <button
        type="button"
        className="holo-btn-secondary rounded-xl px-4 py-2"
        onClick={props.onExit}
      >
        Back to Library
      </button>
    </div>
  );
}

function StandardPracticePlayerView({
  owner,
  sessionId,
  config,
  modules,
  prefs,
  repo,
  initialStandardCheckpoint,
  onActiveStudyRoute,
  onResultsRoute,
  onExit,
  onSessionRecorded,
}: PracticePlayerViewProps) {
  const managedTeardown=useManagedPlaybackScope();
  const restored = initialStandardCheckpoint?.state ?? null;
  const platform = useStudyPlatform()?.settings ?? config.platform ?? defaultStudyPlatform(prefs.sound_enabled);

  const [recoveryGate, setRecoveryGate] = useState<'prompt' | 'active'>(() =>
    restored && !restored.finished ? 'prompt' : 'active'
  );
  const [confirmDiscardPrompt, setConfirmDiscardPrompt] = useState(false);

  const [initialQueue] = useState<StudyQueueItem[]>(() =>
    restored ? structuredClone(restored.initialQueue) : buildSessionQueue(config.queue, config.shuffle)
  );

  const [queue, setQueue] = useState<StudyQueueItem[]>(() =>
    restored ? structuredClone(restored.queue) : initialQueue
  );
  const [currentIdx, setCurrentIdx] = useState(() =>
    restored ? Math.min(Math.max(0, restored.currentIdx), Math.max(0, restored.queue.length - 1)) : 0
  );
  const [pageIdx, setPageIdx] = useState(() => (restored ? Math.max(0, restored.pageIdx) : 0));
  const [savedAnswers, setSavedAnswers] = useState<Record<string, LearnerAnswer>>(() =>
    restored ? structuredClone(restored.savedAnswers) : {}
  );
  const [checkedResults, setCheckedResults] = useState<Record<string, EvaluationResult>>(() =>
    restored ? structuredClone(restored.checkedResults) : {}
  );
  const [retryCounts, setRetryCounts] = useState<Record<string, number>>(() =>
    restored ? structuredClone(restored.retryCounts) : {}
  );
  const [finalAttempts, setFinalAttempts] = useState<EvaluatedSessionAttempt[]>(() =>
    restored?.finalAttempts ? structuredClone(restored.finalAttempts) : []
  );
  const [finished, setFinished] = useState(() => Boolean(restored?.finished));
  const [reviewQueue, setReviewQueue] = useState<StudyQueueItem[]>(() =>
    restored ? structuredClone(restored.reviewQueue) : []
  );
  const [round, setRound] = useState(() => restored?.round ?? 1);
  const [completionId, setCompletionId] = useState(() =>
    restored?.completionId ?? makeStudyCompletionId(sessionId, round)
  );
  const [checkpointWriter] = useState(() =>
    createRevisionedStudyCheckpointWriter<StandardStudyCheckpointState>(
      initialStandardCheckpoint?.revision ?? 0,
      (snapshot, revision) => {
        return repo.withManagedRecoveryWrite(owner,collectCheckpointModuleIds(snapshot),()=>saveStandardStudyCheckpoint(owner,snapshot,revision));
      },
      revision=>deleteRecoveryCheckpoint(owner,'standard_study',sessionId,revision)
    )
  );
  const restoredCompletionHandled = useRef(false);

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(() => {
    if (!restored?.finished) return 'idle';
    if (restored.savedToLedger) return 'saved';
    return repo.getStudySessionByCompletionId(restored.completionId) ? 'saved' : 'idle';
  });
  const [saveError, setSaveError] = useState('');
  const [savedToLedger, setSavedToLedger] = useState<boolean>(() => {
    if (!restored?.finished) return false;
    return restored.savedToLedger || Boolean(repo.getStudySessionByCompletionId(restored.completionId));
  });

  const [pinnedModules, setPinnedModules] = useState<Record<string, PinnedModuleRevision>>(() => {
    if (restored?.pinnedModules) return structuredClone(restored.pinnedModules);
    const map: Record<string, PinnedModuleRevision> = {};
    for (const q of initialQueue) {
      if (q.moduleId && q.moduleId !== 'standard' && !map[q.moduleId]) {
        const mod = modules.find((m) => m.id === q.moduleId);
        if (mod) map[q.moduleId] = capturePinnedModuleRevision(repo, mod);
      }
    }
    return map;
  });

  const changedModules = useMemo(
    () =>
      recoveryGate === 'prompt'
        ? findChangedPinnedModules(
            repo,
            pinnedModules,
            queue.map((q) => q.moduleId),owner
          )
        : [],
    [recoveryGate, repo, pinnedModules, queue,owner]
  );

  const recorder = useRef<ReturnType<typeof createSessionCompletionRecorder> | null>(null);
  const saving = useRef(false);
  const finishingRef = useRef(false);
  const studyContentRef = useRef<HTMLDivElement>(null);
  const [timedOut, setTimedOut] = useState(() => Boolean(restored?.timedOut));
  const [startedAt, setStartedAt] = useState(() => restored?.startedAt ?? new Date().toISOString());

  const timerDeadlineRef = useRef<number | null>(
    config.timerEnabled
      ? restored?.timerDeadlineMs ?? Date.now() + config.timerSeconds * 1000
      : null
  );
  const lastClockWallRef = useRef<number>(restored?.lastClockWallMs ?? Date.now());

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!config.timerEnabled || timerDeadlineRef.current === null) {
      return config.timerSeconds;
    }
    const next = computeRemainingAndAdjustDeadline({
      nowMs: Date.now(),
      lastWallMs: lastClockWallRef.current,
      deadlineMs: timerDeadlineRef.current,
    });
    timerDeadlineRef.current = next.deadlineMs;
    lastClockWallRef.current = next.lastWallMs;
    return next.remainingSeconds;
  });

  const saveRound = useCallback(async () => {
    if (!recorder.current || saving.current) return;
    saving.current = true;
    setSaveState('saving');
    setSaveError('');
    try {
      const saved = await trackPlaybackWork(managedTeardown,recorder.current.save());
      setSaveState('saved');
      setSavedToLedger(true);
      if (saved) onSessionRecorded();
    } catch (e) {
      setSaveState('error');
      setSaveError(e instanceof Error ? e.message : 'Unable to save study results.');
    } finally {
      saving.current = false;
    }
  }, [onSessionRecorded,managedTeardown]);

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.id, m])), [modules]);
  const moduleNamesById = useMemo(
    () => new Map(modules.map((m) => [m.id, m.name])),
    [modules]
  );
  const standardModule = moduleMap.get('standard');

  const isPaperMode = config.layout === 'paper_mode';
  const isReviewAtEnd = config.checkMode === 'review_at_end';

  const pages = useMemo(
    () => (isPaperMode ? paginateQueue(queue, config.itemsPerPage) : []),
    [isPaperMode, queue, config.itemsPerPage]
  );

  const currentEntry = queue[currentIdx] ?? null;
  const candidateModule = useMemo(() => {
    if (isPaperMode) return standardModule ?? null;
    if (!currentEntry || needsVisualPlayer(currentEntry.item.data)) return standardModule ?? null;
    const mod = moduleMap.get(currentEntry.moduleId);
    if (mod && isModuleCompatibleWithItem(mod, currentEntry.item.item_type)) {
      return mod;
    }
    return standardModule ?? null;
  }, [isPaperMode, currentEntry, moduleMap, standardModule]);

  // Pin the installed source and manifest for this visit, not the catalog's
  // referential identity. Returning to an item creates a fresh visit snapshot.
  const visitKey =
    recoveryGate === 'active' && !finished && !isPaperMode && currentEntry
      ? JSON.stringify([round, currentIdx, currentEntry.queueKey, currentEntry.moduleId])
      : null;
  const launch = usePracticeLaunchSnapshot(repo, candidateModule, visitKey);
  const activeModule = visitKey ? launch.module : candidateModule;
  const managedLaunch = useManagedPracticeLaunch(repo,owner,activeModule,visitKey);
  const savedAssets = useSavedPracticeAssets(
    repo,
    activeModule,
    recoveryGate === 'active' && !finished && !isPaperMode && !launch.assetSource && managedLaunch.kind==='plain'
  );
  const universalAssetSource = launch.assetSource;
  const uniqueSetTitles = useMemo(
    () => Array.from(new Set(queue.map((q) => q.studySetTitle))),
    [queue]
  );
  const sessionTitle =
    uniqueSetTitles.length === 1
      ? uniqueSetTitles[0]
      : `${uniqueSetTitles.length} Combined Study Sets`;

  const finishSession = useCallback(
    async (
      answersSnapshot: Record<string, LearnerAnswer>,
      resultsSnapshot: Record<string, EvaluationResult>,
      wasTimeout = false
    ) => {
      if (finished || finishingRef.current) return;
      finishingRef.current = true;
      const computed = evaluateSessionResponses(
        queue,
        answersSnapshot,
        moduleNamesById,
        isPaperMode,
        isReviewAtEnd ? undefined : resultsSnapshot
      );
      setFinalAttempts(computed);
      setReviewQueue(
        buildIncorrectReviewQueue(
          computed.filter((a) => isReviewAtEnd || Boolean(resultsSnapshot[a.entry.queueKey]))
        )
      );
      setTimedOut(wasTimeout);
      setFinished(true);
      onResultsRoute?.(sessionId);
      playFeedbackTone('complete', platform.feedbackSounds);

      const recordable = isReviewAtEnd
        ? computed
        : computed.filter((a) => Boolean(resultsSnapshot[a.entry.queueKey] || a.answer));

      recorder.current = createSessionCompletionRecorder(
        repo,
        { reason: wasTimeout ? 'timeout' : 'completed', attempts: computed, recordable },
        config.mode,
        startedAt,
        completionId
      );
      await saveRound();
    },
    [
      finished,
      queue,
      moduleNamesById,
      isPaperMode,
      isReviewAtEnd,
      onResultsRoute,
      sessionId,
      platform.feedbackSounds,
      completionId,
      repo,
      config.mode,
      startedAt,
      saveRound,
    ]
  );

  // Refs so countdown timer and checkpoint flushers always observe latest state
  const latestAnswersRef = useRef(savedAnswers);
  const latestResultsRef = useRef(checkedResults);
  const finishRef = useRef(finishSession);
  latestAnswersRef.current = savedAnswers;
  latestResultsRef.current = checkedResults;
  finishRef.current = finishSession;

  const checkpointStateRef = useRef<StandardStudyCheckpointState | null>(null);
  checkpointStateRef.current =
    queue.length > 0
      ? {
          sessionId,
          round,
          config: config.platform ? { ...config, platform } : config,
          initialQueue,
          queue,
          currentIdx,
          pageIdx,
          savedAnswers,
          checkedResults,
          retryCounts,
          reviewQueue,
          startedAt,
          timerDeadlineMs: timerDeadlineRef.current,
          lastClockWallMs: lastClockWallRef.current,
          pinnedModules,
          finished,
          timedOut,
          ...(finished ? { finalAttempts } : {}),
          completionId,
          savedToLedger,
        }
      : null;

  const [checkpointError, setCheckpointError] = useState<string | null>(null);
  const persistCheckpointNow = useCallback((strict = false) => {
    const snap = checkpointStateRef.current;
    if (!snap || recoveryGate !== 'active') return Promise.resolve();
    return trackPlaybackWork(managedTeardown,checkpointWriter.write(snap)).then(() => setCheckpointError(null)).catch(error => {
      setCheckpointError(recoverySaveMessage(error));
      if (strict) throw error;
    });
  }, [checkpointWriter, recoveryGate]);

  useEffect(() => {
    void persistCheckpointNow();
  }, [
    persistCheckpointNow,
    queue,
    currentIdx,
    pageIdx,
    savedAnswers,
    checkedResults,
    retryCounts,
    round,
    finished,
    savedToLedger,
  ]);

  useEffect(() => {
    return registerRecoveryFlushHandler(`standard-study:${sessionId}`, persistCheckpointNow);
  }, [sessionId, persistCheckpointNow]);

  // Ensure finished recovered sessions that hadn't saved to SQLite yet commit idempotently
  useEffect(() => {
    if (!restored?.finished || restoredCompletionHandled.current) return;
    restoredCompletionHandled.current = true;
    onResultsRoute?.(sessionId);
    if (savedToLedger || saveState === 'saving' || recorder.current) return;
    const existing = repo.getStudySessionByCompletionId(restored.completionId);
    if (existing) {
      setSaveState('saved');
      setSavedToLedger(true);
      return;
    }
    const attempts = restored.finalAttempts ?? [];
    if (!attempts.length) {
      setSaveState('saved');
      setSavedToLedger(true);
      return;
    }
    const recordable = isReviewAtEnd
      ? attempts
      : attempts.filter((a) => Boolean(restored.checkedResults[a.entry.queueKey] || a.answer));
    recorder.current = createSessionCompletionRecorder(
      repo,
      { reason: restored.timedOut ? 'timeout' : 'completed', attempts, recordable },
      config.mode,
      restored.startedAt,
      restored.completionId
    );
    void saveRound();
  }, [
    restored,
    sessionId,
    onResultsRoute,
    savedToLedger,
    saveState,
    repo,
    isReviewAtEnd,
    config.mode,
    saveRound,
  ]);

  useEffect(() => {
    if (!config.timerEnabled || finished || queue.length === 0 || recoveryGate !== 'active') {
      return;
    }
    const syncTimer = () => {
      if (timerDeadlineRef.current === null) return;
      const next = computeRemainingAndAdjustDeadline({
        nowMs: Date.now(),
        lastWallMs: lastClockWallRef.current,
        deadlineMs: timerDeadlineRef.current,
      });
      timerDeadlineRef.current = next.deadlineMs;
      lastClockWallRef.current = next.lastWallMs;
      setRemainingSeconds(next.remainingSeconds);
      if (next.remainingSeconds <= 0) {
        void finishRef.current(latestAnswersRef.current, latestResultsRef.current, true);
      }
    };
    syncTimer();
    const id = window.setInterval(syncTimer, 500);
    const unsubResume = getAppLifecycleCoordinator().onResume(syncTimer);
    return () => {
      window.clearInterval(id);
      unsubResume();
    };
  }, [config.timerEnabled, finished, queue.length, recoveryGate]);

  const handleAnswerChange = useCallback((queueKey: string, answer: LearnerAnswer) => {
    latestAnswersRef.current = { ...latestAnswersRef.current, [queueKey]: answer };
    setSavedAnswers((prev) => ({ ...prev, [queueKey]: answer }));
  }, []);

  const handleItemEvaluated = useCallback(
    (entry: StudyQueueItem, result: EvaluationResult, answer: LearnerAnswer) => {
      latestAnswersRef.current = { ...latestAnswersRef.current, [entry.queueKey]: answer };
      setSavedAnswers((prev) => ({ ...prev, [entry.queueKey]: answer }));
      if (isReviewAtEnd) {
        playFeedbackTone('flip', platform.feedbackSounds);
        return;
      }
      playFeedbackTone(
        result.isCompletionOnly ? 'flip' : result.isCorrect ? 'correct' : 'incorrect',
        platform.feedbackSounds
      );
      latestResultsRef.current = { ...latestResultsRef.current, [entry.queueKey]: result };
      setCheckedResults((prev) => ({ ...prev, [entry.queueKey]: result }));
    },
    [isReviewAtEnd, platform.feedbackSounds]
  );

  const handleRetryItem = (queueKey: string) => {
    const remaining = { ...latestResultsRef.current };
    delete remaining[queueKey];
    latestResultsRef.current = remaining;
    setCheckedResults((prev) => {
      const next = { ...prev };
      delete next[queueKey];
      return next;
    });
    setRetryCounts((prev) => ({ ...prev, [queueKey]: (prev[queueKey] ?? 0) + 1 }));
  };

  const handleFallbackToStandard = (targetIdx: number) => {
    setQueue((prev) =>
      prev.map((q, idx) => (idx === targetIdx ? { ...q, moduleId: 'standard' } : q))
    );
  };

  const handleResetSession = (nextQueue: StudyQueueItem[], nextRound = 1) => {
    if (saving.current || saveState !== 'saved') return;
    setRound(nextRound);
    // A deliberate new practice attempt must never reuse a prior ledger receipt,
    // even when the displayed review round resets to 1.
    setCompletionId(sessionId + ':attempt:' + crypto.randomUUID());
    setReviewQueue([]);
    setSaveState('idle');
    setSaveError('');
    setSavedToLedger(false);
    recorder.current = null;
    setQueue(nextQueue);
    setCurrentIdx(0);
    setPageIdx(0);
    latestAnswersRef.current = {};
    latestResultsRef.current = {};
    setSavedAnswers({});
    setCheckedResults({});
    setRetryCounts({});
    setFinalAttempts([]);
    setTimedOut(false);
    finishingRef.current = false;
    setFinished(false);
    setStartedAt(new Date().toISOString());
    onActiveStudyRoute?.(sessionId);
    if (config.timerEnabled) {
      const nowMs = Date.now();
      lastClockWallRef.current = nowMs;
      timerDeadlineRef.current = nowMs + config.timerSeconds * 1000;
      setRemainingSeconds(config.timerSeconds);
    }
  };

  const handleRetryMissed = () => {
    const missed = config.repeatIncorrect
      ? reviewQueue
      : finalAttempts
          .filter((a) => !a.result.isCompletionOnly && a.result.score < 1)
          .map((a) => a.entry);
    if (missed.length === 0) return;
    handleResetSession(missed, config.repeatIncorrect ? round + 1 : 1);
  };

  const handleDeliberateExit = () => {
    void trackPlaybackWork(managedTeardown,checkpointWriter.discard()).then(onExit).catch(error=>{
      setCheckpointError(recoverySaveMessage(error));
      if(window.confirm('The saved checkpoint could not be discarded. Leave without deleting the stored checkpoint?'))onExit();
    });
  };

  const answeredCount = queue.filter(
    (q) => Boolean(savedAnswers[q.queueKey]) || Boolean(checkedResults[q.queueKey])
  ).length;

  if (recoveryGate === 'prompt' && initialStandardCheckpoint) {
    const positionLabel = isPaperMode
      ? `Page ${pageIdx + 1} of ${Math.max(1, pages.length)}`
      : `Item ${currentIdx + 1} of ${queue.length}`;
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="resume-session holo-hero space-y-5 rounded-3xl p-5 sm:p-7">
          <ResumeHeading>
            Continue your study session?
          </ResumeHeading>
          <div className="holo-card-subtle space-y-2 rounded-2xl p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {sessionTitle}
              {config.repeatIncorrect ? ` · Round ${round}` : ''}
            </p>
            <p>
              {positionLabel} · {answeredCount}/{queue.length} answered
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Session saved on this device · {new Date(initialStandardCheckpoint.updatedAt).toLocaleString()}
            </p>
          </div>
          {changedModules.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 space-y-1"
            >
              <p className="font-semibold">A queued custom game changed or is unavailable.</p>
              <p>
                {changedModules.map((m) => m.name).join(', ')} changed since this session was paused.
                Continue with Study Standard for those items, or discard the saved checkpoint.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            {changedModules.length > 0 ? (
              <button
                type="button"
                className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold"
                onClick={() => {
                  const changedSet = new Set(changedModules.map((m) => m.moduleId));
                  setQueue((prev) =>
                    prev.map((q) =>
                      changedSet.has(q.moduleId) ? { ...q, moduleId: 'standard' } : q
                    )
                  );
                  setPinnedModules((prev) => {
                    const next = { ...prev };
                    for (const id of changedSet) delete next[id];
                    return next;
                  });
                  setRecoveryGate('active');
                }}
              >
                Continue with Study Standard
              </button>
            ) : (
              <button
                type="button"
                className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold"
                onClick={() => setRecoveryGate('active')}
              >
                Continue Study
              </button>
            )}
            <button
              type="button"
              className="holo-btn-secondary rounded-xl px-4 py-2.5 text-sm font-medium"
              onClick={() => setConfirmDiscardPrompt(true)}
            >
              Discard Session
            </button>
          </div>
        </div>
        <ConfirmDialog
          open={confirmDiscardPrompt}
          title="Discard saved study progress?"
          description="Your saved answers for this interrupted session will be permanently removed."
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

  if (queue.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="holo-card rounded-2xl p-8 space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            No Items Selected for Session
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Include at least one valid study item to begin studying.
          </p>
          <button
            type="button"
            onClick={handleDeliberateExit}
            className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold"
          >
            Back to Library
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    const retryCount = config.repeatIncorrect ? reviewQueue.length : undefined;
    const reviewModel = buildSessionReviewPresentation({
      title: sessionTitle,
      subtitle: isReviewAtEnd
        ? 'Device-calculated scores revealed offline upon completion.'
        : null,
      reason: timedOut ? 'timeout' : 'completed',
      attempts: finalAttempts,
      showCorrectAnswer: config.showCorrectAnswer,
      isSample: false,
      saveStatus: saveState,
      saveError,
      repeatIncorrect: Boolean(config.repeatIncorrect),
      round,
      retryCount,
    });
    const resolvedRetryCount = config.repeatIncorrect
      ? reviewQueue.length
      : reviewModel.summary.missedCount;

    return (
      <>
      <RecoverySaveNotice message={checkpointError} onRetry={()=>void persistCheckpointNow()}/>
      <SessionResultsView
        model={reviewModel} media={{ repo, attempts: finalAttempts }}
        retryCount={resolvedRetryCount}
        retryLabel={`${config.repeatIncorrect ? 'Continue Review' : 'Retry Missed'} (${resolvedRetryCount})`}
        retryDisabled={saveState !== 'saved'}
        onRetryMissed={handleRetryMissed}
        practiceAgainDisabled={saveState !== 'saved'}
        onPracticeAgain={() => handleResetSession(initialQueue)}
        onRetrySave={() => void saveRound()}
        exitDisabled={saveState === 'saving' || saveState === 'error'}
        onExit={handleDeliberateExit}
      />
      </>
    );
  }

  const progressPct = Math.round((answeredCount / queue.length) * 100);

  const currentPageItems = isPaperMode ? pages[pageIdx] ?? [] : [];
  const pageStartNumber = isPaperMode ? pageIdx * config.itemsPerPage + 1 : currentIdx + 1;
  const pageEndNumber = isPaperMode
    ? Math.min(queue.length, pageStartNumber + currentPageItems.length - 1)
    : currentIdx + 1;

  const isFirstStep = isPaperMode ? pageIdx === 0 : currentIdx === 0;
  const isLastStep = isPaperMode
    ? pageIdx >= pages.length - 1
    : currentIdx >= queue.length - 1;

  const handlePrevious = () => {
    if (isPaperMode) {
      if (pageIdx > 0) {
        setPageIdx((p) => p - 1);
        studyContentRef.current?.scrollTo({top:0});
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (currentIdx > 0) {
      setCurrentIdx((i) => i - 1);
      studyContentRef.current?.scrollTo({top:0});
    }
  };

  const handleNext = () => {
    if (isPaperMode) {
      if (pageIdx + 1 < pages.length) {
        setPageIdx((p) => p + 1);
        studyContentRef.current?.scrollTo({top:0});
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (currentIdx + 1 < queue.length) {
      setCurrentIdx((i) => i + 1);
      studyContentRef.current?.scrollTo({top:0});
    }
  };

  const currentItemResult = currentEntry
    ? checkedResults[currentEntry.queueKey] ?? null
    : null;

  if(!isPaperMode&&currentEntry&&(savedAssets.kind==='loading'||savedAssets.kind==='error')) {
    const safeAssetError = savedAssets.kind==='error' ? presentPlayerRuntimeFailure({ rawMessage: savedAssets.message }) : null;
    return <div className="mx-auto max-w-xl p-6 space-y-4">
      <h2 className="text-lg font-semibold">{savedAssets.kind==='loading'?'Loading saved game textures…':'Unable to open saved game'}</h2>
      <p role={safeAssetError?'alert':'status'} aria-live={safeAssetError?undefined:'polite'} className="text-sm">{safeAssetError?safeAssetError.message:'Checking the saved project and its local textures.'}</p>
      {safeAssetError&&<p className="text-sm text-slate-600 dark:text-slate-300">{safeAssetError.remediation}</p>}
      <button type="button" className="holo-btn-primary rounded-xl px-4 py-2" onClick={()=>handleFallbackToStandard(currentIdx)}>Switch to Study Standard</button>
      <button type="button" className="holo-btn-secondary rounded-xl px-4 py-2" onClick={handleDeliberateExit}>End Session</button>
    </div>;
  }
  if(!isPaperMode&&currentEntry&&(managedLaunch.kind==='loading'||managedLaunch.kind==='error')){
    return <div className="mx-auto max-w-xl p-6 space-y-4">
      <h2 className="text-lg font-semibold">{managedLaunch.kind==='loading'?'Preparing installed game…':'Unable to open managed game'}</h2>
      <p role={managedLaunch.kind==='error'?'alert':'status'} className="text-sm">{managedLaunch.kind==='error'?managedLaunch.message:'Checking account access and installed runtime.'}</p>
      <button type="button" className="holo-btn-primary rounded-xl px-4 py-2" onClick={()=>handleFallbackToStandard(currentIdx)}>Switch to Study Standard</button>
      <button type="button" className="holo-btn-secondary rounded-xl px-4 py-2" onClick={handleDeliberateExit}>End Session</button>
    </div>;
  }
  const runtimeModule=managedLaunch.kind==='ready'?managedLaunch.module:savedAssets.kind==='ready'?savedAssets.value.module:activeModule;
  const textureBundle=savedAssets.kind==='ready'?savedAssets.value.bundle:undefined;
  const preparedPackage=managedLaunch.kind==='ready'?managedLaunch.preparedPackage:undefined;
  if(!isPaperMode&&currentEntry&&runtimeModule&&runtimeModule.id!=='standard'&&!runtimeModule.is_builtin){
    return <ImmersiveGameHost key={currentEntry.queueKey+'_'+runtimeModule.id+'_'+currentIdx}
      illustration={<LocalStudyImage repo={repo} setId={currentEntry.item.study_set_id} content={currentEntry.item.data.content} />}
      item={currentEntry.item.data} module={runtimeModule} preparedPackage={preparedPackage} nativeWebGlPreview={textureBundle} assetSource={textureBundle?undefined:universalAssetSource} checkMode={config.checkMode} showCorrectAnswer={config.showCorrectAnswer}
      initialAnswer={savedAnswers[currentEntry.queueKey]} savedResult={currentItemResult}
      index={currentIdx} total={queue.length} answeredCount={answeredCount} remainingSeconds={config.timerEnabled?remainingSeconds:undefined}
      onEvaluated={(res,ans)=>handleItemEvaluated(currentEntry,res,ans)} onRetry={()=>handleRetryItem(currentEntry.queueKey)}
      onPrevious={handlePrevious} onNext={handleNext} onFinish={()=>void finishSession(latestAnswersRef.current,latestResultsRef.current,false)}
      onFallback={()=>handleFallbackToStandard(currentIdx)} onExit={handleDeliberateExit} recoveryError={checkpointError} onRetryRecovery={()=>void persistCheckpointNow()}/>;
  }

  return (
    <div className="standard-study-layout app-viewport-min flex flex-col">
      <RecoverySaveNotice message={checkpointError} onRetry={()=>void persistCheckpointNow()}/>
      {/* Focus Study Bar (replaces global TopNav while studying) */}
      <header className="standard-study-header holo-header sticky top-0 z-30 shrink-0">
        <div className="standard-study-header-row mx-auto w-full min-w-0 max-w-4xl px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleDeliberateExit}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>End Session</span>
          </button>

          <div className="order-last w-full min-w-0 text-center sm:order-none sm:w-auto sm:flex-1">
            <div className="text-sm font-semibold text-indigo-700 dark:text-sky-300 truncate">
              Focus Study · {sessionTitle}{config.repeatIncorrect?' · Round '+round:''}
            </div>
            <div className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">
              {isPaperMode
                ? `Page ${pageIdx + 1} of ${pages.length} · Items ${pageStartNumber}–${pageEndNumber} of ${queue.length}`
                : `Item ${currentIdx + 1} of ${queue.length}`}
            </div>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
            {isReviewAtEnd && (
              <span
                title="Results hidden until you finish"
                className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300"
              >
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                <span>Review at end</span>
              </span>
            )}
            {config.timerEnabled && (
              <span
                aria-label="Time remaining"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                  remainingSeconds <= 30
                    ? 'border-rose-400/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    : 'border-slate-300/60 dark:border-slate-700/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatRemainingTime(remainingSeconds)}</span>
              </span>
            )}
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {answeredCount}/{queue.length} answered
            </span>
          </div>
        </div>
      </header>

      <div ref={studyContentRef} className="standard-study-content mx-auto w-full min-w-0 max-w-4xl px-4 py-6 sm:py-8 space-y-6 flex-1" role="region" aria-label="Study questions" tabIndex={0}>
        {/* Progress bar */}
        <div
          className="holo-progress-track h-2 w-full rounded-full overflow-hidden"
          role="progressbar"
          aria-label="Questions answered"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="holo-progress-fill h-full rounded-full transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* One Item at a Time Layout */}
        {!isPaperMode && currentEntry && (
          <div className="standard-study-card holo-card min-w-0 rounded-2xl p-4 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-sky-300">
                <ItemTypeIcon type={currentEntry.item.item_type} className="h-4 w-4" />
                <span>{getItemTypeLabel(currentEntry.item.item_type)}</span>
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="inline-flex min-w-0 items-center gap-1 text-slate-700 dark:text-slate-200 font-medium">
                  <Gamepad2 className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                  <span className="min-w-0 break-words">{activeModule?.name ?? 'Study Standard'}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="min-w-0 break-words">{currentEntry.studySetTitle}</span>
              </div>
            </div>

            {activeModule && activeModule.id !== 'standard' &&
              <LocalStudyImage repo={repo} setId={currentEntry.item.study_set_id} content={currentEntry.item.data.content} />}
            {!activeModule || activeModule.id === 'standard' ? (
              <ItemPlayer imageSource={{ repo, setId: currentEntry.item.study_set_id }}
                item={currentEntry.item.data}
                itemKey={`${currentEntry.queueKey}_${currentIdx}_${retryCounts[currentEntry.queueKey] ?? 0}`}
                mode="practice"
                checkMode={config.checkMode} showCorrectAnswer={config.showCorrectAnswer}
                initialAnswer={savedAnswers[currentEntry.queueKey]}
                savedResult={currentItemResult}
                onAnswerChange={(ans) => handleAnswerChange(currentEntry.queueKey, ans)}
                onEvaluated={(res, ans) => handleItemEvaluated(currentEntry, res, ans)}
              />
            ) : (
              <GeneralModulePlayer
                item={currentEntry.item.data}
                itemKey={`${currentEntry.queueKey}_${activeModule.id}_${currentIdx}_${retryCounts[currentEntry.queueKey] ?? 0}`}
                module={runtimeModule??activeModule}
                preparedPackage={preparedPackage}
                nativeWebGlPreview={textureBundle}
                assetSource={textureBundle?undefined:universalAssetSource}
                mode="practice"
                checkMode={config.checkMode} showCorrectAnswer={config.showCorrectAnswer}
                initialAnswer={savedAnswers[currentEntry.queueKey]}
                savedResult={currentItemResult}
                onAnswerChange={(ans) => handleAnswerChange(currentEntry.queueKey, ans)}
                onEvaluated={(res, ans) => handleItemEvaluated(currentEntry, res, ans)}
                onFallbackToStandard={() => handleFallbackToStandard(currentIdx)}
              />
            )}

            {!isReviewAtEnd &&
              currentItemResult &&
              !currentItemResult.isCorrect &&
              !currentItemResult.isCompletionOnly && (
                <div>
                  <button
                    type="button"
                    onClick={() => handleRetryItem(currentEntry.queueKey)}
                    className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Retry Question</span>
                  </button>
                </div>
              )}


          </div>
        )}

        {/* Paper Mode Layout (multiple questions per page, Study Standard only) */}
        {isPaperMode && (
          <div className="standard-study-paper space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-sky-300">
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Paper Mode · Study Standard</span>
              </span>
              <span className="tabular-nums">
                {isReviewAtEnd
                  ? 'Answer each question, then select Finish & Review.'
                  : 'Submit each question to check as you go, or move across pages anytime.'}
              </span>
            </div>

            {currentPageItems.map((entry, idxOnPage) => {
              const globalIdx = pageIdx * config.itemsPerPage + idxOnPage;
              const itemResult = checkedResults[entry.queueKey] ?? null;
              const hasSaved = Boolean(savedAnswers[entry.queueKey]);

              return (
                <article
                  key={entry.queueKey}
                  className="standard-study-card holo-card min-w-0 rounded-2xl p-4 sm:p-7 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-slate-700/50 pb-3">
                    <span className="inline-flex items-center gap-2 font-semibold text-indigo-600 dark:text-sky-300">
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Q{globalIdx + 1}.
                      </span>
                      <ItemTypeIcon type={entry.item.item_type} className="h-4 w-4" />
                      <span>{getItemTypeLabel(entry.item.item_type)}</span>
                    </span>

                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words">{entry.studySetTitle}</span>
                      {isReviewAtEnd && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            hasSaved
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-slate-200/60 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {hasSaved ? 'Answered' : 'Unanswered'}
                        </span>
                      )}
                    </div>
                  </div>

                  <ItemPlayer imageSource={{ repo, setId: entry.item.study_set_id }}
                    item={entry.item.data}
                    itemKey={`${entry.queueKey}_paper_${retryCounts[entry.queueKey] ?? 0}`}
                    mode="practice"
                    checkMode={config.checkMode} showCorrectAnswer={config.showCorrectAnswer}
                    initialAnswer={savedAnswers[entry.queueKey]}
                    savedResult={itemResult}
                    onAnswerChange={(ans) => handleAnswerChange(entry.queueKey, ans)}
                    onEvaluated={(res, ans) => handleItemEvaluated(entry, res, ans)}
                  />

                  {!isReviewAtEnd &&
                    itemResult &&
                    !itemResult.isCorrect &&
                    !itemResult.isCompletionOnly && (
                      <div>
                        <button
                          type="button"
                          onClick={() => handleRetryItem(entry.queueKey)}
                          className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Retry Question</span>
                        </button>
                      </div>
                    )}
                </article>
              );
            })}

          </div>
        )}
      </div>
      <nav aria-label="Study navigation" className="standard-study-navigation mx-auto w-full min-w-0 max-w-4xl px-4 pb-6 sm:pb-8 shrink-0">
        <div className="holo-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={isFirstStep}
            onClick={handlePrevious}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Previous</span>
          </button>
          {isPaperMode && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Page {pageIdx + 1} of {pages.length}
            </span>
          )}
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isLastStep}
              onClick={handleNext}
              className={`${isLastStep ? 'holo-btn-secondary' : 'holo-btn-primary'} inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-40`}
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            {(isLastStep || (isReviewAtEnd && (isPaperMode || answeredCount === queue.length))) && (
              <button
                type="button"
                onClick={() => void finishSession(latestAnswersRef.current, latestResultsRef.current, false)}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{isReviewAtEnd ? 'Finish & Review' : 'View Results'}</span>
              </button>
            )}
          </div>
        </div>
      </nav>
    </div>
  );
}
