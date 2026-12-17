import {
  projectAnswerFeedback,
  summarizeSessionAttempts,
  type EvaluatedSessionAttempt,
} from './studySessionHelpers';
import { getItemSummaryText, getItemTypeLabel } from './studyItemLabels';
import type { SessionCompletion, SessionFinishReason } from './runtime/sessionController';

export type ReviewSaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'disabled';

export type ReviewStatusTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface SessionReviewRow {
  readonly key: string;
  readonly index: number;
  readonly itemSummary: string;
  readonly itemTypeLabel: string;
  readonly sourceLabel: string;
  readonly studySetTitle: string;
  readonly feedback: string;
  readonly expectedAnswer: string | null;
  readonly explanation: string | null;
  readonly statusLabel: string;
  readonly statusTone: ReviewStatusTone;
  readonly needsReview: boolean;
  readonly isCompletionOnly: boolean;
}

export interface SessionReviewEncounterSummary {
  readonly mode: 'completion' | 'mastery';
  readonly eligible: boolean;
  readonly perfect: boolean;
  readonly pass: number;
  readonly attemptCount: number;
  readonly headline: string;
  readonly detail: string;
}

export interface SessionReviewPresentation {
  readonly title: string;
  readonly kicker: string;
  readonly subtitle: string | null;
  readonly reason: SessionFinishReason;
  readonly isSample: boolean;
  readonly showCorrectAnswer: boolean;
  readonly gameName: string | null;
  readonly summary: {
    readonly completedCount: number;
    readonly gradedCount: number;
    readonly avgAccuracy: number;
    readonly missedCount: number;
  };
  readonly accuracyDisplay: string;
  readonly encounter: SessionReviewEncounterSummary | null;
  readonly rows: SessionReviewRow[];
  readonly saveStatus: ReviewSaveStatus;
  readonly saveError: string;
  readonly saveStatusMessage: string | null;
  readonly repeatNotice: string | null;
}

export interface BuildSessionReviewInput {
  title: string;
  kicker?: string;
  subtitle?: string | null;
  reason: SessionFinishReason;
  attempts: EvaluatedSessionAttempt[];
  recordableCount?: number;
  showCorrectAnswer?: boolean;
  gameName?: string | null;
  encounter?: SessionCompletion['encounter'];
  isSample?: boolean;
  saveStatus?: ReviewSaveStatus;
  saveError?: string;
  repeatIncorrect?: boolean;
  round?: number;
  retryCount?: number;
}

/**
 * Pure host-only projection over trusted session attempts.
 * Reuses summarizeSessionAttempts and projectAnswerFeedback without recalculating grades.
 */
export function buildSessionReviewPresentation(
  input: BuildSessionReviewInput
): SessionReviewPresentation {
  const showCorrectAnswer = input.showCorrectAnswer !== false;
  const isSample = Boolean(input.isSample);
  const summary = summarizeSessionAttempts(input.attempts);
  const roundSuffix =
    input.repeatIncorrect && !input.encounter && (input.round ?? 1) >= 1
      ? ` · Round ${input.round ?? 1}`
      : '';
  const defaultKicker =
    (input.reason === 'timeout'
      ? isSample
        ? 'Time Expired · Sample Complete'
        : 'Time Expired · Session Complete'
      : input.reason === 'defeat'
      ? isSample ? 'Hero Defeated · Sample Review' : 'Hero Defeated · Session Review'
      : isSample
      ? 'Sample Session Complete'
      : 'Session Complete') + roundSuffix;

  const encounter: SessionReviewEncounterSummary | null = input.encounter
    ? {
        mode: input.encounter.mode,
        eligible: input.encounter.eligible,
        perfect: input.encounter.perfect,
        pass: input.encounter.pass,
        attemptCount: input.encounter.attemptCount,
        headline: input.reason === 'defeat'
          ? (input.encounter.eligible ? 'Study requirement satisfied; game ended in defeat.' : 'Hero defeated before the study victory requirement was satisfied.')
          : input.encounter.eligible
          ? 'Study victory requirement satisfied.'
          : 'Session ended before the study victory requirement was satisfied.',
        detail: [
          input.encounter.perfect ? 'Perfect first pass.' : null,
          `${input.encounter.attemptCount} accepted response${
            input.encounter.attemptCount === 1 ? '' : 's'
          } across ${input.encounter.pass} pass${input.encounter.pass === 1 ? '' : 'es'}.`,
          !isSample ? 'Latest accepted result per item saved.' : null,
        ]
          .filter(Boolean)
          .join(' '),
      }
    : null;

  const rows: SessionReviewRow[] = input.attempts.map((a, idx) => {
    const projected = projectAnswerFeedback(a.result, showCorrectAnswer);
    const tone: ReviewStatusTone = projected.isCompletionOnly
      ? projected.isCorrect
        ? 'info'
        : 'neutral'
      : projected.isCorrect
      ? 'success'
      : projected.score > 0
      ? 'warning'
      : 'danger';

    const statusLabel = projected.isCompletionOnly
      ? projected.isCorrect
        ? 'Reviewed'
        : 'Skipped'
      : `${Math.round(projected.score * 100)}%`;

    return {
      key: `${a.entry.queueKey}_${idx}`,
      index: idx + 1,
      itemSummary: getItemSummaryText(a.entry.item.data),
      itemTypeLabel: getItemTypeLabel(a.entry.item.item_type),
      sourceLabel: input.gameName || a.usedModuleName || 'Study Standard',
      studySetTitle: a.entry.studySetTitle,
      feedback: projected.feedback,
      expectedAnswer:
        showCorrectAnswer && !projected.isCompletionOnly && projected.correctAnswerDisplay
          ? projected.correctAnswerDisplay
          : null,
      explanation:
        showCorrectAnswer && projected.explanation ? projected.explanation : null,
      statusLabel,
      statusTone: tone,
      needsReview: !a.result.isCompletionOnly && a.result.score < 1,
      isCompletionOnly: projected.isCompletionOnly,
    };
  });

  const saveStatus: ReviewSaveStatus = isSample
    ? 'disabled'
    : input.saveStatus ?? 'idle';

  let saveStatusMessage: string | null = null;
  if (isSample) {
    saveStatusMessage = 'Sample preview only. No study records saved.';
  } else if (saveStatus === 'saving') {
    saveStatusMessage = 'Saving study results…';
  } else if (saveStatus === 'saved') {
    saveStatusMessage =
      (input.recordableCount ?? input.attempts.length) > 0
        ? 'Study results saved.'
        : 'No submitted responses to record.';
  } else if (saveStatus === 'error') {
    saveStatusMessage = input.saveError || 'Unable to save study results.';
  }

  let repeatNotice: string | null = null;
  if (!isSample && input.repeatIncorrect && !input.encounter) {
    const retryCount = input.retryCount ?? summary.missedCount;
    repeatNotice = retryCount
      ? `${retryCount} incorrect or partially correct submitted item(s) queued for the next review round.`
      : summary.missedCount
      ? 'No submitted incorrect answers to repeat. Skipped or incomplete items remain in the results.'
      : 'No incorrect answers remain.';
  }

  return {
    title: input.title,
    kicker: input.kicker ?? defaultKicker,
    subtitle:
      input.subtitle ??
      (isSample ? 'Disposable sample session · No study history saved.' : null),
    reason: input.reason,
    isSample,
    showCorrectAnswer,
    gameName: input.gameName ?? null,
    summary,
    accuracyDisplay: summary.gradedCount > 0 ? `${summary.avgAccuracy}%` : 'Reviewed',
    encounter,
    rows,
    saveStatus,
    saveError: input.saveError ?? '',
    saveStatusMessage,
    repeatNotice,
  };
}
