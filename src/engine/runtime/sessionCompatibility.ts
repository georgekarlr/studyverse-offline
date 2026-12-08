import type {
  AnswerCheckMode,
  GameModuleRecord,
  SessionEncounterOption,
  SessionProgressionPolicy,
  SessionRequirements,
  StudyLayoutMode,
} from '../../types/study';

const ENCOUNTER_ORDER: readonly SessionEncounterOption[] = [
  'standard',
  'completion',
  'mastery',
];

const REQUIREMENT_KEYS = new Set([
  'progressionPolicy',
  'allowedEncounterModes',
  'defaultEncounterMode',
  'requiredCheckMode',
]);

export const CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS: SessionRequirements =
  Object.freeze<SessionRequirements>({
    progressionPolicy: 'continuous_only',
    allowedEncounterModes: ['completion', 'mastery'],
    defaultEncounterMode: 'completion',
    requiredCheckMode: 'after_answering',
  });

export function makeContinuousSessionRequirements(
  allowed: readonly ('completion' | 'mastery')[] = ['completion', 'mastery'],
  defaultMode?: 'completion' | 'mastery'
): SessionRequirements {
  const ordered = (['completion', 'mastery'] as const).filter((m) => allowed.includes(m));
  if (ordered.length === 0) {
    throw new Error('Continuous session requirements must allow at least one continuous mode.');
  }
  const chosenDefault = defaultMode ?? ordered[0];
  if (!ordered.includes(chosenDefault)) {
    throw new Error('Default encounter mode must be included in allowed continuous modes.');
  }
  return {
    progressionPolicy: 'continuous_only',
    allowedEncounterModes: [...ordered],
    defaultEncounterMode: chosenDefault,
    requiredCheckMode: 'after_answering',
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function parseSessionRequirements(value: unknown): SessionRequirements | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isPlainRecord(value)) {
    throw new Error('Invalid session requirements object.');
  }
  for (const key of Object.keys(value)) {
    if (!REQUIREMENT_KEYS.has(key)) {
      throw new Error(`Unexpected session requirement property "${key}".`);
    }
  }

  const progressionPolicy = value.progressionPolicy;
  if (progressionPolicy !== 'any' && progressionPolicy !== 'continuous_only') {
    throw new Error('Session progressionPolicy must be "any" or "continuous_only".');
  }

  const rawAllowed = value.allowedEncounterModes;
  if (!Array.isArray(rawAllowed) || rawAllowed.length === 0) {
    throw new Error('Session allowedEncounterModes must be a non-empty array.');
  }
  const seen = new Set<SessionEncounterOption>();
  for (const mode of rawAllowed) {
    if (mode !== 'standard' && mode !== 'completion' && mode !== 'mastery') {
      throw new Error(`Unsupported session encounter option "${String(mode)}".`);
    }
    if (seen.has(mode)) {
      throw new Error(`Duplicate session encounter option "${mode}".`);
    }
    seen.add(mode);
  }
  const allowedEncounterModes = ENCOUNTER_ORDER.filter((m) => seen.has(m));

  const defaultEncounterMode = value.defaultEncounterMode;
  if (
    defaultEncounterMode !== 'standard' &&
    defaultEncounterMode !== 'completion' &&
    defaultEncounterMode !== 'mastery'
  ) {
    throw new Error('Invalid session defaultEncounterMode.');
  }
  if (!seen.has(defaultEncounterMode)) {
    throw new Error('Session defaultEncounterMode must be listed in allowedEncounterModes.');
  }

  const requiredCheckMode = value.requiredCheckMode;
  if (requiredCheckMode !== undefined && requiredCheckMode !== 'after_answering') {
    throw new Error('Session requiredCheckMode may only be "after_answering".');
  }

  if (progressionPolicy === 'continuous_only') {
    if (seen.has('standard')) {
      throw new Error('Continuous-only session modules cannot allow "standard" progression.');
    }
    if (requiredCheckMode !== 'after_answering') {
      throw new Error('Continuous-only session modules must require "after_answering" checking.');
    }
    return {
      progressionPolicy,
      allowedEncounterModes,
      defaultEncounterMode,
      requiredCheckMode: 'after_answering',
    };
  }

  if (!seen.has('standard')) {
    throw new Error('Standard/any session modules must include "standard" in allowedEncounterModes.');
  }
  if (requiredCheckMode !== undefined) {
    throw new Error('Only continuous-only session modules may enforce requiredCheckMode.');
  }

  return {
    progressionPolicy,
    allowedEncounterModes,
    defaultEncounterMode,
  };
}

export function serializeSessionRequirements(
  requirements: SessionRequirements | null | undefined
): string | null {
  const normalized = parseSessionRequirements(requirements);
  return normalized ? JSON.stringify(normalized) : null;
}

export function sameSessionRequirements(
  a: SessionRequirements | null | undefined,
  b: SessionRequirements | null | undefined
): boolean {
  return serializeSessionRequirements(a) === serializeSessionRequirements(b);
}

export function resolveModuleSessionRequirements(
  module: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> | null | undefined
): SessionRequirements | null {
  if (!module || module.game_type !== 'study_session') return null;
  if (!module.session_requirements) return null;
  return parseSessionRequirements(module.session_requirements) ?? null;
}

export interface SessionSelectionDefaults {
  readonly checkMode: AnswerCheckMode;
  readonly encounterMode: SessionEncounterOption;
  readonly allowedCheckModes: readonly AnswerCheckMode[];
  readonly allowedEncounterModes: readonly SessionEncounterOption[];
  readonly requiresContinuousEncounter: boolean;
  readonly lockedCheckMode: AnswerCheckMode | null;
}

export function resolveSessionSelectionDefaults(options: {
  requirements?: SessionRequirements | null;
  currentCheckMode: AnswerCheckMode;
  currentEncounterMode?: SessionEncounterOption;
  preferDefault?: boolean;
}): SessionSelectionDefaults {
  const req = parseSessionRequirements(options.requirements) ?? null;
  const requiresContinuousEncounter = req?.progressionPolicy === 'continuous_only';
  const lockedCheckMode: AnswerCheckMode | null =
    req?.requiredCheckMode === 'after_answering' || requiresContinuousEncounter
      ? 'after_answering'
      : null;

  const allowedEncounterModes: readonly SessionEncounterOption[] = req
    ? req.allowedEncounterModes
    : ['standard', 'completion', 'mastery'];

  const fallbackEncounter = req ? req.defaultEncounterMode : 'standard';
  const candidateEncounter = options.currentEncounterMode ?? fallbackEncounter;
  const encounterMode: SessionEncounterOption = options.preferDefault
    ? fallbackEncounter
    : allowedEncounterModes.includes(candidateEncounter)
    ? candidateEncounter
    : fallbackEncounter;

  const allowedCheckModes: readonly AnswerCheckMode[] = lockedCheckMode
    ? [lockedCheckMode]
    : ['after_answering', 'review_at_end'];

  const checkMode: AnswerCheckMode =
    lockedCheckMode ?? (encounterMode !== 'standard' ? 'after_answering' : options.currentCheckMode);

  return {
    checkMode,
    encounterMode,
    allowedCheckModes,
    allowedEncounterModes,
    requiresContinuousEncounter,
    lockedCheckMode,
  };
}

export function validateSessionLaunchConfiguration(input: {
  module?: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> | null;
  layout: StudyLayoutMode;
  checkMode: AnswerCheckMode;
  encounterMode: SessionEncounterOption;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.module) {
    if (input.encounterMode !== 'standard') {
      return { ok: false, reason: 'Select a compatible session game for continuous encounters.' };
    }
    return { ok: true };
  }

  if (input.module.game_type !== 'study_session') {
    return { ok: false, reason: 'Selected module is not a Study Session game.' };
  }

  if (input.layout !== 'one_at_a_time') {
    return { ok: false, reason: 'Session games require one item at a time. Paper Mode uses Study Standard.' };
  }

  let requirements: SessionRequirements | null;
  try {
    requirements = resolveModuleSessionRequirements(input.module);
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Invalid session requirements metadata.',
    };
  }

  if (requirements) {
    if (!requirements.allowedEncounterModes.includes(input.encounterMode)) {
      return {
        ok: false,
        reason:
          requirements.progressionPolicy === 'continuous_only'
            ? 'This session game requires a supported continuous encounter progression mode.'
            : 'Selected progression mode is not supported by this session game.',
      };
    }
    if (
      (requirements.progressionPolicy === 'continuous_only' ||
        requirements.requiredCheckMode === 'after_answering') &&
      input.checkMode !== 'after_answering'
    ) {
      return {
        ok: false,
        reason: 'This session game requires Check after answering.',
      };
    }
  }

  if (input.encounterMode !== 'standard' && input.checkMode !== 'after_answering') {
    return { ok: false, reason: 'Select Check after answering to use this progression.' };
  }

  return { ok: true };
}

export type StandaloneSessionModeValue =
  | 'review_at_end'
  | 'after_answering'
  | 'encounter_completion'
  | 'encounter_mastery';

export interface StandaloneSessionModeOption {
  readonly value: StandaloneSessionModeValue;
  readonly label: string;
  readonly checkMode: AnswerCheckMode;
  readonly encounterMode?: 'completion' | 'mastery';
  readonly repeatIncorrect: boolean;
}

const STANDALONE_OPTION_MAP: Record<StandaloneSessionModeValue, StandaloneSessionModeOption> = {
  review_at_end: {
    value: 'review_at_end',
    label: 'Review at End',
    checkMode: 'review_at_end',
    repeatIncorrect: false,
  },
  after_answering: {
    value: 'after_answering',
    label: 'After Answering',
    checkMode: 'after_answering',
    repeatIncorrect: false,
  },
  encounter_completion: {
    value: 'encounter_completion',
    label: 'Continuous Completion (compatible games)',
    checkMode: 'after_answering',
    encounterMode: 'completion',
    repeatIncorrect: true,
  },
  encounter_mastery: {
    value: 'encounter_mastery',
    label: 'Continuous Mastery (compatible games)',
    checkMode: 'after_answering',
    encounterMode: 'mastery',
    repeatIncorrect: false,
  },
};

export function getStandaloneSessionModeOptions(
  requirements?: SessionRequirements | null
): {
  options: StandaloneSessionModeOption[];
  defaultValue: StandaloneSessionModeValue;
  requiresContinuousEncounter: boolean;
} {
  const req = parseSessionRequirements(requirements) ?? null;
  if (!req) {
    return {
      options: [
        STANDALONE_OPTION_MAP.review_at_end,
        STANDALONE_OPTION_MAP.after_answering,
        STANDALONE_OPTION_MAP.encounter_completion,
        STANDALONE_OPTION_MAP.encounter_mastery,
      ],
      defaultValue: 'review_at_end',
      requiresContinuousEncounter: false,
    };
  }

  const options: StandaloneSessionModeOption[] = [];
  if (req.allowedEncounterModes.includes('standard')) {
    if (req.requiredCheckMode !== 'after_answering') {
      options.push(STANDALONE_OPTION_MAP.review_at_end);
    }
    options.push(STANDALONE_OPTION_MAP.after_answering);
  }
  if (req.allowedEncounterModes.includes('completion')) {
    options.push({
      ...STANDALONE_OPTION_MAP.encounter_completion,
      label:
        req.progressionPolicy === 'continuous_only'
          ? 'Continuous Completion'
          : STANDALONE_OPTION_MAP.encounter_completion.label,
    });
  }
  if (req.allowedEncounterModes.includes('mastery')) {
    options.push({
      ...STANDALONE_OPTION_MAP.encounter_mastery,
      label:
        req.progressionPolicy === 'continuous_only'
          ? 'Continuous Mastery'
          : STANDALONE_OPTION_MAP.encounter_mastery.label,
    });
  }

  const defaultValue: StandaloneSessionModeValue =
    req.defaultEncounterMode === 'completion'
      ? 'encounter_completion'
      : req.defaultEncounterMode === 'mastery'
      ? 'encounter_mastery'
      : req.requiredCheckMode === 'after_answering'
      ? 'after_answering'
      : 'review_at_end';

  return {
    options,
    defaultValue,
    requiresContinuousEncounter: req.progressionPolicy === 'continuous_only',
  };
}

export function resolveStandaloneSessionLaunchMode(
  requestedValue: string,
  requirements?: SessionRequirements | null
): StandaloneSessionModeOption {
  const { options, defaultValue } = getStandaloneSessionModeOptions(requirements);
  return (
    options.find((opt) => opt.value === requestedValue) ??
    options.find((opt) => opt.value === defaultValue) ??
    options[0]
  );
}

export type SessionProgressionPresetId =
  | 'default'
  | 'continuous_completion_and_mastery'
  | 'continuous_completion_only'
  | 'continuous_mastery_only';

export function sessionRequirementsToPresetId(
  requirements?: SessionRequirements | null
): SessionProgressionPresetId {
  const req = parseSessionRequirements(requirements);
  if (!req || req.progressionPolicy === 'any') return 'default';
  const hasCompletion = req.allowedEncounterModes.includes('completion');
  const hasMastery = req.allowedEncounterModes.includes('mastery');
  if (hasCompletion && hasMastery) return 'continuous_completion_and_mastery';
  if (hasCompletion) return 'continuous_completion_only';
  return 'continuous_mastery_only';
}

export function sessionRequirementsFromPresetId(
  preset: SessionProgressionPresetId
): SessionRequirements | undefined {
  switch (preset) {
    case 'default':
      return undefined;
    case 'continuous_completion_and_mastery':
      return makeContinuousSessionRequirements(['completion', 'mastery'], 'completion');
    case 'continuous_completion_only':
      return makeContinuousSessionRequirements(['completion'], 'completion');
    case 'continuous_mastery_only':
      return makeContinuousSessionRequirements(['mastery'], 'mastery');
  }
}

export type SessionProgressionPolicyLabel = SessionProgressionPolicy;
