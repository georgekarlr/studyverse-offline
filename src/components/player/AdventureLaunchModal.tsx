import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Compass, Gamepad2, RotateCcw, X } from 'lucide-react';
import {
  adventureGameLaunchEligibility,
  buildAdventureStudySelection,
} from '../../engine/runtime/adventureEligibility';
import type { GameSaveSummary } from '../../engine/runtime/gameSaveTypes';
import type {
  AdventureLaunchConfig,
  AnswerCheckMode,
  GameModuleRecord,
  StudySetWithItems,
} from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getItemTypeLabel } from '../ui/ItemTypeIcon';

interface AdventureLaunchModalProps {
  open: boolean;
  module: GameModuleRecord;
  saveSummary: GameSaveSummary | null;
  sets: StudySetWithItems[];
  onLaunch: (config: AdventureLaunchConfig) => void;
  onClose: () => void;
}

export function AdventureLaunchModal({
  open,
  module,
  saveSummary,
  sets,
  onLaunch,
  onClose,
}: AdventureLaunchModalProps) {
  const eligibility = useMemo(
    () => adventureGameLaunchEligibility(module, saveSummary,[],true),
    [module, saveSummary]
  );

  const [resumeChoice, setResumeChoice] = useState<'continue' | 'new'>(() =>
    eligibility.canContinue ? 'continue' : 'new'
  );
  const [selectedSetIds, setSelectedSetIds] = useState<string[]>(() =>
    sets.filter((s) => s.items.length > 0).map((s) => s.id)
  );
  const [checkMode, setCheckMode] = useState<AnswerCheckMode>('after_answering');
  const [confirmNewReset, setConfirmNewReset] = useState(false);

  const selection = useMemo(
    () => buildAdventureStudySelection(sets, selectedSetIds, module.supported_types, module.id),
    [sets, selectedSetIds, module.supported_types, module.id]
  );

  if (!open || typeof document === 'undefined') return null;

  const isContinuing = eligibility.canContinue && resumeChoice === 'continue';

  function toggleSet(setId: string) {
    setSelectedSetIds((prev) =>
      prev.includes(setId) ? prev.filter((id) => id !== setId) : [...prev, setId]
    );
  }

  function submitLaunch(forceResetExistingSave = false) {
    if (!eligibility.ok) return;
    if (!isContinuing && saveSummary && !forceResetExistingSave) {
      setConfirmNewReset(true);
      return;
    }
    onLaunch({
      moduleId: module.id,
      resumeFromSave: isContinuing,
      resetExistingSave: !isContinuing && Boolean(saveSummary),
      expectedSaveRevision:saveSummary?.revision??null,
      selectedSetIds: [...selectedSetIds],
      checkMode,
    });
  }

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="adventure-launch-title"
      >
        <div className="holo-modal min-w-0 w-full max-w-3xl rounded-2xl overflow-hidden flex flex-col max-h-[92dvh]">
          <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-4 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="holo-emblem flex h-8 w-8 items-center justify-center rounded-xl text-white shrink-0">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2
                  id="adventure-launch-title"
                  className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
                >
                  {module.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Works with{' '}
                  {module.supported_types.map(getItemTypeLabel).join(', ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close adventure launch setup"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 min-w-0 p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
            {!eligibility.ok && eligibility.reason && (
              <div
                role="alert"
                className="rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
              >
                {eligibility.reason}
              </div>
            )}

            {/* 1. World Progress: Play New or Continue */}
            <section className="holo-card-subtle rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                1. World Save Progress
              </h3>
              {eligibility.canContinue && saveSummary ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      resumeChoice === 'continue'
                        ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                        : 'border-slate-200/80 dark:border-slate-700/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="adventure-launch-mode"
                      value="continue"
                      checked={resumeChoice === 'continue'}
                      onChange={() => setResumeChoice('continue')}
                      className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Continue Saved Adventure
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Revision {saveSummary.revision} · Saved{' '}
                        {new Date(saveSummary.updatedAt).toLocaleString()} (Schema v
                        {saveSummary.stateVersion})
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      resumeChoice === 'new'
                        ? 'border-rose-400/80 bg-rose-500/10'
                        : 'border-slate-200/80 dark:border-slate-700/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="adventure-launch-mode"
                      value="new"
                      checked={resumeChoice === 'new'}
                      onChange={() => setResumeChoice('new')}
                      className="mt-0.5 h-4 w-4 accent-rose-600 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <RotateCcw className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                        <span>Start New Game</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Resets your saved world state before entering. Study history is preserved.
                      </p>
                    </div>
                  </label>
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {saveSummary
                    ? 'Existing save is incompatible and must be reset in the Adventure Library before launching.'
                    : `No saved world yet. Starting a fresh adventure world (Schema v${module.state_version ?? 1}).`}
                </p>
              )}
            </section>

            {/* 2. Optional Local Study Sets */}
            <section className="holo-card-subtle rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  2. Local Study Sets (Optional · {selectedSetIds.length} selected)
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedSetIds(sets.map((s) => s.id))}
                    className="text-indigo-600 dark:text-sky-300 hover:underline"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSetIds([])}
                    className="text-slate-500 dark:text-slate-400 hover:underline"
                  >
                    Explore Only
                  </button>
                </div>
              </div>

              {sets.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You have no local Study Sets yet. You can still launch in exploration mode.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {sets.map((s) => {
                    const checked = selectedSetIds.includes(s.id);
                    const matchingCount = s.items.filter((it) =>
                      module.supported_types.includes(it.item_type)
                    ).length;
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-sky-400/70 bg-indigo-500/10 dark:bg-sky-500/10'
                            : 'border-slate-200/80 dark:border-slate-700/60'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSet(s.id)}
                            className="h-4 w-4 rounded accent-indigo-600 shrink-0"
                          />
                          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {s.title}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {matchingCount}/{s.items.length}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-3 py-2.5 text-xs flex items-start gap-2">
                <Compass className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  {selection.explorationOnly ? (
                    <span className="text-slate-600 dark:text-slate-300">
                      Exploration-only mode: no eligible study items selected. World exploration and checkpoints remain available; study activities require selecting a set with compatible items.
                    </span>
                  ) : (
                    <span className="text-slate-700 dark:text-slate-200">
                      {selection.eligibleItemCount} eligible study item(s) ready for host-controlled activities
                      {selection.ineligibleSelectedItemCount > 0
                        ? ` (${selection.ineligibleSelectedItemCount} item(s) in unsupported formats excluded).`
                        : '.'}
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* 3. Study Activity Checking Mode */}
            <section className="holo-card-subtle rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                3. Host Study Activity Checking Mode
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    checkMode === 'after_answering'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="adventure-check-mode"
                    value="after_answering"
                    checked={checkMode === 'after_answering'}
                    onChange={() => setCheckMode('after_answering')}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      <span>After Answering</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      See StudyVerse evaluation feedback right after each submitted item.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    checkMode === 'review_at_end'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="adventure-check-mode"
                    value="review_at_end"
                    checked={checkMode === 'review_at_end'}
                    onChange={() => setCheckMode('review_at_end')}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Review at End
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hide correctness until you finish an activity and review all results.
                    </p>
                  </div>
                </label>
              </div>
            </section>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-3 sm:py-4 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isContinuing ? 'Continue existing save' : 'Start new world'} ·{' '}
              {selection.explorationOnly ? 'Exploration only' : `${selection.eligibleItemCount} study item(s)`}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={onClose} className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium">
                Cancel
              </button>
              <button
                type="button"
                disabled={!eligibility.ok}
                onClick={() => submitLaunch(false)}
                className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
              >
                {isContinuing ? 'Continue Adventure' : 'Start Adventure'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmNewReset}
        title="Replace existing saved world?"
        description="Starting a new game permanently resets your saved world progress for this adventure. Your past study history remains intact."
        confirmLabel="Reset & Start New Game"
        destructive
        onConfirm={() => {
          setConfirmNewReset(false);
          submitLaunch(true);
        }}
        onCancel={() => setConfirmNewReset(false)}
      />
    </>,
    document.body
  );
}
