export type SuspendReason = 'hidden' | 'pagehide_persisted' | 'pagehide_unload';

export interface ResumeEventInfo {
  readonly fromBfcache: boolean;
  readonly wasSuspended: boolean;
  readonly timestamp: number;
}

export type FlushReason = 'suspend' | 'pagehide' | 'explicit';

export interface LifecycleSnapshot {
  readonly visible: boolean;
  readonly focused: boolean;
  readonly online: boolean;
  readonly suspended: boolean;
}

export interface LifecycleCoordinator {
  getSnapshot(): LifecycleSnapshot;
  subscribeState(listener: (snapshot: LifecycleSnapshot) => void): () => void;
  onSuspend(listener: (reason: SuspendReason) => void): () => void;
  onResume(listener: (info: ResumeEventInfo) => void): () => void;
  onNetworkChange(listener: (online: boolean) => void): () => void;
  onCheckpointFlush(listener: (reason: FlushReason) => void | Promise<void>): () => void;
  flushCheckpoints(reason?: FlushReason): Promise<void>;
  /** Mark a periodic foreground check timestamp so coalesced focus/visibility events do not duplicate requests. */
  shouldRunDueCheck(key: string, minIntervalMs: number, now?: number): boolean;
  markCheckCompleted(key: string, now?: number): void;
  resetDueCheck(key: string): void;
  dispose(): void;
}

export function createLifecycleCoordinator(): LifecycleCoordinator {
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

  let visible = isBrowser ? !document.hidden : true;
  let focused = isBrowser && typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  let suspended = !visible;

  const stateListeners = new Set<(snapshot: LifecycleSnapshot) => void>();
  const suspendListeners = new Set<(reason: SuspendReason) => void>();
  const resumeListeners = new Set<(info: ResumeEventInfo) => void>();
  const networkListeners = new Set<(online: boolean) => void>();
  const flushListeners = new Set<(reason: FlushReason) => void | Promise<void>>();
  const lastCheckTimestamps = new Map<string, number>();

  let pendingResumeInfo: ResumeEventInfo | null = null;
  let resumeTimer: number | null = null;
  let networkTimer: number | null = null;
  let pendingNetworkState: boolean | null = null;
  let lastFlushedAt = 0;

  function getSnapshot(): LifecycleSnapshot {
    return { visible, focused, online, suspended };
  }

  function emitSnapshot() {
    const snap = getSnapshot();
    for (const listener of Array.from(stateListeners)) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber errors so lifecycle events never wedge other subsystems.
      }
    }
  }

  async function flushCheckpoints(reason: FlushReason = 'explicit'): Promise<void> {
    const now = Date.now();
    if (reason !== 'explicit' && now - lastFlushedAt < 120) {
      return;
    }
    lastFlushedAt = now;
    const promises: Array<Promise<void>> = [];
    for (const listener of Array.from(flushListeners)) {
      try {
        const result = listener(reason);
        if (result && typeof (result as Promise<void>).then === 'function') {
          promises.push(Promise.resolve(result));
        }
      } catch (error) {
        promises.push(Promise.reject(error));
      }
    }
    const outcomes = await Promise.allSettled(promises);
    if (reason === 'explicit' && outcomes.some(outcome => outcome.status === 'rejected')) {
      throw new Error('Current work could not be protected. Resolve the save problem before restarting.');
    }
  }

  function emitSuspend(reason: SuspendReason) {
    suspended = true;
    emitSnapshot();
    void flushCheckpoints(reason === 'hidden' ? 'suspend' : 'pagehide');
    for (const listener of Array.from(suspendListeners)) {
      try {
        listener(reason);
      } catch {
        // Ignore suspend subscriber failures.
      }
    }
  }

  function scheduleResume(fromBfcache: boolean, wasSuspended: boolean) {
    pendingResumeInfo = {
      fromBfcache: Boolean(pendingResumeInfo?.fromBfcache || fromBfcache),
      wasSuspended: Boolean(pendingResumeInfo?.wasSuspended || wasSuspended),
      timestamp: Date.now(),
    };
    if (!isBrowser) return;
    if (resumeTimer !== null) return;
    resumeTimer = window.setTimeout(() => {
      resumeTimer = null;
      const info = pendingResumeInfo;
      pendingResumeInfo = null;
      if (!info || !visible) return;
      suspended = false;
      emitSnapshot();
      for (const listener of Array.from(resumeListeners)) {
        try {
          listener(info);
        } catch {
          // Ignore resume subscriber failures.
        }
      }
    }, 32);
  }

  function scheduleNetworkChange(nextOnline: boolean) {
    pendingNetworkState = nextOnline;
    if (!isBrowser) return;
    if (networkTimer !== null) window.clearTimeout(networkTimer);
    networkTimer = window.setTimeout(() => {
      networkTimer = null;
      const resolved = pendingNetworkState;
      pendingNetworkState = null;
      if (resolved === null) return;
      for (const listener of Array.from(networkListeners)) {
        try {
          listener(resolved);
        } catch {
          // Ignore network subscriber failures.
        }
      }
    }, 80);
  }

  const onVisibilityChange = () => {
    const nextVisible = !document.hidden;
    if (nextVisible === visible) return;
    const wasSuspended = suspended;
    visible = nextVisible;
    if (!visible) {
      if (resumeTimer !== null) {
        window.clearTimeout(resumeTimer);
        resumeTimer = null;
        pendingResumeInfo = null;
      }
      emitSuspend('hidden');
    } else {
      scheduleResume(false, wasSuspended);
    }
  };

  const onFocus = () => {
    if (!focused) {
      focused = true;
      emitSnapshot();
    }
    if (visible && suspended) {
      scheduleResume(false, true);
    }
  };

  const onBlur = () => {
    if (focused) {
      focused = false;
      emitSnapshot();
    }
  };

  const onPageHide = (event: PageTransitionEvent) => {
    visible = false;
    if (resumeTimer !== null) {
      window.clearTimeout(resumeTimer);
      resumeTimer = null;
      pendingResumeInfo = null;
    }
    emitSuspend(event.persisted ? 'pagehide_persisted' : 'pagehide_unload');
  };

  const onPageShow = (event: PageTransitionEvent) => {
    const wasSuspended = suspended;
    visible = !document.hidden;
    focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (visible) {
      scheduleResume(Boolean(event.persisted), wasSuspended || Boolean(event.persisted));
    } else {
      emitSnapshot();
    }
  };

  const onOnline = () => {
    if (online) return;
    online = true;
    emitSnapshot();
    scheduleNetworkChange(true);
  };

  const onOffline = () => {
    if (!online) return;
    online = false;
    emitSnapshot();
    scheduleNetworkChange(false);
  };

  if (isBrowser) {
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }

  return {
    getSnapshot,
    subscribeState(listener) {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    onSuspend(listener) {
      suspendListeners.add(listener);
      return () => suspendListeners.delete(listener);
    },
    onResume(listener) {
      resumeListeners.add(listener);
      return () => resumeListeners.delete(listener);
    },
    onNetworkChange(listener) {
      networkListeners.add(listener);
      return () => networkListeners.delete(listener);
    },
    onCheckpointFlush(listener) {
      flushListeners.add(listener);
      return () => flushListeners.delete(listener);
    },
    flushCheckpoints,
    shouldRunDueCheck(key, minIntervalMs, now = Date.now()) {
      const last = lastCheckTimestamps.get(key) ?? 0;
      if (last > now) {
        // Clock moved backwards: allow re-checking safely.
        lastCheckTimestamps.set(key, 0);
        return true;
      }
      return now - last >= minIntervalMs;
    },
    markCheckCompleted(key, now = Date.now()) {
      lastCheckTimestamps.set(key, now);
    },
    resetDueCheck(key) {
      lastCheckTimestamps.delete(key);
    },
    dispose() {
      if (isBrowser) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        if (resumeTimer !== null) window.clearTimeout(resumeTimer);
        if (networkTimer !== null) window.clearTimeout(networkTimer);
      }
      stateListeners.clear();
      suspendListeners.clear();
      resumeListeners.clear();
      networkListeners.clear();
      flushListeners.clear();
      lastCheckTimestamps.clear();
    },
  };
}

let sharedCoordinator: LifecycleCoordinator | null = null;

export function getAppLifecycleCoordinator(): LifecycleCoordinator {
  if (!sharedCoordinator) {
    sharedCoordinator = createLifecycleCoordinator();
  }
  return sharedCoordinator;
}
