import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Gamepad2, RotateCcw, Save, X } from 'lucide-react';
import { independentGameLaunchEligibility } from '../../engine/runtime/independentEligibility';
import type { GameSaveSummary } from '../../engine/runtime/gameSaveTypes';
import type { GameModuleRecord, IndependentLaunchConfig } from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface IndependentLaunchModalProps {
  open: boolean;
  module: GameModuleRecord;
  saveSummary: GameSaveSummary | null;
  onLaunch: (config: IndependentLaunchConfig) => void;
  onClose: () => void;
}

export function IndependentLaunchModal({
  open,
  module,
  saveSummary,
  onLaunch,
  onClose,
}: IndependentLaunchModalProps) {
  const eligibility = useMemo(
    () => independentGameLaunchEligibility(module, saveSummary,[],true),
    [module, saveSummary]
  );

  const [allowSave, setAllowSave] = useState(true);
  const [resumeChoice, setResumeChoice] = useState<'continue' | 'new'>(() =>
    eligibility.canContinue ? 'continue' : 'new'
  );
  const [confirmNewReset, setConfirmNewReset] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  const isContinuing = allowSave && eligibility.canContinue && resumeChoice === 'continue';
  const isResettingExisting = allowSave && !isContinuing && Boolean(saveSummary);

  function submitLaunch(forceResetExistingSave = false) {
    if (!eligibility.ok) return;
    if (isResettingExisting && !forceResetExistingSave) {
      setConfirmNewReset(true);
      return;
    }
    onLaunch({
      moduleId: module.id,
      integrationType: 'independent',
      allowSave,
      resumeFromSave: isContinuing,
      resetExistingSave: isResettingExisting,
      expectedSaveRevision: saveSummary?.revision ?? null,
    });
  }

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="independent-launch-title"
      >
        <div className="holo-modal min-w-0 w-full max-w-2xl rounded-2xl overflow-hidden flex flex-col max-h-[92dvh]">
          <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-4 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="holo-emblem flex h-8 w-8 items-center justify-center rounded-xl text-white shrink-0">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2
                  id="independent-launch-title"
                  className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
                >
                  {module.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Schema v{module.state_version ?? 1} · Study-free independent game
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close independent game launch setup"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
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

            <section className="holo-card-subtle rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                1. Optional Local Checkpoints
              </h3>
              <label className="flex items-start gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/60 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowSave}
                  onChange={(e) => setAllowSave(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                />
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Save className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                    <span>Allow checkpoint saving during play</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    When enabled, optional game checkpoints are saved locally in SQLite without affecting Study Sets or learning history. Uncheck to launch statelessly without reading or modifying any saved state.
                  </p>
                </div>
              </label>
            </section>

            <section className="holo-card-subtle rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                2. Game Progress
              </h3>
              {!allowSave ? (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Stateless launch enabled. Starting fresh without loading or overwriting existing local checkpoints.
                </p>
              ) : eligibility.canContinue && saveSummary ? (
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
                      name="independent-launch-mode"
                      value="continue"
                      checked={resumeChoice === 'continue'}
                      onChange={() => setResumeChoice('continue')}
                      className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Continue Saved Game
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
                      name="independent-launch-mode"
                      value="new"
                      checked={resumeChoice === 'new'}
                      onChange={() => setResumeChoice('new')}
                      className="mt-0.5 h-4 w-4 accent-rose-600 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <RotateCcw className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                        <span>Start Fresh</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Resets your saved local state before starting. Study history is never touched.
                      </p>
                    </div>
                  </label>
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {saveSummary
                    ? 'Existing save is incompatible and must be reset in the Independent Games Library before saving again.'
                    : `No saved state yet. Starting a new independent game (Schema v${module.state_version ?? 1}).`}
                </p>
              )}
            </section>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-3 sm:py-4 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {!allowSave ? 'Saves disabled' : isContinuing ? 'Continue existing save' : 'Start fresh'} · No Study Sets required
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!eligibility.ok}
                onClick={() => submitLaunch(false)}
                className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
              >
                {isContinuing ? 'Continue Game' : 'Play Game'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmNewReset}
        title="Replace existing saved state?"
        description="Starting fresh permanently resets the saved checkpoint for this independent game."
        confirmLabel="Reset & Start Fresh"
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
