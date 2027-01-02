import {MarketplaceApiError, type PublicationBlocker} from './marketplaceError';

const INTERVAL = 45_000;
const WAIT_LIMIT = 13 * 60_000;

export type PublicationWait = {
  blocker: PublicationBlocker | null;
  retryAt: number | null;
  retryNow: (() => void) | null;
};
export type OnPublicationWait = (wait: PublicationWait | null) => void;

function waitForRetry(blocker: PublicationBlocker | null, retryAt: number,
  report: OnPublicationWait, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    let waiting = true;
    function finish() {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      if (signal?.aborted) reject(signal.reason);
      else resolve();
    }
    const timer = setTimeout(finish, Math.max(0, retryAt - Date.now()));
    signal?.addEventListener('abort', finish, {once: true});
    report({blocker, retryAt, retryNow: finish});
  });
}

/** Retry admission only. All attempts share the frozen request and its idempotency key.
 * The timer and button wake the same loop, so neither can start a parallel transfer. */
export async function beginWhenAvailable<T>(begin: () => Promise<T>, signal?: AbortSignal,
  report?: OnPublicationWait): Promise<T> {
  const deadline = Date.now() + WAIT_LIMIT;
  try {
    for (;;) {
      signal?.throwIfAborted();
      try {
        return await begin();
      } catch (error) {
        signal?.throwIfAborted();
        if (!report || !(error instanceof MarketplaceApiError) || error.status !== 409 ||
          !(error.code === 'offline_game_transfer_limit' ||
            (error.code === 'offline_game_staging_quota_exceeded' && error.blocker?.reason === 'storage'))) throw error;
        const blocker = error.blocker;
        const now = Date.now();
        if (now >= deadline) {
          const game = blocker?.title ? ' for “' + blocker.title + '”' : '';
          if (blocker?.reason === 'storage' || blocker?.reason === 'provider') {
            throw new Error('Storage work' + game + ' is still pending. Resume this submission later.');
          }
          throw new Error('An upload' + game + ' is still pending. Finish or cancel it in the original project, then resume here.');
        }
        await waitForRetry(blocker, Math.min(now + INTERVAL, deadline), report, signal);
        signal?.throwIfAborted();
        report({blocker, retryAt: null, retryNow: null});
      }
    }
  } finally {
    report?.(null);
  }
}
