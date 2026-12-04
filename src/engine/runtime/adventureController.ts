import {
  ACTIVE_STUDY_ITEM_TYPES,
  type ActivityCompletionReceipt,
  type AdventureRewardSummary,
  type AnswerCheckMode,
  type EvaluationResult,
  type EvaluatorStrategy,
  type LearnerAnswer,
  type StudyItemType,
  type StudyQueueItem,
} from '../../types/study';
import { evaluateStudyItem } from '../evaluator';
import { normalizeGameAnswer, projectPublicGameItem } from '../localHtmlModuleSdk';
import { evaluateSessionResponses } from '../studySessionHelpers';
import {
  ADVENTURE_PROTOCOL_VERSION,
  validateAdventureGuestMessage,
  type AdventureGuestMessage,
  type AdventurePhase,
  type AdventureSaveStatus,
  type PublicAdventureActivityState,
  type PublicAdventureState,
} from './adventureProtocol';

export const MAX_ADVENTURE_ACTIVITY_ITEMS = 50;

export interface AdventureActivityAttemptSnapshot {
  readonly studySetId?: string;
  readonly studyItemId: string;
  readonly itemType: StudyItemType;
  readonly strategy: EvaluatorStrategy;
  readonly userResponse: unknown;
  readonly isCorrect: boolean;
  readonly isCompletionOnly: boolean;
  readonly score: number;
  readonly promptPreview: string;
  readonly feedback: string;
  readonly correctAnswerDisplay: string;
}

export interface AdventureActivityCompletionSnapshot {
  readonly activityId: string;
  readonly moduleId: string;
  readonly completionFingerprint: string;
  readonly studySetId: string;
  readonly startedAt: string;
  readonly summary: AdventureRewardSummary;
  readonly attempts: AdventureActivityAttemptSnapshot[];
}

export type AdventureMessageDecision =
  | {
      readonly accepted: true;
      readonly kind:
        | 'state'
        | 'checkpoint_requested'
        | 'activity_requested'
        | 'finish_requested'
        | 'cancel_requested'
        | 'ack_receipt'
        | 'exit_requested';
      readonly state: PublicAdventureState;
      readonly checkpointState?: unknown;
      readonly activityRequest?: { readonly preferredTypes?: readonly StudyItemType[]; readonly topicLabel?: string };
      readonly receiptActivityId?: string;
    }
  | {
      readonly accepted: false;
      readonly reason: string;
    };

export interface AdventureControllerOptions {
  readonly moduleId: string;
  readonly moduleName: string;
  readonly token: string;
  readonly checkMode: AnswerCheckMode;
  readonly supportedTypes: readonly StudyItemType[];
  readonly stateVersion: number;
  readonly resumedFromSave: boolean;
  readonly initialSavedState: unknown | null;
  readonly initialSaveRevision: number | null;
  readonly pendingReceipts?: readonly ActivityCompletionReceipt[];
  readonly availableQueue?: readonly StudyQueueItem[];
  readonly maxItemsPerActivity?: number;
  readonly activityIdFactory?: () => string;
  readonly nowIso?: () => string;
}

export interface AdventureController {
  getPhase(): AdventurePhase;
  getPublicState(): PublicAdventureState;
  getPendingActivityRequest(): { readonly preferredTypes?: readonly StudyItemType[]; readonly topicLabel?: string } | null;
  getActiveQueueEntry(): StudyQueueItem | null;
  getActiveActivityEvaluationPreview(): readonly AdventureActivityAttemptSnapshot[] | null;
  getPendingCompletionSnapshot(): AdventureActivityCompletionSnapshot | null;
  markStarted(): boolean;
  setSaveStatus(status: AdventureSaveStatus, options?: { revision?: number | null; savedState?: unknown; error?: string | null }): void;
  requestHostActivity(options?: { preferredTypes?: readonly StudyItemType[]; topicLabel?: string }): 'opened' | 'empty' | 'busy';
  approveActivityRequest(): 'opened' | 'empty' | 'invalid';
  declineActivityRequest(): boolean;
  submitHostAnswer(answer: unknown): { ok: true; state: PublicAdventureState } | { ok: false; error: string };
  navigateActivity(index: number): boolean;
  reopenActivityAnswer(): boolean;
  finishHostActivityToReview(): boolean;
  confirmFinishActivity(): AdventureActivityCompletionSnapshot | null;
  cancelActivity(): boolean;
  applyCompletionCommitted(receipt: ActivityCompletionReceipt): PublicAdventureState;
  abortPendingCompletionToWorld(): boolean;
  markReceiptAcknowledged(activityId: string): boolean;
  requestHostExitConfirm(): boolean;
  cancelExitConfirm(): boolean;
  beginSavingExit(): boolean;
  handleMessage(input: {
    source: unknown;
    expectedSource: unknown;
    origin?: string;
    data: unknown;
  }): AdventureMessageDecision;
  dispose(): void;
}

interface ActiveActivitySession {
  readonly activityId: string;
  readonly queue: StudyQueueItem[];
  readonly startedAt: string;
  currentIndex: number;
  itemRevision: number;
  readonly answers: Record<string, LearnerAnswer>;
  readonly results: Record<string, EvaluationResult>;
  readonly reopened: Set<string>;
}

const activeTypeSet = new Set<StudyItemType>(ACTIVE_STUDY_ITEM_TYPES);

function itemPromptPreview(item: StudyQueueItem): string {
  const d = item.item.data;
  if (d.item_type === 'flashcard') return d.content.front;
  if (d.item_type === 'multiple_choice' || d.item_type === 'multiple_select' || d.item_type === 'short_answer') {
    return d.content.question;
  }
  if (d.item_type === 'fill_blank' || d.item_type === 'ordering') return d.content.prompt;
  return d.content.left.map((l) => l.label).join(', ');
}

function defaultStrategyForType(itemType: StudyItemType): EvaluatorStrategy {
  switch (itemType) {
    case 'flashcard':
      return 'completion';
    case 'multiple_choice':
      return 'single_choice';
    case 'multiple_select':
      return 'multiple_select';
    case 'fill_blank':
    case 'short_answer':
      return 'exact_text';
    case 'matching':
      return 'matching_pairs';
    case 'ordering':
      return 'sequence_order';
  }
}

function stableDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fp1_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}_${input.length}`;
}

export function computeAdventureRewardSummary(
  attempts: readonly {
    isCorrect: boolean;
    isCompletionOnly: boolean;
    score: number;
  }[]
): AdventureRewardSummary {
  const completedCount = attempts.length;
  const graded = attempts.filter((a) => !a.isCompletionOnly);
  const gradedCount = graded.length;
  const correctCount = graded.filter((a) => a.isCorrect && a.score >= 0.999).length;
  const avgAccuracy =
    gradedCount > 0
      ? Math.round((graded.reduce((acc, a) => acc + a.score, 0) / gradedCount) * 100)
      : 100;
  // Bounded local learning units: 1 unit per completed reviewed entry + 1 unit per fully correct graded entry.
  const completionUnits = completedCount;
  const gradedUnits = correctCount;
  return {
    completedCount,
    gradedCount,
    correctCount,
    avgAccuracy,
    completionUnits,
    gradedUnits,
  };
}

export function createAdventureController(options: AdventureControllerOptions): AdventureController {
  if (!options.moduleId.trim() || !options.moduleName.trim() || !options.token) {
    throw new Error('Invalid adventure controller configuration.');
  }
  if (options.checkMode !== 'after_answering' && options.checkMode !== 'review_at_end') {
    throw new Error('Invalid adventure answer check mode.');
  }
  const supported = new Set(options.supportedTypes);
  if (!supported.size || [...supported].some((t) => !activeTypeSet.has(t))) {
    throw new Error('Adventure game must support one or more active study item types.');
  }

  const maxItems = Math.max(
    1,
    Math.min(MAX_ADVENTURE_ACTIVITY_ITEMS, Math.floor(options.maxItemsPerActivity ?? MAX_ADVENTURE_ACTIVITY_ITEMS))
  );
  const eligibleSource = structuredClone(options.availableQueue ?? []).filter(
    (entry) =>
      entry.included &&
      entry.item.item_type === entry.item.data.item_type &&
      supported.has(entry.item.item_type)
  );
  const activityIdFactory =
    options.activityIdFactory ??
    (() =>
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `act_${crypto.randomUUID()}`
        : `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
  const nowIso = options.nowIso ?? (() => new Date().toISOString());

  let phase: AdventurePhase = 'loading';
  let worldRevision = 0;
  let lastRequestId = 0;
  let savedState: unknown | null = options.initialSavedState ? structuredClone(options.initialSavedState) : null;
  let saveRevision: number | null = options.initialSaveRevision;
  let saveStatus: AdventureSaveStatus =
    options.initialSaveRevision !== null ? 'saved' : 'new';
  let saveError: string | null = null;
  let pendingReceipts: ActivityCompletionReceipt[] = structuredClone([...(options.pendingReceipts ?? [])]);
  let pendingRequest: { readonly preferredTypes?: readonly StudyItemType[]; readonly topicLabel?: string } | null =
    null;
  let activeActivity: ActiveActivitySession | null = null;
  let pendingCompletion: AdventureActivityCompletionSnapshot | null = null;
  let queueCursor = 0;

  function buildActivitySlice(preferredTypes?: readonly StudyItemType[]): StudyQueueItem[] {
    let candidates = eligibleSource;
    if (preferredTypes?.length) {
      const prefSet = new Set(preferredTypes);
      const filtered = eligibleSource.filter((e) => prefSet.has(e.item.item_type));
      if (filtered.length > 0) candidates = filtered;
    }
    if (!candidates.length) return [];
    const count = Math.min(maxItems, candidates.length);
    const slice: StudyQueueItem[] = [];
    for (let i = 0; i < count; i += 1) {
      const item = candidates[(queueCursor + i) % candidates.length];
      slice.push({
        ...structuredClone(item),
        moduleId: options.moduleId,
        queueKey: `${item.queueKey}__act_${queueCursor}_${i}`,
      });
    }
    queueCursor = (queueCursor + count) % candidates.length;
    return slice;
  }

  function buildPublicActivityState(): PublicAdventureActivityState | null {
    if (!activeActivity) return null;
    if (
      phase !== 'activity_active' &&
      phase !== 'review_pending' &&
      phase !== 'completion_saving'
    ) {
      return null;
    }
    const entry = activeActivity.queue[activeActivity.currentIndex];
    const key = entry.queueKey;
    const result =
      options.checkMode === 'after_answering' && !activeActivity.reopened.has(key)
        ? activeActivity.results[key]
        : undefined;
    return {
      activityId: activeActivity.activityId,
      phase,
      checkMode: options.checkMode,
      total: activeActivity.queue.length,
      answeredCount: Object.keys(activeActivity.answers).length,
      currentIndex: activeActivity.currentIndex,
      itemRevision: activeActivity.itemRevision,
      item: projectPublicGameItem(entry.item.data),
      answer: activeActivity.answers[key] ? structuredClone(activeActivity.answers[key]) : null,
      editing: activeActivity.reopened.has(key),
      feedback: result
        ? {
            isCorrect: result.isCorrect,
            isCompletionOnly: result.isCompletionOnly,
            score: result.score,
            feedback: result.feedback,
            correctAnswerDisplay: result.correctAnswerDisplay,
            explanation: result.explanation,
          }
        : null,
    };
  }

  function getPublicState(): PublicAdventureState {
    return structuredClone({
      version: ADVENTURE_PROTOCOL_VERSION,
      worldRevision,
      phase,
      resumedFromSave: options.resumedFromSave,
      stateVersion: options.stateVersion,
      savedState,
      saveRevision,
      saveStatus,
      saveError,
      activity: buildPublicActivityState(),
      pendingReceipts,
    });
  }

  function evaluateActiveAttempt(answer: unknown): { ok: true; state: PublicAdventureState } | { ok: false; error: string } {
    if (!activeActivity || phase !== 'activity_active') {
      return { ok: false, error: 'No active study activity.' };
    }
    const entry = activeActivity.queue[activeActivity.currentIndex];
    const key = entry.queueKey;
    if (Object.hasOwn(activeActivity.answers, key) && !activeActivity.reopened.has(key)) {
      return { ok: false, error: 'Current item is already answered. Choose Edit Answer to replace it.' };
    }
    let normalized: LearnerAnswer;
    try {
      normalized = normalizeGameAnswer(projectPublicGameItem(entry.item.data), answer);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Provide a complete answer before submitting.',
      };
    }

    // Validate completeness with evaluator when immediate mode is active;
    // preserve deferred evaluation in review_at_end until explicit finish.
    if (options.checkMode === 'after_answering') {
      const result = evaluateStudyItem(entry.item.data, normalized);
      if (!result.valid) {
        return { ok: false, error: result.feedback || 'Invalid answer.' };
      }
      activeActivity.results[key] = result;
    } else {
      // Ensure non-empty valid structure for matching/fill_blank/ordering without revealing correctness
      const probe = evaluateStudyItem(entry.item.data, normalized);
      if (!probe.valid) {
        return { ok: false, error: probe.feedback || 'Please complete your response.' };
      }
    }

    activeActivity.answers[key] = normalized;
    activeActivity.reopened.delete(key);
    activeActivity.itemRevision += 1;
    worldRevision += 1;
    return { ok: true, state: getPublicState() };
  }

  function openActivityWithSlice(slice: StudyQueueItem[]): boolean {
    if (!slice.length) return false;
    activeActivity = {
      activityId: activityIdFactory(),
      queue: slice,
      startedAt: nowIso(),
      currentIndex: 0,
      itemRevision: 0,
      answers: Object.create(null),
      results: Object.create(null),
      reopened: new Set<string>(),
    };
    pendingRequest = null;
    phase = 'activity_active';
    worldRevision += 1;
    return true;
  }

  function buildEvaluatedAttempts(): AdventureActivityAttemptSnapshot[] {
    if (!activeActivity) return [];
    const evaluated = evaluateSessionResponses(
      activeActivity.queue,
      activeActivity.answers,
      new Map([[options.moduleId, options.moduleName]]),
      false,
      options.checkMode === 'after_answering' ? activeActivity.results : undefined
    );
    return evaluated
      .filter((a) => a.answer !== null)
      .map((a) => ({
        studySetId: a.entry.studySetId,
        studyItemId: a.entry.item.id,
        itemType: a.entry.item.item_type,
        strategy: defaultStrategyForType(a.entry.item.item_type),
        userResponse: structuredClone(a.answer),
        isCorrect: a.result.isCorrect,
        isCompletionOnly: a.result.isCompletionOnly,
        score: a.result.score,
        promptPreview: itemPromptPreview(a.entry),
        feedback: a.result.feedback,
        correctAnswerDisplay: a.result.correctAnswerDisplay,
      }));
  }

  function buildCompletionSnapshot(): AdventureActivityCompletionSnapshot | null {
    if (!activeActivity) return null;
    if (pendingCompletion && pendingCompletion.activityId === activeActivity.activityId) {
      return structuredClone(pendingCompletion);
    }
    const attempts = buildEvaluatedAttempts();
    if (!attempts.length) return null;
    const summary = computeAdventureRewardSummary(attempts);
    const studySetId =
      attempts.every((a) => a.studySetId === attempts[0].studySetId) && attempts[0].studySetId
        ? attempts[0].studySetId
        : 'multi_set_session';
    const canonicalPayload = JSON.stringify({
      moduleId: options.moduleId,
      activityId: activeActivity.activityId,
      attempts: attempts.map((a) => ({
        itemId: a.studyItemId,
        type: a.itemType,
        score: a.score,
        isCorrect: a.isCorrect,
        response: a.userResponse,
      })),
    });
    const snapshot: AdventureActivityCompletionSnapshot = {
      activityId: activeActivity.activityId,
      moduleId: options.moduleId,
      completionFingerprint: stableDigest(canonicalPayload),
      studySetId,
      startedAt: activeActivity.startedAt,
      summary,
      attempts,
    };
    pendingCompletion = snapshot;
    phase = 'completion_saving';
    worldRevision += 1;
    return structuredClone(snapshot);
  }

  return {
    getPhase: () => phase,
    getPublicState,
    getPendingActivityRequest: () => (pendingRequest ? structuredClone(pendingRequest) : null),
    getActiveQueueEntry() {
      if (
        !activeActivity ||
        (phase !== 'activity_active' && phase !== 'review_pending' && phase !== 'completion_saving')
      ) {
        return null;
      }
      const entry = activeActivity.queue[activeActivity.currentIndex];
      return entry ? structuredClone(entry) : null;
    },
    getActiveActivityEvaluationPreview() {
      if (!activeActivity || (phase !== 'review_pending' && phase !== 'completion_saving')) return null;
      return structuredClone(buildEvaluatedAttempts());
    },
    getPendingCompletionSnapshot: () => (pendingCompletion ? structuredClone(pendingCompletion) : null),

    markStarted() {
      if (phase !== 'loading') return false;
      phase = 'world';
      worldRevision += 1;
      return true;
    },

    setSaveStatus(status, opts) {
      saveStatus = status;
      if (opts && Object.hasOwn(opts, 'revision')) {
        saveRevision = opts.revision ?? null;
      }
      if (opts && Object.hasOwn(opts, 'savedState')) {
        savedState = opts.savedState !== undefined ? structuredClone(opts.savedState) : null;
      }
      if (opts && Object.hasOwn(opts, 'error')) {
        saveError = opts.error ?? null;
      } else if (status !== 'error') {
        saveError = null;
      }
      worldRevision += 1;
    },

    requestHostActivity(reqOpts) {
      if (phase !== 'world') return 'busy';
      const slice = buildActivitySlice(reqOpts?.preferredTypes);
      if (!slice.length) return 'empty';
      openActivityWithSlice(slice);
      return 'opened';
    },

    approveActivityRequest() {
      if (phase !== 'activity_requested') return 'invalid';
      const slice = buildActivitySlice(pendingRequest?.preferredTypes);
      if (!slice.length) {
        pendingRequest = null;
        phase = 'world';
        worldRevision += 1;
        return 'empty';
      }
      openActivityWithSlice(slice);
      return 'opened';
    },

    declineActivityRequest() {
      if (phase !== 'activity_requested') return false;
      pendingRequest = null;
      phase = 'world';
      worldRevision += 1;
      return true;
    },

    submitHostAnswer: evaluateActiveAttempt,

    navigateActivity(index) {
      if (!activeActivity || phase !== 'activity_active') return false;
      if (!Number.isSafeInteger(index) || index < 0 || index >= activeActivity.queue.length) return false;
      if (index !== activeActivity.currentIndex) {
        activeActivity.currentIndex = index;
        activeActivity.itemRevision += 1;
        worldRevision += 1;
      }
      return true;
    },

    reopenActivityAnswer() {
      if (!activeActivity || phase !== 'activity_active') return false;
      const key = activeActivity.queue[activeActivity.currentIndex].queueKey;
      if (!Object.hasOwn(activeActivity.answers, key) || activeActivity.reopened.has(key)) return false;
      activeActivity.reopened.add(key);
      activeActivity.itemRevision += 1;
      worldRevision += 1;
      return true;
    },

    finishHostActivityToReview() {
      if (!activeActivity || phase !== 'activity_active') return false;
      if (Object.keys(activeActivity.answers).length === 0) return false;
      phase = 'review_pending';
      worldRevision += 1;
      return true;
    },

    confirmFinishActivity() {
      if (!activeActivity || (phase !== 'activity_active' && phase !== 'review_pending' && phase !== 'completion_saving')) {
        return null;
      }
      return buildCompletionSnapshot();
    },

    cancelActivity() {
      if (
        phase !== 'activity_requested' &&
        phase !== 'activity_active' &&
        phase !== 'review_pending' &&
        phase !== 'completion_saving'
      ) {
        return false;
      }
      pendingRequest = null;
      activeActivity = null;
      pendingCompletion = null;
      phase = 'world';
      worldRevision += 1;
      return true;
    },

    applyCompletionCommitted(receipt) {
      activeActivity = null;
      pendingCompletion = null;
      if (!pendingReceipts.some((r) => r.activityId === receipt.activityId)) {
        pendingReceipts = [...pendingReceipts, structuredClone(receipt)];
      }
      phase = 'world';
      worldRevision += 1;
      return getPublicState();
    },

    abortPendingCompletionToWorld() {
      if (phase !== 'completion_saving') return false;
      activeActivity = null;
      pendingCompletion = null;
      phase = 'world';
      worldRevision += 1;
      return true;
    },

    markReceiptAcknowledged(activityId) {
      const idx = pendingReceipts.findIndex((r) => r.activityId === activityId);
      if (idx === -1) return false;
      pendingReceipts = pendingReceipts.filter((r) => r.activityId !== activityId);
      worldRevision += 1;
      return true;
    },

    requestHostExitConfirm() {
      if (phase !== 'world') return false;
      phase = 'exit_confirm';
      worldRevision += 1;
      return true;
    },

    cancelExitConfirm() {
      if (phase !== 'exit_confirm') return false;
      phase = 'world';
      worldRevision += 1;
      return true;
    },

    beginSavingExit() {
      if (phase !== 'world' && phase !== 'exit_confirm') return false;
      phase = 'saving';
      worldRevision += 1;
      return true;
    },

    handleMessage({ source, expectedSource, origin, data }): AdventureMessageDecision {
      const checked = validateAdventureGuestMessage({
        source,
        expectedSource,
        origin,
        expectedToken: options.token,
        data,
        lastRequestId,
      });
      if (!checked.ok) {
        return { accepted: false, reason: checked.reason };
      }

      const msg: AdventureGuestMessage = checked.message;
      if ('requestId' in msg) {
        if (phase === 'loading' || phase === 'saving' || phase === 'disposed') {
          return { accepted: false, reason: 'inactive_phase' };
        }
        lastRequestId = msg.requestId;
      }

      switch (msg.type) {
        case 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT': {
          if (phase !== 'world') {
            return { accepted: false, reason: 'checkpoint_blocked_during_activity' };
          }
          return {
            accepted: true,
            kind: 'checkpoint_requested',
            state: getPublicState(),
            checkpointState: msg.state,
          };
        }

        case 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY': {
          if (phase !== 'world') {
            return { accepted: false, reason: 'activity_already_pending' };
          }
          pendingRequest = {
            preferredTypes: msg.preferredTypes,
            topicLabel: msg.topicLabel,
          };
          phase = 'activity_requested';
          worldRevision += 1;
          return {
            accepted: true,
            kind: 'activity_requested',
            state: getPublicState(),
            activityRequest: structuredClone(pendingRequest),
          };
        }

        case 'STUDYVERSE_ADVENTURE_SUBMIT_ANSWER': {
          if (!activeActivity || phase !== 'activity_active') {
            return { accepted: false, reason: 'no_active_activity' };
          }
          if (msg.activityId !== activeActivity.activityId) {
            return { accepted: false, reason: 'wrong_activity_id' };
          }
          if (msg.itemRevision !== activeActivity.itemRevision) {
            return { accepted: false, reason: 'stale_item_revision' };
          }
          const evalRes = evaluateActiveAttempt(msg.answer);
          if (!evalRes.ok) {
            return { accepted: false, reason: 'invalid_answer' };
          }
          return { accepted: true, kind: 'state', state: evalRes.state };
        }

        case 'STUDYVERSE_ADVENTURE_NEXT_ITEM':
        case 'STUDYVERSE_ADVENTURE_PREVIOUS_ITEM':
        case 'STUDYVERSE_ADVENTURE_REOPEN_ANSWER': {
          if (!activeActivity || phase !== 'activity_active') {
            return { accepted: false, reason: 'no_active_activity' };
          }
          if (msg.activityId !== activeActivity.activityId) {
            return { accepted: false, reason: 'wrong_activity_id' };
          }
          if (msg.itemRevision !== activeActivity.itemRevision) {
            return { accepted: false, reason: 'stale_item_revision' };
          }
          const ok =
            msg.type === 'STUDYVERSE_ADVENTURE_REOPEN_ANSWER'
              ? (() => {
                  const key = activeActivity!.queue[activeActivity!.currentIndex].queueKey;
                  if (!Object.hasOwn(activeActivity!.answers, key) || activeActivity!.reopened.has(key)) {
                    return false;
                  }
                  activeActivity!.reopened.add(key);
                  activeActivity!.itemRevision += 1;
                  worldRevision += 1;
                  return true;
                })()
              : (() => {
                  const target =
                    activeActivity!.currentIndex +
                    (msg.type === 'STUDYVERSE_ADVENTURE_NEXT_ITEM' ? 1 : -1);
                  if (target < 0 || target >= activeActivity!.queue.length) return false;
                  activeActivity!.currentIndex = target;
                  activeActivity!.itemRevision += 1;
                  worldRevision += 1;
                  return true;
                })();
          return ok
            ? { accepted: true, kind: 'state', state: getPublicState() }
            : { accepted: false, reason: 'out_of_bounds' };
        }

        case 'STUDYVERSE_ADVENTURE_FINISH_ACTIVITY': {
          if (!activeActivity || phase !== 'activity_active') {
            return { accepted: false, reason: 'no_active_activity' };
          }
          if (msg.activityId !== activeActivity.activityId) {
            return { accepted: false, reason: 'wrong_activity_id' };
          }
          if (msg.itemRevision !== activeActivity.itemRevision) {
            return { accepted: false, reason: 'stale_item_revision' };
          }
          if (Object.keys(activeActivity.answers).length === 0) {
            return { accepted: false, reason: 'no_answers_submitted' };
          }
          phase = 'review_pending';
          worldRevision += 1;
          return { accepted: true, kind: 'finish_requested', state: getPublicState() };
        }

        case 'STUDYVERSE_ADVENTURE_CANCEL_ACTIVITY': {
          if (
            !activeActivity ||
            (phase !== 'activity_active' && phase !== 'review_pending')
          ) {
            return { accepted: false, reason: 'no_active_activity' };
          }
          if (msg.activityId !== activeActivity.activityId) {
            return { accepted: false, reason: 'wrong_activity_id' };
          }
          if (msg.itemRevision !== activeActivity.itemRevision) {
            return { accepted: false, reason: 'stale_item_revision' };
          }
          return {
            accepted: true,
            kind: 'cancel_requested',
            state: getPublicState(),
          };
        }

        case 'STUDYVERSE_ADVENTURE_ACK_RECEIPT': {
          const exists = pendingReceipts.some((r) => r.activityId === msg.activityId);
          if (!exists) {
            return { accepted: false, reason: 'unknown_receipt' };
          }
          return {
            accepted: true,
            kind: 'ack_receipt',
            state: getPublicState(),
            receiptActivityId: msg.activityId,
          };
        }

        case 'STUDYVERSE_ADVENTURE_REQUEST_EXIT': {
          if (phase !== 'world') {
            return { accepted: false, reason: 'exit_requires_world_phase' };
          }
          phase = 'exit_confirm';
          worldRevision += 1;
          return {
            accepted: true,
            kind: 'exit_requested',
            state: getPublicState(),
          };
        }

        default:
          return { accepted: false, reason: 'unsupported_message' };
      }
    },

    dispose() {
      phase = 'disposed';
      activeActivity = null;
      pendingRequest = null;
      pendingCompletion = null;
      worldRevision += 1;
    },
  };
}
