import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PlatformSettingsPanel } from './setup/PlatformSettingsPanel';
import { readGameProfile } from '../../services/gameProfiles';
import { defaultStudyPlatform, defaultGamePreferences, type GamePreferences } from '../../engine/studyPlatform';
import { ArrowLeft, ArrowRight, SlidersHorizontal, X } from 'lucide-react';
import { filterModulesByIntegrationType } from '../../engine/gameIntegrationTypes';
import {
  assignModuleToQueueItem,
  buildStudyQueue,
  bulkAssignModuleToQueue,
  isModuleCompatibleWithItem,
  reorderQueueItem,
  toggleQueueItemIncluded,
} from '../../engine/gameRegistry';
import {
  deriveSessionDraftDefaultsForModule,
  resolveEffectivePracticeConfig,
  type PracticeContentDraft,
  type PracticeExperienceKind,
  type SessionGamePracticeDraft,
  type StandardPracticeDraft,
} from '../../engine/practiceSetupPolicy';
import type {
  GameModuleRecord,
  ItemProgressSummary,
  PracticeLaunchConfig,
  StudyItemType,
  StudyModeType,
  StudySetWithItems,
} from '../../types/study';
import { ContentStep } from './setup/ContentStep';
import { ExperienceStep } from './setup/ExperienceStep';
import { ReviewStep } from './setup/ReviewStep';
import { RulesStep } from './setup/RulesStep';
import { WizardStepper, type WizardStepNumber } from './setup/WizardStepper';

export type { PracticeLaunchConfig };

interface PracticeSetupModalProps {
  owner: string;
  open: boolean;
  sets: StudySetWithItems[];
  initialSelectedSetIds: string[];
  installedModules: GameModuleRecord[];
  /** Supplied by the host only when session games are ready, or by internal tests. */
  sessionProjects?: readonly GameModuleRecord[];
  sessionAssetBearingIds?: readonly string[];
  itemProgressBySet: Map<string, Map<string, ItemProgressSummary>>;
  defaultFeedbackSounds?: boolean;
  defaultTimerEnabled?: boolean;
  defaultTimerSeconds?: number;
  onLaunch: (config: PracticeLaunchConfig) => void;
  onClose: () => void;
}

function makeInitialContentDraft(
  sets: StudySetWithItems[],
  initialSelectedSetIds: string[]
): PracticeContentDraft {
  const initialSets = sets.filter((s) => initialSelectedSetIds.includes(s.id));
  return {
    selectedSetIds: [...initialSelectedSetIds],
    mode: 'standard_practice',
    shuffle: false,
    queue: buildStudyQueue(initialSets, { defaultModuleId: 'standard' }),
  };
}

function makeInitialStandardDraft(
  defaultTimerEnabled: boolean,
  defaultTimerSeconds: number
): StandardPracticeDraft {
  return {
    layout: 'one_at_a_time',
    itemsPerPage: 5,
    checkMode: 'after_answering',
    showCorrectAnswer: false,
    repeatIncorrect: false,
    timerEnabled: defaultTimerEnabled,
    timerMinutes: Math.max(1, Math.round(defaultTimerSeconds / 60) || 5),
  };
}

function makeInitialSessionDraft(): SessionGamePracticeDraft {
  return {
    sessionModuleId: '',
    encounterMode: 'completion',
    checkMode: 'after_answering',
    showCorrectAnswer: false,
    repeatIncorrect: false,
  };
}

export function PracticeSetupModal({
  owner,
  open,
  sets,
  initialSelectedSetIds,
  installedModules,
  sessionProjects = [],
  sessionAssetBearingIds = [],
  itemProgressBySet,
  defaultFeedbackSounds = false,
  defaultTimerEnabled = false,
  defaultTimerSeconds = 300,
  onLaunch,
  onClose,
}: PracticeSetupModalProps) {
  const [step, setStep] = useState<WizardStepNumber>(1);
  const [experience, setExperience] = useState<PracticeExperienceKind>('standard');
  const [content, setContent] = useState<PracticeContentDraft>(() =>
    makeInitialContentDraft(sets, initialSelectedSetIds)
  );
  const [standardDraft, setStandardDraft] = useState<StandardPracticeDraft>(() =>
    makeInitialStandardDraft(defaultTimerEnabled, defaultTimerSeconds)
  );
  const [sessionDraft, setSessionDraft] = useState<SessionGamePracticeDraft>(
    makeInitialSessionDraft
  );
  const [platform, setPlatform] = useState(() => defaultStudyPlatform(defaultFeedbackSounds));
  const [isLaunching, setIsLaunching] = useState(false);

  const wasOpenRef = useRef(open);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Reset drafts cleanly whenever modal reopens or initialSelectedSetIds changes on open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setStep(1);
      setExperience('standard');
      setContent(makeInitialContentDraft(sets, initialSelectedSetIds));
      setStandardDraft(makeInitialStandardDraft(defaultTimerEnabled, defaultTimerSeconds));
      setSessionDraft(makeInitialSessionDraft());
      setPlatform(defaultStudyPlatform(defaultFeedbackSounds));
      setIsLaunching(false);
    }
    wasOpenRef.current = open;
  }, [open, sets, initialSelectedSetIds, defaultTimerEnabled, defaultTimerSeconds, defaultFeedbackSounds]);

  // Escape closes the modal cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Focus step heading and scroll body to top when step changes
  useEffect(() => {
    if (!open) return;
    bodyRef.current?.scrollTo({ top: 0 });
    const heading = document.getElementById(`setup-step-${step}-heading`);
    if (heading && typeof heading.focus === 'function') {
      heading.focus();
    }
  }, [step, open]);

  // Apply Study Mode queue shortcuts predictably
  useEffect(() => {
    if (content.mode === 'flashcard_review') {
      setContent((prev) => ({
        ...prev,
        queue: prev.queue.map((entry) => ({
          ...entry,
          included: entry.item.item_type === 'flashcard',
          moduleId: entry.item.item_type === 'flashcard' ? 'standard' : entry.moduleId,
        })),
      }));
    } else if (content.mode === 'review_incorrect') {
      setContent((prev) => ({
        ...prev,
        queue: prev.queue.map((entry) => {
          const prog = itemProgressBySet.get(entry.studySetId)?.get(entry.item.id);
          return { ...entry, included: Boolean(prog?.needs_review) };
        }),
      }));
    }
  }, [content.mode, itemProgressBySet]);

  if (!open || typeof document === 'undefined') return null;

  const standardModules = filterModulesByIntegrationType(installedModules, 'standard_study');

  const resolution = resolveEffectivePracticeConfig({
    experience,
    content,
    standardDraft,
    sessionDraft,
    sessionProjects,
    sessionAssetBearingIds,
  });

  // Mirror player eligibility. Excluded entries and assignments retained in
  // a Paper Mode draft never render a game.
  const playable = new Map<string, GameModuleRecord>();
  if (step === 4 && resolution.launchConfig?.sessionModuleId && resolution.selectedSessionModule) {
    playable.set(resolution.selectedSessionModule.id, resolution.selectedSessionModule);
  } else if (step === 4 && experience === 'standard' && resolution.effectiveLayout !== 'paper_mode') {
    const modulesById = new Map(standardModules.map(m => [m.id, m]));
    for (const entry of resolution.includedEntries) {
      const mod = modulesById.get(entry.moduleId);
      if (mod && mod.id !== 'standard' && !mod.is_builtin && isModuleCompatibleWithItem(mod, entry.item.item_type))
        playable.set(mod.id, mod);
    }
  }
  const hasGame = playable.size > 0;
  const drafts = new Map(platform.games?.map(game => [game.id, game.preferences] as const));
  const resolveGame = (id: string) => drafts.get(id) ?? readGameProfile(owner, id) ?? defaultGamePreferences;
  function updateGames(ids: string[], preferences: GamePreferences) {
    setPlatform(previous => {
      const next = new Map(previous.games?.map(game => [game.id, game.preferences] as const));
      for (const id of ids) next.set(id, preferences);
      return {...previous, games: Array.from(next, ([id, preferences]) => ({id, preferences}))};
    });
  }

  const stepValid: Record<WizardStepNumber, boolean> = {
    1: resolution.step1Valid,
    2: resolution.step2Valid,
    3: resolution.step3Valid,
    4: resolution.canLaunch,
  };

  const toggleSetSelected = (setId: string) => {
    setContent((prev) => {
      const nextIds = prev.selectedSetIds.includes(setId)
        ? prev.selectedSetIds.filter((id) => id !== setId)
        : [...prev.selectedSetIds, setId];

      const existingMap = new Map(prev.queue.map((e) => [e.queueKey, e]));
      const nextSets = sets.filter((s) => nextIds.includes(s.id));
      const rebuilt = buildStudyQueue(nextSets, { defaultModuleId: 'standard' });
      const keptInOldOrder = prev.queue.filter((e) => nextIds.includes(e.studySetId));
      const keptKeys = new Set(keptInOldOrder.map((e) => e.queueKey));
      const newlyAdded = rebuilt.filter((e) => !keptKeys.has(e.queueKey));
      return {
        ...prev,
        selectedSetIds: nextIds,
        queue: [...keptInOldOrder, ...newlyAdded].map((entry) => existingMap.get(entry.queueKey) ?? entry),
      };
    });
  };

  const handleSelectSessionExperience = () => {
    setExperience('session_game');
    if (!sessionDraft.sessionModuleId) {
      const validGames = sessionProjects.filter(
        (m) => m.game_type === 'study_session' && !m.is_builtin && m.id !== 'standard'
      );
      if (validGames.length === 1) {
        setSessionDraft((curr) => deriveSessionDraftDefaultsForModule(validGames[0], curr));
      }
    }
  };

  const handleSelectSessionModule = (moduleId: string) => {
    setExperience('session_game');
    const mod = sessionProjects.find((m) => m.id === moduleId);
    if (!mod) {
      setSessionDraft((curr) => ({ ...curr, sessionModuleId: moduleId }));
      return;
    }
    setSessionDraft((curr) => deriveSessionDraftDefaultsForModule(mod, curr));
  };

  const handleExcludeIncompatible = () => {
    if (resolution.incompatibleIncludedEntries.length === 0) return;
    const incompatibleKeys = new Set(
      resolution.incompatibleIncludedEntries.map((e) => e.queueKey)
    );
    setContent((prev) => ({
      ...prev,
      queue: prev.queue.map((entry) =>
        incompatibleKeys.has(entry.queueKey) ? { ...entry, included: false } : entry
      ),
    }));
  };

  const handleIncludeByFilter = (typeFilter: StudyItemType | 'all', included: boolean) => {
    setContent((prev) => ({
      ...prev,
      queue: prev.queue.map((entry) =>
        typeFilter === 'all' || entry.item.item_type === typeFilter
          ? { ...entry, included }
          : entry
      ),
    }));
  };

  const handleLaunchClick = () => {
    if (isLaunching || !resolution.canLaunch || !resolution.launchConfig) return;
    setIsLaunching(true);
    if (!hasGame) {
      onLaunch(resolution.launchConfig);
      return;
    }
    const settings = {
      ...defaultStudyPlatform(experience === 'standard' ? platform.feedbackSounds : defaultFeedbackSounds),
      games: Array.from(playable.keys(), id => ({id, preferences: resolveGame(id)})),
    };
    onLaunch({ ...resolution.launchConfig, platform: settings });
  };

  const currentStepCanAdvance = stepValid[step];

  return createPortal(
    <div
      className="app-setup-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-setup-title"
    >
      <div className="app-setup-panel app-mobile-page holo-modal min-w-0 w-full max-w-5xl rounded-2xl overflow-hidden flex flex-col">
        {/* Compact Modal Header */}
        <div className="app-setup-heading flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 px-3 sm:px-6 py-3.5 shrink-0">
          <div className="min-w-0 flex-1">
            <h2
              id="practice-setup-title"
              className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 break-words"
            >
              Configure Study Session
              <span className="ml-2 inline-block rounded-full bg-indigo-500/10 px-2 py-1 text-xs font-semibold text-indigo-700 dark:text-sky-300" aria-live="polite">Step {step} of 4</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums [overflow-wrap:anywhere]">
              {resolution.experience === 'session_game' && resolution.selectedSessionModule
                ? resolution.selectedSessionModule.name
                : 'Study Standard'}{' '}
              · {content.selectedSetIds.length} {content.selectedSetIds.length === 1 ? 'set' : 'sets'} · {resolution.includedEntries.length} {resolution.includedEntries.length === 1 ? 'item' : 'items'}
            </p>
          </div>
          {step === 4 && hasGame && (
            <button
              type="button"
              aria-controls="setup-platform-settings"
              title="Platform settings"
              aria-label="Go to platform settings"
              onClick={() => {
                const panel = document.getElementById('setup-platform-settings');
                panel?.scrollIntoView({ block: 'start' });
                panel?.focus({ preventScroll: true });
              }}
              className="holo-btn-secondary inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold"
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="hidden sm:inline">Platform settings</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study configurator"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* 4-Step Stepper */}
        <WizardStepper
          currentStep={step}
          stepValid={stepValid}
          onSelectStep={(nextStep) => setStep(nextStep)}
        />

        {/* Scrollable Step Body */}
        <div ref={bodyRef} className="min-h-0 min-w-0 p-3 sm:p-6 overflow-y-auto flex-1">
          {step === 1 && (
            <ExperienceStep
              experience={experience}
              selectedSessionModuleId={sessionDraft.sessionModuleId}
              sessionProjects={sessionProjects}
              sessionAssetBearingIds={sessionAssetBearingIds}
              includedEntries={resolution.includedEntries}
              standardGameAssignedCount={
                resolution.includedEntries.filter((e) => e.moduleId !== 'standard').length
              }
              stepError={resolution.step1Error}
              onSelectStandard={() => setExperience('standard')}
              onSelectSessionExperience={handleSelectSessionExperience}
              onSelectSessionModule={handleSelectSessionModule}
            />
          )}

          {step === 2 && (
            <ContentStep
              experience={experience}
              selectedSessionModule={resolution.selectedSessionModule}
              sets={sets}
              selectedSetIds={content.selectedSetIds}
              mode={content.mode}
              shuffle={content.shuffle}
              effectiveShuffle={resolution.effectiveShuffle}
              queue={content.queue}
              includedEntries={resolution.includedEntries}
              incompatibleIncludedEntries={resolution.incompatibleIncludedEntries}
              incompatibleTypes={resolution.incompatibleTypes}
              supportedSessionTypes={resolution.candidateAssessment?.supportedTypes ?? []}
              stepError={resolution.step2Error}
              onToggleSetSelected={toggleSetSelected}
              onChangeMode={(nextMode: StudyModeType) =>
                setContent((prev) => ({ ...prev, mode: nextMode }))
              }
              onChangeShuffle={(nextShuffle) =>
                setContent((prev) => ({ ...prev, shuffle: nextShuffle }))
              }
              onExcludeIncompatible={handleExcludeIncompatible}
              onIncludeByFilter={handleIncludeByFilter}
              onSwitchExperience={() => setStep(1)}
            />
          )}

          {step === 3 && (
            <RulesStep
              resolution={resolution}
              mode={content.mode}
              shuffle={content.shuffle}
              standardDraft={standardDraft}
              sessionDraft={sessionDraft}
              onUpdateStandardDraft={(patch) =>
                setStandardDraft((prev) => ({ ...prev, ...patch }))
              }
              onUpdateSessionDraft={(patch) =>
                setSessionDraft((prev) => ({ ...prev, ...patch }))
              }
              onChangeShuffle={(nextShuffle) =>
                setContent((prev) => ({ ...prev, shuffle: nextShuffle }))
              }
            />
          )}

          {step === 4 && (
            <ReviewStep
              settingsPanel={hasGame && (
                <PlatformSettingsPanel owner={owner} games={Array.from(playable.values())}
                  resolveGame={resolveGame} updateGames={updateGames}
                  feedbackSounds={experience === 'standard' ? platform.feedbackSounds : undefined}
                  onChangeSounds={feedbackSounds => setPlatform(previous => ({...previous, feedbackSounds}))}
                />
              )}
              resolution={resolution}
              selectedSetCount={content.selectedSetIds.length}
              mode={content.mode}
              timerMinutes={standardDraft.timerMinutes}
              queue={content.queue}
              standardModules={standardModules}
              onToggleIncluded={(queueKey, included) =>
                setContent((prev) => ({
                  ...prev,
                  queue: toggleQueueItemIncluded(prev.queue, queueKey, included),
                }))
              }
              onSetAllVisibleIncluded={(visibleKeys, included) =>
                setContent((prev) => ({
                  ...prev,
                  queue: prev.queue.map((entry) =>
                    visibleKeys.has(entry.queueKey) ? { ...entry, included } : entry
                  ),
                }))
              }
              onAssignModule={(queueKey, mod) =>
                setContent((prev) => ({
                  ...prev,
                  queue: assignModuleToQueueItem(prev.queue, queueKey, mod),
                }))
              }
              onBulkAssign={(targetMod, filterType) =>
                setContent((prev) => ({
                  ...prev,
                  queue: bulkAssignModuleToQueue(prev.queue, targetMod, filterType),
                }))
              }
              onResetAllToStandard={() =>
                setContent((prev) => ({
                  ...prev,
                  queue: prev.queue.map((entry) => ({ ...entry, moduleId: 'standard' })),
                }))
              }
              onReorder={(fromIdx, toIdx) =>
                setContent((prev) => ({
                  ...prev,
                  queue: reorderQueueItem(prev.queue, fromIdx, toIdx),
                }))
              }
              onExcludeIncompatible={handleExcludeIncompatible}
              onGoToStep={(targetStep) => setStep(targetStep)}
            />
          )}
        </div>

        {/* Accessible Wizard Footer */}
        <div className="app-setup-footer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-3 sm:px-6 py-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="holo-btn-secondary min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1) as WizardStepNumber)}
                className="holo-btn-secondary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
            {step < 4 ? (
              <button
                type="button"
                disabled={!currentStepCanAdvance}
                onClick={() => setStep((s) => Math.min(4, s + 1) as WizardStepNumber)}
                className="holo-btn-primary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
              >
                <span>{step === 1 ? 'Choose content' : step === 2 ? 'Set rules' : 'Review session'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!resolution.canLaunch || isLaunching}
                onClick={handleLaunchClick}
                className="holo-btn-primary min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
              >
                {isLaunching ? 'Starting…' : 'Start Study Session'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
