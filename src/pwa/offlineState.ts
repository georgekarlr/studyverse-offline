export interface RuntimeCacheCheck {
  method: string;
  sameOrigin: boolean;
  pathname: string;
  hasAuthHeader: boolean;
}

export function shouldCacheAppRequest({
  method,
  sameOrigin,
  pathname,
  hasAuthHeader,
}: RuntimeCacheCheck): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  if (!sameOrigin) return false;
  if (hasAuthHeader) return false;
  if (/^\/(?:api|auth)(?:\/|$)/.test(pathname)) return false;
  if (pathname.endsWith('/sw.js') || pathname.includes('dev-sw.js')) return false;
  return true;
}

export function isStandaloneDisplayMode(
  matchMediaMatches: boolean,
  navigatorStandalone?: boolean
): boolean {
  return Boolean(matchMediaMatches || navigatorStandalone === true);
}

export function isIOSUserAgent(userAgent: string): boolean {
  return /iphone|ipad|ipod/i.test(userAgent);
}

export function resolveOfflineReadinessText(params: {
  isOnline: boolean;
  swReady: boolean;
  needRefresh: boolean;
}): string {
  if (!params.isOnline) {
    return params.swReady
      ? 'Offline mode active — running locally from cached app and SQLite.'
      : 'Offline mode — application cache not verified. Reconnect to prepare offline access.';
  }
  if (params.needRefresh && params.swReady) {
    return 'A newer offline version is ready to activate.';
  }
  if (params.swReady) {
    return 'Ready to open without internet connection.';
  }
  return 'Preparing offline app cache… Keep this page open while connected.';
}

export type OfflineAssetCount = { cached: number; total: number };
export type OfflinePreparationProgress = OfflineAssetCount & { phase: 'caching' | 'verifying' | 'failed' };

export function readOfflineAssetCount(raw: unknown): OfflineAssetCount | null {
  if (!raw || typeof raw !== 'object') return null;
  const { cached, total } = raw as Record<string, unknown>;
  if (typeof cached !== 'number' || typeof total !== 'number' ||
      !Number.isSafeInteger(cached) || !Number.isSafeInteger(total) ||
      total < 1 || cached < 0 || cached > total) return null;
  return { cached, total };
}

export function readOfflinePreparationProgress(raw: unknown): OfflinePreparationProgress | null {
  const count = readOfflineAssetCount(raw);
  if (!count) return null;
  const { type, phase } = raw as Record<string, unknown>;
  if (type !== 'STUDYVERSE_OFFLINE_PROGRESS' ||
      (phase !== 'caching' && phase !== 'verifying' && phase !== 'failed')) return null;
  return { ...count, phase };
}

export function resolveOfflineProgress(params: {
  swSupported: boolean; offlineReady: boolean; isOnline: boolean;
  progress: OfflinePreparationProgress | null; registrationError: string | null;
}): { label: string; detail: string; percent: number | null; busy: boolean } {
  const { swSupported, offlineReady, isOnline, progress, registrationError } = params;
  const detail = progress ? progress.cached + ' of ' + progress.total + ' required assets cached.' : '';
  const assetPercent = progress ? Math.floor(100 * progress.cached / progress.total) : null;
  if (!swSupported) return { label:'Offline preparation unavailable', detail:'Use a supported browser and secure connection.', percent:null, busy:false };
  if (offlineReady) return { label:'Offline ready', detail:detail || 'Application cache verified.', percent:100, busy:false };
  if (registrationError || progress?.phase === 'failed') return { label:'Preparation needs attention', detail, percent:assetPercent === 100 ? null : assetPercent, busy:false };
  if (!isOnline) return { label:'Reconnect to prepare offline access', detail, percent:assetPercent === 100 ? null : assetPercent, busy:false };
  if (progress && (progress.phase === 'verifying' || progress.cached === progress.total)) return { label:'Verifying offline cache…', detail, percent:null, busy:true };
  return { label:'Preparing offline app…', detail:detail || 'Waiting for cache information.', percent:assetPercent, busy:true };
}
