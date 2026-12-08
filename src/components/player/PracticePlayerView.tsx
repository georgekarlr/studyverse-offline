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
  summarizeSessionAttempts,
  type EvaluatedSessionAttempt,
} from '../../engine/studySessionHelpers';
import type { StudyRepository } from '../../persistence/repository';
import { createSessionCompletionRecorder } from '../../services/sessionCompletionRecorder';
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
import { getItemSummaryText, getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';
import { ItemPlayer } from './ItemPlayer';
import { OfflineIndicator } from '../pwa/OfflineIndicator';
import { SessionGamePracticeView } from './SessionGamePracticeView';
import { isIntegrationTypeEnabled } from '../../engine/gameIntegrationTypes';
import {sessionGameEligibility} from '../../engine/runtime/sessionEligibility';

interface PracticePlayerViewProps {
  config: PracticeLaunchConfig;
  modules: GameModuleRecord[];
  prefs: UserPreferences;
  repo: StudyRepository;
  onExit: () => void;
  onSessionRecorded: () => void;
}

export function PracticePlayerView(props:PracticePlayerViewProps){
  const [fallbackQueue,setFallbackQueue]=useState<StudyQueueItem[]|null>(null);
  const fallbackConfig=useMemo(()=>({...props.config,sessionModuleId:undefined,queue:(fallbackQueue??props.config.queue).map(q=>({...q,moduleId:'standard'}))}),[props.config,fallbackQueue]);
  if(!fallbackQueue&&props.config.sessionModuleId){
    return <SessionPracticeLaunchView {...props} sessionEnabled={isIntegrationTypeEnabled('study_session')} onRestartStandard={queue=>setFallbackQueue(queue??props.config.queue)}/>;
  }
  return <StandardPracticePlayerView {...props} config={fallbackQueue?fallbackConfig:props.config}/>;
}

/** Shared production launch boundary, also exercised with internal fixtures.
 * A missing or invalid session game never silently becomes a Standard game. */
export function SessionPracticeLaunchView(props:PracticePlayerViewProps&{sessionEnabled:boolean;onRestartStandard:(queue?:StudyQueueItem[])=>void}){
  const [launch]=useState(()=>{
    const selected=props.sessionEnabled?props.repo.getSavedSessionProject(props.config.sessionModuleId):undefined;
    const result=sessionGameEligibility(selected,props.config.queue,props.config.layout,props.repo.listAssetBearingModuleIds());
    return {selected,error:result.ok?null:props.sessionEnabled?result.reason:'Study Session Games are not enabled.'};
  });
  if(launch.selected&&!launch.error)return <SessionGamePracticeView config={props.config} module={launch.selected} repo={props.repo} onExit={props.onExit} onSessionRecorded={props.onSessionRecorded} onRestartStandard={props.onRestartStandard}/>;
  return <div className="holo-card mx-auto max-w-xl rounded-2xl p-6 space-y-4"><h1 className="text-lg font-bold">Unable to start session game</h1><p role="alert">{launch.error}</p><button type="button" className="holo-btn-primary rounded-xl px-4 py-2" onClick={()=>props.onRestartStandard()}>Start with Study Standard</button> <button type="button" className="holo-btn-secondary rounded-xl px-4 py-2" onClick={props.onExit}>Back to Library</button></div>;
}

function StandardPracticePlayerView({
  config,
  modules,
  prefs,
  repo,
  onExit,
  onSessionRecorded,
}: PracticePlayerViewProps) {
  const initialQueue = useMemo(
    () => buildSessionQueue(config.queue, config.shuffle),
    [config]
  );

  const [queue, setQueue] = useState<StudyQueueItem[]>(initialQueue);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [pageIdx, setPageIdx] = useState(0);
  const [savedAnswers, setSavedAnswers] = useState<Record<string, LearnerAnswer>>({});
  const [checkedResults, setCheckedResults] = useState<Record<string, EvaluationResult>>({});
  const [retryCounts, setRetryCounts] = useState<Record<string, number>>({});
  const [finalAttempts, setFinalAttempts] = useState<EvaluatedSessionAttempt[]>([]);
  const [finished, setFinished] = useState(false);
  const [reviewQueue,setReviewQueue]=useState<StudyQueueItem[]>([]);
  const [round,setRound]=useState(1);
  const [saveState,setSaveState]=useState<'idle'|'saving'|'saved'|'error'>('idle');
  const [saveError,setSaveError]=useState('');
  const recorder=useRef<ReturnType<typeof createSessionCompletionRecorder>|null>(null);
  const saving=useRef(false);
  const saveRound=useCallback(async()=>{
    if(!recorder.current||saving.current)return;
    saving.current=true;setSaveState('saving');setSaveError('');
    try{const saved=await recorder.current.save();setSaveState('saved');if(saved)onSessionRecorded();}
    catch(e){setSaveState('error');setSaveError(e instanceof Error?e.message:'Unable to save study results.');}
    finally{saving.current=false;}
  },[onSessionRecorded]);
  const finishingRef=useRef(false);
  const studyContentRef=useRef<HTMLDivElement>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const [remainingSeconds, setRemainingSeconds] = useState<number>(config.timerSeconds);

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
  const activeModule = useMemo(() => {
    if (isPaperMode) return standardModule ?? null;
    if (!currentEntry) return standardModule ?? null;
    const mod = moduleMap.get(currentEntry.moduleId);
    if (mod && isModuleCompatibleWithItem(mod, currentEntry.item.item_type)) {
      return mod;
    }
    return standardModule ?? null;
  }, [isPaperMode, currentEntry, moduleMap, standardModule]);

  const savedAssets=useSavedPracticeAssets(repo,activeModule,!finished&&!isPaperMode);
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
      finishingRef.current=true;
      const computed = evaluateSessionResponses(
        queue,
        answersSnapshot,
        moduleNamesById,
        isPaperMode,
        isReviewAtEnd ? undefined : resultsSnapshot
      );
      setFinalAttempts(computed);
      setReviewQueue(buildIncorrectReviewQueue(computed.filter(a=>isReviewAtEnd||Boolean(resultsSnapshot[a.entry.queueKey]))));
      setTimedOut(wasTimeout);
      setFinished(true);
      playFeedbackTone('complete', prefs.sound_enabled);

      const recordable = isReviewAtEnd
        ? computed
        : computed.filter((a) => Boolean(resultsSnapshot[a.entry.queueKey] || a.answer));

      recorder.current=createSessionCompletionRecorder(repo,{reason:wasTimeout?'timeout':'completed',attempts:computed,recordable},config.mode,startedAt);
      await saveRound();
    },
    [
      finished,
      queue,
      moduleNamesById,
      isPaperMode,
      isReviewAtEnd,
      prefs.sound_enabled,
      repo,
      config.mode,
      startedAt,
      saveRound,
    ]
  );

  // Refs so countdown timer always calls finishSession with latest answers
  const latestAnswersRef = useRef(savedAnswers);
  const latestResultsRef = useRef(checkedResults);
  const finishRef = useRef(finishSession);
  latestAnswersRef.current = savedAnswers;
  latestResultsRef.current = checkedResults;
  finishRef.current = finishSession;

  useEffect(() => {
    if (!config.timerEnabled || finished || queue.length === 0) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void finishRef.current(latestAnswersRef.current, latestResultsRef.current, true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [config.timerEnabled, finished, queue.length]);

  const handleAnswerChange = useCallback((queueKey: string, answer: LearnerAnswer) => {
    latestAnswersRef.current={...latestAnswersRef.current,[queueKey]:answer};
    setSavedAnswers((prev) => ({ ...prev, [queueKey]: answer }));
  }, []);

  const handleItemEvaluated = useCallback(
    (entry: StudyQueueItem, result: EvaluationResult, answer: LearnerAnswer) => {
      latestAnswersRef.current={...latestAnswersRef.current,[entry.queueKey]:answer};
      setSavedAnswers((prev) => ({ ...prev, [entry.queueKey]: answer }));
      if (isReviewAtEnd) {
        playFeedbackTone('flip', prefs.sound_enabled);
        return;
      }
      playFeedbackTone(
        result.isCompletionOnly ? 'flip' : result.isCorrect ? 'correct' : 'incorrect',
        prefs.sound_enabled
      );
      latestResultsRef.current={...latestResultsRef.current,[entry.queueKey]:result};
      setCheckedResults((prev) => ({ ...prev, [entry.queueKey]: result }));
    },
    [isReviewAtEnd, prefs.sound_enabled]
  );

  const handleRetryItem = (queueKey: string) => {
    const remaining={...latestResultsRef.current};delete remaining[queueKey];latestResultsRef.current=remaining;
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

  const handleResetSession = (nextQueue: StudyQueueItem[],nextRound=1) => {
    if(saving.current||saveState!=='saved')return;
    setRound(nextRound);setReviewQueue([]);setSaveState('idle');setSaveError('');recorder.current=null;
    setQueue(nextQueue);
    setCurrentIdx(0);
    setPageIdx(0);
    latestAnswersRef.current={};latestResultsRef.current={};
    setSavedAnswers({});
    setCheckedResults({});
    setRetryCounts({});
    setFinalAttempts([]);
    setTimedOut(false);
    finishingRef.current=false;
    setFinished(false);
    setStartedAt(new Date().toISOString());
    setRemainingSeconds(config.timerSeconds);
  };

  const handleRetryMissed = () => {
    const missed = config.repeatIncorrect?reviewQueue:finalAttempts
      .filter((a) => !a.result.isCompletionOnly && a.result.score < 1)
      .map((a) => a.entry);
    if (missed.length === 0) return;
    handleResetSession(missed,config.repeatIncorrect?round+1:1);
  };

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
            onClick={onExit}
            className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold"
          >
            Back to Library
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    const summary = summarizeSessionAttempts(finalAttempts);
    const retryCount=config.repeatIncorrect?reviewQueue.length:summary.missedCount;

    return (
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <div className="holo-hero rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
                {timedOut ? 'Time Expired · Session Complete' : 'Session Complete'}{config.repeatIncorrect?' · Round '+round:''}
              </span>
              <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {sessionTitle}
              </h1>
              {isReviewAtEnd && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Device-calculated scores revealed offline upon completion.
                </p>
              )}
            </div>
            <CheckCircle2 className="h-8 w-8 text-emerald-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-3 border-y border-slate-200/70 dark:border-slate-700/50 py-5">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Items Completed</div>
              <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {summary.completedCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Graded Accuracy</div>
              <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {summary.gradedCount > 0 ? `${summary.avgAccuracy}%` : 'Reviewed'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Needs Review</div>
              <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {summary.missedCount}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Item Breakdown
            </h2>
            <div className="divide-y divide-slate-200/60 dark:divide-slate-700/50 rounded-xl border border-slate-200/70 dark:border-slate-700/50 overflow-hidden">
              {finalAttempts.map((a, idx) => (
                <div
                  key={`${a.entry.queueKey}_${idx}`}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {idx + 1}. {getItemSummaryText(a.entry.item.data)}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {getItemTypeLabel(a.entry.item.item_type)} · {a.usedModuleName} ·{' '}
                      {a.entry.studySetTitle}
                      {config.showCorrectAnswer!==false &&
                        !a.result.isCompletionOnly &&
                        ` · Expected: ${a.result.correctAnswerDisplay}`}
                    </div>
                    {config.showCorrectAnswer!==false && a.result.explanation && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        Explanation: {a.result.explanation}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      a.result.isCompletionOnly
                        ? a.result.isCorrect
                          ? 'text-indigo-500 dark:text-sky-400'
                          : 'text-slate-400'
                        : a.result.isCorrect
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : a.result.score > 0
                        ? 'text-amber-500'
                        : 'text-rose-500'
                    }`}
                  >
                    {a.result.isCompletionOnly
                      ? a.result.isCorrect
                        ? 'Reviewed'
                        : 'Skipped'
                      : `${Math.round(a.result.score * 100)}%`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {saveState==='saving'&&<p role="status" className="text-sm">Saving study results…</p>}
          {saveState==='error'&&<div role="alert" className="text-sm space-y-2"><p>{saveError}</p><button type="button" className="holo-btn-primary rounded-xl px-4 py-2" onClick={()=>void saveRound()}>Retry Saving Results</button></div>}
          {config.repeatIncorrect&&<p role="status" className="text-sm">{retryCount?retryCount+' incorrect or partially correct submitted item(s) queued for the next review round.':summary.missedCount?'No submitted incorrect answers to repeat. Skipped or incomplete items remain in the results.':'No incorrect answers remain.'}</p>}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {retryCount > 0 && (
              <button
                type="button"
                disabled={saveState!=='saved'}
                onClick={handleRetryMissed}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{config.repeatIncorrect?'Continue Review':'Retry Missed'} ({retryCount})</span>
              </button>
            )}
            <button
              type="button"
              disabled={saveState!=='saved'}
              onClick={() => handleResetSession(initialQueue)}
              className="holo-btn-secondary rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Practice Again
            </button>
            <button
              type="button"
              disabled={saveState==='saving'||saveState==='error'}
              onClick={onExit}
              className="holo-btn-secondary rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              Back to Library
            </button>
          </div>
        </div>
      </div>
    );
  }

  const answeredCount = queue.filter(
    (q) => Boolean(savedAnswers[q.queueKey]) || Boolean(checkedResults[q.queueKey])
  ).length;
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
    return <div className="mx-auto max-w-xl p-6 space-y-4">
      <h2 className="text-lg font-semibold">{savedAssets.kind==='loading'?'Loading saved game textures…':'Unable to open saved game'}</h2>
      <p role={savedAssets.kind==='error'?'alert':'status'} className="text-sm">{savedAssets.kind==='error'?savedAssets.message:'Checking the saved project and its local textures.'}</p>
      <button type="button" className="holo-btn-primary rounded-xl px-4 py-2" onClick={()=>handleFallbackToStandard(currentIdx)}>Switch to Study Standard</button>
      <button type="button" className="holo-btn-secondary rounded-xl px-4 py-2" onClick={onExit}>End Session</button>
    </div>;
  }
  const runtimeModule=savedAssets.kind==='ready'?savedAssets.value.module:activeModule;
  const textureBundle=savedAssets.kind==='ready'?savedAssets.value.bundle:undefined;
  if(!isPaperMode&&currentEntry&&runtimeModule&&runtimeModule.id!=='standard'&&!runtimeModule.is_builtin){
    return <ImmersiveGameHost key={currentEntry.queueKey+'_'+runtimeModule.id+'_'+currentIdx}
      item={currentEntry.item.data} module={runtimeModule} nativeWebGlPreview={textureBundle} checkMode={config.checkMode} showCorrectAnswer={config.showCorrectAnswer}
      initialAnswer={savedAnswers[currentEntry.queueKey]} savedResult={currentItemResult}
      index={currentIdx} total={queue.length} answeredCount={answeredCount} remainingSeconds={config.timerEnabled?remainingSeconds:undefined}
      onEvaluated={(res,ans)=>handleItemEvaluated(currentEntry,res,ans)} onRetry={()=>handleRetryItem(currentEntry.queueKey)}
      onPrevious={handlePrevious} onNext={handleNext} onFinish={()=>void finishSession(latestAnswersRef.current,latestResultsRef.current,false)}
      onFallback={()=>handleFallbackToStandard(currentIdx)} onExit={onExit}/>;
  }

  return (
    <div className="standard-study-layout app-viewport-min flex flex-col">
      {/* Focus Study Bar (replaces global TopNav while studying) */}
      <header className="standard-study-header holo-header sticky top-0 z-30 shrink-0">
        <div className="standard-study-header-row mx-auto w-full min-w-0 max-w-4xl px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onExit}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>End Session</span>
          </button>

          <div className="order-last w-full min-w-0 text-center sm:order-none sm:w-auto sm:flex-1">
            <div className="text-xs font-semibold text-indigo-600 dark:text-sky-300 truncate">
              Focus Study · {sessionTitle}{config.repeatIncorrect?' · Round '+round:''}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {isPaperMode
                ? `Page ${pageIdx + 1} of ${pages.length} · Items ${pageStartNumber}–${pageEndNumber} of ${queue.length}`
                : `Item ${currentIdx + 1} of ${queue.length}`}
            </div>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
            <OfflineIndicator variant="inline" />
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
              {answeredCount}/{queue.length}
            </span>
          </div>
        </div>
      </header>

      <div ref={studyContentRef} className="standard-study-content mx-auto w-full min-w-0 max-w-4xl px-4 py-6 sm:py-8 space-y-6 flex-1" role="region" aria-label="Study questions" tabIndex={0}>
        {/* Progress bar */}
        <div
          className="holo-progress-track h-2 w-full rounded-full overflow-hidden"
          role="progressbar"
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

            {!activeModule || activeModule.id === 'standard' ? (
              <ItemPlayer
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
                nativeWebGlPreview={textureBundle}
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

                  <ItemPlayer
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
