import React from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import type {
  ReviewStatusTone,
  SessionReviewPresentation,
} from '../../engine/sessionReviewModel';

interface SessionResultsViewProps {
  model: SessionReviewPresentation;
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
  const containerClass = compact
    ? 'holo-card rounded-2xl p-4 space-y-4 min-w-0'
    : 'mx-auto max-w-3xl px-4 py-8 space-y-6';
  const cardClass = compact ? 'space-y-4' : 'holo-hero rounded-2xl p-6 sm:p-8 space-y-6';

  return (
    <div className={containerClass}>
      <div className={cardClass}>
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
              {model.kicker}
            </span>
            <h2
              className={`mt-1 font-bold text-slate-900 dark:text-slate-100 break-words ${
                compact ? 'text-lg' : 'text-2xl'
              }`}
            >
              {model.title}
            </h2>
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
        <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-3 border-y border-slate-200/70 dark:border-slate-700/50 py-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Items Completed</div>
            <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {model.summary.completedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Graded Accuracy</div>
            <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {model.accuracyDisplay}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Needs Review</div>
            <div className="mt-1 break-words text-xl sm:text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {model.summary.missedCount}
            </div>
          </div>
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

        {/* Item Breakdown */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Item Breakdown
          </h3>
          {model.rows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No items recorded in this session.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-700/50 rounded-xl border border-slate-200/70 dark:border-slate-700/50 overflow-hidden">
              {model.rows.map((row) => (
                <div
                  key={row.key}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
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
      </div>
    </div>
  );
}
