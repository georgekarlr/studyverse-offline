import type { RuntimeLifecyclePhase } from './runtimeTypes';

export const PRACTICE_FRAME_INTERRUPTED = 'The game document reloaded unexpectedly. Restart Game or switch to Study Standard.';
export type PracticeFrameLoadDecision = 'initial' | 'interrupted' | 'ignore';

/** The first document load belongs to the active launch; another load of
 * that same launch must not silently reopen a question or reuse its token.
 * A fresh host launch (Retry, Next, etc.) receives a new session identity.
 */
export function createPracticeFrameLoadGuard<T extends object>() {
  const seen = new WeakSet<T>();
  return {
    observe(session: T, phase: RuntimeLifecyclePhase): PracticeFrameLoadDecision {
      if (phase !== 'mounted' && phase !== 'active') return 'ignore';
      if (seen.has(session)) return 'interrupted';
      seen.add(session);
      return 'initial';
    },
  };
}
