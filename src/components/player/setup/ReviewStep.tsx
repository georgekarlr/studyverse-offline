import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { EffectivePracticeResolution } from '../../../engine/practiceSetupPolicy';
import type {
  GameModuleRecord,
  StudyItemType,
  StudyModeType,
  StudyQueueItem,
} from '../../../types/study';
import { STUDY_MODES } from './ContentStep';
import type { StudyPlatformSettings } from '../../../engine/studyPlatform';
import { PlatformSettingsPanel } from './PlatformSettingsPanel';
import { QueueInspector } from './QueueInspector';

interface ReviewStepProps {
  platform: StudyPlatformSettings | null;
  onChangePlatform: (settings: StudyPlatformSettings) => void;
  resolution: EffectivePracticeResolution;
  selectedSetCount: number;
  mode: StudyModeType;
  timerMinutes: number;
  queue: readonly StudyQueueItem[];
  standardModules: readonly GameModuleRecord[];
  onToggleIncluded: (queueKey: string, included: boolean) => void;
  onSetAllVisibleIncluded: (visibleKeys: ReadonlySet<string>, included: boolean) => void;
  onAssignModule: (queueKey: string, module: GameModuleRecord) => void;
  onBulkAssign: (targetModule: GameModuleRecord, filterType?: StudyItemType) => void;
  onResetAllToStandard: () => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onExcludeIncompatible: () => void;
  onGoToStep: (step: 1 | 2 | 3 | 4) => void;
}

export function ReviewStep({
  platform,
  onChangePlatform,
  resolution,
  selectedSetCount,
  mode,
  timerMinutes,
  queue,
  standardModules,
  onToggleIncluded,
  onSetAllVisibleIncluded,
  onAssignModule,
  onBulkAssign,
  onResetAllToStandard,
  onReorder,
  onExcludeIncompatible,
  onGoToStep,
}: ReviewStepProps) {
  const isStandard = resolution.experience === 'standard';
  const modeLabel = STUDY_MODES.find((m) => m.id === mode)?.label ?? 'Study Session';
  const progressionLabel =
    resolution.effectiveEncounterMode === 'completion'
      ? 'Continuous Completion'
      : resolution.effectiveEncounterMode === 'mastery'
      ? 'Continuous Mastery'
      : 'Normal (legacy compatible)';

  const settingsPanel = platform && (
    <PlatformSettingsPanel value={platform} onChange={onChangePlatform} isStandard={isStandard} />
  );

  return (
    <section aria-labelledby="setup-step-4-heading" className="space-y-5">
      <div className="space-y-1">
        <h3
          id="setup-step-4-heading"
          tabIndex={-1}
          className="text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
        >
          Review queue and launch
        </h3>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Inspect your active summary and study queue before starting. You can still reorder, filter, or toggle items here.
        </p>
      </div>

      {/* Effective Configuration Summary (Never shows timer/layout on Session Game path) */}
      <dl className="holo-card-subtle rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3 text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Experience</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 break-words">
            {isStandard
              ? 'Study Standard / per-item modules'
              : resolution.selectedSessionModule?.name ?? 'Whole-session game'}
          </dd>
        </div>

        <div>
          <dt className="text-slate-500 dark:text-slate-400">Study Content</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {selectedSetCount} set(s) · {resolution.includedEntries.length} item(s)
            {isStandard && resolution.effectiveLayout !== 'paper_mode' && resolution.gameAssignedCount > 0
              ? ` · ${resolution.gameAssignedCount} custom module`
              : ''}
          </dd>
        </div>

        <div>
          <dt className="text-slate-500 dark:text-slate-400">Study Mode &amp; Order</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
            {modeLabel} · {resolution.effectiveShuffle ? 'Shuffled' : 'Arranged'}
          </dd>
        </div>

        {isStandard ? (
          <>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Layout</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {resolution.effectiveLayout === 'paper_mode'
                  ? `Paper Mode (${resolution.effectiveItemsPerPage}/page)`
                  : 'One item at a time'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Test duration</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {resolution.effectiveTimerEnabled ? `${timerMinutes} min limit` : 'Untimed'}
              </dd>
            </div>
          </>
        ) : (
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Progression</dt>
            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {progressionLabel}
            </dd>
          </div>
        )}

        <div>
          <dt className="text-slate-500 dark:text-slate-400">Checking &amp; Review</dt>
          <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
            {resolution.effectiveCheckMode === 'review_at_end'
              ? 'Review at end'
              : 'After answering'}{' '}
            · {resolution.effectiveShowCorrectAnswer ? 'Show answers' : 'Results only'}
            {resolution.canShowRepeatIncorrect && resolution.effectiveRepeatIncorrect
              ? ' · Repeat incorrect'
              : !isStandard && resolution.isMasteryMode
              ? ' · Auto-repeat misses'
              : ''}
          </dd>
        </div>
      </dl>

      {/* Actionable Launch Blocking Alert */}
      {resolution.launchError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-400/60 bg-rose-50/80 dark:bg-rose-950/30 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-300 mt-0.5 shrink-0" aria-hidden="true" />
            <p className="text-xs font-medium text-rose-900 dark:text-rose-100">
              {resolution.launchError}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {resolution.incompatibleIncludedEntries.length > 0 && (
              <button
                type="button"
                onClick={onExcludeIncompatible}
                className="holo-btn-primary min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Exclude {resolution.incompatibleIncludedEntries.length} unsupported item(s)
              </button>
            )}
            <button
              type="button"
              onClick={() => onGoToStep(resolution.step1Valid ? 2 : 1)}
              className="holo-btn-secondary min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {resolution.step1Valid ? 'Back to Content' : 'Back to Experience'}
            </button>
          </div>
        </div>
      )}

      {!isStandard && settingsPanel}

      {/* Queue Inspector */}
      <QueueInspector
        experience={resolution.experience}
        effectiveLayout={resolution.effectiveLayout}
        supportedSessionTypes={resolution.candidateAssessment?.supportedTypes ?? []}
        queue={queue}
        standardModules={standardModules}
        onToggleIncluded={onToggleIncluded}
        onSetAllVisibleIncluded={onSetAllVisibleIncluded}
        onAssignModule={onAssignModule}
        onBulkAssign={onBulkAssign}
        onResetAllToStandard={onResetAllToStandard}
        onReorder={onReorder}
      />
      {isStandard && settingsPanel}
    </section>
  );
}
