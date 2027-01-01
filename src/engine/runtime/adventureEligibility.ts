import type { RunnableLaunch } from './runnableLaunch';
import {isManagedSelectionProjection} from '../../marketplace/selection';
import {assertAdventureRunnableRecord} from './adventureRunnableImport';
import {
  isActiveStudyItemType,
  type GameModuleRecord,
  type StudyItemType,
  type StudyQueueItem,
  type StudySetWithItems,
} from '../../types/study';
import { validateAdventureSupportedTypes } from './adventureAuthoring';
import { isAdventureFrameworkSupported } from './adventureFrameworkPolicy';
import { normalizeSaveStateVersion } from './gameSaveCodec';
import type { GameSaveSummary } from './gameSaveTypes';

export type AdventureSaveCompatibility = 'new' | 'compatible' | 'incompatible';

export interface AdventureLaunchEligibility {
  readonly ok: boolean;
  readonly canPlayNew: boolean;
  readonly canContinue: boolean;
  readonly saveCompatibility: AdventureSaveCompatibility;
  readonly moduleStateVersion: number;
  readonly saveStateVersion: number | null;
  readonly reason: string | null;
}

export interface AdventureStudySelectionSummary {
  readonly selectedSetCount: number;
  readonly eligibleQueue: StudyQueueItem[];
  readonly eligibleItemCount: number;
  readonly ineligibleSelectedItemCount: number;
  readonly explorationOnly: boolean;
}

/**
 * Evaluates whether a stored Study Adventure module may be launched or continued.
 * Incompatible saved schema versions block Play & Continue until explicitly reset.
 */
export function adventureGameLaunchEligibility(
  mod: GameModuleRecord | undefined,
  saveSummary: GameSaveSummary | null | undefined,
  assetBearingIds: readonly string[] = [],
  metadataOnlySelection=false,
  launch?: RunnableLaunch
): AdventureLaunchEligibility {
  const fallbackStateVersion = (() => {
    try {
      return normalizeSaveStateVersion(mod?.state_version ?? 1);
    } catch {
      return 1;
    }
  })();

  if (
    !mod ||
    mod.id === 'standard' ||
    mod.game_type !== 'study_adventure' ||
    mod.is_builtin ||
    !mod.installed ||
    !isAdventureFrameworkSupported(mod.framework) ||
    mod.portable_package !== undefined ||
    assetBearingIds.includes(mod.id)
  ) {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: saveSummary ? 'incompatible' : 'new',
      moduleStateVersion: fallbackStateVersion,
      saveStateVersion: saveSummary?.stateVersion ?? null,
      reason: 'Choose an installed, compatible Study Adventure game.',
    };
  }

  let stateVersion: number;
  try {
    stateVersion = normalizeSaveStateVersion(mod.state_version ?? 1);
  } catch {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: saveSummary ? 'incompatible' : 'new',
      moduleStateVersion: 1,
      saveStateVersion: saveSummary?.stateVersion ?? null,
      reason: 'This adventure game declares an invalid save schema version.',
    };
  }

  try {
    validateAdventureSupportedTypes(mod.supported_types);
  } catch {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: saveSummary ? 'incompatible' : 'new',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary?.stateVersion ?? null,
      reason: 'This adventure game has invalid supported study item types.',
    };
  }

  if (mod.is_compiled_app) {
    try{if(!(metadataOnlySelection&&isManagedSelectionProjection(mod)))assertAdventureRunnableRecord(mod, launch);}catch{
      return {
        ok: false,
        canPlayNew: false,
        canContinue: false,
        saveCompatibility: saveSummary ? 'incompatible' : 'new',
        moduleStateVersion: stateVersion,
        saveStateVersion: saveSummary?.stateVersion ?? null,
        reason: 'The compiled adventure application is invalid or corrupted.',
      };
    }
  } else if (mod.compiled_html !== undefined || !mod.source_code.trim()) {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: saveSummary ? 'incompatible' : 'new',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary?.stateVersion ?? null,
      reason: 'This adventure game has incomplete or invalid source code.',
    };
  }

  if (!saveSummary) {
    return {
      ok: true,
      canPlayNew: true,
      canContinue: false,
      saveCompatibility: 'new',
      moduleStateVersion: stateVersion,
      saveStateVersion: null,
      reason: null,
    };
  }

  if (saveSummary.integrationType !== 'study_adventure' || saveSummary.moduleId !== mod.id) {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: 'incompatible',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary.stateVersion,
      reason: 'Saved state does not match this adventure game.',
    };
  }

  if (saveSummary.stateVersion !== stateVersion) {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: 'incompatible',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary.stateVersion,
      reason: `Saved world uses schema v${saveSummary.stateVersion}, which is incompatible with v${stateVersion}. Reset saved world before starting a new game.`,
    };
  }

  return {
    ok: true,
    canPlayNew: true,
    canContinue: true,
    saveCompatibility: 'compatible',
    moduleStateVersion: stateVersion,
    saveStateVersion: saveSummary.stateVersion,
    reason: null,
  };
}

/**
 * Builds the host-only study item pool for an adventure launch.
 * Zero selected sets is valid and puts the adventure in exploration-only mode.
 */
export function buildAdventureStudySelection(
  sets: readonly StudySetWithItems[],
  selectedSetIds: readonly string[],
  supportedTypes: readonly StudyItemType[],
  moduleId: string
): AdventureStudySelectionSummary {
  const supportedSet = new Set<StudyItemType>(supportedTypes.filter(isActiveStudyItemType));
  const selectedIds = new Set(selectedSetIds);
  const chosenSets = sets.filter((s) => selectedIds.has(s.id));

  const eligibleQueue: StudyQueueItem[] = [];
  let ineligibleSelectedItemCount = 0;

  for (const set of chosenSets) {
    for (let i = 0; i < set.items.length; i += 1) {
      const item = set.items[i];
      if (
        isActiveStudyItemType(item.item_type) &&
        item.item_type === item.data.item_type &&
        supportedSet.has(item.item_type)
      ) {
        eligibleQueue.push({
          queueKey: `${set.id}__${item.id}__${i}`,
          studySetId: set.id,
          studySetTitle: set.title,
          included: true,
          moduleId,
          item: structuredClone(item),
        });
      } else {
        ineligibleSelectedItemCount += 1;
      }
    }
  }

  return {
    selectedSetCount: chosenSets.length,
    eligibleQueue,
    eligibleItemCount: eligibleQueue.length,
    ineligibleSelectedItemCount,
    explorationOnly: chosenSets.length === 0 || eligibleQueue.length === 0,
  };
}
