import {gameModeActive} from '../runtime/gameMode';
import { consolidateStudyVerseRegistrations, findCanonicalRegistration, inspectStudyVerseRegistrations, isRootRegistration } from './workerRegistration';
import {
  readOfflineAssetCount,
  readOfflinePreparationProgress,
  type OfflineAssetCount,
  type OfflinePreparationProgress,
} from './offlineState';
import { getAppLifecycleCoordinator } from '../runtime/lifecycleCoordinator';
import {
  createUpdateBroadcastChannel,
  fetchDeploymentBuildMeta,
  getRunningBuildId,
  getUpdateRestartBlockedReason,
  PWA_FOREGROUND_CHECK_INTERVAL_MS,
  PWA_RECONNECT_CHECK_COOLDOWN_MS,
  queryWorkerBuildId,
  requestWorkerSkipWaiting,
  subscribeUpdateRestartBlockers,
  UpdateCheckBackoff,
  WorkerInstallGate,
  withWorkerUpdateLock,
  type PwaUpdateStatus,
} from './updateManager';

export type { PwaUpdateStatus } from './updateManager';
export {
  registerUpdateRestartBlocker,
  getUpdateRestartBlockedReason,
} from './updateManager';

export interface PwaRegistrationState {
  swSupported: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  registrationError: string | null;
  progress: OfflinePreparationProgress | null;
  retrying: boolean;
  runningBuildId: string | null;
  activeWorkerBuildId: string | null;
  latestBuildId: string | null;
  candidateBuildId: string | null;
  updateStatus: PwaUpdateStatus;
  lastCheckedAt: number | null;
  updateError: string | null;
  candidateProgress: OfflinePreparationProgress | null;
  applyingUpdate: boolean;
  repairing: boolean;
  registrationCount: number | null;
  restartBlockedReason: string | null;
}

const initialSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

let state: PwaRegistrationState = {
  swSupported: initialSupported,
  offlineReady: false,
  needRefresh: false,
  registrationError: null,
  progress: null,
  retrying: false,
  runningBuildId: getRunningBuildId(),
  activeWorkerBuildId: null,
  latestBuildId: null,
  candidateBuildId: null,
  updateStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
  lastCheckedAt: null,
  updateError: null,
  candidateProgress: null,
  applyingUpdate: false,
  repairing: false,
  registrationCount: null,
  restartBlockedReason: null,
};

const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | null = null;
let initialized = false;
let checking = 0;
let candidateChecking = 0;
let observedController: ServiceWorker | null = null;
let controllerSwappedFromRunning = false;
let reloadDispatched = false;
let updateInFlight: Promise<void> | null = null;
let metaCheckInFlight: Promise<void> | null = null;
let retryInFlight: Promise<void> | null = null;
const watched = new WeakSet<ServiceWorker>();
const observedRegistrations = new WeakSet<ServiceWorkerRegistration>();
const pruneRequested = new WeakMap<ServiceWorker,number>();
const announcedCandidates = new WeakSet<ServiceWorker>();
const backoff = new UpdateCheckBackoff();
const installGate = new WorkerInstallGate();
let broadcast: ReturnType<typeof createUpdateBroadcastChannel> | null = null;

function updateState(patch: Partial<PwaRegistrationState>) {
  const next = { ...state, ...patch };
  if (
    Object.keys(patch).every(
      (key) => next[key as keyof PwaRegistrationState] === state[key as keyof PwaRegistrationState]
    )
  ) {
    return;
  }
  state = next;
  for (const listener of listeners) listener();
}

type OfflineStatus = {
  ready: boolean;
  count: OfflineAssetCount | null;
  buildId: string | null;
};

function verifyOfflineCache(worker: ServiceWorker, prepare: boolean | 'repair' = false): Promise<OfflineStatus> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const unavailable: OfflineStatus = { ready: false, count: null, buildId: null };
    const timer = window.setTimeout(() => finish(unavailable), prepare ? 120000 : 5000);
    function finish(result: OfflineStatus) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = (event) => {
      if (event.data?.type !== 'STUDYVERSE_OFFLINE_STATUS') return;
      const buildId =
        typeof event.data.buildId === 'string' && event.data.buildId.trim()
          ? event.data.buildId.trim()
          : null;
      finish({
        ready: event.data.ready === true,
        count: readOfflineAssetCount(event.data),
        buildId,
      });
    };
    try {
      worker.postMessage(
        { type: prepare === 'repair' ? 'STUDYVERSE_OFFLINE_REPAIR' : prepare ? 'STUDYVERSE_OFFLINE_PREPARE' : 'STUDYVERSE_OFFLINE_STATUS' },
        [channel.port2]
      );
    } catch {
      finish(unavailable);
    }
  });
}

async function inspectCandidateWorker(): Promise<void> {
  if (!registration) return;
  const gen = ++candidateChecking;
  const installing = registration.installing;
  const waiting = registration.waiting;

  if (installing) {
    watchInstalling(installing);
    if (state.updateStatus !== 'verifying') {
      updateState({ updateStatus: 'downloading', updateError: null });
    }
  }

  if (!waiting) {
    if (gen !== candidateChecking) return;
    if (state.offlineReady && state.runningBuildId && state.activeWorkerBuildId &&
        state.activeWorkerBuildId !== state.runningBuildId &&
        (!state.latestBuildId || state.latestBuildId === state.activeWorkerBuildId)) {
      controllerSwappedFromRunning = true;
      updateState({
        needRefresh: true,
        candidateBuildId: state.activeWorkerBuildId,
        updateStatus: 'ready',
        updateError: null,
      });
    } else if (!installing && state.updateStatus === 'downloading') {
      updateState({
        updateStatus: state.offlineReady
          ? state.latestBuildId && state.runningBuildId && state.latestBuildId === state.runningBuildId &&
              state.activeWorkerBuildId===state.latestBuildId && (state.registrationCount??1)<=1
            ? 'up_to_date'
            : 'idle'
          : 'idle',
      });
    }
    return;
  }

  watchInstalling(waiting);
  updateState({ updateStatus: 'verifying' });
  const [cacheResult, buildInfo] = await Promise.all([
    verifyOfflineCache(waiting),
    queryWorkerBuildId(waiting),
  ]);
  if (gen !== candidateChecking) return;

  const candidateBuildId = buildInfo ?? cacheResult.buildId;
  if (!cacheResult.ready || !candidateBuildId || (buildInfo && cacheResult.buildId && buildInfo !== cacheResult.buildId)) {
    updateState({
      needRefresh: false,
      candidateBuildId,
      candidateProgress: cacheResult.count ? { ...cacheResult.count, phase: 'failed' } : null,
      updateStatus: 'failed',
      updateError:
        'Staged update cache failed verification. Your current offline app remains safe to use.',
    });
    return;
  }

  if (state.latestBuildId && candidateBuildId && candidateBuildId !== state.latestBuildId) {
    updateState({
      needRefresh: false,
      candidateBuildId,
      candidateProgress: null,
      updateStatus: navigator.onLine ? 'checking' : 'failed',
      updateError: navigator.onLine
        ? 'Detected newer deployment metadata than staged cache; rechecking worker.'
        : 'Staged update does not match the latest deployment metadata.',
    });
    // The metadata-driven update check owns network update requests. Do not
    // recursively start more worker updates during candidate inspection.
    return;
  }

  installGate.verified(candidateBuildId);
  if (state.runningBuildId && candidateBuildId === state.runningBuildId &&
      state.activeWorkerBuildId === candidateBuildId && state.offlineReady) {
    // Both the page and controlling worker are already on this verified build.
    updateState({
      needRefresh: false,
      candidateBuildId,
      candidateProgress: null,
      updateStatus: 'up_to_date',
      updateError: null,
    });
    return;
  }

  updateState({
    needRefresh: true,
    candidateBuildId,
    candidateProgress: cacheResult.count ? { ...cacheResult.count, phase: 'verifying' } : null,
    updateStatus: 'ready',
    updateError: null,
  });
  if(!announcedCandidates.has(waiting)){
    announcedCandidates.add(waiting);
    broadcast?.post({type:'UPDATE_CANDIDATE_READY',candidateBuildId});
  }
}

async function checkReadiness() {
  const generation = ++checking;
  void inspectStudyVerseRegistrations().then(found=>{
    if(generation===checking)updateState({registrationCount:found.length});
  }).catch(()=>undefined);
  const worker = navigator.serviceWorker.controller;
  if (!worker) {
    updateState({ offlineReady: false, activeWorkerBuildId: null });
    await inspectCandidateWorker();
    return;
  }
  const { ready, count, buildId } = await verifyOfflineCache(worker);
  if (generation !== checking || navigator.serviceWorker.controller !== worker) return;
  const resolvedWorkerBuildId = buildId ?? (await queryWorkerBuildId(worker));
  if (generation !== checking || navigator.serviceWorker.controller !== worker) return;

  if (ready && resolvedWorkerBuildId) {
    installGate.verified(resolvedWorkerBuildId);
    if (resolvedWorkerBuildId === state.runningBuildId && Date.now() - (pruneRequested.get(worker) ?? 0) >= 60_000 &&
        !registration?.installing && !registration?.waiting) {
      // Only the page actually running the verified build may request cleanup.
      // The worker independently checks that there is only one window.
      try { worker.postMessage({type:'STUDYVERSE_PRUNE_SHELLS',buildId:resolvedWorkerBuildId}); pruneRequested.set(worker,Date.now()); } catch {}
    }
  }
  const pending = Boolean(registration?.installing || registration?.waiting || state.retrying);
  updateState({
    offlineReady: ready,
    activeWorkerBuildId: resolvedWorkerBuildId,
    progress: ready
      ? count
        ? { ...count, phase: 'verifying' }
        : null
      : pending
        ? state.progress
        : count
          ? { ...count, phase: 'failed' }
          : null,
    registrationError:
      ready || pending
        ? null
        : 'Offline cache is incomplete or not yet verified. Stay connected and retry preparation.',
  });
  await inspectCandidateWorker();
}

function watchInstalling(worker: ServiceWorker | null) {
  if (!worker || watched.has(worker)) return;
  watched.add(worker);
  if (!state.offlineReady) updateState({ registrationError: null, progress: null });
  const inspect = () => {
    if (worker.state === 'redundant') {
      if (!state.offlineReady) {
        updateState({
          progress: null,
          registrationError: 'Offline preparation did not finish. Reconnect and retry preparation.',
        });
      }
      if (!state.needRefresh) {
        updateState({
          candidateProgress: null,
          updateStatus: 'failed',
          updateError:
            'Update preparation did not finish. Your existing offline app remains ready.',
        });
      }
    } else if (worker.state === 'installed') {
      void inspectCandidateWorker();
    } else if (worker.state === 'activated') {
      void checkReadiness();
    }
  };
  if (worker.state === 'installing') {
    void verifyOfflineCache(worker).then(({ count }) => {
      if (registration?.installing === worker && count) {
        updateState({
          candidateProgress: { ...count, phase: 'caching' },
          ...(state.offlineReady ? {} : state.progress ? {} : { progress: { ...count, phase: 'caching' } }),
        });
      }
    });
  }
  worker.addEventListener('statechange', inspect);
  inspect();
}

function observeRegistration(next: ServiceWorkerRegistration | null) {
  registration=next;
  if (!next) return;
  if (!observedRegistrations.has(next)) {
    observedRegistrations.add(next);
    next.addEventListener('updatefound',()=>watchInstalling(next.installing));
  }
  watchInstalling(next.installing);
  watchInstalling(next.waiting);
}

async function registerOrUpdate(forceSwUpdate = false, manual = false): Promise<void> {
  if (updateInFlight) return updateInFlight;
  updateInFlight = (async () => {
    try {
      await withWorkerUpdateLock(async () => {
        // Re-read the browser's registry, since a failed initial installation
        // can leave a stale registration object in this page.
        observeRegistration(await findCanonicalRegistration());
        let registeredNow=false;
        if (!registration) {
          if (!navigator.onLine) return;
          if (state.latestBuildId && !installGate.reserve(state.latestBuildId,manual)) return;
          observeRegistration(await navigator.serviceWorker.register('/sw.js',{
            scope:'/',updateViaCache:'none',
          }));
          registeredNow=true;
        }
        const current=registration;
        if (!current) return;
        // Browser-native navigation checks remain intact. Never interrupt a
        // current install or retry a matching verified candidate needlessly.
        if (!registeredNow && forceSwUpdate && navigator.onLine && !current.installing) {
          const newest=current.waiting??current.active;
          const newestBuild=newest?await queryWorkerBuildId(newest):null;
          if (!current.installing && (!state.latestBuildId || newestBuild!==state.latestBuildId) &&
              (!state.latestBuildId || installGate.reserve(state.latestBuildId,manual))) {
            await current.update();
          }
        }
        observeRegistration(current);
      },manual);
      // When another tab owns the lock, observe its work rather than starting
      // another network update.
      if (!registration) observeRegistration(await findCanonicalRegistration());
      await checkReadiness();
    } catch (error) {
      if (!state.offlineReady) {
        updateState({
          registrationError:
            error instanceof Error ? error.message : 'Unable to prepare the offline application.',
        });
      }
    }
  })().finally(() => {
    updateInFlight = null;
  });
  return updateInFlight;
}

let deferredGameUpdate=false;
async function runUpdateCheck(
  reason: 'startup' | 'resume' | 'online' | 'periodic' | 'manual'
): Promise<void> {
  if (!state.swSupported || state.applyingUpdate) return;
  const force = reason === 'manual';
  if (!force && gameModeActive()) {deferredGameUpdate=true;return;}
  deferredGameUpdate=false;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (force) {
      updateState({
        updateStatus: state.needRefresh ? 'ready' : 'offline',
        updateError: state.needRefresh
          ? null
          : 'You are currently offline. Reconnect to check for newer deployments.',
      });
    }
    return;
  }

  const lifecycle = getAppLifecycleCoordinator();
  if (!force) {
    const minInterval =
      reason === 'online' ? PWA_RECONNECT_CHECK_COOLDOWN_MS : PWA_FOREGROUND_CHECK_INTERVAL_MS;
    if (reason !== 'startup' && !lifecycle.shouldRunDueCheck('pwa-update', minInterval)) {
      return;
    }
    if (!backoff.canCheck(false)) {
      return;
    }
  }

  if (metaCheckInFlight) return metaCheckInFlight;
  metaCheckInFlight = (async () => {
    updateState({
      updateStatus: state.needRefresh ? 'ready' : 'checking',
      updateError: null,
    });
    try {
      const meta = await fetchDeploymentBuildMeta();
      const checkedAt = Date.now();
      backoff.recordSuccess();
      lifecycle.markCheckCompleted('pwa-update', checkedAt);
      updateState({
        latestBuildId: meta.buildId,
        lastCheckedAt: checkedAt,
      });
      broadcast?.post({
        type: 'BUILD_META_SEEN',
        latestBuildId: meta.buildId,
        checkedAt,
      });

      const needsSwSync = Boolean(
        force || !registration || state.activeWorkerBuildId!==meta.buildId
      );
      await registerOrUpdate(needsSwSync, force);

      if (registration?.installing) {
        updateState({ updateStatus: 'downloading' });
        return;
      }
      if (registration?.waiting) {
        await inspectCandidateWorker();
        return;
      }

      if (
        state.offlineReady &&
        state.runningBuildId &&
        state.activeWorkerBuildId === meta.buildId &&
        state.activeWorkerBuildId !== state.runningBuildId
      ) {
        controllerSwappedFromRunning = true;
        updateState({
          needRefresh: true,
          candidateBuildId: state.activeWorkerBuildId,
          updateStatus: 'ready',
          updateError: null,
        });
        return;
      }

      if (state.runningBuildId && meta.buildId === state.runningBuildId &&
          state.activeWorkerBuildId === meta.buildId && state.offlineReady && (state.registrationCount??1)<=1) {
        updateState({
          needRefresh: false,
          candidateBuildId: null,
          candidateProgress: null,
          updateStatus: 'up_to_date',
          updateError: null,
        });
      } else if (state.runningBuildId &&
          (meta.buildId !== state.runningBuildId || state.activeWorkerBuildId !== meta.buildId || !state.offlineReady)) {
        // The page alone is not proof of a completed update. A stale controller
        // may still serve the previous shell on the very next normal refresh.
        await inspectCandidateWorker();
        if (!registration?.installing && !registration?.waiting && !state.needRefresh) {
          updateState({
            updateStatus: 'failed',
            updateError:
              'The application and offline controller are not yet synchronized. Check for updates again; save your work and close other StudyVerse windows if needed.',
          });
        }
      } else {
        updateState({
          updateStatus: 'failed',
          updateError: 'The running application build could not be identified. Reopen the application while connected.',
        });
      }
    } catch (error) {
      backoff.recordFailure();
      const message =
        error instanceof Error ? error.message : 'Unable to check for deployment updates.';
      updateState({
        updateStatus: state.needRefresh ? 'ready' : navigator.onLine ? 'failed' : 'offline',
        updateError: message,
      });
    }
  })().finally(() => {
    metaCheckInFlight = null;
  });

  return metaCheckInFlight;
}

function performSingleReload(): void {
  if (reloadDispatched || typeof window === 'undefined') return;
  reloadDispatched = true;
  window.location.reload();
}

export function initOfflinePwa(): void {
  if (initialized) return;
  initialized = true;

  updateState({
    runningBuildId: getRunningBuildId(),
    restartBlockedReason: getUpdateRestartBlockedReason(),
  });

  subscribeUpdateRestartBlockers(() => {
    updateState({ restartBlockedReason: getUpdateRestartBlockedReason() });
  });

  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext ||
    !import.meta.env.PROD
  ) {
    updateState({ swSupported: false, offlineReady: false });
    return;
  }

  observedController = navigator.serviceWorker.controller;

  broadcast = createUpdateBroadcastChannel((msg) => {
    if (msg.type === 'BUILD_META_SEEN') {
      updateState({
        ...(msg.checkedAt >= (state.lastCheckedAt ?? 0)
          ? {latestBuildId:msg.latestBuildId,lastCheckedAt:msg.checkedAt}
          : {}),
      });
    } else if (msg.type === 'UPDATE_CANDIDATE_READY') {
      // A notification is not a request to install/update. Re-read local
      // lifecycle state without initiating another registration or network job.
      if(registration)void inspectCandidateWorker();
    } else if (msg.type === 'REQUEST_STATUS_SYNC' && state.latestBuildId && state.lastCheckedAt) {
      broadcast?.post({
        type: 'BUILD_META_SEEN',
        latestBuildId: state.latestBuildId,
        checkedAt: state.lastCheckedAt,
      });
    }
  });
  broadcast.post({ type: 'REQUEST_STATUS_SYNC' });

  navigator.serviceWorker.addEventListener('message', (event) => {
    const worker = event.source;
    if (
      !worker ||
      (worker !== registration?.installing &&
        worker !== registration?.waiting &&
        worker !== navigator.serviceWorker.controller)
    ) {
      return;
    }
    if (registration?.installing && worker !== registration.installing) return;
    const progress = readOfflinePreparationProgress(event.data);
    if (!progress) return;

    const isCandidate = worker === registration?.installing || worker === registration?.waiting;
    if (isCandidate) {
      updateState({
        candidateProgress: progress,
        updateStatus:
          progress.phase === 'failed'
            ? 'failed'
            : progress.phase === 'verifying'
              ? 'verifying'
              : 'downloading',
        updateError:
          progress.phase === 'failed'
            ? 'Background update preparation failed. Existing offline app remains ready.'
            : null,
        ...(!state.offlineReady
          ? {
              progress,
              registrationError:
                progress.phase === 'failed'
                  ? 'Offline preparation did not finish. Reconnect and retry preparation.'
                  : null,
            }
          : {}),
      });
      return;
    }

    if (!state.offlineReady) {
      updateState({
        progress,
        registrationError:
          progress.phase === 'failed'
            ? 'Offline preparation did not finish. Reconnect and retry preparation.'
            : null,
      });
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const next = navigator.serviceWorker.controller;
    if (observedController && next && next !== observedController) {
      controllerSwappedFromRunning = true;
    }
    observedController = next;
    // Never auto-reload on background controllerchange.
    // Keep UI informative and let explicit Update & Restart handle single reload.
    updateState({
      needRefresh: false,
      activeWorkerBuildId: null,
      offlineReady: false,
      progress: null,
      registrationError: null,
    });
    void checkReadiness();
  });

  const lifecycle = getAppLifecycleCoordinator();
  lifecycle.onResume(() => {
    updateState({ restartBlockedReason: getUpdateRestartBlockedReason() });
    void checkReadiness();
    if (navigator.onLine) {
      void runUpdateCheck('resume');
    }
  });

  lifecycle.onNetworkChange((online) => {
    if (online) {
      void runUpdateCheck('online');
    } else {
      updateState({
        updateStatus: state.needRefresh ? 'ready' : 'offline',
      });
      void checkReadiness();
    }
  });

  window.addEventListener('focus', () => {
    updateState({ restartBlockedReason: getUpdateRestartBlockedReason() });
    void checkReadiness();
  });

  window.addEventListener('sv-game-mode-end',()=>{
    if (deferredGameUpdate && !document.hidden && navigator.onLine) void runUpdateCheck('resume');
  });

  // Periodic 5-minute foreground-only polling while online and visible.
  window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    void runUpdateCheck('periodic');
  }, 60_000);

  navigator.serviceWorker.ready
    .then(() => {
      void checkReadiness();
    })
    .catch(() => undefined);

  void checkReadiness();
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void runUpdateCheck('startup');
  } else {
    void registerOrUpdate(false);
  }
}

export function getPwaRegistrationState(): PwaRegistrationState {
  return state;
}

export function subscribePwaRegistrationState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function checkForAppUpdatesNow(): Promise<void> {
  await runUpdateCheck('manual');
}

export async function retryOfflinePreparation(): Promise<void> {
  if (!state.swSupported || !navigator.onLine || state.applyingUpdate) return;
  if (retryInFlight) return retryInFlight;
  updateState({ registrationError: null, retrying: true, progress: null });
  retryInFlight = (async () => {
    try {
      await registerOrUpdate(true, true);
      const worker = navigator.serviceWorker.controller;
      if (worker && !state.offlineReady && !registration?.installing && !registration?.waiting) {
        await verifyOfflineCache(worker, true);
      }
    } finally {
      updateState({ retrying: false });
      await checkReadiness();
      retryInFlight = null;
    }
  })();
  return retryInFlight;
}

type RestartResult = {restarted:boolean;reason?:string};

async function waitForWorkerInstallation(reg:ServiceWorkerRegistration):Promise<void>{
  const deadline=Date.now()+120000;
  while(reg.installing){
    if(Date.now()>=deadline)throw new Error('Offline preparation did not finish. Keep the current app open and try again.');
    await new Promise<void>(resolve=>window.setTimeout(resolve,250));
  }
}

function isVerifiedNavigationTarget(worker:ServiceWorker,repair:boolean):boolean {
  const controller=navigator.serviceWorker.controller;
  // A hard-refreshed page may be uncontrolled. Only repair may reload that
  // page, and only when the verified worker is the actual activated registration.
  return worker.state==='activated' && !!registration && isRootRegistration(registration) && registration.active===worker &&
    (controller===worker || (repair && controller===null));
}

export function applyUpdateAndRestart():Promise<RestartResult>{
  return restartWithVerifiedWorker(false);
}

export function repairOfflineApplication():Promise<RestartResult>{
  return restartWithVerifiedWorker(true);
}

async function restartWithVerifiedWorker(repair:boolean):Promise<RestartResult>{
  const blocked = getUpdateRestartBlockedReason();
  if (blocked) {
    updateState({ restartBlockedReason: blocked, updateError: blocked });
    return { restarted: false, reason: blocked };
  }

  if (!state.swSupported) {
    return { restarted: false, reason: 'Offline updates are unavailable in this environment.' };
  }

  if(repair && !navigator.onLine)
    return {restarted:false,reason:'Connect to the internet to repair the offline application.'};

  let waiting = registration?.waiting ?? null;
  if (!repair && !waiting && !(state.offlineReady && state.runningBuildId && state.activeWorkerBuildId &&
      state.runningBuildId !== state.activeWorkerBuildId)) {
    return {
      restarted: false,
      reason: 'No verified update build is staged yet. Check for updates while connected.',
    };
  }

  if (state.applyingUpdate) {
    return { restarted: false, reason: 'Update activation is already in progress.' };
  }

  updateState({ applyingUpdate: true, repairing:repair, updateError: null });
  try {
    await getAppLifecycleCoordinator().flushCheckpoints('explicit');
    let repairBuild:string|null=null;
    if(repair){
      await metaCheckInFlight;
      await retryInFlight;
      const meta=await fetchDeploymentBuildMeta();
      repairBuild=meta.buildId;
      updateState({latestBuildId:repairBuild,lastCheckedAt:Date.now(),updateStatus:'checking'});
      await registerOrUpdate(true, true);
      if(!registration)throw new Error('No offline registration could be prepared.');
      await waitForWorkerInstallation(registration);
      waiting=registration.waiting;
      updateState({updateStatus:'verifying'});
    }

    const recheckBlocked = getUpdateRestartBlockedReason();
    if (recheckBlocked) {
      updateState({
        applyingUpdate: false,
        repairing: false,
        restartBlockedReason: recheckBlocked,
        updateError: recheckBlocked,
      });
      return { restarted: false, reason: recheckBlocked };
    }

    const candidate=waiting??(repair?registration?.active:navigator.serviceWorker.controller);
    if (!candidate) throw new Error('No verified update worker is available.');
    const expectedBuild=await queryWorkerBuildId(candidate);
    if(repair && (!expectedBuild||expectedBuild!==repairBuild))
      throw new Error('The latest offline worker is not available yet. Close other StudyVerse windows and try again.');
    const cacheCheck=await verifyOfflineCache(candidate,repair?'repair':false);
    if (!cacheCheck.ready || !expectedBuild ||
        (cacheCheck.buildId && cacheCheck.buildId !== expectedBuild) ||
        (state.latestBuildId && state.latestBuildId !== expectedBuild) ||
        (!repair && expectedBuild === state.runningBuildId && !waiting)) {
      throw new Error('Staged update is incomplete or does not match the expected deployment.');
    }

    if (waiting && navigator.serviceWorker.controller !== waiting) {
      const stagedWorker = waiting;
      if (registration?.waiting !== stagedWorker) throw new Error('The staged update changed. Check again.');
      const activation = await new Promise<'activated' | 'other_clients' | 'rejected' | 'timeout'>((resolve) => {
        let settled = false;
        const done = (result: 'activated' | 'other_clients' | 'rejected' | 'timeout') => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          navigator.serviceWorker.removeEventListener('controllerchange', onSwap);
          stagedWorker.removeEventListener('statechange',onSwap);
          resolve(result);
        };
        const onSwap = () => {
          if (isVerifiedNavigationTarget(stagedWorker,repair) ||
              (repair && registration?.active===stagedWorker && stagedWorker.state==='activated')) done('activated');
        };
        const timer = window.setTimeout(() => done('timeout'), 15000);
        navigator.serviceWorker.addEventListener('controllerchange', onSwap);
        stagedWorker.addEventListener('statechange',onSwap);
        onSwap();
        void requestWorkerSkipWaiting(stagedWorker).then(result => {
          onSwap();
          if (result === 'other_clients' || result === 'rejected') done(result);
          // Ack or timeout is not proof of takeover; wait for the expected controller.
        });
      });
      if (activation === 'other_clients') throw new Error('Save your work and close other StudyVerse tabs or installed app windows before applying this update.');
      if (activation === 'rejected') throw new Error('The update worker rejected activation. Check for updates again.');
      if (activation !== 'activated') throw new Error('Update activation did not complete. Your current page is still open; check again.');
    }
    const active=candidate;
    if(!registration || !isRootRegistration(registration) || registration.active!==active || active.state!=='activated')
      throw new Error('The expected root update is not active.');
    const activeStatus = await verifyOfflineCache(active);
    if (!activeStatus.ready || activeStatus.buildId !== expectedBuild ||
        registration.active!==active || active.state!=='activated' ||
        (state.latestBuildId && state.latestBuildId !== expectedBuild)) {
      throw new Error('The active update could not be verified. Check for updates again.');
    }
    const finalBlock = getUpdateRestartBlockedReason();
    if (finalBlock) throw new Error(finalBlock);

    // Activation can take several seconds. Persist any work changed while waiting.
    await getAppLifecycleCoordinator().flushCheckpoints('explicit');
    const restartBlock = getUpdateRestartBlockedReason();
    if (restartBlock) throw new Error(restartBlock);
    if(repair){
      const fresh=await fetchDeploymentBuildMeta();
      if(fresh.buildId!==expectedBuild)throw new Error('A newer deployment appeared during repair. Check again.');
    }
    const protect=async()=>{
      const blocked=getUpdateRestartBlockedReason();
      if(blocked)throw new Error(blocked);
      await getAppLifecycleCoordinator().flushCheckpoints('explicit');
      const after=getUpdateRestartBlockedReason();
      if(after)throw new Error(after);
    };
    const count=await consolidateStudyVerseRegistrations(registration,active,protect);
    updateState({registrationCount:count});
    await protect();
    if(!isVerifiedNavigationTarget(active,repair))throw new Error('The active update changed. Check again.');
    const lastBlock=getUpdateRestartBlockedReason();
    if(lastBlock)throw new Error(lastBlock);
    performSingleReload();
    return { restarted: true };
  } catch (error) {
    const msg =
      error instanceof Error
        ? error.message
        : 'Unable to flush pending progress before restarting.';
    updateState({ applyingUpdate: false, repairing:false, updateError: msg, ...(repair?{updateStatus:'failed' as const}:{}) });
    return { restarted: false, reason: msg };
  }
}

export async function applyPwaUpdate(): Promise<void> {
  await applyUpdateAndRestart();
}

export async function verifyOfflinePackageAssets(
  assetPaths: readonly string[],
  prepareOptionalPath?: string
): Promise<{ supported: boolean; ok: boolean; cached: string[]; missing: string[]; unavailable?: boolean }> {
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
    return { supported: true, ok: false, cached: [], missing: normalized, unavailable: true };
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const fallback = { supported: true, ok: false, cached: [] as string[], missing: normalized, unavailable: true };
    const timer = window.setTimeout(() => finish(fallback), prepareOptionalPath ? 60000 : 5000);
    function finish(result: typeof fallback) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = (event) => {
      if (event.data?.type !== 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES') return;
      const cached = Array.isArray(event.data.cached) ? (event.data.cached as string[]) : [];
      const missing = Array.isArray(event.data.missing)
        ? (event.data.missing as string[])
        : normalized;
      finish({
        supported: true,
        ok: event.data.ok === true && missing.length === 0,
        unavailable: false,
        cached,
        missing,
      });
    };
    try {
      worker.postMessage(
        {
          type: 'STUDYVERSE_OFFLINE_VERIFY_PACKAGES',
          paths: normalized,
          ...(prepareOptionalPath ? { prepareOptionalPath, buildId: getRunningBuildId() } : {}),
        },
        [channel.port2]
      );
    } catch {
      finish(fallback);
    }
  });
}
