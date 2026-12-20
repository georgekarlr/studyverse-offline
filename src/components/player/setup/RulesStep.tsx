import React from 'react';
import { CheckCircle2, Clock, FileText, Layers, Shuffle, SlidersHorizontal } from 'lucide-react';
import type {
  EffectivePracticeResolution,
  SessionGamePracticeDraft,
  StandardPracticeDraft,
} from '../../../engine/practiceSetupPolicy';
import type {
  AnswerCheckMode,
  SessionEncounterOption,
  StudyLayoutMode,
  StudyModeType,
} from '../../../types/study';

const TIMER_MINUTE_PRESETS = [2, 5, 10, 15, 30] as const;

interface RulesStepProps {
  resolution: EffectivePracticeResolution;
  mode: StudyModeType;
  shuffle: boolean;
  standardDraft: StandardPracticeDraft;
  sessionDraft: SessionGamePracticeDraft;
  onUpdateStandardDraft: (patch: Partial<StandardPracticeDraft>) => void;
  onUpdateSessionDraft: (patch: Partial<SessionGamePracticeDraft>) => void;
  onChangeShuffle: (shuffle: boolean) => void;
}

export function RulesStep({
  resolution,
  mode,
  standardDraft,
  sessionDraft,
  onUpdateStandardDraft,
  onUpdateSessionDraft,
  onChangeShuffle,
}: RulesStepProps) {
  const isStandard = resolution.experience === 'standard';
  const effectiveShuffle = resolution.effectiveShuffle;

  return (
    <section aria-labelledby="setup-step-3-heading" className="space-y-5">
      <div className="flex items-start gap-2.5">
        <SlidersHorizontal
          className="h-4 w-4 text-indigo-500 dark:text-sky-400 mt-1 shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
          <h3
            id="setup-step-3-heading"
            tabIndex={-1}
            className="text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
          >
            {isStandard
              ? 'Study Standard rules'
              : `Rules (${resolution.selectedSessionModule?.name ?? 'Session Game'})`}
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isStandard
              ? 'Configure layout, item order, timer, answer checking, and review rounds.'
              : 'Only settings supported by this whole-session game are shown. New session game launches run untimed at your own pace.'}
          </p>
        </div>
      </div>

      {/* Session Game Progression (Only on Session Game Path) */}
      {!isStandard && resolution.selectionDefaults && (
        <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Session progression
            </span>
            {!resolution.canCustomizeProgression && (
              <span className="text-xs font-medium text-indigo-600 dark:text-sky-300">
                {resolution.effectiveEncounterMode === 'completion'
                  ? 'Continuous Completion (required)'
                  : resolution.effectiveEncounterMode === 'mastery'
                  ? 'Continuous Mastery (required)'
                  : 'Normal (legacy)'}
              </span>
            )}
          </div>

          {resolution.canCustomizeProgression ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {resolution.selectionDefaults.allowedEncounterModes.includes('completion') && (
                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 min-h-[44px] cursor-pointer transition-colors ${
                    resolution.effectiveEncounterMode === 'completion'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="session-progression-mode"
                    value="completion"
                    checked={resolution.effectiveEncounterMode === 'completion'}
                    onChange={() =>
                      onUpdateSessionDraft({
                        encounterMode: 'completion',
                        checkMode: 'after_answering',
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Completion
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Advance once through every item. Optional missed-item review pass can be enabled below.
                    </p>
                  </div>
                </label>
              )}

              {resolution.selectionDefaults.allowedEncounterModes.includes('mastery') && (
                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 min-h-[44px] cursor-pointer transition-colors ${
                    resolution.effectiveEncounterMode === 'mastery'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="session-progression-mode"
                    value="mastery"
                    checked={resolution.effectiveEncounterMode === 'mastery'}
                    onChange={() =>
                      onUpdateSessionDraft({
                        encounterMode: 'mastery',
                        checkMode: 'after_answering',
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Mastery
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Requires full credit and automatically repeats missed items until corrected.
                    </p>
                  </div>
                </label>
              )}

              {resolution.selectionDefaults.allowedEncounterModes.includes('standard') && (
                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 min-h-[44px] cursor-pointer transition-colors ${
                    resolution.effectiveEncounterMode === 'standard'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="session-progression-mode"
                    value="standard"
                    checked={resolution.effectiveEncounterMode === 'standard'}
                    onChange={() =>
                      onUpdateSessionDraft({
                        encounterMode: 'standard' as SessionEncounterOption,
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Normal (legacy compatible)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Step between items from the Session Game menu using host navigation.
                    </p>
                  </div>
                </label>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {resolution.effectiveEncounterMode === 'mastery'
                ? 'This game runs in Continuous Mastery mode: missed items repeat until corrected.'
                : resolution.effectiveEncounterMode === 'completion'
                ? 'This game runs in Continuous Completion mode across all included items.'
                : 'This game runs in Normal (legacy) session progression.'}
            </p>
          )}
        </div>
      )}

      {/* Standard Layout: Hidden entirely on Session Game path */}
      {isStandard && (
        <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              How should Study Items appear?
            </span>
            {standardDraft.layout === 'paper_mode' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Items per page:</span>
                <select
                  aria-label="Items per page"
                  value={standardDraft.itemsPerPage}
                  onChange={(e) =>
                    onUpdateStandardDraft({ itemsPerPage: Number(e.target.value) })
                  }
                  className="holo-input min-h-[44px] rounded-xl px-2.5 py-1 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 min-h-[44px] cursor-pointer transition-colors ${
                standardDraft.layout === 'one_at_a_time'
                  ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                  : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
              }`}
            >
              <input
                type="radio"
                name="study-layout-mode"
                value="one_at_a_time"
                checked={standardDraft.layout === 'one_at_a_time'}
                onChange={() =>
                  onUpdateStandardDraft({ layout: 'one_at_a_time' as StudyLayoutMode })
                }
                className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Layers className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                  <span>One item at a time</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Original Study Standard player or assigned per-item game modules.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 min-h-[44px] cursor-pointer transition-colors ${
                standardDraft.layout === 'paper_mode'
                  ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                  : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
              }`}
            >
              <input
                type="radio"
                name="study-layout-mode"
                value="paper_mode"
                checked={standardDraft.layout === 'paper_mode'}
                onChange={() =>
                  onUpdateStandardDraft({ layout: 'paper_mode' as StudyLayoutMode })
                }
                className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <FileText className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                  <span>Paper Mode</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Answer multiple questions together per page using Study Standard.
                </p>
              </div>
            </label>
          </div>

          {standardDraft.layout === 'paper_mode' && resolution.gameAssignedCount > 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Note: {resolution.gameAssignedCount} item(s) have per-item module assignments preserved in your queue; Paper Mode runs all items using Study Standard.
            </p>
          )}
        </div>
      )}

      {/* Item Order & (Standard-Only) Test Duration */}
      <div className={`grid grid-cols-1 ${isStandard ? 'lg:grid-cols-2' : ''} gap-4`}>
        <div className="holo-card-subtle rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Study Item order
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-sky-300">
              <Shuffle className="h-3 w-3" aria-hidden="true" />
              <span>{effectiveShuffle ? 'Shuffled on launch' : 'Arranged order'}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mode === 'mixed_practice'}
              aria-pressed={!effectiveShuffle}
              onClick={() => onChangeShuffle(false)}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium border transition-colors disabled:opacity-50 ${
                !effectiveShuffle
                  ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                  : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
              }`}
            >
              Arranged · your selected order
            </button>
            <button
              type="button"
              disabled={mode === 'mixed_practice'}
              aria-pressed={effectiveShuffle}
              onClick={() => onChangeShuffle(true)}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium border transition-colors disabled:opacity-50 ${
                effectiveShuffle
                  ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                  : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
              }`}
            >
              Shuffle on launch
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {mode === 'mixed_practice'
              ? 'Mixed Practice always shuffles items when the session starts.'
              : 'Shuffle applies on launch while keeping your arranged queue order intact.'}
          </p>
        </div>

        {isStandard && (
          <div className="holo-card-subtle rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Clock className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                <span>Test duration</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {standardDraft.timerEnabled ? `${standardDraft.timerMinutes} min limit` : 'Untimed'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={!standardDraft.timerEnabled}
                onClick={() => onUpdateStandardDraft({ timerEnabled: false })}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium border transition-colors ${
                  !standardDraft.timerEnabled
                    ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                Untimed
              </button>
              <button
                type="button"
                aria-pressed={standardDraft.timerEnabled}
                onClick={() => onUpdateStandardDraft({ timerEnabled: true })}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium border transition-colors ${
                  standardDraft.timerEnabled
                    ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                Timed
              </button>

              {standardDraft.timerEnabled && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {TIMER_MINUTE_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateStandardDraft({ timerMinutes: m })}
                      className={`min-h-[44px] rounded-xl px-2.5 py-1.5 text-xs font-mono tabular-nums border ${
                        standardDraft.timerMinutes === m
                          ? 'border-indigo-400 bg-indigo-500/20 text-indigo-700 dark:text-sky-200 font-semibold'
                          : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={180}
                    aria-label="Test duration minutes"
                    value={standardDraft.timerMinutes}
                    onChange={(e) =>
                      onUpdateStandardDraft({
                        timerMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                      })
                    }
                    className="holo-input min-h-[44px] w-16 rounded-xl px-2.5 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {standardDraft.timerEnabled
                ? 'A countdown timer runs in Focus Study and submits your session when time expires.'
                : 'Study at your own pace with no countdown timer.'}
            </p>
          </div>
        )}
      </div>

      {/* Answer Checking */}
      <div className="holo-card-subtle rounded-2xl p-4 space-y-2.5">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          When should answers be checked?
        </div>

        {resolution.canCustomizeCheckMode ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 min-h-[44px] cursor-pointer transition-colors ${
                resolution.effectiveCheckMode === 'after_answering'
                  ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                  : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
              }`}
            >
              <input
                type="radio"
                name="answer-checking-mode"
                value="after_answering"
                checked={resolution.effectiveCheckMode === 'after_answering'}
                onChange={() => {
                  const nextCheck: AnswerCheckMode = 'after_answering';
                  if (isStandard) onUpdateStandardDraft({ checkMode: nextCheck });
                  else onUpdateSessionDraft({ checkMode: nextCheck });
                }}
                className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Check after answering</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  See feedback after each saved response and retry if desired.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 min-h-[44px] cursor-pointer transition-colors ${
                resolution.effectiveCheckMode === 'review_at_end'
                  ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                  : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
              }`}
            >
              <input
                type="radio"
                name="answer-checking-mode"
                value="review_at_end"
                checked={resolution.effectiveCheckMode === 'review_at_end'}
                onChange={() => {
                  const nextCheck: AnswerCheckMode = 'review_at_end';
                  if (isStandard) onUpdateStandardDraft({ checkMode: nextCheck });
                  else onUpdateSessionDraft({ checkMode: nextCheck });
                }}
                className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
              />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Review answers at the end
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Keep results hidden until Finish &amp; Review.
                </p>
              </div>
            </label>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/60 p-3.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
              <span>Check after answering (required)</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Continuous session games grade each response immediately so the host can track progression.
            </p>
          </div>
        )}
      </div>

      {/* Show correct answer & Repeat incorrect */}
      <div className={`grid grid-cols-1 ${resolution.canShowRepeatIncorrect ? 'sm:grid-cols-2' : ''} gap-3`}>
        <label className="holo-card-subtle flex items-start gap-3 rounded-2xl p-4 min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={resolution.effectiveShowCorrectAnswer}
            onChange={(e) => {
              if (isStandard) onUpdateStandardDraft({ showCorrectAnswer: e.target.checked });
              else onUpdateSessionDraft({ showCorrectAnswer: e.target.checked });
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
          />
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Show correct answer
            </span>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {resolution.effectiveCheckMode === 'review_at_end'
                ? 'Reveal expected answers and explanations in the final review.'
                : 'Reveal expected answers and explanations when grading is visible; otherwise show only your result.'}
            </p>
          </div>
        </label>

        {resolution.canShowRepeatIncorrect ? (
          <label className="holo-card-subtle flex items-start gap-3 rounded-2xl p-4 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={resolution.effectiveRepeatIncorrect}
              onChange={(e) => {
                if (isStandard) onUpdateStandardDraft({ repeatIncorrect: e.target.checked });
                else onUpdateSessionDraft({ repeatIncorrect: e.target.checked });
              }}
              className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
            />
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Repeat incorrect answers
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {!isStandard && resolution.effectiveEncounterMode === 'completion'
                  ? 'Add one missed-item review pass inside the game for submitted incorrect or partial responses.'
                  : 'Prepare another review round of submitted incorrect or partial items after results are saved.'}
              </p>
            </div>
          </label>
        ) : (
          <div className="holo-card-subtle rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Built-in Mastery repetition
            </span>
            <p className="text-[11px] leading-relaxed">
              Mastery automatically repeats missed graded items until full credit is achieved; separate repeat-round configuration is not needed.
            </p>
          </div>
        )}
      </div>

      {resolution.step3Error && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
          {resolution.step3Error}
        </p>
      )}
    </section>
  );
}
