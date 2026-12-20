import React from 'react';
import { Gamepad2, Layers } from 'lucide-react';
import {
  assessSessionGameCandidate,
  describeSessionSupportedProgression,
  type PracticeExperienceKind,
} from '../../../engine/practiceSetupPolicy';
import type { GameModuleRecord, StudyQueueItem } from '../../../types/study';
import { getItemTypeLabel } from '../../ui/ItemTypeIcon';

interface ExperienceStepProps {
  experience: PracticeExperienceKind;
  selectedSessionModuleId: string;
  sessionProjects: readonly GameModuleRecord[];
  sessionAssetBearingIds: readonly string[];
  includedEntries: readonly StudyQueueItem[];
  standardGameAssignedCount: number;
  stepError: string | null;
  onSelectStandard: () => void;
  onSelectSessionExperience: () => void;
  onSelectSessionModule: (moduleId: string) => void;
}

export function ExperienceStep({
  experience,
  selectedSessionModuleId,
  sessionProjects,
  sessionAssetBearingIds,
  includedEntries,
  standardGameAssignedCount,
  stepError,
  onSelectStandard,
  onSelectSessionExperience,
  onSelectSessionModule,
}: ExperienceStepProps) {
  const candidates = sessionProjects.filter(
    (m) => m.game_type === 'study_session' && !m.is_builtin && m.id !== 'standard'
  );
  const assessments = candidates.map((m) =>
    assessSessionGameCandidate(m, includedEntries, sessionAssetBearingIds)
  );
  const validCandidates = assessments.filter((a) => a.valid);

  return (
    <section aria-labelledby="setup-step-1-heading" className="space-y-5">
      <div className="space-y-1">
        <h3
          id="setup-step-1-heading"
          tabIndex={-1}
          className="text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
        >
          Choose study experience
        </h3>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Pick Study Standard (including per-item game modules or Paper Mode) or run one whole-session game across your queue.
        </p>
      </div>

      {/* Primary Experience Path Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label
          className={`flex items-start gap-3 rounded-2xl border p-4 cursor-pointer min-h-[44px] transition-colors ${
            experience === 'standard'
              ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
              : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
          }`}
        >
          <input
            type="radio"
            name="study-experience-path"
            value="standard"
            checked={experience === 'standard'}
            onChange={onSelectStandard}
            className="mt-1 h-4 w-4 accent-indigo-600 shrink-0"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>Study Standard / per-item modules</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              All seven item types, one-item-at-a-time or Paper Mode, optional countdown timer, and custom per-item game modules.
            </p>
            {standardGameAssignedCount > 0 && (
              <p className="text-[11px] font-medium text-indigo-600 dark:text-sky-300 tabular-nums">
                {standardGameAssignedCount} item(s) currently assigned to custom per-item modules.
              </p>
            )}
          </div>
        </label>

        <label
          className={`flex items-start gap-3 rounded-2xl border p-4 cursor-pointer min-h-[44px] transition-colors ${
            experience === 'session_game'
              ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
              : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
          }`}
        >
          <input
            type="radio"
            name="study-experience-path"
            value="session_game"
            checked={experience === 'session_game'}
            onChange={onSelectSessionExperience}
            className="mt-1 h-4 w-4 accent-indigo-600 shrink-0"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Gamepad2 className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>Whole-session game</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Keep one installed interactive game mounted across all compatible items. StudyVerse still grades and saves official results.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {validCandidates.length > 0
                ? `${validCandidates.length} installed session game${validCandidates.length === 1 ? '' : 's'} ready`
                : 'No installed session games ready'}
            </p>
          </div>
        </label>
      </div>

      {/* Installed Session Game Catalog */}
      <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Installed Study Session Games
          </h4>
          {experience === 'session_game' && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Select a game below to configure compatible sets and rules next.
            </span>
          )}
        </div>

        {assessments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700/70 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              No Study Session games are currently installed.
            </p>
            <p>
              Install or create a game under Games → Study Session Games, or continue with Study Standard.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            {assessments.map((assessment) => {
              const mod = assessment.module;
              const isSelected =
                experience === 'session_game' && selectedSessionModuleId === mod.id;
              const disabled = !assessment.valid;

              return (
                <label
                  key={mod.id}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 min-h-[44px] transition-colors ${
                    disabled
                      ? 'opacity-60 cursor-not-allowed border-slate-200/60 dark:border-slate-800/60'
                      : isSelected
                      ? 'cursor-pointer border-sky-400/80 bg-indigo-500/12 dark:bg-sky-500/12'
                      : 'cursor-pointer border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="installed-session-game"
                    value={mod.id}
                    disabled={disabled}
                    checked={isSelected}
                    onChange={() => onSelectSessionModule(mod.id)}
                    className="mt-1 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="min-w-0 text-sm font-semibold text-slate-900 dark:text-slate-100 [overflow-wrap:anywhere]">
                        {mod.name}
                      </span>
                      <span className="text-[11px] text-indigo-600 dark:text-sky-300 font-medium">
                        {describeSessionSupportedProgression(assessment.policy)}
                      </span>
                    </div>

                    {mod.description?.trim() && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                        {mod.description}
                      </p>
                    )}

                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Supports:{' '}
                      {assessment.supportedTypes.length > 0
                        ? assessment.supportedTypes.map(getItemTypeLabel).join(' · ')
                        : 'Unavailable'}
                    </div>

                    {disabled && assessment.reason && (
                      <p role="status" className="text-[11px] text-rose-600 dark:text-rose-300">
                        {assessment.reason}
                      </p>
                    )}

                    {!disabled && includedEntries.length > 0 && (
                      <p
                        className={`text-[11px] tabular-nums ${
                          assessment.incompatibleIncludedCount > 0
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {assessment.incompatibleIncludedCount === 0
                          ? `Compatible with all ${includedEntries.length} currently selected items`
                          : `${assessment.incompatibleIncludedCount} of ${includedEntries.length} currently selected item(s) use unsupported types (${assessment.missingTypes.map(getItemTypeLabel).join(', ')}) — adjust in Step 2`}
                      </p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {experience === 'session_game' && selectedSessionModuleId && !candidates.some((c) => c.id === selectedSessionModuleId) && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
          The previously selected Study Session game is no longer available. Choose another game or switch to Study Standard.
        </p>
      )}

      {stepError && experience === 'session_game' && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
          {stepError}
        </p>
      )}
    </section>
  );
}
