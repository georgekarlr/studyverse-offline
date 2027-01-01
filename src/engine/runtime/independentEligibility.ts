import type { RunnableLaunch } from './runnableLaunch';
import {isManagedSelectionProjection} from '../../marketplace/selection';
import type { GameModuleRecord } from '../../types/study';
import { validateIndependentSupportedTypes } from './independentAuthoring';
import { isIndependentFrameworkSupported } from './independentFrameworkPolicy';
import { assertIndependentRunnableRecord } from './independentRunnableImport';
import { normalizeSaveStateVersion } from './gameSaveCodec';
import type { GameSaveSummary } from './gameSaveTypes';

export type IndependentSaveCompatibility = 'new' | 'compatible' | 'incompatible';

export interface IndependentLaunchEligibility {
  readonly ok: boolean;
  readonly canPlayNew: boolean;
  readonly canContinue: boolean;
  readonly saveCompatibility: IndependentSaveCompatibility;
  readonly moduleStateVersion: number;
  readonly saveStateVersion: number | null;
  readonly reason: string | null;
}

/**
 * Evaluates whether a stored Independent game module may be launched or continued.
 * Requires zero study item types and enforces optional versioned save compatibility.
 */
export function independentGameLaunchEligibility(
  mod: GameModuleRecord | undefined,
  saveSummary: GameSaveSummary | null | undefined,
  assetBearingIds: readonly string[] = [],
  metadataOnlySelection=false,
  launch?: RunnableLaunch
): IndependentLaunchEligibility {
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
    mod.game_type !== 'independent' ||
    mod.is_builtin ||
    !mod.installed ||
    !isIndependentFrameworkSupported(mod.framework) ||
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
      reason: 'Choose an installed, compatible Independent game.',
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
      reason: 'This independent game declares an invalid save schema version.',
    };
  }

  try {
    validateIndependentSupportedTypes(mod.supported_types);
  } catch {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: saveSummary ? 'incompatible' : 'new',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary?.stateVersion ?? null,
      reason: 'Independent games cannot require supported study item types.',
    };
  }

  if (mod.is_compiled_app) {
    try {
      if(!(metadataOnlySelection&&isManagedSelectionProjection(mod)))assertIndependentRunnableRecord(mod, launch);
    } catch {
      return {
        ok: false,
        canPlayNew: false,
        canContinue: false,
        saveCompatibility: saveSummary ? 'incompatible' : 'new',
        moduleStateVersion: stateVersion,
        saveStateVersion: saveSummary?.stateVersion ?? null,
        reason: 'The compiled independent game application is invalid or corrupted.',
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
      reason: 'This independent game has incomplete or invalid source code.',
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

  if (saveSummary.integrationType !== 'independent' || saveSummary.moduleId !== mod.id) {
    return {
      ok: false,
      canPlayNew: false,
      canContinue: false,
      saveCompatibility: 'incompatible',
      moduleStateVersion: stateVersion,
      saveStateVersion: saveSummary.stateVersion,
      reason: 'Saved state does not match this independent game.',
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
      reason: `Saved game uses schema v${saveSummary.stateVersion}, which is incompatible with v${stateVersion}. Reset saved state before starting.`,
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
