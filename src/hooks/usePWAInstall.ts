import { useEffect, useSyncExternalStore } from 'react';
import { initPwaInstall, pwaInstallStore } from '../pwa/installState';

export function usePWAInstall() {
  useEffect(initPwaInstall, []);
  const state = useSyncExternalStore(pwaInstallStore.subscribe, pwaInstallStore.getSnapshot, pwaInstallStore.getSnapshot);
  return { ...state, install: pwaInstallStore.install };
}
