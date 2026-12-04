import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, LogOut, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import {
  adventureGameLaunchEligibility,
  buildAdventureStudySelection,
} from '../../engine/runtime/adventureEligibility';
import type { PublicAdventureState } from '../../engine/runtime/adventureProtocol';
import { mountAdventureSandbox,mountImportedAdventureSandbox, type AdventureSandboxOptions,type MountedAdventureSandbox } from '../../engine/runtime/adventureSandbox';
import { prepareLocalEngineSource } from '../../engine/runtime/localEngineProject';
import type { StudyRepository } from '../../persistence/repository';
import type {
  ActivityCompletionReceipt,
  AdventureLaunchConfig,
  GameModuleRecord,
  LearnerAnswer,
  StudyQueueItem,
  StudySetWithItems,
} from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';
import { ItemPlayer } from './ItemPlayer';

interface AdventurePlayViewProps {
  config: AdventureLaunchConfig;
  module: GameModuleRecord;
  sets: StudySetWithItems[];
  repo: StudyRepository;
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
  const disposing=useRef<Promise<void>>(Promise.resolve());
  const resetOnce=useRef<ReturnType<StudyRepository['resetGameSave']>|null>(null);
  const launchFence=useRef<string|null>(null);
  const completionBusy=useRef(false);
  const callbacks = useRef(props);
  callbacks.current = props;

  const [state, setState] = useState<PublicAdventureState | null>(null);
  const [active, setActive] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [activityTopic, setActivityTopic] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, LearnerAnswer>>({});
  const [committedReceipt, setCommittedReceipt] = useState<ActivityCompletionReceipt | null>(null);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [confirmExitNoSave, setConfirmExitNoSave] = useState(false);
  const [saveAndExitBusy, setSaveAndExitBusy] = useState(false);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const studyButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    alive.current = true;
    setMountError(null);
    setActive(false);
    setState(null);
    setHostNotice(null);

    async function start() {
      try {
        await disposing.current;
        if(cancelled)return;
        const modId = launch.module.id;
        const latest = props.repo.getSavedAdventureProject(modId);
        const launchToken = props.repo.getAdventureLaunchToken(modId);
        if (!latest || !launchToken||!latest.installed||JSON.stringify(latest)!==JSON.stringify(launch.module)) {
          throw new Error('The selected adventure game is no longer available.');
        }

        const existingSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'study_adventure',
        });
        if (cancelled) return;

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
          if (cancelled) return;
        }

        const currentSummary = await props.repo.readGameSaveSummary({
          moduleId: modId,
          integrationType: 'study_adventure',
        });
        if (cancelled) return;

        const eligibility = adventureGameLaunchEligibility(
          latest,
          currentSummary,
          props.repo.listAssetBearingModuleIds()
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
        if (cancelled || !host.current) return;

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
        const bundles = latest.is_compiled_app
          ? undefined
          : await prepareLocalEngineSource(source);
        if (cancelled || !host.current) return;

        if (props.repo.getAdventureLaunchToken(modId) !== launchToken) {
          throw new Error('The adventure game changed while preparing. Return to Library and relaunch.');
        }

        const pendingReceipts = props.repo.listPendingActivityReceipts(modId);
        const savePort = props.repo.createScopedGameSavePort(launchToken);

        const mountOptions:AdventureSandboxOptions = {
          source: { ...source, ...bundles },
          launchToken,
          savePort,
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
            if (!cancelled) setActive(true);
          },
          onState: (nextState) => {
            if (!cancelled) setState(nextState);
          },
          onActivityRequest: (req) => {
            if (!cancelled) {
              setActivityTopic(req.topicLabel ?? 'Study Encounter');
              setActivityError(null);
            }
          },
          onFinishRequested: () => {
            if (!cancelled) setActivityError(null);
          },
          onCancelRequested: () => {
            if (!cancelled) {
              mounted.current?.cancelActivity();
              setActivityError(null);
              studyButtonRef.current?.focus();
            }
          },
          onAckReceipt: async (activityId,committedRevision) => Boolean(await props.repo.acknowledgeActivityReceipt(latest.id, activityId,{expectedLaunchToken:launchToken,committedRevision})),
          onSaveResult: (res) => {
            if (cancelled) return;
            if (!res.ok) {
              setHostNotice(res.error);
            } else {
              setHostNotice(null);
            }
          },
          onError: (msg) => {
            if (!cancelled) {
              setActive(false);
              setMountError(msg);
            }
          },
        };
        const {source:preparedSource,...trustedOptions}=mountOptions;
        mounted.current=latest.is_compiled_app?mountImportedAdventureSandbox(host.current,latest.compiled_html!,trustedOptions):mountAdventureSandbox(host.current,{...trustedOptions,source:preparedSource});
      } catch (err) {
        if (!cancelled) {
          setMountError(err instanceof Error ? err.message : 'Unable to start adventure game.');
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      alive.current = false;
      const prior=mounted.current;
      mounted.current = null;
      if(prior)disposing.current=disposing.current.then(()=>prior.dispose()).catch(()=>undefined);
    };
  }, [launch, props.repo, retryCounter]);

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
      const receipt = await callbacks.current.repo.recordAdventureActivityCompletion({
        expectedLaunchToken:launchFence.current,
        activityId: snapshot.activityId,
        moduleId: snapshot.moduleId,
        completionFingerprint: snapshot.completionFingerprint,
        studySetId: snapshot.studySetId,
        startedAt: snapshot.startedAt,
        summary: snapshot.summary,
        attempts: snapshot.attempts,
      });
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

  async function handleSaveAndExit() {
    if (saveAndExitBusy||completionBusy.current) return;
    const sb = mounted.current;
    if (!sb) {
      callbacks.current.onExit();
      return;
    }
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
      await sb.dispose();
      if (alive.current) callbacks.current.onExit();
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
    await mounted.current?.dispose();
    if (alive.current) callbacks.current.onExit();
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
    <section className="mx-auto max-w-6xl px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      {/* Trusted Host Bar */}
      <header className="holo-card rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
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
            onClick={() => setConfirmExitNoSave(true)}
            className={secondary}
          >
            <span className="inline-flex items-center gap-1.5">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Exit</span>
            </span>
          </button>
        </div>
      </header>

      {hostNotice && (
        <div role="status" className="holo-card rounded-xl px-4 py-2.5 text-xs sm:text-sm">
          {hostNotice}
        </div>
      )}

      {!mountError && !active && (
        <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
          Loading persistent adventure world…
        </p>
      )}

      {/* World Viewport — always kept in place across activity overlays and resizes */}
      <div className="relative">
        <div
          ref={host}
          hidden={Boolean(mountError)}
          aria-label="Adventure world stage"
          className="holo-card rounded-2xl overflow-hidden h-[clamp(420px,65dvh,680px)] bg-[#0f172a]"
        />

        {/* Guest Activity Request Confirmation Overlay */}
        {state?.phase === 'activity_requested' && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="adventure-activity-request-title"
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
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
                    studyButtonRef.current?.focus();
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
            aria-modal="true"
            aria-labelledby="adventure-activity-title"
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-5"
          >
            <div className="holo-modal w-full max-w-3xl max-h-[90dvh] rounded-2xl overflow-hidden flex flex-col">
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
                    studyButtonRef.current?.focus();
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

                    <ItemPlayer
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
            aria-modal="true"
            aria-labelledby="adventure-exit-req-title"
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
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
            aria-modal="true"
            aria-labelledby="adventure-reward-title"
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="holo-modal w-full max-w-md rounded-2xl p-5 space-y-4">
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
                    studyButtonRef.current?.focus();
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
        <div className="holo-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-300">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold">Unable to continue adventure</h2>
          </div>
          <p role="alert" className="text-sm">
            {mountError}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primary}
              onClick={() => {
                setMountError(null);
                setRetryCounter((c) => c + 1);
              }}
            >
              Reload Last Saved State
            </button>
            <button type="button" className={secondary} onClick={callbacks.current.onExit}>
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
    </section>
  );
}
