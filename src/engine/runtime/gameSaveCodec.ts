import type { GameSaveIntegrationType, GameSaveScope, GameSaveWriteResult } from './gameSaveTypes';

export const GAME_SAVE_LIMITS = Object.freeze({
  maxStateBytes: 64 * 1024,
  maxDepth: 16,
  maxNodes: 4096,
  maxSavesPerAccount: 128,
  maxAccountBytes: 4 * 1024 * 1024,
  minGuestCheckpointIntervalMs: 2000,
});

const FORBIDDEN_SAVE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return encoder.encode(text).byteLength;
}

export function isSaveCapableIntegrationType(value: unknown): value is GameSaveIntegrationType {
  return value === 'study_adventure' || value === 'independent';
}

export function normalizeGameSaveScope(moduleId: unknown, integrationType: unknown): GameSaveScope {
  if (typeof moduleId !== 'string' || !moduleId.trim()) {
    throw new Error('Choose a valid game module ID for saved state.');
  }
  if (!isSaveCapableIntegrationType(integrationType)) {
    throw new Error(`Game saves are not supported for "${String(integrationType ?? '')}".`);
  }
  return {
    moduleId: moduleId.trim(),
    integrationType,
  };
}

export function normalizeSaveStateVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1000000) {
    throw new Error('Save schema version must be a positive integer (1 to 1,000,000).');
  }
  return value;
}

export type EncodeGameSaveResult =
  | {
      readonly ok: true;
      readonly json: string;
      readonly cloned: unknown;
      readonly byteLength: number;
      readonly nodeCount: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export function encodeGameSaveState(value: unknown): EncodeGameSaveResult {
  const activeAncestors = new WeakSet<object>();
  let nodeCount = 0;

  function cloneAndValidate(current: unknown, depth: number): unknown {
    nodeCount += 1;
    if (nodeCount > GAME_SAVE_LIMITS.maxNodes) {
      throw new Error(`Saved game state exceeds the maximum of ${GAME_SAVE_LIMITS.maxNodes} values.`);
    }

    if (current === null || typeof current === 'boolean' || typeof current === 'string') {
      return current;
    }

    if (typeof current === 'number') {
      if (!Number.isFinite(current) || Object.is(current, -0)) {
        throw new Error('Saved game state cannot contain NaN, Infinity, or negative zero.');
      }
      return current;
    }

    if (typeof current !== 'object') {
      throw new Error(`Saved game state contains unsupported value type "${typeof current}".`);
    }

    if (depth >= GAME_SAVE_LIMITS.maxDepth) {
      throw new Error(`Saved game state exceeds the maximum nesting depth of ${GAME_SAVE_LIMITS.maxDepth}.`);
    }

    if (activeAncestors.has(current)) {
      throw new Error('Saved game state cannot contain circular references.');
    }

    activeAncestors.add(current);
    try {
      if (Array.isArray(current)) {
        const result: unknown[] = [];
        for (let i = 0; i < current.length; i += 1) {
          if (!Object.prototype.hasOwnProperty.call(current, i)) {
            throw new Error('Saved game state cannot contain sparse arrays.');
          }
          result.push(cloneAndValidate(current[i], depth + 1));
        }
        return result;
      }

      const proto = Object.getPrototypeOf(current);
      if (proto !== Object.prototype && proto !== null) {
        throw new Error('Saved game state may only contain plain JSON objects.');
      }

      if (Object.getOwnPropertySymbols(current).length > 0) {
        throw new Error('Saved game state cannot contain Symbol keys.');
      }

      const out: Record<string, unknown> = {};
      const keys = Object.keys(current as Record<string, unknown>);
      for (const key of keys) {
        if (FORBIDDEN_SAVE_KEYS.has(key)) {
          throw new Error(`Saved game state contains reserved property "${key}".`);
        }
        const desc = Object.getOwnPropertyDescriptor(current, key);
        if (!desc || desc.get || desc.set || !Object.hasOwn(desc, 'value')) {
          throw new Error(`Saved game state property "${key}" must be a plain data property.`);
        }
        Object.defineProperty(out, key, {
          value: cloneAndValidate(desc.value, depth + 1),
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      return out;
    } finally {
      activeAncestors.delete(current);
    }
  }

  try {
    const cloned = cloneAndValidate(value, 0);
    const json = JSON.stringify(cloned);
    if (typeof json !== 'string') {
      return { ok: false, error: 'Saved game state must serialize cleanly to JSON.' };
    }
    const byteLength = utf8ByteLength(json);
    if (byteLength > GAME_SAVE_LIMITS.maxStateBytes) {
      return {
        ok: false,
        error: `Saved game state (${byteLength} bytes) exceeds the ${GAME_SAVE_LIMITS.maxStateBytes} byte limit.`,
      };
    }
    return {
      ok: true,
      json,
      cloned,
      byteLength,
      nodeCount,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Invalid saved game state.',
    };
  }
}

export type DecodeGameSaveResult =
  | { readonly ok: true; readonly state: unknown; readonly byteLength: number }
  | { readonly ok: false; readonly error: string };

export function decodeGameSaveState(json: string): DecodeGameSaveResult {
  if (typeof json !== 'string' || !json.trim()) {
    return { ok: false, error: 'Saved game state JSON is empty.' };
  }
  const byteLength = utf8ByteLength(json);
  if (byteLength > GAME_SAVE_LIMITS.maxStateBytes) {
    return {
      ok: false,
      error: `Saved game state (${byteLength} bytes) exceeds the ${GAME_SAVE_LIMITS.maxStateBytes} byte limit.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Saved game state is not valid JSON.' };
  }
  const checked = encodeGameSaveState(parsed);
  if (!checked.ok) {
    return checked;
  }
  return {
    ok: true,
    state: checked.cloned,
    byteLength: checked.byteLength,
  };
}

export interface CoalescedSaveCoordinatorOptions {
  readonly minIntervalMs?: number;
  readonly now?: () => number;
  readonly setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeoutFn?: (handle: ReturnType<typeof setTimeout>) => void;
  readonly write: (state: unknown, bypassRateLimit: boolean) => Promise<GameSaveWriteResult>;
}

export interface CoalescedSaveCoordinator {
  requestSave(state: unknown, options?: { bypassRateLimit?: boolean }): Promise<GameSaveWriteResult>;
  flush(): Promise<GameSaveWriteResult | null>;
  /** Call after dispose to await only an already-started durable write. */
  drainAccepted(): Promise<void>;
  dispose(): void;
  hasPending(): boolean;
}

/**
 * Coalesces rapid guest checkpoint requests so at most one write is in flight
 * and accepted guest writes are separated by `minIntervalMs` (default 2000ms).
 * Host-confirmed exits pass `bypassRateLimit: true` without bypassing CAS.
 */
export function createCoalescedGameSaveCoordinator(
  options: CoalescedSaveCoordinatorOptions
): CoalescedSaveCoordinator {
  const minIntervalMs = options.minIntervalMs ?? GAME_SAVE_LIMITS.minGuestCheckpointIntervalMs;
  const now = options.now ?? (() => Date.now());
  const setTimer = options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimeoutFn ?? ((id) => clearTimeout(id));

  let disposed = false;
  let lastAcceptedAt = -Infinity;
  let inFlight: Promise<void> | null = null;
  let waitTimer: ReturnType<typeof setTimeout> | null = null;
  let queued: {
    state: unknown;
    bypassRateLimit: boolean;
    resolvers: Array<{
      resolve: (res: GameSaveWriteResult) => void;
      reject: (err: unknown) => void;
    }>;
  } | null = null;

  function cancelTimer(): void {
    if (waitTimer !== null) {
      clearTimer(waitTimer);
      waitTimer = null;
    }
  }

  function schedulePump(): void {
    if (disposed || inFlight || !queued) return;
    const elapsed = now() - lastAcceptedAt;
    const delay = queued.bypassRateLimit ? 0 : Math.max(0, minIntervalMs - elapsed);
    if (delay === 0) {
      void pump();
      return;
    }
    if (waitTimer === null) {
      waitTimer = setTimer(() => {
        waitTimer = null;
        void pump();
      }, delay);
    }
  }

  async function pump(): Promise<void> {
    if (disposed || inFlight || !queued) return;
    cancelTimer();

    const batch = queued;
    queued = null;

    const task = (async () => {
      try {
        const result = await options.write(batch.state, batch.bypassRateLimit);
        if (result.ok) {
          lastAcceptedAt = now();
        }
        for (const r of batch.resolvers) {
          r.resolve(result);
        }
      } catch (err) {
        for (const r of batch.resolvers) {
          r.reject(err);
        }
      } finally {
        inFlight = null;
        if (queued && !disposed) {
          schedulePump();
        }
      }
    })();

    inFlight = task;
    await task;
  }

  function requestSave(
    state: unknown,
    opts?: { bypassRateLimit?: boolean }
  ): Promise<GameSaveWriteResult> {
    if (disposed) {
      return Promise.resolve({
        ok: false,
        reason: 'stale_launch',
        error: 'Game save coordinator has been disposed.',
      });
    }
    const encoded = encodeGameSaveState(state);
    if (!encoded.ok) {
      return Promise.resolve({
        ok: false,
        reason: 'invalid_state',
        error: encoded.error,
      });
    }
    const bypass = Boolean(opts?.bypassRateLimit);
    return new Promise<GameSaveWriteResult>((resolve, reject) => {
      if (queued) {
        queued.state = encoded.cloned;
        queued.bypassRateLimit = queued.bypassRateLimit || bypass;
        queued.resolvers.push({ resolve, reject });
      } else {
        queued = {
          state: encoded.cloned,
          bypassRateLimit: bypass,
          resolvers: [{ resolve, reject }],
        };
      }
      if (bypass) {
        cancelTimer();
      }
      schedulePump();
    });
  }

  async function flush(): Promise<GameSaveWriteResult | null> {
    if (disposed) return null;
    if (queued) {
      queued.bypassRateLimit = true;
      cancelTimer();
      const pendingPromise = new Promise<GameSaveWriteResult>((resolve, reject) => {
        queued!.resolvers.push({ resolve, reject });
      });
      if (!inFlight) {
        void pump();
      }
      return pendingPromise;
    }
    if (inFlight) {
      await inFlight;
    }
    return null;
  }

  function dispose(): void {
    disposed = true;
    cancelTimer();
    if (queued) {
      const batch = queued;
      queued = null;
      for (const r of batch.resolvers) {
        r.resolve({
          ok: false,
          reason: 'stale_launch',
          error: 'Game save coordinator disposed before flushing.',
        });
      }
    }
  }

  return {
    requestSave,
    flush,
    drainAccepted: async () => { await inFlight; },
    dispose,
    hasPending: () => Boolean(queued || inFlight),
  };
}
