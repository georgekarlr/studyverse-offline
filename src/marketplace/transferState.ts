import { isRuntimeFingerprint, sameMarketplaceIdentity, sameRuntime } from './domain';
import type { MarketplaceIdentity, RuntimeFingerprint } from './domain';

export type TransferOperation = 'publish' | 'publish_update' | 'install' | 'update';
export type TransferStatus = 'staging' | 'paused' | 'verifying' | 'committing' | 'cleanup' | 'complete' | 'failed' | 'canceled';

export interface TransferTarget extends MarketplaceIdentity {
  readonly sessionId: string;
  readonly operation: TransferOperation;
  readonly runtime: RuntimeFingerprint;
}

/** Contiguous, durably acknowledged bytes; transport adapters may use bounded chunks. */
export interface TransferState {
  readonly target: TransferTarget;
  readonly status: TransferStatus;
  readonly acknowledgedBytes: number;
}

export function createTransferState(target: TransferTarget): TransferState {
  if (!target.accountId || !target.publicationId || !target.sessionId || !isRuntimeFingerprint(target.runtime)) {
    throw new Error('Invalid transfer target.');
  }
  return {
    target: Object.freeze({ ...target, runtime: Object.freeze({ ...target.runtime }) }),
    status: 'staging',
    acknowledgedBytes: 0,
  };
}

export function matchesTransferTarget(current: TransferTarget, target: TransferTarget): boolean {
  return sameMarketplaceIdentity(current, target)
    && current.sessionId === target.sessionId
    && current.operation === target.operation
    && sameRuntime(current.runtime, target.runtime);
}

function requireStatus(state: TransferState, ...allowed: TransferStatus[]): void {
  if (!allowed.includes(state.status)) throw new Error('This transfer operation is not available in its current state.');
}

/** Advance only after the storage/transport adapter durably acknowledges the contiguous prefix. */
export function acknowledgeTransferBytes(state: TransferState, target: TransferTarget, offset: number): TransferState {
  requireStatus(state, 'staging');
  if (!matchesTransferTarget(state.target, target) || !Number.isSafeInteger(offset)
    || offset < state.acknowledgedBytes || offset > state.target.runtime.byteLength) {
    throw new Error('Invalid or incompatible transfer progress.');
  }
  return { ...state, acknowledgedBytes: offset };
}

export function pauseTransfer(state: TransferState): TransferState {
  requireStatus(state, 'staging');
  return { ...state, status: 'paused' };
}

/** Authorization, quota and availability must be rechecked by the caller before invoking. */
export function resumeTransfer(state: TransferState, authorizedTarget: TransferTarget): TransferState {
  requireStatus(state, 'paused');
  if (!matchesTransferTarget(state.target, authorizedTarget)) throw new Error('The transfer target has changed.');
  return { ...state, status: 'staging' };
}

export function beginTransferVerification(state: TransferState): TransferState {
  requireStatus(state, 'staging');
  if (state.acknowledgedBytes !== state.target.runtime.byteLength) throw new Error('The transfer is incomplete.');
  return { ...state, status: 'verifying' };
}

/** Call with independently computed size and hash of the complete staged runtime. */
export function acceptVerifiedRuntime(state: TransferState, measured: RuntimeFingerprint): TransferState {
  requireStatus(state, 'verifying');
  if (!sameRuntime(state.target.runtime, measured)) throw new Error('Runtime integrity verification failed.');
  return { ...state, status: 'committing' };
}

/** Call only after the storage transaction/journal has durably committed the replacement. */
export function markTransferCommitted(state: TransferState): TransferState {
  requireStatus(state, 'committing');
  return { ...state, status: 'cleanup' };
}

/** A cleanup failure leaves the transfer in cleanup for retry; never revert a committed runtime. */
export function markTransferCleaned(state: TransferState): TransferState {
  requireStatus(state, 'cleanup');
  return { ...state, status: 'complete' };
}

/** Cancellation/failure before commit requires staged resource cleanup by the adapter. */
export function terminateUncommittedTransfer(state: TransferState, status: 'failed' | 'canceled'): TransferState {
  requireStatus(state, 'staging', 'paused', 'verifying');
  return { ...state, status };
}
