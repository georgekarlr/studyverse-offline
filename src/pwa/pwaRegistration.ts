export interface PwaRegistrationState {
  swSupported: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  registrationError: string | null;
}

let state: PwaRegistrationState = {
  swSupported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  offlineReady: false,
  needRefresh: false,
  registrationError: null,
};
const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | null = null;
let initialized = false;
let checking = 0;
let observedController: ServiceWorker | null = null;
let updateInFlight: Promise<void> | null = null;

function updateState(patch: Partial<PwaRegistrationState>) {
  const next = {...state, ...patch};
  if (Object.keys(patch).every(key => next[key as keyof PwaRegistrationState] === state[key as keyof PwaRegistrationState])) return;
  state = next;
  for (const listener of listeners) listener();
}

function verifyOfflineCache(worker: ServiceWorker, prepare = false): Promise<boolean> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => finish(false), prepare ? 120000 : 5000);
    function finish(ready: boolean) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(ready);
    }
    channel.port1.onmessage = event => finish(event.data?.type === 'STUDYVERSE_OFFLINE_STATUS' && event.data?.ready === true);
    try { worker.postMessage({type:prepare ? 'STUDYVERSE_OFFLINE_PREPARE' : 'STUDYVERSE_OFFLINE_STATUS'}, [channel.port2]); }
    catch { finish(false); }
  });
}
async function checkReadiness() {
  const generation = ++checking;
  const worker = navigator.serviceWorker.controller;
  if (!worker) {
    updateState({offlineReady:false});
    return;
  }
  const ready = await verifyOfflineCache(worker);
  if (generation !== checking || navigator.serviceWorker.controller !== worker) return;
  updateState({
    offlineReady: ready,
    registrationError: ready ? null : registration?.installing || registration?.waiting ? null : 'Offline cache is incomplete or not yet verified. Stay connected and retry preparation.',
  });
}
function watchInstalling(worker: ServiceWorker | null) {
  if (!worker) return;
  const inspect = () => {
    if (worker.state === 'redundant') {
      if (!state.offlineReady) updateState({registrationError:'Offline preparation did not finish. Reconnect and retry preparation.'});
    } else if (worker.state === 'activated') {
      void checkReadiness();
    }
  };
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
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const next = navigator.serviceWorker.controller;
    if (observedController && next && next !== observedController) updateState({needRefresh:true});
    observedController = next;
    updateState({offlineReady:false});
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
  updateState({registrationError:null});
  await registerOrUpdate();
  const worker = navigator.serviceWorker.controller;
  if (worker && !state.offlineReady && !registration?.installing && !registration?.waiting) {
    await verifyOfflineCache(worker, true);
  }
  await checkReadiness();
}
export async function applyPwaUpdate(): Promise<void> {
  if (state.offlineReady && state.needRefresh) window.location.reload();
}
