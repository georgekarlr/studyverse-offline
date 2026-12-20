import { sha256 } from '@noble/hashes/sha256';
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

async function backgroundDigest(bytes:Blob, signal?:AbortSignal):Promise<string|null> {
  if (typeof Worker === 'undefined' || bytes.size < 32*1024*1024) return null;
  let worker:Worker;
  try { worker = new Worker(new URL('./largeGame.ts', import.meta.url), { type:'module' }); }
  catch { return null; }
  try {
    return await new Promise<string|null>((resolve,reject) => {
      function finish(value:string|null) {
        clearTimeout(timer);
        signal?.removeEventListener('abort',cancel);
        resolve(value);
      }
      function cancel() {
        clearTimeout(timer);
        reject(signal?.reason ?? new DOMException('Aborted','AbortError'));
      }
      const timer = setTimeout(() => finish(null), 180000);
      signal?.addEventListener('abort',cancel,{once:true});
      worker.onmessage = event => finish(typeof event.data === 'string' && /^[a-f0-9]{64}$/.test(event.data) ? event.data : null);
      worker.onmessageerror = worker.onerror = () => finish(null);
      try { worker.postMessage(bytes); } catch { finish(null); }
    });
  } finally { worker.terminate(); }
}

export async function sha256Blob(bytes: Blob,signal?:AbortSignal): Promise<string> {
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
  const digest = await backgroundDigest(bytes,signal);
  if(digest) return digest;
  // Bounded reads even on mobile devices. Never allocate the whole runtime
  // merely to hash it. Same SHA-256 fingerprint as the previous implementation.
  const hash=sha256.create();
  for(let offset=0;offset<bytes.size;offset+=1024*1024){
    if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
    const chunk=new Uint8Array(await bytes.slice(offset,offset+1024*1024).arrayBuffer());
    if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
    hash.update(chunk);
  }
  return Array.from(hash.digest(),byte=>byte.toString(16).padStart(2,'0')).join('');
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
