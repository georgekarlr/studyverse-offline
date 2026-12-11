/**
 * Pure monotonic launch generation and LIFO teardown coordinator.
 *
 * Prevents stale async setup/asset/mount work from attaching after cancel,
 * rapid relaunch, navigation, or pagehide/detach, and guarantees idempotent
 * single-execution LIFO cleanup per launch generation.
 */

export type TeardownCallback = () => void | Promise<void>;

export interface LaunchGenerationHandle {
  readonly generation: number;
  readonly signal: AbortSignal;
  readonly previousDisposed: Promise<void>;
  isCurrent(): boolean;
  isDisposed(): boolean;
  onCleanup(callback: TeardownCallback): () => void;
  dispose(): Promise<void>;
}

export interface LaunchGenerationCoordinator {
  beginLaunch(): LaunchGenerationHandle;
  getCurrentGeneration(): number;
  isCurrent(generation: number): boolean;
  disposeCurrent(): Promise<void>;
  disposeAll(): Promise<void>;
}

export function createLaunchGenerationCoordinator(): LaunchGenerationCoordinator {
  let latestGeneration = 0;
  let activeHandle: LaunchGenerationHandle | null = null;
  let pendingPreviousDisposal: Promise<void> = Promise.resolve();

  function createHandle(generation: number, previousDisposed: Promise<void>): LaunchGenerationHandle {
    const abortController = new AbortController();
    const cleanups: TeardownCallback[] = [];
    let disposed = false;
    let disposePromise: Promise<void> | null = null;

    const handle: LaunchGenerationHandle = {
      generation,
      signal: abortController.signal,
      previousDisposed,
      isCurrent: () => !disposed && latestGeneration === generation,
      isDisposed: () => disposed,
      onCleanup(callback) {
        if (typeof callback !== 'function') return () => {};
        if (disposed) {
          try {
            void callback();
          } catch {
            // Cleanup hooks run best-effort once disposed
          }
          return () => {};
        }
        cleanups.push(callback);
        let removed = false;
        return () => {
          if (removed) return;
          removed = true;
          const idx = cleanups.indexOf(callback);
          if (idx >= 0) cleanups.splice(idx, 1);
        };
      },
      dispose() {
        if (disposePromise) return disposePromise;
        disposed = true;
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
        if (activeHandle === handle) {
          activeHandle = null;
        }
        const pending = cleanups.splice(0, cleanups.length).reverse();
        disposePromise = (async () => {
          for (const fn of pending) {
            try {
              await fn();
            } catch {
              // Ensure every registered teardown callback still runs
            }
          }
        })();
        return disposePromise;
      },
    };

    return handle;
  }

  return {
    beginLaunch() {
      const previous = activeHandle;
      if (previous) {
        pendingPreviousDisposal = previous.dispose();
      }
      latestGeneration += 1;
      const next = createHandle(latestGeneration, pendingPreviousDisposal);
      activeHandle = next;
      return next;
    },
    getCurrentGeneration: () => latestGeneration,
    isCurrent: (generation: number) =>
      generation === latestGeneration && activeHandle?.generation === generation && !activeHandle.isDisposed(),
    disposeCurrent() {
      if (!activeHandle) return pendingPreviousDisposal;
      const disposing = activeHandle.dispose();
      pendingPreviousDisposal = disposing;
      return disposing;
    },
    disposeAll() {
      latestGeneration += 1;
      if (!activeHandle) return pendingPreviousDisposal;
      const disposing = activeHandle.dispose();
      pendingPreviousDisposal = disposing;
      return disposing;
    },
  };
}
