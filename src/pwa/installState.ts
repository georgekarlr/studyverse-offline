import {fullscreenElement,systemFullscreen} from './presentation';
import { isIOSUserAgent, isStandaloneDisplayMode } from './offlineState';

export interface InstallPrompt {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallResult = 'accepted' | 'dismissed' | 'unavailable' | 'failed';
type InstallState = { isInstallable: boolean; isInstalled: boolean; isIOS: boolean; installing: boolean };

export function createPwaInstallStore() {
  let state: InstallState = { isInstallable: false, isInstalled: false, isIOS: false, installing: false };
  let deferred: InstallPrompt | null = null;
  const listeners = new Set<() => void>();
  function update(patch: Partial<InstallState>) {
    const next = { ...state, ...patch };
    if (Object.keys(patch).every(key => next[key as keyof InstallState] === state[key as keyof InstallState])) return;
    state = next;
    for (const listener of listeners) listener();
  }
  function setInstalled(value: boolean) {
    if (value) deferred = null;
    update({ isInstalled: value, isInstallable: Boolean(deferred) && !value });
  }
  function capture(prompt: InstallPrompt) {
    if (state.isInstalled) return;
    deferred = prompt;
    update({ isInstallable: true });
  }
  async function install(): Promise<InstallResult> {
    if (state.installing || state.isInstalled || !deferred) return 'unavailable';
    const prompt = deferred;
    deferred = null; // Browser events can be used only once, even on dismissal.
    update({ isInstallable: false, installing: true });
    try {
      await prompt.prompt(); // Called synchronously from a trusted click before the first await.
      const { outcome } = await prompt.userChoice;
      return outcome;
    } catch {
      return 'failed';
    } finally {
      update({ installing: false, isInstallable: Boolean(deferred) && !state.isInstalled });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    capture, install, setInstalled,
    setIOS: (value: boolean) => update({ isIOS: value }),
  };
}

export const pwaInstallStore = createPwaInstallStore();
let initialized = false;

/** Capture once for the lifetime of the app, before route components mount. */
export function initPwaInstall() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  const media = window.matchMedia('(display-mode: standalone)');
  const nav = window.navigator as Navigator & { standalone?: boolean };
  // Only a fullscreen launch counts. Fullscreen entered later in a tab
  // must not dismiss a pending installation offer.
  if (systemFullscreen()) pwaInstallStore.setInstalled(true);
  const updateStandalone = () => {
    // Transient DOM fullscreen can override the display-mode media query.
    // Do not lose a detected installation or infer one from browser fullscreen.
    if (fullscreenElement() || systemFullscreen()) return;
    pwaInstallStore.setInstalled(isStandaloneDisplayMode(media.matches, nav.standalone));
  };
  updateStandalone();
  pwaInstallStore.setIOS(isIOSUserAgent(nav.userAgent) || (/Macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1));
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pwaInstallStore.capture(event as Event & InstallPrompt);
  });
  window.addEventListener('appinstalled', () => pwaInstallStore.setInstalled(true));
  document.addEventListener('fullscreenchange', updateStandalone);
  if (typeof media.addEventListener === 'function') media.addEventListener('change', updateStandalone);
  else media.addListener?.(updateStandalone);
}
