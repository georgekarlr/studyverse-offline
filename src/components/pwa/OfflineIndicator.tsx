import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus, usePwaStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator({variant='floating'}:{variant?:'floating'|'inline'}={}) {
  const isOnline = useOnlineStatus();
  const pwa = usePwaStatus();

  if (isOnline) return null;
  const message=pwa.offlineReady
    ? 'Offline Mode — Running from cached app & local SQLite'
    : 'Offline Mode — App cache not verified; reconnect to prepare';
  if(variant==='inline')return <span role="status" aria-live="polite" title={message} className="offline-indicator-inline inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200"><WifiOff className="h-3.5 w-3.5" aria-hidden="true"/><span aria-hidden="true">{pwa.offlineReady?'Offline':'Offline · cache unverified'}</span><span className="sr-only">{message}</span></span>;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className="offline-indicator-floating fixed bottom-4 left-4 z-50 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/90 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
      <span>
        {message}
      </span>
    </div>
  );
}
