export type PwaUpdateStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'up_to_date'
  | 'offline'
  | 'failed';

export interface DeploymentBuildMetadata {
  buildId: string;
  builtAt: string | null;
  precacheCount: number | null;
}

const BUILD_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const UPDATE_CHANNEL_NAME = 'studyverse-pwa-updates';
const INITIAL_BACKOFF_MS = 15_000;
const MAX_BACKOFF_MS = 5 * 60_000;

export const PWA_FOREGROUND_CHECK_INTERVAL_MS = 5 * 60_000;
export const PWA_RECONNECT_CHECK_COOLDOWN_MS = 15_000;

export function getRunningBuildId(): string | null {
  try {
    const raw = import.meta.env.VITE_STUDYVERSE_BUILD_ID;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    return BUILD_ID_PATTERN.test(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

export function parseBuildMetaPayload(raw: unknown): DeploymentBuildMetadata | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.buildId !== 'string') return null;
  const buildId = record.buildId.trim();
  if (!BUILD_ID_PATTERN.test(buildId)) return null;
  const builtAt =
    typeof record.builtAt === 'string' && record.builtAt.trim().length <= 64
      ? record.builtAt.trim()
      : null;
  const precacheCount =
    typeof record.precacheCount === 'number' &&
    Number.isSafeInteger(record.precacheCount) &&
    record.precacheCount > 0
      ? record.precacheCount
      : null;
  return { buildId, builtAt, precacheCount };
}

export async function fetchDeploymentBuildMeta(): Promise<DeploymentBuildMetadata> {
  const response = await fetch('/build-meta.json', {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-store',
    },
  });
  if (!response.ok) {
    throw new Error(`Update metadata check failed (${response.status}).`);
  }
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json') && !contentType.includes('text/json')) {
    throw new Error('Invalid deployment metadata content type.');
  }
  const parsed = parseBuildMetaPayload(await response.json());
  if (!parsed) {
    throw new Error('Deployment metadata is invalid or incomplete.');
  }
  return parsed;
}

export function queryWorkerBuildId(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => finish(null), 2500);
    function finish(value: string | null) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    }
    channel.port1.onmessage = (event) => {
      if (event.data?.type !== 'STUDYVERSE_BUILD_INFO') return;
      const raw = event.data.buildId;
      finish(typeof raw === 'string' && BUILD_ID_PATTERN.test(raw) ? raw : null);
    };
    try {
      worker.postMessage({ type: 'STUDYVERSE_BUILD_INFO' }, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

export type WorkerActivationResponse = 'acknowledged' | 'other_clients' | 'rejected' | 'unknown';

export function requestWorkerSkipWaiting(worker: ServiceWorker): Promise<WorkerActivationResponse> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => finish('unknown'), 3000);
    function finish(result: WorkerActivationResponse) {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = (event) => {
      if (event.data?.type === 'STUDYVERSE_SKIP_WAITING_ACK') {
        finish('acknowledged');
      } else if (event.data?.type === 'STUDYVERSE_SKIP_WAITING_REJECTED') {
        finish(event.data.reason === 'other_clients' ? 'other_clients' : 'rejected');
      }
    };
    try {
      worker.postMessage({ type: 'STUDYVERSE_SKIP_WAITING' }, [channel.port2]);
    } catch {
      // Without the response port we cannot receive a safety rejection.
      finish('unknown');
    }
  });
}

export class UpdateCheckBackoff {
  private failures = 0;
  private blockedUntil = 0;

  canCheck(force: boolean, now = Date.now()): boolean {
    if (force) return true;
    return now >= this.blockedUntil;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.blockedUntil = 0;
  }

  recordFailure(now = Date.now()): void {
    this.failures = Math.min(this.failures + 1, 8);
    const delay = Math.min(MAX_BACKOFF_MS, INITIAL_BACKOFF_MS * Math.pow(2, this.failures - 1));
    this.blockedUntil = now + delay;
  }
}

// Keep deployment download attempts independent of metadata polling. The
// shared record survives reloads and is advisory when storage is unavailable.
const ATTEMPT_KEY = 'studyverse-pwa-install-attempt-v1';
type InstallAttempt = {buildId:string; attempts:number; nextAt:number};

export class WorkerInstallGate {
  private memory: InstallAttempt | null = null;
  private read(): InstallAttempt | null {
    try {
      const raw = localStorage.getItem(ATTEMPT_KEY);
      if (!raw) return null;
      const record = JSON.parse(raw) as InstallAttempt;
      if (BUILD_ID_PATTERN.test(record.buildId) && Number.isSafeInteger(record.attempts) &&
          record.attempts > 0 && record.attempts <= 8 && Number.isFinite(record.nextAt)) return record;
      return null;
    } catch { return this.memory; }
  }
  reserve(buildId:string, manual=false, now=Date.now()):boolean {
    const previous = this.read();
    const same = previous?.buildId === buildId;
    if (!manual && previous && same && now < previous.nextAt) return false;
    const attempts = Math.min((previous && same ? previous.attempts : 0) + 1, 8);
    const nextAt = now + Math.min(30*60_000, 60_000 * 2 ** (attempts-1));
    this.memory = {buildId,attempts,nextAt};
    try { localStorage.setItem(ATTEMPT_KEY,JSON.stringify(this.memory)); } catch {}
    return true;
  }
  verified(buildId:string):void {
    if (this.read()?.buildId !== buildId) return;
    this.memory = null;
    try { localStorage.removeItem(ATTEMPT_KEY); } catch {}
  }
}

// Web Locks serialize app-initiated update requests across tabs. The browser
// still owns its navigation-triggered worker checks and lifecycle.
export async function withWorkerUpdateLock(task:()=>Promise<void>, manual=false):Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    await navigator.locks.request('studyverse-pwa-worker-update-v1',{ifAvailable:!manual},async lock=>{
      if (lock) await task();
    });
    return;
  }
  await task();
}

export type UpdateBroadcastMessage =
  | {
      type: 'BUILD_META_SEEN';
      latestBuildId: string;
      checkedAt: number;
    }
  | {
      type: 'UPDATE_CANDIDATE_READY';
      candidateBuildId: string | null;
    }
  | {
      type: 'REQUEST_STATUS_SYNC';
    };

export function createUpdateBroadcastChannel(
  onMessage: (msg: UpdateBroadcastMessage) => void
): { post: (msg: UpdateBroadcastMessage) => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') {
    return {
      post: () => undefined,
      close: () => undefined,
    };
  }
  try {
    const channel = new BroadcastChannel(UPDATE_CHANNEL_NAME);
    channel.onmessage = (event) => {
      const data = event.data as UpdateBroadcastMessage | null;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      onMessage(data);
    };
    return {
      post: (msg) => {
        try {
          channel.postMessage(msg);
        } catch {
          // Ignore closed or restricted channel posts.
        }
      },
      close: () => {
        try {
          channel.close();
        } catch {
          // Ignore channel close errors.
        }
      },
    };
  } catch {
    return {
      post: () => undefined,
      close: () => undefined,
    };
  }
}

const restartBlockers = new Map<string, () => string | null>();
const blockerListeners = new Set<() => void>();

export function registerUpdateRestartBlocker(
  blockerId: string,
  getReason: () => string | null
): () => void {
  restartBlockers.set(blockerId, getReason);
  for (const fn of blockerListeners) fn();
  return () => {
    restartBlockers.delete(blockerId);
    for (const fn of blockerListeners) fn();
  };
}

export function getUpdateRestartBlockedReason(): string | null {
  for (const getReason of restartBlockers.values()) {
    try {
      const reason = getReason();
      if (reason && reason.trim()) return reason.trim();
    } catch {
      return 'An active workspace operation prevented restarting right now.';
    }
  }
  return null;
}

export function subscribeUpdateRestartBlockers(listener: () => void): () => void {
  blockerListeners.add(listener);
  return () => {
    blockerListeners.delete(listener);
  };
}
