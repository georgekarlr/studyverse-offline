import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { GAME_FRAMEWORKS, type GameFrameworkInfo } from './frameworkCompiler';
import {
  getGameIntegrationDescriptor,
  isGameIntegrationType,
  isIntegrationTypeEnabled,
  type GameIntegrationDescriptor,
  type GameIntegrationType,
} from './gameIntegrationTypes';
import { generateModuleStarterFiles } from './multiFileBundler';
import {SESSION_FRAMEWORKS} from './runtime/sessionFrameworkPolicy';
import {createSessionStarter,validateSessionSupportedTypes} from './runtime/sessionAuthoring';
import {ADVENTURE_FRAMEWORKS} from './runtime/adventureFrameworkPolicy';
import {createAdventureStarter,validateAdventureSupportedTypes} from './runtime/adventureAuthoring';
import {INDEPENDENT_FRAMEWORKS} from './runtime/independentFrameworkPolicy';
import {createIndependentStarter,validateIndependentSupportedTypes} from './runtime/independentAuthoring';
import {
  ACTIVE_STUDY_ITEM_TYPES,
  isActiveStudyItemType,
  type CanonicalStudyItem,
  type GameFrameworkId,
  type GameModuleFile,
  type GameModuleRecord,
  type StudyItemType,
} from '../types/study';

export interface StandardStudyIdePolicy {
  readonly id: 'standard_study';
  readonly descriptor: GameIntegrationDescriptor;
  readonly headerSubtitle: string;
  readonly wizardMode: 'single_item_type';
  readonly frameworks: readonly GameFrameworkInfo[];
  readonly defaultFramework: GameFrameworkId;
  readonly defaultSupportedType: StudyItemType;
  readonly defaultModuleName: string;
  readonly defaultBundleName: string;
  readonly defaultDescription: string;
  readonly step2Subtitle: string;
  readonly emptyStateDescription: string;
  readonly installTargetLabel: string;
  buildStarterProject(framework: GameFrameworkId, supportedType: StudyItemType): {
    entryFile: string;
    files: GameModuleFile[];
  };
  getSampleItem(supportedType: StudyItemType): CanonicalStudyItem;
  formatSupportedTypesSummary(
    types: readonly StudyItemType[],
    formatTypeLabel: (type: StudyItemType) => string
  ): string;
  inspectStoredModuleForEditing(
    mod: Pick<GameModuleRecord, 'name' | 'supported_types'>
  ): {
    compatible: boolean;
    primaryType: StudyItemType;
    warningMessage: string | null;
  };
}

export type GameIdePolicy = StandardStudyIdePolicy;

/** Session authoring policy. Shared pickers/editor consume this
 * contract, not the Standard per-item runtime metadata. */
export const SESSION_STUDY_IDE_POLICY={
  id:'study_session' as const,
  descriptor:getGameIntegrationDescriptor('study_session'),
  headerSubtitle:'Build continuous multi-item games offline. StudyVerse owns grading, timing and records.',
  wizardMode:'multiple_item_types' as const,
  frameworks:SESSION_FRAMEWORKS,
  defaultFramework:'vanilla' as const,
  defaultSupportedTypes:['multiple_choice'] as readonly StudyItemType[],
  defaultModuleName:'Custom Session Game',
  step2Subtitle:'Choose one or more distinct active study item types that this game supports.',
  validateSupportedTypes:validateSessionSupportedTypes,
  buildStarterProject:createSessionStarter,
};

/** Adventure authoring policy for persistent RPG / exploration worlds. */
export const ADVENTURE_STUDY_IDE_POLICY = {
  id: 'study_adventure' as const,
  descriptor: getGameIntegrationDescriptor('study_adventure'),
  headerSubtitle:
    'Build persistent adventure & RPG worlds with versioned local saves and host-controlled study activities.',
  wizardMode: 'multiple_item_types' as const,
  frameworks: ADVENTURE_FRAMEWORKS,
  defaultFramework: 'vanilla' as const,
  defaultSupportedTypes: ['multiple_choice', 'flashcard'] as readonly StudyItemType[],
  defaultModuleName: 'Custom Study Adventure',
  defaultStateVersion: 1,
  step2Subtitle:
    'Choose the study item types your world can present as activities and declare its save schema version.',
  validateSupportedTypes: validateAdventureSupportedTypes,
  buildStarterProject: createAdventureStarter,
};

/** Study-free authoring policy for self-contained Independent games. */
export const INDEPENDENT_STUDY_IDE_POLICY = {
  id: 'independent' as const,
  descriptor: getGameIntegrationDescriptor('independent'),
  headerSubtitle:
    'Build self-contained, study-free offline games with optional versioned local save checkpoints.',
  wizardMode: 'no_study_items' as const,
  frameworks: INDEPENDENT_FRAMEWORKS,
  defaultFramework: 'vanilla' as const,
  defaultSupportedTypes: [] as readonly StudyItemType[],
  defaultModuleName: 'Custom Independent Game',
  defaultStateVersion: 1,
  step2Subtitle:
    'Independent games run without any study set or item types. Optionally configure your local save schema version.',
  validateSupportedTypes: validateIndependentSupportedTypes,
  buildStarterProject: createIndependentStarter,
};

const CANONICAL_SAMPLE_MAP = new Map<StudyItemType, CanonicalStudyItem>(
  CANONICAL_SEED_FIXTURE.items.map((item) => [item.item_type, item])
);

const FALLBACK_SAMPLE_ITEM: CanonicalStudyItem =
  CANONICAL_SAMPLE_MAP.get('multiple_choice') ?? CANONICAL_SEED_FIXTURE.items[0];

export function validateModuleAuthoringSupportedTypes(
  integrationType: GameIntegrationType,
  supportedTypes: unknown
): { ok: true; supportedTypes: StudyItemType[] } | { ok: false; error: string } {
  if (!isIntegrationTypeEnabled(integrationType)) {
    return {
      ok: false,
      error: `Unsupported game integration type "${String(integrationType)}". Choose an enabled game category.`,
    };
  }

  if(integrationType==='study_session'){
    try{return {ok:true,supportedTypes:validateSessionSupportedTypes(supportedTypes)};}
    catch(error){return {ok:false,error:error instanceof Error?error.message:'Invalid session supported types.'};}
  }
  if (integrationType === 'study_adventure') {
    try {
      return { ok: true, supportedTypes: validateAdventureSupportedTypes(supportedTypes) };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid adventure supported types.',
      };
    }
  }
  if (integrationType === 'independent') {
    try {
      return { ok: true, supportedTypes: validateIndependentSupportedTypes(supportedTypes) };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid independent supported types.',
      };
    }
  }

  if (!Array.isArray(supportedTypes)) {
    return {
      ok: false,
      error: 'Choose a valid list of supported study item types.',
    };
  }

  for (const entry of supportedTypes) {
    if (!isActiveStudyItemType(entry)) {
      return {
        ok: false,
        error: `Unsupported or retired study item type "${String(entry ?? '')}". Only the ${ACTIVE_STUDY_ITEM_TYPES.length} active StudyVerse item types can be authored.`,
      };
    }
  }

  const descriptor = getGameIntegrationDescriptor(integrationType);
  if (supportedTypes.length < descriptor.minSupportedTypes) {
    return {
      ok: false,
      error: `${descriptor.label} require at least ${descriptor.minSupportedTypes} active study item type.`,
    };
  }

  if (descriptor.maxSupportedTypes !== null && supportedTypes.length > descriptor.maxSupportedTypes) {
    return {
      ok: false,
      error: `${descriptor.label} custom modules support at most ${descriptor.maxSupportedTypes} active study item type (received ${supportedTypes.length}).`,
    };
  }

  return {
    ok: true,
    supportedTypes: [...supportedTypes],
  };
}

export function assertValidModuleAuthoringSupportedTypes(
  integrationType: GameIntegrationType,
  supportedTypes: unknown
): StudyItemType[] {
  const result = validateModuleAuthoringSupportedTypes(integrationType, supportedTypes);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.supportedTypes;
}

export function formatActiveSupportedTypesSummary(
  types: readonly StudyItemType[],
  formatTypeLabel: (type: StudyItemType) => string
): string {
  const activeCount = ACTIVE_STUDY_ITEM_TYPES.length;
  if (
    types.length === activeCount &&
    ACTIVE_STUDY_ITEM_TYPES.every((activeType) => types.includes(activeType))
  ) {
    return `All ${activeCount} Active Study Item Types`;
  }
  if (types.length === 0) {
    return 'None';
  }
  return types.map(formatTypeLabel).join(', ');
}

export const STANDARD_STUDY_IDE_POLICY: StandardStudyIdePolicy = {
  id: 'standard_study',
  descriptor: getGameIntegrationDescriptor('standard_study'),
  headerSubtitle:
    'Build multi-file single-item custom game modules offline for a chosen web framework and StudyVerse item type.',
  wizardMode: 'single_item_type',
  frameworks: GAME_FRAMEWORKS,
  defaultFramework: 'vanilla',
  defaultSupportedType: 'multiple_choice',
  defaultModuleName: 'Custom Study Game',
  defaultBundleName: 'Custom Bundle',
  defaultDescription: 'Custom interactive game module built in the StudyVerse IDE.',
  step2Subtitle: 'Choose the 1 active StudyVerse item format this game module is built for.',
  emptyStateDescription:
    'Choose a web framework, pick one active study item type, and write multi-file scripts, styles, and JSON configs in the offline IDE.',
  installTargetLabel: 'Study Standard',

  buildStarterProject(framework, supportedType) {
    return generateModuleStarterFiles(framework, supportedType);
  },

  getSampleItem(supportedType) {
    return CANONICAL_SAMPLE_MAP.get(supportedType) ?? FALLBACK_SAMPLE_ITEM;
  },

  formatSupportedTypesSummary(types, formatTypeLabel) {
    return formatActiveSupportedTypesSummary(types, formatTypeLabel);
  },

  inspectStoredModuleForEditing(mod) {
    const activeTypes = mod.supported_types.filter(isActiveStudyItemType);
    const primaryType = activeTypes[0] ?? 'multiple_choice';
    if (activeTypes.length === 1) {
      return {
        compatible: true,
        primaryType,
        warningMessage: null,
      };
    }
    if (activeTypes.length > 1) {
      return {
        compatible: false,
        primaryType,
        warningMessage: `"${mod.name}" currently supports ${activeTypes.length} Study Item types. The Standard Game Module IDE edits one item type at a time; saving from the IDE will update it to a single type (${primaryType}), while Cancel preserves the stored module unchanged.`,
      };
    }
    return {
      compatible: false,
      primaryType,
      warningMessage: `"${mod.name}" has no active Study Item type metadata. Opening it in the IDE defaults the editor draft to ${primaryType}, while the stored module remains unchanged until you save.`,
    };
  },
};

export function tryGetGameIdePolicy(
  integrationType: unknown
): { ok: true; policy: GameIdePolicy } | { ok: false; error: string } {
  if (!isGameIntegrationType(integrationType)) {
    return {
      ok: false,
      error: `Unsupported game integration type "${String(integrationType ?? '')}". Use an enabled category such as Standard Study Games.`,
    };
  }

  // The Standard IDE accessor stays typed to the single-item contract.
  if(integrationType==='study_session'&&isIntegrationTypeEnabled(integrationType))return {ok:false,error:'Study Session Games use the separate session authoring policy.'};
  if(integrationType==='study_adventure'&&isIntegrationTypeEnabled(integrationType))return {ok:false,error:'Study Adventure / RPG uses the separate adventure authoring policy.'};
  if(integrationType==='independent'&&isIntegrationTypeEnabled(integrationType))return {ok:false,error:'Independent Games use the separate independent authoring policy.'};
  if (!isIntegrationTypeEnabled(integrationType) || integrationType !== 'standard_study') {
    const descriptor = getGameIntegrationDescriptor(integrationType);
    return {
      ok: false,
      error: `${descriptor.label} (${descriptor.id}) are not implemented in this version of StudyVerse. Choose an enabled game category.`,
    };
  }

  return {
    ok: true,
    policy: STANDARD_STUDY_IDE_POLICY,
  };
}

export function getGameIdePolicy(integrationType: unknown): GameIdePolicy {
  const result = tryGetGameIdePolicy(integrationType);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.policy;
}
