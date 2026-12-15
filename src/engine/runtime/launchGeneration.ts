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
  /** Drain cleanup registered after cancellation by already accepted setup. */
  drainLateCleanup():Promise<void>;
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
    const lateCleanups=new Set<Promise<void>>();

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
            const late=Promise.resolve(callback()).then(()=>{},()=>{});
            lateCleanups.add(late);
            void late.then(()=>lateCleanups.delete(late));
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
      async drainLateCleanup(){
        while(lateCleanups.size)await Promise.all([...lateCleanups]);
      },
      dispose() {
        if (disposePromise) return disposePromise;
        disposed = true;
        const pending = cleanups.splice(0, cleanups.length).reverse();
        // Publish the promise before aborting: abort listeners may synchronously
        // call dispose or begin a new launch. Preserve all older teardown work.
        disposePromise = Promise.resolve().then(async () => {
          await previousDisposed;
          for (const fn of pending) {
            try {
              await fn();
            } catch {
              // Ensure every registered teardown callback still runs
            }
          }
        });
        if (activeHandle === handle) activeHandle = null;
        pendingPreviousDisposal = Promise.all([pendingPreviousDisposal, disposePromise]).then(() => {});
        if (!abortController.signal.aborted) abortController.abort();
        return disposePromise;
      },
    };

    return handle;
  }

  return {
    beginLaunch() {
      const previous = activeHandle;
      const generation = ++latestGeneration;
      if (previous) void previous.dispose();
      const next = createHandle(generation, pendingPreviousDisposal);
      // A synchronous abort listener may already have launched a newer generation.
      if (latestGeneration === generation) activeHandle = next;
      else void next.dispose();
      return next;
    },
    getCurrentGeneration: () => latestGeneration,
    isCurrent: (generation: number) =>
      generation === latestGeneration && activeHandle?.generation === generation && !activeHandle.isDisposed(),
    disposeCurrent() {
      if (!activeHandle) return pendingPreviousDisposal;
      void activeHandle.dispose();
      return pendingPreviousDisposal;
    },
    disposeAll() {
      latestGeneration += 1;
      if (!activeHandle) return pendingPreviousDisposal;
      void activeHandle.dispose();
      return pendingPreviousDisposal;
    },
  };
}
