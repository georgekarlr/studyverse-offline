import {
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from '../engine/gameIntegrationTypes';
import type { AppRoute } from '../components/ui/navigationState';

export type AppLocation =
  | { kind: 'dashboard' }
  | { kind: 'library' }
  | { kind: 'editor'; setId: string }
  | { kind: 'study_setup' }
  | { kind: 'study'; sessionId: string }
  | { kind: 'study_results'; sessionId: string }
  | { kind: 'games'; category: GameIntegrationType; gameId?: string }
  | { kind: 'adventure_play'; runId: string }
  | { kind: 'independent_play'; runId: string }
  | { kind: 'settings' }
  | { kind: 'account' }
  | { kind: 'manual' };

export type GameCategorySlug = 'standard' | 'session' | 'adventure' | 'independent';

const CATEGORY_TO_SLUG: Record<GameIntegrationType, GameCategorySlug> = {
  standard_study: 'standard',
  study_session: 'session',
  study_adventure: 'adventure',
  independent: 'independent',
};

const SLUG_TO_CATEGORY: Record<string, GameIntegrationType> = {
  standard: 'standard_study',
  session: 'study_session',
  adventure: 'study_adventure',
  independent: 'independent',
};

const SAFE_ROUTE_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const LAST_ROUTE_PREFIX = 'studyverse:last-route:v1:';

export function isSafeRouteId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ROUTE_ID_RE.test(value);
}

function decodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return isSafeRouteId(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export function categoryToSlug(category: GameIntegrationType): GameCategorySlug {
  return CATEGORY_TO_SLUG[category] ?? 'standard';
}

export function slugToCategory(slug: string): GameIntegrationType | null {
  const mapped = SLUG_TO_CATEGORY[slug];
  if (!mapped) return null;
  return isIntegrationTypeEnabled(mapped) ? mapped : null;
}

export interface ParsedAppRoute {
  location: AppLocation;
  isRoot: boolean;
  canonicalPath: string;
  invalidReason?: string;
}

export function parseAppPath(pathname: string): ParsedAppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/') {
    return {
      location: { kind: 'dashboard' },
      isRoot: true,
      canonicalPath: '/',
    };
  }

  const segments = normalized.slice(1).split('/');
  if (segments.length === 1) {
    switch (segments[0]) {
      case 'dashboard':
        return { location: { kind: 'dashboard' }, isRoot: false, canonicalPath: '/dashboard' };
      case 'library':
        return { location: { kind: 'library' }, isRoot: false, canonicalPath: '/library' };
      case 'settings':
        return { location: { kind: 'settings' }, isRoot: false, canonicalPath: '/settings' };
      case 'account':
        return { location: { kind: 'account' }, isRoot: false, canonicalPath: '/account' };
      case 'manual':
        return { location: { kind: 'manual' }, isRoot: false, canonicalPath: '/manual' };
      case 'games':
        return {
          location: { kind: 'games', category: 'standard_study' },
          isRoot: false,
          canonicalPath: '/games/standard',
        };
      default:
        break;
    }
  }

  if (segments[0] === 'library' && segments.length === 3 && segments[2] === 'edit') {
    const setId = decodeSegment(segments[1]);
    if (setId) {
      const location: AppLocation = { kind: 'editor', setId };
      return { location, isRoot: false, canonicalPath: formatAppPath(location) };
    }
    return {
      location: { kind: 'library' },
      isRoot: false,
      canonicalPath: '/library',
      invalidReason: 'The requested study set address is not valid.',
    };
  }

  if (segments[0] === 'study') {
    if (segments.length === 2 && segments[1] === 'setup') {
      return { location: { kind: 'study_setup' }, isRoot: false, canonicalPath: '/study/setup' };
    }
    if (segments.length === 2) {
      const sessionId = decodeSegment(segments[1]);
      if (sessionId) {
        const location: AppLocation = { kind: 'study', sessionId };
        return { location, isRoot: false, canonicalPath: formatAppPath(location) };
      }
    }
    if (segments.length === 3 && segments[2] === 'results') {
      const sessionId = decodeSegment(segments[1]);
      if (sessionId) {
        const location: AppLocation = { kind: 'study_results', sessionId };
        return { location, isRoot: false, canonicalPath: formatAppPath(location) };
      }
    }
    return {
      location: { kind: 'library' },
      isRoot: false,
      canonicalPath: '/library',
      invalidReason: 'The requested study session address is not valid.',
    };
  }

  if (segments[0] === 'games') {
    const rawSlug = segments[1] ?? '';
    const category = slugToCategory(rawSlug);
    if (!category) {
      return {
        location: { kind: 'games', category: 'standard_study' },
        isRoot: false,
        canonicalPath: '/games/standard',
        invalidReason: 'The requested game category is unavailable.',
      };
    }
    if (segments.length === 2) {
      const location: AppLocation = { kind: 'games', category };
      return { location, isRoot: false, canonicalPath: formatAppPath(location) };
    }
    if (segments.length === 4 && segments[3] === 'edit') {
      const gameId = decodeSegment(segments[2]);
      if (gameId) {
        const location: AppLocation = { kind: 'games', category, gameId };
        return { location, isRoot: false, canonicalPath: formatAppPath(location) };
      }
    }
    const fallback: AppLocation = { kind: 'games', category };
    return {
      location: fallback,
      isRoot: false,
      canonicalPath: formatAppPath(fallback),
      invalidReason: 'The requested game project address is not valid.',
    };
  }

  if (segments[0] === 'play' && segments.length === 3) {
    const runId = decodeSegment(segments[2]);
    if (segments[1] === 'adventure' && runId) {
      if (!isIntegrationTypeEnabled('study_adventure')) {
        return {
          location: { kind: 'games', category: 'standard_study' },
          isRoot: false,
          canonicalPath: '/games/standard',
          invalidReason: 'Study Adventure is not enabled.',
        };
      }
      const location: AppLocation = { kind: 'adventure_play', runId };
      return { location, isRoot: false, canonicalPath: formatAppPath(location) };
    }
    if (segments[1] === 'independent' && runId) {
      if (!isIntegrationTypeEnabled('independent')) {
        return {
          location: { kind: 'games', category: 'standard_study' },
          isRoot: false,
          canonicalPath: '/games/standard',
          invalidReason: 'Independent Games are not enabled.',
        };
      }
      const location: AppLocation = { kind: 'independent_play', runId };
      return { location, isRoot: false, canonicalPath: formatAppPath(location) };
    }
  }

  return {
    location: { kind: 'dashboard' },
    isRoot: false,
    canonicalPath: '/dashboard',
    invalidReason: 'The requested page could not be found.',
  };
}

export function formatAppPath(location: AppLocation): string {
  switch (location.kind) {
    case 'dashboard':
      return '/dashboard';
    case 'library':
      return '/library';
    case 'editor':
      return `/library/${encodeURIComponent(location.setId)}/edit`;
    case 'study_setup':
      return '/study/setup';
    case 'study':
      return `/study/${encodeURIComponent(location.sessionId)}`;
    case 'study_results':
      return `/study/${encodeURIComponent(location.sessionId)}/results`;
    case 'games':
      return location.gameId
        ? `/games/${categoryToSlug(location.category)}/${encodeURIComponent(location.gameId)}/edit`
        : `/games/${categoryToSlug(location.category)}`;
    case 'adventure_play':
      return `/play/adventure/${encodeURIComponent(location.runId)}`;
    case 'independent_play':
      return `/play/independent/${encodeURIComponent(location.runId)}`;
    case 'settings':
      return '/settings';
    case 'account':
      return '/account';
    case 'manual':
      return '/manual';
  }
}

export function locationToNavRoute(location: AppLocation): AppRoute {
  switch (location.kind) {
    case 'dashboard':
    case 'account':
      return 'dashboard';
    case 'library':
    case 'study_setup':
      return 'library';
    case 'editor':
      return 'editor';
    case 'study':
    case 'study_results':
      return 'practice';
    case 'games':
      return 'games';
    case 'adventure_play':
      return 'adventure_play';
    case 'independent_play':
      return 'independent_play';
    case 'settings':
      return 'settings';
    case 'manual':
      return 'manual';
  }
}

export function isPersistableLastRoute(location: AppLocation): boolean {
  return (
    location.kind === 'dashboard' ||
    location.kind === 'library' ||
    location.kind === 'editor' ||
    location.kind === 'study_setup' ||
    location.kind === 'study' ||
    location.kind === 'study_results' ||
    location.kind === 'adventure_play' ||
    location.kind === 'independent_play' ||
    location.kind === 'games' ||
    location.kind === 'settings' ||
    location.kind === 'manual'
  );
}

export function saveLastRoute(owner: string, location: AppLocation): void {
  if (!owner || !isPersistableLastRoute(location)) return;
  try {
    window.localStorage.setItem(LAST_ROUTE_PREFIX + owner, formatAppPath(location));
  } catch {
    // Best-effort navigation hint only.
  }
}

export function readLastRoute(owner: string): AppLocation | null {
  if (!owner) return null;
  try {
    const raw = window.localStorage.getItem(LAST_ROUTE_PREFIX + owner);
    if (!raw) return null;
    const parsed = parseAppPath(raw);
    if (parsed.isRoot || parsed.invalidReason) return null;
    if (!isPersistableLastRoute(parsed.location)) return null;
    return parsed.location;
  } catch {
    return null;
  }
}

export function createSessionRunId(prefix: 'sess' | 'adv' | 'ind' = 'sess'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

// Account is an indexed overlay on the current workspace, not a second router.
// A direct /account entry has no trusted in-app predecessor.
export function openAccountRoute(): void {
  if (window.location.pathname.replace(/\/+$/, '') === '/account') return;
  const idx = window.history.state?.svIdx;
  const path = window.location.pathname;
  const state = Number.isSafeInteger(idx)
    ? {svIdx:idx+1,svPath:'/account',svAccountReturn:path}
    : {svIdx:0,svPath:'/account'};
  window.history.pushState(state,'','/account');
  window.dispatchEvent(new PopStateEvent('popstate',{state}));
}
export function closeAccountRoute(owner: string): void {
  if (window.location.pathname.replace(/\/+$/, '') !== '/account') return;
  const state = window.history.state;
  if (state?.svPath === '/account' && Number.isSafeInteger(state.svIdx) &&
      state.svIdx > 0 && typeof state.svAccountReturn === 'string' &&
      !parseAppPath(state.svAccountReturn).invalidReason &&
      parseAppPath(state.svAccountReturn).location.kind !== 'account') {
    window.history.back();
    return;
  }
  const path = formatAppPath(readLastRoute(owner) ?? {kind:'dashboard'});
  const next = {svIdx:Number.isSafeInteger(state?.svIdx)?state.svIdx:0,svPath:path};
  window.history.replaceState(next,'',path);
  window.dispatchEvent(new PopStateEvent('popstate',{state:next}));
}
