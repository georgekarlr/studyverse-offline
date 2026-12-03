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
  if (params.needRefresh) {
    return 'A newer offline version is ready to activate.';
  }
  if (params.swReady) {
    return 'Ready to open without internet connection.';
  }
  return 'Preparing offline app cache… Keep this page open while connected.';
}
