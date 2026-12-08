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
  | 'manual'
  | 'settings';

type VisibleSidebarMode = 'expanded' | 'collapsed';
export type SidebarPreference = {
  mode: VisibleSidebarMode | 'hidden';
  lastVisible: VisibleSidebarMode;
};

export const SIDEBAR_PREFERENCE_KEY = 'studyverse:sidebar-mode:v1';

export function parseSidebarPreference(raw: string | null): SidebarPreference {
  const fallback: SidebarPreference = { mode: 'expanded', lastVisible: 'expanded' };
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (value?.mode === 'expanded' || value?.mode === 'collapsed') {
      return { mode: value.mode, lastVisible: value.mode };
    }
    if (value?.mode === 'hidden' && (value.lastVisible === 'expanded' || value.lastVisible === 'collapsed')) {
      return { mode: 'hidden', lastVisible: value.lastVisible };
    }
  } catch {
    // Invalid or outdated preferences should not block navigation.
  }
  return fallback;
}

export function toggleSidebarVisibility(preference: SidebarPreference): SidebarPreference {
  return preference.mode === 'hidden'
    ? { mode: preference.lastVisible, lastVisible: preference.lastVisible }
    : { mode: 'hidden', lastVisible: preference.mode };
}

export function toggleSidebarCompact(preference: SidebarPreference): SidebarPreference {
  if (preference.mode === 'hidden') return preference;
  const next = preference.mode === 'expanded' ? 'collapsed' : 'expanded';
  return { mode: next, lastVisible: next };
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

