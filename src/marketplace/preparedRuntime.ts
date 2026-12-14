import type { GameIntegrationType } from '../engine/gameIntegrationTypes';

/**
 * Immutable distributable bytes, prepared by a category-specific builder.
 * This helper neither minifies source nor validates an archive; those are adapter responsibilities.
 */
export interface PreparedRuntime {
  readonly category: GameIntegrationType;
  readonly bytes: Blob;
  readonly sha256: string;
  readonly byteLength: number;
}

/** A local creator confirmation, not a server security attestation. */
export interface LiveTestConfirmation {
  readonly sha256: string;
  readonly byteLength: number;
  readonly category: GameIntegrationType;
  readonly confirmedAt: string;
}

export async function sha256Blob(bytes: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure runtime verification is unavailable.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await bytes.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Call after safe minification and format/source exclusion checks, before Live Test. */
export async function sealPreparedRuntime(category: GameIntegrationType, bytes: Blob): Promise<PreparedRuntime> {
  if (!Number.isSafeInteger(bytes.size) || bytes.size <= 0) throw new Error('The runnable application is empty or invalid.');
  return Object.freeze({ category, bytes, sha256: await sha256Blob(bytes), byteLength: bytes.size });
}

/** Called by the IDE only after the creator completes Live Test of this exact artifact. */
export function recordLiveTestConfirmation(prepared: PreparedRuntime): LiveTestConfirmation {
  return Object.freeze({
    category: prepared.category,
    sha256: prepared.sha256,
    byteLength: prepared.byteLength,
    confirmedAt: new Date().toISOString(),
  });
}

export function matchesLiveTest(prepared: PreparedRuntime, confirmation: LiveTestConfirmation | null): boolean {
  return confirmation !== null
    && prepared.category === confirmation.category
    && prepared.sha256 === confirmation.sha256
    && prepared.byteLength === confirmation.byteLength
    && prepared.bytes.size === prepared.byteLength;
}

/** Revalidate actual bytes at submission, not on each gameplay frame. */
export async function assertSubmissionRuntime(prepared: PreparedRuntime, confirmation: LiveTestConfirmation | null): Promise<void> {
  if (!matchesLiveTest(prepared, confirmation) || await sha256Blob(prepared.bytes) !== prepared.sha256) {
    throw new Error('Live Test the current runnable application before submitting it.');
  }
}
