import React, { useMemo } from 'react';
import { AlertTriangle, CheckSquare, Filter, Shuffle, Square } from 'lucide-react';
import type {
  GameModuleRecord,
  StudyItemType,
  StudyModeType,
  StudyQueueItem,
  StudySetWithItems,
} from '../../../types/study';
import { getItemTypeLabel } from '../../ui/ItemTypeIcon';
import type { PracticeExperienceKind } from '../../../engine/practiceSetupPolicy';

export const STUDY_MODES: ReadonlyArray<{ id: StudyModeType; label: string }> = [
  { id: 'standard_practice', label: 'Standard Practice' },
  { id: 'mixed_practice', label: 'Mixed Practice (Shuffled)' },
  { id: 'flashcard_review', label: 'Flashcard Review' },
  { id: 'review_incorrect', label: 'Review Incorrect' },
  { id: 'by_item_type', label: 'By Item Type' },
  { id: 'custom', label: 'Custom Modular Session' },
];

interface ContentStepProps {
  experience: PracticeExperienceKind;
  selectedSessionModule: GameModuleRecord | null;
  sets: readonly StudySetWithItems[];
  selectedSetIds: readonly string[];
  mode: StudyModeType;
  shuffle: boolean;
  effectiveShuffle: boolean;
  queue: readonly StudyQueueItem[];
  includedEntries: readonly StudyQueueItem[];
  incompatibleIncludedEntries: readonly StudyQueueItem[];
  incompatibleTypes: readonly StudyItemType[];
  supportedSessionTypes: readonly StudyItemType[];
  stepError: string | null;
  onToggleSetSelected: (setId: string) => void;
  onChangeMode: (mode: StudyModeType) => void;
  onChangeShuffle: (shuffle: boolean) => void;
  onExcludeIncompatible: () => void;
  onIncludeByFilter: (typeFilter: StudyItemType | 'all', include: boolean) => void;
  onSwitchExperience: () => void;
}

export function ContentStep({
  experience,
  selectedSessionModule,
  sets,
  selectedSetIds,
  mode,
  effectiveShuffle,
  queue,
  includedEntries,
  incompatibleIncludedEntries,
  incompatibleTypes,
  supportedSessionTypes,
  stepError,
  onToggleSetSelected,
  onChangeMode,
  onChangeShuffle,
  onExcludeIncompatible,
  onIncludeByFilter,
  onSwitchExperience,
}: ContentStepProps) {
  const typeCounts = useMemo(() => {
    const counts = new Map<StudyItemType, { total: number; included: number }>();
    for (const entry of queue) {
      const curr = counts.get(entry.item.item_type) ?? { total: 0, included: 0 };
      curr.total += 1;
      if (entry.included) curr.included += 1;
      counts.set(entry.item.item_type, curr);
    }
    return Array.from(counts.entries());
  }, [queue]);

  const supportedSet = new Set(supportedSessionTypes);
  const compatibleIncludedCount =
    experience === 'session_game'
      ? includedEntries.filter((e) => supportedSet.has(e.item.item_type)).length
      : includedEntries.length;

  return (
    <section aria-labelledby="setup-step-2-heading" className="space-y-5">
      <div className="space-y-1">
        <h3
          id="setup-step-2-heading"
          tabIndex={-1}
          className="text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
        >
          Choose study content
        </h3>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 [overflow-wrap:anywhere]">
          {experience === 'session_game' && selectedSessionModule
            ? `Select study sets and items compatible with ${selectedSessionModule.name}. Study items are never removed without your confirmation.`
            : 'Combine one or more Study Sets, choose a Study Mode, and filter or shuffle what enters your queue.'}
        </p>
      </div>

      {/* Sets & Study Mode */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="holo-card-subtle lg:col-span-7 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              Study Sets ({selectedSetIds.length} selected)
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Combine 1 or multiple sets
            </span>
          </div>
          {sets.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              No Study Sets available yet. Create or import a Study Set first.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {sets.map((s) => {
                const checked = selectedSetIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 min-h-[44px] text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-sky-400/70 bg-indigo-500/10 dark:bg-sky-500/10'
                        : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSetSelected(s.id)}
                        className="h-4 w-4 rounded accent-indigo-600 shrink-0"
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {s.title}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {s.items.length}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="holo-card-subtle lg:col-span-5 rounded-2xl p-4 space-y-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="wizard-study-mode"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Study Mode
            </label>
            <select
              id="wizard-study-mode"
              value={mode}
              onChange={(e) => onChangeMode(e.target.value as StudyModeType)}
              className="holo-input min-h-[44px] w-full rounded-xl px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              {STUDY_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Item order
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-sky-300">
                <Shuffle className="h-3 w-3" aria-hidden="true" />
                <span>{effectiveShuffle ? 'Shuffle on launch' : 'Arranged order'}</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={mode === 'mixed_practice'}
                aria-pressed={!effectiveShuffle}
                onClick={() => onChangeShuffle(false)}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium border transition-colors disabled:opacity-50 ${
                  !effectiveShuffle
                    ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                Arranged order
              </button>
              <button
                type="button"
                disabled={mode === 'mixed_practice'}
                aria-pressed={effectiveShuffle}
                onClick={() => onChangeShuffle(true)}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium border transition-colors disabled:opacity-50 ${
                  effectiveShuffle
                    ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                Shuffle
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Inclusion Summary & Type Filters */}
      <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
            <Filter className="h-4 w-4 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
            <span className="[overflow-wrap:anywhere]">
              Included items: {includedEntries.length} of {queue.length}
              {experience === 'session_game' && selectedSessionModule
                ? ` · ${compatibleIncludedCount} compatible with ${selectedSessionModule.name}`
                : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={() => onIncludeByFilter('all', true)}
              className="holo-btn-secondary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Include All</span>
            </button>
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={() => onIncludeByFilter('all', false)}
              className="holo-btn-secondary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exclude All</span>
            </button>
          </div>
        </div>

        {typeCounts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {typeCounts.map(([type, counts]) => {
              const allTypeIncluded = counts.included === counts.total;
              const unsupportedForGame =
                experience === 'session_game' && !supportedSet.has(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={counts.included > 0}
                  onClick={() => onIncludeByFilter(type, !allTypeIncluded)}
                  className={`min-h-[44px] rounded-xl border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                    unsupportedForGame && counts.included > 0
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : counts.included > 0
                      ? 'border-sky-400/70 bg-indigo-500/10 text-indigo-700 dark:text-sky-200'
                      : 'border-slate-200/80 dark:border-slate-700/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {getItemTypeLabel(type)} ({counts.included}/{counts.total})
                  {unsupportedForGame ? ' · Unsupported' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Compatibility Resolution on Session Game Path */}
      {experience === 'session_game' && incompatibleIncludedEntries.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-300 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-amber-950 dark:text-amber-100 tabular-nums [overflow-wrap:anywhere]">
                {incompatibleIncludedEntries.length} included item(s) cannot run in{' '}
                {selectedSessionModule?.name ?? 'this game'}
              </p>
              <p className="text-amber-900 dark:text-amber-200">
                Unsupported types: {incompatibleTypes.map(getItemTypeLabel).join(', ')}. Choose an action below before continuing:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onExcludeIncompatible}
              className="holo-btn-primary min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              Exclude {incompatibleIncludedEntries.length} unsupported item(s)
            </button>
            <button
              type="button"
              onClick={onSwitchExperience}
              className="holo-btn-secondary min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              Change game or use Study Standard
            </button>
          </div>
        </div>
      )}

      {stepError && incompatibleIncludedEntries.length === 0 && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
          {stepError}
        </p>
      )}
    </section>
  );
}
