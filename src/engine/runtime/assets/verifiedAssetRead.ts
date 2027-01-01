import type { AssetByteSource, AssetDescriptorEntry } from './scopedAssetBroker';

// One delivery of one owned buffer from a frozen repository source. Binding both
// identities prevents a wrapper or a mutable draft from reusing the verification.
// The broker stays independent of the persistence implementation.
const verified = new WeakMap<Uint8Array, { source: AssetByteSource; descriptor: AssetDescriptorEntry }>();

export function recordVerifiedRead(source: AssetByteSource, descriptor: AssetDescriptorEntry, bytes: Uint8Array): void {
  verified.set(bytes, { source, descriptor });
}

export function copyOwnedRead(bytes: Uint8Array): Uint8Array {
  const copy = bytes.slice();
  const proof = verified.get(bytes);
  if (proof) verified.set(copy, proof);
  return copy;
}

export function takeVerifiedRead(source: AssetByteSource, descriptor: AssetDescriptorEntry, bytes: Uint8Array): boolean {
  const proof = verified.get(bytes);
  if (!proof || proof.source !== source || proof.descriptor !== descriptor) return false;
  verified.delete(bytes);
  return true;
}
