import type { StudyRepository } from '../../persistence/repository';
import type { EvaluatedSessionAttempt } from '../../engine/studySessionHelpers';
import { PictureReview } from './LocalStudyImage';
import React from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import type {
  ReviewStatusTone,
  SessionReviewPresentation,
} from '../../engine/sessionReviewModel';

interface SessionResultsViewProps {
  model: SessionReviewPresentation;
  media?: { repo: StudyRepository; attempts: readonly EvaluatedSessionAttempt[] };
  compact?: boolean;
  retryCount?: number;
  retryLabel?: string;
  retryDisabled?: boolean;
  onRetryMissed?: () => void;
  practiceAgainLabel?: string;
  practiceAgainDisabled?: boolean;
  onPracticeAgain?: () => void;
  onRetrySave?: () => void;
  exitLabel?: string;
  exitDisabled?: boolean;
  onExit?: () => void;
}

function getToneClassName(tone: ReviewStatusTone): string {
  switch (tone) {
    case 'success':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'warning':
      return 'text-amber-600 dark:text-amber-400';
    case 'danger':
      return 'text-rose-600 dark:text-rose-400';
    case 'info':
      return 'text-indigo-600 dark:text-sky-400';
    case 'neutral':
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function SessionResultsView({
  model,
  media,
  compact = false,
  retryCount = 0,
  retryLabel,
  retryDisabled = false,
  onRetryMissed,
  practiceAgainLabel = 'Practice Again',
  practiceAgainDisabled = false,
  onPracticeAgain,
  onRetrySave,
  exitLabel = 'Back to Library',
  exitDisabled = false,
  onExit,
}: SessionResultsViewProps) {
  const [reviewOnly, setReviewOnly] = React.useState(false);
  function reviewImages(index: number) {
    const item = media?.attempts[index - 1]?.entry.item;
    if (!media || !item) return null;
    return <PictureReview repo={media.repo} setId={item.study_set_id} item={item.data}
      showAnswer={model.showCorrectAnswer} />;
  }
  const filtered = reviewOnly && model.summary.missedCount > 0;
  const rows = filtered ? model.rows.filter(row => row.needsReview) : model.rows;
  const Heading = compact ? 'h2' : 'h1';
  const containerClass = compact
    ? 'holo-card rounded-2xl p-4 space-y-4 min-w-0'
    : 'mx-auto max-w-3xl px-4 py-8 space-y-6';
  const cardClass = compact ? 'space-y-4' : 'journey-intro holo-hero rounded-3xl p-4 sm:p-8 space-y-6';

  return (
    <div className={containerClass}>
      <div className={cardClass}>
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
              {model.kicker}
            </span>
            <Heading
              className={`mt-1 font-bold text-slate-900 dark:text-slate-100 break-words ${
                compact ? 'text-lg' : 'text-2xl sm:text-3xl'
              }`}
            >
              {model.title}
            </Heading>
            {model.subtitle && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {model.subtitle}
              </p>
            )}
          </div>
          <CheckCircle2
            className={`${compact ? 'h-6 w-6' : 'h-8 w-8'} text-emerald-500 shrink-0`}
            aria-hidden="true"
          />
        </div>

        {/* Summary Metrics */}
        <div className="grid gap-2 min-[400px]:grid-cols-3">
          {[
            { label: 'Items completed', value: model.summary.completedCount, color: 'text-indigo-700 dark:text-sky-300' },
            { label: 'Graded accuracy', value: model.accuracyDisplay, color: 'text-emerald-700 dark:text-emerald-300' },
            { label: 'Needs review', value: model.summary.missedCount, color: 'text-amber-800 dark:text-amber-300' },
          ].map(({ label, value, color }) => (
            <div key={label} className="holo-card-subtle flex items-center justify-between gap-2 rounded-xl p-3 min-[400px]:block">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</div>
              <div className={'font-display text-xl font-bold tabular-nums sm:text-2xl ' + color}>{value}</div>
            </div>
          ))}
        </div>

        {/* Session Game Encounter Summary */}
        {model.encounter && (
          <div
            role="status"
            className="rounded-xl border border-slate-200/70 dark:border-slate-700/50 px-4 py-3 text-xs sm:text-sm space-y-1 text-slate-700 dark:text-slate-200"
          >
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {model.encounter.headline}
            </p>
            <p className="text-slate-600 dark:text-slate-300 tabular-nums">
              {model.encounter.detail}
            </p>
          </div>
        )}

        {/* Save / Sample Status */}
        {model.saveStatus === 'saving' && (
          <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
            {model.saveStatusMessage}
          </p>
        )}
        {model.saveStatus === 'saved' && model.saveStatusMessage && (
          <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
            {model.saveStatusMessage}
          </p>
        )}
        {model.saveStatus === 'disabled' && model.saveStatusMessage && (
          <p role="status" className="text-xs text-slate-600 dark:text-slate-300">
            {model.saveStatusMessage}
          </p>
        )}
        {model.saveStatus === 'error' && (
          <div role="alert" className="text-sm space-y-2 text-rose-700 dark:text-rose-300">
            <p>{model.saveStatusMessage}</p>
            {onRetrySave && (
              <button
                type="button"
                className="holo-btn-primary min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold"
                onClick={onRetrySave}
              >
                Retry Saving Results
              </button>
            )}
          </div>
        )}

        {/* Repeat Incorrect Notice */}
        {model.repeatNotice && (
          <p role="status" className="text-sm text-slate-700 dark:text-slate-200">
            {model.repeatNotice}
          </p>
        )}

        {/* Review Actions */}
        {(onRetryMissed || onPracticeAgain || onExit) && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {onRetryMissed && retryCount > 0 && (
              <button
                type="button"
                disabled={retryDisabled}
                onClick={onRetryMissed}
                className="holo-btn-primary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{retryLabel ?? `Continue Review (${retryCount})`}</span>
              </button>
            )}
            {onPracticeAgain && (
              <button
                type="button"
                disabled={practiceAgainDisabled}
                onClick={onPracticeAgain}
                className="holo-btn-secondary min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                {practiceAgainLabel}
              </button>
            )}
            {onExit && (
              <button
                type="button"
                disabled={exitDisabled}
                onClick={onExit}
                className="holo-btn-secondary min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                {exitLabel}
              </button>
            )}
          </div>
        )}

        {/* Item Breakdown */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Item breakdown ({rows.length})</h3>
            {model.summary.missedCount > 0 && <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input className="size-4 accent-indigo-600" type="checkbox" checked={filtered}
                onChange={event => setReviewOnly(event.currentTarget.checked)} />
              Needs review only
            </label>}
          </div>
          {model.rows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No items recorded in this session.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-700/50 rounded-xl border border-slate-200/70 dark:border-slate-700/50 overflow-hidden">
              {rows.map((row) => (
                <div
                  key={row.key}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                    <div className="font-medium text-slate-900 dark:text-slate-100 break-words">
                      {row.index}. {row.itemSummary}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {row.itemTypeLabel} · {row.sourceLabel} · {row.studySetTitle}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {row.feedback}
                      {row.expectedAnswer ? ` · Expected: ${row.expectedAnswer}` : ''}
                    </div>
                    {reviewImages(row.index)}
                    {row.explanation && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        Explanation: {row.explanation}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${getToneClassName(
                      row.statusTone
                    )}`}
                  >
                    {row.statusLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
