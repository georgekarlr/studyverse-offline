import type { RuntimeLifecyclePhase } from './runtimeTypes';

export const PRACTICE_FRAME_INTERRUPTED = 'The game document reloaded unexpectedly. Restart Game or switch to Study Standard.';

/** Each trusted launch may load once; a further load is an interruption,
 * not a new question attempt. Ignore already-terminal message sessions. */
export function createPracticeFrameLoadGuard<T extends object>() {
  const seen = new WeakSet<T>();
  return {
    observe(session: T, phase: RuntimeLifecyclePhase): 'initial' | 'interrupted' | 'ignore' {
      if (phase !== 'mounted' && phase !== 'active') return 'ignore';
      if (seen.has(session)) return 'interrupted';
      seen.add(session);
      return 'initial';
    },
  };
}
