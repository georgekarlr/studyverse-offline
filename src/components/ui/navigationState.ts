import {
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from '../../engine/gameIntegrationTypes';

export type AppRoute =
  | 'dashboard'
  | 'library'
  | 'editor'
  | 'practice'
  | 'adventure_play'
  | 'independent_play'
  | 'games'
  | 'profile'
  | 'manual'
  | 'settings';

export type SidebarPreference = { mode: 'expanded' | 'hidden' };

export const SIDEBAR_PREFERENCE_KEY = 'studyverse:sidebar-mode:v1';

export function parseSidebarPreference(raw: string | null): SidebarPreference {
  try {
    const value = raw ? JSON.parse(raw) : null;
    // Old collapsed preferences migrate to full navigation; hidden remains hidden.
    if (value?.mode === 'hidden') return { mode: 'hidden' };
  } catch {
    // Invalid or outdated preferences should not block navigation.
  }
  return { mode: 'expanded' };
}

export function toggleSidebarVisibility(preference: SidebarPreference): SidebarPreference {
  return { mode: preference.mode === 'hidden' ? 'expanded' : 'hidden' };
}

export function isNavigationActive(current: AppRoute, destination: AppRoute): boolean {
  return current === destination ||
    (destination === 'library' && (current === 'editor' || current === 'practice'));
}

export function trySelectGameIntegrationType(value: unknown): GameIntegrationType | null {
  return isIntegrationTypeEnabled(value) ? value : null;
}

export function resolveSelectedGameIntegrationType(value: unknown): GameIntegrationType {
  return trySelectGameIntegrationType(value) ?? 'standard_study';
}

export function isGamesSubmenuItemActive(
  currentRoute: AppRoute,
  selectedGameType: GameIntegrationType,
  categoryId: GameIntegrationType
): boolean {
  return (
    currentRoute === 'games' &&
    isIntegrationTypeEnabled(selectedGameType) &&
    selectedGameType === categoryId
  );
}

