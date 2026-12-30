import { useState, useSyncExternalStore } from 'react';
import { createRuntimeDiagnosticsStore } from '../../engine/runtime/graphicsDiagnostics';

export function usePlayerDiagnostics() {
  const [store] = useState(() => createRuntimeDiagnosticsStore());
  const status = useSyncExternalStore(store.subscribeStatus, store.getStatus, store.getStatus);
  return [store, status] as const;
}
