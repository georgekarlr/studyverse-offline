import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus, usePwaStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const pwa = usePwaStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-50 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/90 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
      <span>
        {pwa.offlineReady
          ? 'Offline Mode — Running from cached app & local SQLite'
          : 'Offline Mode — App cache not verified; reconnect to prepare'}
      </span>
    </div>
  );
}
