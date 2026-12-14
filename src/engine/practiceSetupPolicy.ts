import type {
  AnswerCheckMode,
  GameModuleRecord,
  PracticeLaunchConfig,
  SessionEncounterOption,
  SessionRequirements,
  StudyItemType,
  StudyLayoutMode,
  StudyModeType,
  StudyQueueItem,
} from '../types/study';
import {
  resolveEffectiveSessionPolicy,
  resolveModuleSessionRequirements,
  resolveSessionSelectionDefaults,
  type EffectiveSessionPolicy,
  type SessionSelectionDefaults,
} from './runtime/sessionCompatibility';
import { sessionGameEligibility } from './runtime/sessionEligibility';
import { validateSessionSupportedTypes } from './runtime/sessionAuthoring';
import { isSessionFrameworkSupported } from './runtime/sessionFrameworkPolicy';
import { assertSessionRunnableRecord } from './runtime/sessionSourceValidation';
import {isManagedSelectionProjection} from '../marketplace/selection';

export type PracticeExperienceKind = 'standard' | 'session_game';

export const NEUTRAL_SESSION_GAME_ITEMS_PER_PAGE = 5;
export const NEUTRAL_SESSION_GAME_TIMER_SECONDS = 300;

export interface StandardPracticeDraft {
  layout: StudyLayoutMode;
  itemsPerPage: number;
  checkMode: AnswerCheckMode;
  showCorrectAnswer: boolean;
  repeatIncorrect: boolean;
  timerEnabled: boolean;
  timerMinutes: number;
}

export interface SessionGamePracticeDraft {
  sessionModuleId: string;
  encounterMode: SessionEncounterOption;
  checkMode: AnswerCheckMode;
  showCorrectAnswer: boolean;
  repeatIncorrect: boolean;
}

export interface PracticeContentDraft {
  selectedSetIds: string[];
  mode: StudyModeType;
  shuffle: boolean;
  queue: StudyQueueItem[];
}

export interface SessionGameCandidateAssessment {
  readonly module: GameModuleRecord;
  readonly valid: boolean;
  readonly reason?: string;
  readonly supportedTypes: StudyItemType[];
  readonly requirements: SessionRequirements | null;
  readonly policy: EffectiveSessionPolicy | null;
  readonly incompatibleIncludedCount: number;
  readonly missingTypes: StudyItemType[];
}

export interface EffectivePracticeResolution {
  readonly experience: PracticeExperienceKind;
  readonly includedEntries: StudyQueueItem[];
  readonly excludedEntries: StudyQueueItem[];
  readonly incompatibleIncludedEntries: StudyQueueItem[];
  readonly incompatibleTypes: StudyItemType[];
  readonly selectedSessionModule: GameModuleRecord | null;
  readonly candidateAssessment: SessionGameCandidateAssessment | null;
  readonly selectionDefaults: SessionSelectionDefaults | null;
  readonly effectivePolicy: EffectiveSessionPolicy | null;
  readonly effectiveLayout: StudyLayoutMode;
  readonly effectiveItemsPerPage: number;
  readonly effectiveShuffle: boolean;
  readonly effectiveCheckMode: AnswerCheckMode;
  readonly effectiveShowCorrectAnswer: boolean;
  readonly effectiveRepeatIncorrect: boolean;
  readonly effectiveEncounterMode: SessionEncounterOption;
  readonly effectiveTimerEnabled: boolean;
  readonly effectiveTimerSeconds: number;
  readonly isContinuousEncounter: boolean;
  readonly isMasteryMode: boolean;
  readonly isLegacyNormalGame: boolean;
  readonly canCustomizeProgression: boolean;
  readonly canCustomizeCheckMode: boolean;
  readonly canShowRepeatIncorrect: boolean;
  readonly gameAssignedCount: number;
  readonly step1Valid: boolean;
  readonly step1Error: string | null;
  readonly step2Valid: boolean;
  readonly step2Error: string | null;
  readonly step3Valid: boolean;
  readonly step3Error: string | null;
  readonly canLaunch: boolean;
  readonly launchError: string | null;
  readonly launchConfig: PracticeLaunchConfig | null;
}

/**
 * Assess whether a registered session game module is intrinsically valid and ready
 * independent of Paper Mode layout or currently selected study queue items.
 */
export function assessSessionGameCandidate(
  module: GameModuleRecord,
  includedEntries: readonly StudyQueueItem[],
  assetBearingIds: readonly string[] = []
): SessionGameCandidateAssessment {
  const hasAssets = assetBearingIds.includes(module.id);
  let supportedTypes: StudyItemType[] = [];

  if (
    !module ||
    module.id === 'standard' ||
    module.game_type !== 'study_session' ||
    module.is_builtin ||
    !module.installed ||
    !isSessionFrameworkSupported(module.framework) ||
    module.portable_package !== undefined
  ) {
    return {
      module,
      valid: false,
      reason: 'Choose an installed, compatible session game.',
      supportedTypes,
      requirements: null,
      policy: null,
      incompatibleIncludedCount: 0,
      missingTypes: [],
    };
  }

  if (hasAssets && (module.is_compiled_app || module.framework !== 'vanilla')) {
    return {
      module,
      valid: false,
      reason: 'Choose an installed, compatible session game.',
      supportedTypes,
      requirements: null,
      policy: null,
      incompatibleIncludedCount: 0,
      missingTypes: [],
    };
  }

  let requirements: SessionRequirements | null = null;
  let policy: EffectiveSessionPolicy | null = null;
  try {
    requirements = resolveModuleSessionRequirements(module);
    policy = resolveEffectiveSessionPolicy(requirements, 'selected_session');
  } catch (err) {
    return {
      module,
      valid: false,
      reason:
        err instanceof Error
          ? err.message
          : 'The session game has invalid progression requirements metadata.',
      supportedTypes,
      requirements: null,
      policy: null,
      incompatibleIncludedCount: 0,
      missingTypes: [],
    };
  }

  if (module.is_compiled_app) {
    try {
      if(!isManagedSelectionProjection(module))assertSessionRunnableRecord(module);
    } catch {
      return {
        module,
        valid: false,
        reason: 'The compiled session game is invalid or its metadata does not match.',
        supportedTypes,
        requirements,
        policy,
        incompatibleIncludedCount: 0,
        missingTypes: [],
      };
    }
  } else if (module.compiled_html !== undefined || !module.source_code.trim()) {
    return {
      module,
      valid: false,
      reason: 'Choose an installed, compatible session game.',
      supportedTypes,
      requirements,
      policy,
      incompatibleIncludedCount: 0,
      missingTypes: [],
    };
  }

  try {
    supportedTypes = validateSessionSupportedTypes(module.supported_types);
  } catch {
    return {
      module,
      valid: false,
      reason: 'This game has invalid supported study item types.',
      supportedTypes: [],
      requirements,
      policy,
      incompatibleIncludedCount: 0,
      missingTypes: [],
    };
  }

  const supportedSet = new Set<StudyItemType>(supportedTypes);
  const incompatible = includedEntries.filter((entry) => !supportedSet.has(entry.item.item_type));
  const missingTypes = Array.from(new Set(incompatible.map((entry) => entry.item.item_type)));

  return {
    module,
    valid: true,
    supportedTypes,
    requirements,
    policy,
    incompatibleIncludedCount: incompatible.length,
    missingTypes,
  };
}

/**
 * Derive initial defaults when selecting a Session Game candidate in Step 1.
 */
export function deriveSessionDraftDefaultsForModule(
  module: GameModuleRecord,
  currentDraft: SessionGamePracticeDraft
): SessionGamePracticeDraft {
  try {
    const requirements = resolveModuleSessionRequirements(module);
    const defaults = resolveSessionSelectionDefaults({
      requirements,
      context: 'selected_session',
      currentCheckMode: currentDraft.checkMode,
      preferDefault: true,
    });
    return {
      ...currentDraft,
      sessionModuleId: module.id,
      encounterMode: defaults.encounterMode,
      checkMode: defaults.checkMode,
    };
  } catch {
    return {
      ...currentDraft,
      sessionModuleId: module.id,
      encounterMode: 'completion',
      checkMode: 'after_answering',
    };
  }
}

/**
 * Resolve effective session configuration, step validity, compatibility warnings,
 * and normalized PracticeLaunchConfig without mutating either draft.
 */
export function resolveEffectivePracticeConfig(input: {
  experience: PracticeExperienceKind;
  content: PracticeContentDraft;
  standardDraft: StandardPracticeDraft;
  sessionDraft: SessionGamePracticeDraft;
  sessionProjects: readonly GameModuleRecord[];
  sessionAssetBearingIds?: readonly string[];
}): EffectivePracticeResolution {
  const {
    experience,
    content,
    standardDraft,
    sessionDraft,
    sessionProjects,
    sessionAssetBearingIds = [],
  } = input;

  const includedEntries = content.queue.filter((q) => q.included);
  const excludedEntries = content.queue.filter((q) => !q.included);
  const effectiveShuffle = content.mode === 'mixed_practice' ? true : content.shuffle;

  if (experience === 'standard') {
    const effectiveLayout = standardDraft.layout;
    const effectiveItemsPerPage =
      effectiveLayout === 'paper_mode' ? standardDraft.itemsPerPage : NEUTRAL_SESSION_GAME_ITEMS_PER_PAGE;
    const effectiveTimerEnabled = standardDraft.timerEnabled;
    const effectiveTimerSeconds = Math.max(60, Math.round(standardDraft.timerMinutes * 60) || 60);
    const hasValidQueue =
      includedEntries.length > 0 &&
      !includedEntries.some((q) => q.item.item_type !== q.item.data.item_type) &&
      new Set(includedEntries.map((q) => q.queueKey)).size === includedEntries.length;

    const step2Error =
      includedEntries.length === 0
        ? 'Include at least one study item to continue.'
        : !hasValidQueue
        ? 'The included study queue contains invalid or duplicate items.'
        : null;

    const launchConfig: PracticeLaunchConfig | null = step2Error
      ? null
      : {
          mode: content.mode,
          queue: includedEntries,
          shuffle: effectiveShuffle,
          layout: effectiveLayout,
          itemsPerPage: effectiveItemsPerPage,
          checkMode: standardDraft.checkMode,
          showCorrectAnswer: standardDraft.showCorrectAnswer,
          repeatIncorrect: standardDraft.repeatIncorrect,
          timerEnabled: effectiveTimerEnabled,
          timerSeconds: effectiveTimerSeconds,
        };

    return {
      experience,
      includedEntries,
      excludedEntries,
      incompatibleIncludedEntries: [],
      incompatibleTypes: [],
      selectedSessionModule: null,
      candidateAssessment: null,
      selectionDefaults: null,
      effectivePolicy: null,
      effectiveLayout,
      effectiveItemsPerPage,
      effectiveShuffle,
      effectiveCheckMode: standardDraft.checkMode,
      effectiveShowCorrectAnswer: standardDraft.showCorrectAnswer,
      effectiveRepeatIncorrect: standardDraft.repeatIncorrect,
      effectiveEncounterMode: 'standard',
      effectiveTimerEnabled,
      effectiveTimerSeconds,
      isContinuousEncounter: false,
      isMasteryMode: false,
      isLegacyNormalGame: false,
      canCustomizeProgression: false,
      canCustomizeCheckMode: true,
      canShowRepeatIncorrect: true,
      gameAssignedCount: includedEntries.filter((e) => e.moduleId !== 'standard').length,
      step1Valid: true,
      step1Error: null,
      step2Valid: step2Error === null,
      step2Error,
      step3Valid: true,
      step3Error: null,
      canLaunch: step2Error === null,
      launchError: step2Error,
      launchConfig,
    };
  }

  // Whole-session game path
  const selectedSessionModule =
    sessionProjects.find((m) => m.id === sessionDraft.sessionModuleId) ?? null;

  const candidateAssessment = selectedSessionModule
    ? assessSessionGameCandidate(selectedSessionModule, includedEntries, sessionAssetBearingIds)
    : null;

  const step1Error = !sessionDraft.sessionModuleId
    ? 'Select an installed Study Session game to continue, or choose Study Standard.'
    : !selectedSessionModule
    ? 'The selected Study Session game is missing or uninstalled.'
    : candidateAssessment && !candidateAssessment.valid
    ? candidateAssessment.reason ?? 'The selected session game cannot be launched.'
    : null;

  const selectionDefaults =
    selectedSessionModule && candidateAssessment?.valid
      ? resolveSessionSelectionDefaults({
          requirements: candidateAssessment.requirements,
          context: 'selected_session',
          currentCheckMode: sessionDraft.checkMode,
          currentEncounterMode: sessionDraft.encounterMode,
        })
      : null;

  const effectiveEncounterMode = selectionDefaults?.encounterMode ?? 'completion';
  const effectiveCheckMode = selectionDefaults?.checkMode ?? 'after_answering';
  const isMasteryMode = effectiveEncounterMode === 'mastery';
  const isContinuousEncounter = effectiveEncounterMode !== 'standard';
  const isLegacyNormalGame =
    candidateAssessment?.policy?.isExplicitLegacyNormal === true && !isContinuousEncounter;

  const effectiveRepeatIncorrect = isMasteryMode ? false : sessionDraft.repeatIncorrect;

  const supportedSet = new Set<StudyItemType>(candidateAssessment?.supportedTypes ?? []);
  const incompatibleIncludedEntries =
    candidateAssessment?.valid
      ? includedEntries.filter((entry) => !supportedSet.has(entry.item.item_type))
      : [];
  const incompatibleTypes = Array.from(
    new Set(incompatibleIncludedEntries.map((entry) => entry.item.item_type))
  );

  // Validate against single source of truth (forcing effective layout 'one_at_a_time')
  const runtimeEligibility =
    selectedSessionModule && candidateAssessment?.valid
      ? sessionGameEligibility(
          selectedSessionModule,
          includedEntries,
          'one_at_a_time',
          sessionAssetBearingIds,
          {
            checkMode: effectiveCheckMode,
            encounterMode: effectiveEncounterMode,
            metadataOnlySelection: isManagedSelectionProjection(selectedSessionModule),
          }
        )
      : null;

  let step2Error: string | null = null;
  if (step1Error) {
    step2Error = step1Error;
  } else if (includedEntries.length === 0) {
    step2Error = 'Include at least one study item to continue.';
  } else if (incompatibleIncludedEntries.length > 0) {
    step2Error = `${selectedSessionModule?.name ?? 'This game'} does not support every included item type.`;
  } else if (runtimeEligibility && !runtimeEligibility.ok) {
    step2Error = runtimeEligibility.reason;
  }

  let step3Error: string | null = null;
  if (!step1Error && selectionDefaults) {
    if (!selectionDefaults.allowedEncounterModes.includes(effectiveEncounterMode)) {
      step3Error = 'Selected progression mode is not supported by this session game.';
    } else if (
      (effectiveEncounterMode !== 'standard' || selectionDefaults.lockedCheckMode === 'after_answering') &&
      effectiveCheckMode !== 'after_answering'
    ) {
      step3Error = 'This session game requires Check after answering.';
    }
  }

  const launchError = step1Error ?? step2Error ?? step3Error ?? null;
  const launchConfig: PracticeLaunchConfig | null =
    launchError || !selectedSessionModule
      ? null
      : normalizeSessionGameLaunchConfig({
          sessionModuleId: selectedSessionModule.id,
          encounterMode: effectiveEncounterMode === 'standard' ? undefined : effectiveEncounterMode,
          mode: content.mode,
          queue: includedEntries,
          shuffle: effectiveShuffle,
          layout: 'one_at_a_time',
          itemsPerPage: NEUTRAL_SESSION_GAME_ITEMS_PER_PAGE,
          checkMode: effectiveCheckMode,
          showCorrectAnswer: sessionDraft.showCorrectAnswer,
          repeatIncorrect: effectiveRepeatIncorrect,
          timerEnabled: false,
          timerSeconds: NEUTRAL_SESSION_GAME_TIMER_SECONDS,
        });

  return {
    experience,
    includedEntries,
    excludedEntries,
    incompatibleIncludedEntries,
    incompatibleTypes,
    selectedSessionModule,
    candidateAssessment,
    selectionDefaults,
    effectivePolicy: candidateAssessment?.policy ?? null,
    effectiveLayout: 'one_at_a_time',
    effectiveItemsPerPage: NEUTRAL_SESSION_GAME_ITEMS_PER_PAGE,
    effectiveShuffle,
    effectiveCheckMode,
    effectiveShowCorrectAnswer: sessionDraft.showCorrectAnswer,
    effectiveRepeatIncorrect,
    effectiveEncounterMode,
    effectiveTimerEnabled: false,
    effectiveTimerSeconds: NEUTRAL_SESSION_GAME_TIMER_SECONDS,
    isContinuousEncounter,
    isMasteryMode,
    isLegacyNormalGame,
    canCustomizeProgression: (selectionDefaults?.allowedEncounterModes.length ?? 0) > 1,
    canCustomizeCheckMode:
      selectionDefaults !== null &&
      selectionDefaults.lockedCheckMode === null &&
      selectionDefaults.allowedCheckModes.length > 1,
    canShowRepeatIncorrect: !isMasteryMode,
    gameAssignedCount: includedEntries.length,
    step1Valid: step1Error === null,
    step1Error,
    step2Valid: step2Error === null,
    step2Error,
    step3Valid: step3Error === null,
    step3Error,
    canLaunch: launchError === null && launchConfig !== null,
    launchError,
    launchConfig,
  };
}

/**
 * Normalize a new Session Game launch config at the wizard/launch boundary:
 * forces one_at_a_time layout, neutral itemsPerPage, untimed policy for new launches,
 * and repeatIncorrect: false for Mastery. Legacy timed callers (not newly configured)
 * retain timer settings when preserveLegacyTimer is true.
 */
export function normalizeSessionGameLaunchConfig(
  config: PracticeLaunchConfig,
  options?: { preserveLegacyTimer?: boolean }
): PracticeLaunchConfig {
  if (!config.sessionModuleId) return config;
  const isMastery = config.encounterMode === 'mastery';
  const keepLegacyTimer = Boolean(options?.preserveLegacyTimer) && config.timerEnabled;
  return {
    ...config,
    layout: 'one_at_a_time',
    itemsPerPage: NEUTRAL_SESSION_GAME_ITEMS_PER_PAGE,
    repeatIncorrect: isMastery ? false : Boolean(config.repeatIncorrect),
    timerEnabled: keepLegacyTimer ? true : false,
    timerSeconds: keepLegacyTimer
      ? Math.max(1, Math.floor(config.timerSeconds) || NEUTRAL_SESSION_GAME_TIMER_SECONDS)
      : NEUTRAL_SESSION_GAME_TIMER_SECONDS,
  };
}

export function describeSessionProgressionOption(mode: SessionEncounterOption): string {
  switch (mode) {
    case 'completion':
      return 'Completion';
    case 'mastery':
      return 'Mastery';
    case 'standard':
      return 'Normal (legacy)';
  }
}

export function describeSessionSupportedProgression(policy: EffectiveSessionPolicy | null): string {
  if (!policy) return 'Continuous Completion, Mastery';
  return policy.allowedEncounterModes.map(describeSessionProgressionOption).join(' · ');
}
