export const GAME_INTEGRATION_TYPE_IDS = [
  'standard_study',
  'study_session',
  'study_adventure',
  'independent',
] as const;

export type GameIntegrationType = (typeof GAME_INTEGRATION_TYPE_IDS)[number];

export type GameStudyContext = 'item' | 'session' | 'activity' | 'none';

export interface GameIntegrationDescriptor {
  readonly id: GameIntegrationType;
  readonly label: string;
  readonly studyContext: GameStudyContext;
  readonly minSupportedTypes: number;
  readonly maxSupportedTypes: number | null;
  readonly supportedTypePolicySummary: string;
  readonly ready: boolean;
}

export const GAME_INTEGRATION_DESCRIPTORS: readonly GameIntegrationDescriptor[] = Object.freeze([
  Object.freeze({
    id: 'standard_study',
    label: 'Standard Study Games',
    studyContext: 'item',
    minSupportedTypes: 1,
    maxSupportedTypes: 1,
    supportedTypePolicySummary: 'Built-in supports all seven active types; custom supports one active type.',
    ready: true,
  }),
  Object.freeze({
    id: 'study_session',
    label: 'Study Session Games',
    studyContext: 'session',
    minSupportedTypes: 1,
    maxSupportedTypes: null,
    supportedTypePolicySummary: 'Supports one or more active study item types across a session.',
    ready: false,
  }),
  Object.freeze({
    id: 'study_adventure',
    label: 'Study Adventure / RPG',
    studyContext: 'activity',
    minSupportedTypes: 1,
    maxSupportedTypes: null,
    supportedTypePolicySummary: 'Supports one or more active study item types inside adventure activities.',
    ready: false,
  }),
  Object.freeze({
    id: 'independent',
    label: 'Independent Games',
    studyContext: 'none',
    minSupportedTypes: 0,
    maxSupportedTypes: 0,
    supportedTypePolicySummary: 'Requires no study item types.',
    ready: false,
  }),
]);

const DESCRIPTOR_BY_ID: ReadonlyMap<GameIntegrationType, GameIntegrationDescriptor> = new Map(
  GAME_INTEGRATION_DESCRIPTORS.map((descriptor) => [descriptor.id, descriptor])
);

export function isGameIntegrationType(value: unknown): value is GameIntegrationType {
  return typeof value === 'string' && GAME_INTEGRATION_TYPE_IDS.some((id) => id === value);
}

export function parseGameIntegrationType(value: unknown): GameIntegrationType {
  if (!isGameIntegrationType(value)) {
    throw new Error(
      `Unsupported game integration type "${String(value ?? '')}". Use a compatible StudyVerse version.`
    );
  }
  return value;
}

export function resolveStoredGameIntegrationType(value: unknown): GameIntegrationType {
  if (value === undefined || value === null) {
    return 'standard_study';
  }
  return parseGameIntegrationType(value);
}

export function getGameIntegrationDescriptor(id: GameIntegrationType): GameIntegrationDescriptor {
  const validatedId = parseGameIntegrationType(id);
  const descriptor = DESCRIPTOR_BY_ID.get(validatedId);
  if (!descriptor) {
    throw new Error(
      `Unsupported game integration type "${validatedId}". Use a compatible StudyVerse version.`
    );
  }
  return descriptor;
}

export function isIntegrationTypeEnabled(id: unknown): id is GameIntegrationType {
  if (!isGameIntegrationType(id)) return false;
  return DESCRIPTOR_BY_ID.get(id)?.ready === true;
}

export function getEnabledGameIntegrationDescriptors(): readonly GameIntegrationDescriptor[] {
  return GAME_INTEGRATION_DESCRIPTORS.filter((descriptor) => descriptor.ready);
}

export function filterModulesByIntegrationType<T extends { game_type: GameIntegrationType }>(
  modules: readonly T[],
  integrationType: GameIntegrationType
): T[] {
  const validatedType = parseGameIntegrationType(integrationType);
  return modules.filter((mod) => mod.game_type === validatedType);
}
