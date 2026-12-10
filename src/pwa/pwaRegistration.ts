import { readOfflineAssetCount, readOfflinePreparationProgress, type OfflineAssetCount, type OfflinePreparationProgress } from './offlineState';

export interface PwaRegistrationState {
  swSupported: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  registrationError: string | null;
  progress: OfflinePreparationProgress | null;
  retrying: boolean;
}

let state: PwaRegistrationState = {
  swSupported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  offlineReady: false,
  needRefresh: false,
  registrationError: null,
  progress: null,
  retrying: false,
};
const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | null = null;
let initialized = false;
let checking = 0;
let observedController: ServiceWorker | null = null;
let updateInFlight: Promise<void> | null = null;
let retryInFlight: Promise<void> | null = null;
const watched = new WeakSet<ServiceWorker>();

function updateState(patch: Partial<PwaRegistrationState>) {
  const next = {...state, ...patch};
  if (Object.keys(patch).every(key => next[key as keyof PwaRegistrationState] === state[key as keyof PwaRegistrationState])) return;
  state = next;
  for (const listener of listeners) listener();
}

type OfflineStatus = { ready: boolean; count: OfflineAssetCount | null };
function verifyOfflineCache(worker: ServiceWorker, prepare = false): Promise<OfflineStatus> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const unavailable = {ready:false, count:null};
    const timer = window.setTimeout(() => finish(unavailable), prepare ? 120000 : 5000);
    function finish(result: OfflineStatus) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = event => {
      if (event.data?.type !== 'STUDYVERSE_OFFLINE_STATUS') return;
      finish({ready:event.data.ready === true, count:readOfflineAssetCount(event.data)});
    };
    try { worker.postMessage({type:prepare ? 'STUDYVERSE_OFFLINE_PREPARE' : 'STUDYVERSE_OFFLINE_STATUS'}, [channel.port2]); }
    catch { finish(unavailable); }
  });
}
async function checkReadiness() {
  const generation = ++checking;
  const worker = navigator.serviceWorker.controller;
  if (!worker) {
    updateState({offlineReady:false});
    return;
  }
  const {ready, count} = await verifyOfflineCache(worker);
  if (generation !== checking || navigator.serviceWorker.controller !== worker) return;
  // A candidate worker or in-flight repair has its own progress stream.
  const pending = Boolean(registration?.installing || registration?.waiting || state.retrying);
  updateState({
    offlineReady: ready,
    progress: ready ? (count ? {...count, phase:'verifying'} : null)
      : pending ? state.progress : (count ? {...count, phase:'failed'} : null),
    registrationError: ready || pending ? null : 'Offline cache is incomplete or not yet verified. Stay connected and retry preparation.',
  });
}
function watchInstalling(worker: ServiceWorker | null) {
  if (!worker || watched.has(worker)) return;
  watched.add(worker);
  if (!state.offlineReady) updateState({registrationError:null, progress:null});
  const inspect = () => {
    if (worker.state === 'redundant') {
      if (!state.offlineReady) updateState({progress:null, registrationError:'Offline preparation did not finish. Reconnect and retry preparation.'});
    } else if (worker.state === 'activated') {
      void checkReadiness();
    }
  };
  // A newly opened tab may have missed the initial broadcast. A snapshot
  // from an installing worker is only a count, never readiness authority.
  if (worker.state === 'installing' && !state.offlineReady) {
    void verifyOfflineCache(worker).then(({count}) => {
      if (count && !state.offlineReady && !state.progress && registration?.installing === worker) {
        updateState({progress:{...count, phase:'caching'}});
      }
    });
  }
  worker.addEventListener('statechange', inspect);
  inspect();
}
async function registerOrUpdate() {
  if (updateInFlight) return updateInFlight;
  updateInFlight = (async () => {
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.register('/sw.js', {scope:'/', updateViaCache:'none'});
        registration.addEventListener('updatefound', () => watchInstalling(registration?.installing ?? null));
        watchInstalling(registration.installing);
      } else if (navigator.onLine) {
        await registration.update();
      }
      await checkReadiness();
    } catch (error) {
      if (!state.offlineReady) updateState({registrationError:error instanceof Error ? error.message : 'Unable to prepare the offline application.'});
    }
  })().finally(() => {updateInFlight = null;});
  return updateInFlight;
}
export function initOfflinePwa(): void {
  if (initialized) return;
  initialized = true;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext || !import.meta.env.PROD) {
    updateState({swSupported:false, offlineReady:false});
    return;
  }
  observedController = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('message', event => {
    const worker = event.source;
    if (state.offlineReady || !worker ||
        (worker !== registration?.installing && worker !== registration?.waiting &&
         worker !== navigator.serviceWorker.controller)) return;
    // Do not let an older controller's repair overwrite a candidate's counts.
    if (registration?.installing && worker !== registration.installing) return;
    const progress = readOfflinePreparationProgress(event.data);
    if (!progress) return;
    updateState({progress, registrationError:progress.phase === 'failed'
      ? 'Offline preparation did not finish. Reconnect and retry preparation.' : null});
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const next = navigator.serviceWorker.controller;
    if (observedController && next && next !== observedController) updateState({needRefresh:true});
    observedController = next;
    updateState({offlineReady:false, progress:null, registrationError:null});
    void checkReadiness();
  });
  navigator.serviceWorker.ready.then(() => {void checkReadiness();}).catch(() => undefined);
  window.addEventListener('online', () => {void registerOrUpdate();});
  window.addEventListener('offline', () => {void checkReadiness();});
  window.addEventListener('focus', () => {void checkReadiness();});
  // Verify an existing controller even if the device launches while offline.
  void checkReadiness();
  void registerOrUpdate();
}

export function getPwaRegistrationState(): PwaRegistrationState {return state;}
export function subscribePwaRegistrationState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
export async function retryOfflinePreparation(): Promise<void> {
  if (!state.swSupported || !navigator.onLine) return;
  if (retryInFlight) return retryInFlight;
  updateState({registrationError:null, retrying:true, progress:null});
  retryInFlight = (async () => {
    try {
      await registerOrUpdate();
      const worker = navigator.serviceWorker.controller;
      if (worker && !state.offlineReady && !registration?.installing && !registration?.waiting) {
        await verifyOfflineCache(worker, true);
      }
    } finally {
      updateState({retrying:false});
      await checkReadiness();
      retryInFlight = null;
    }
  })();
  return retryInFlight;
}
export async function applyPwaUpdate(): Promise<void> {
  if (state.offlineReady && state.needRefresh) window.location.reload();
}

export async function verifyOfflinePackageAssets(
  assetPaths: readonly string[]
): Promise<{ supported: boolean; ok: boolean; cached: string[]; missing: string[] }> {
  const normalized = Array.from(new Set(assetPaths.filter((p) => p.startsWith('/'))));
  if (
    normalized.length === 0 ||
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext ||
    !import.meta.env.PROD
  ) {
    return { supported: false, ok: false, cached: [], missing: normalized };
  }
  const worker = navigator.serviceWorker.controller;
  if (!worker) {
    return { supported: true, ok: false, cached: [], missing: normalized };
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const fallback = { supported: true, ok: false, cached: [] as string[], missing: normalized };
    const timer = window.setTimeout(() => finish(fallback), 5000);
    function finish(result: typeof fallback) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = (event) => {
      if (event.data?.type !== 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES') return;
      const cached = Array.isArray(event.data.cached) ? (event.data.cached as string[]) : [];
      const missing = Array.isArray(event.data.missing) ? (event.data.missing as string[]) : normalized;
      finish({
        supported: true,
        ok: event.data.ok === true && missing.length === 0,
        cached,
        missing,
      });
    };
    try {
      worker.postMessage(
        { type: 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES', paths: normalized },
        [channel.port2]
      );
    } catch {
      finish(fallback);
    }
  });
}
