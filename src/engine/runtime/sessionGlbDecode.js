import { GLB_VALIDATOR_VERSION } from './sessionGlbPreflight.js';
import { snapshotGlb, inspectOwnedGlb, validateGlbSnapshot, validateGlbImages } from './sessionGlbCore.js';
export { decodeSessionGlb } from './sessionGlbCore.js';

const fail = m => { throw Error('Session model: ' + m); };
const validationCache = new Map();
const MAX_VALIDATION_CACHE_ENTRIES = 64;

function rememberValidation(cacheKey, summary) {
  if (!cacheKey) return summary;
  if (validationCache.has(cacheKey)) validationCache.delete(cacheKey);
  else if (validationCache.size >= MAX_VALIDATION_CACHE_ENTRIES) {
    const oldest = validationCache.keys().next().value;
    if (oldest !== undefined) validationCache.delete(oldest);
  }
  validationCache.set(cacheKey, summary);
  return summary;
}

// Wait for worker readiness before transferring the only private copy.
// If workers are unavailable the same validator runs on the original snapshot.
async function backgroundValidation(raw, profile, hasDecoder) {
  let worker;
  try { worker = new Worker(new URL('./glbValidation.worker.js', import.meta.url), {type:'module'}); }
  catch { return null; }
  try {
    return await new Promise((resolve, reject) => {
      let sent = false;
      function unavailable() {
        clearTimeout(timer);
        if (sent) reject(Error('Model validation was interrupted. Retry the import.'));
        else resolve(null);
      }
      let timer = setTimeout(unavailable, 5000);
      worker.onerror = worker.onmessageerror = unavailable;
      worker.onmessage = ({data}) => {
        clearTimeout(timer);
        if (!sent) {
          if (!data?.ready || (hasDecoder && !data.bitmap)) { resolve(null); return; }
          try {
            worker.postMessage({raw,profile,hasDecoder},[raw.buffer]);
            sent = true;
            timer = setTimeout(unavailable,90000);
          } catch { unavailable(); }
          return;
        }
        if (!data?.summary) { reject(Error(data?.error || 'Invalid GLB model.')); return; }
        const summary = data.summary;
        for (const desc of summary.imageDescriptors) Object.freeze(desc);
        Object.freeze(summary.imageDescriptors);
        for (const image of summary.modelGpu.images) Object.freeze(image);
        Object.freeze(summary.modelGpu.images);
        Object.freeze(summary.modelGpu);
        resolve(Object.freeze(summary));
      };
    });
  } finally { worker.terminate(); }
}

/**
 * Final acceptance: the exact bounded snapshot is structurally inspected and
 * every embedded image must decode. Only the default decoder may reuse cached
 * results, keyed by an independently verified digest and validation profile.
 */
export async function decodeSessionGlbAsync(bytes, options = {}) {
  const profile = options.profile ?? 'legacy';
  return validateOwnedGlb(snapshotGlb(bytes, profile), profile, options);
}

// Session checks the aggregate model and pixel budgets before decoding
// any images. Bind both stages to one private snapshot and its own summary.
export function stageSessionGlb(bytes, options) {
  const raw = snapshotGlb(bytes, 'legacy');
  const summary = inspectOwnedGlb(raw, 'legacy');
  return { summary, verifyImages: () => validateOwnedGlb(raw, 'legacy', options, summary) };
}

// Hash the same private bytes that go through the worker. Draft preparation
// can use this digest directly instead of hashing the caller's buffer first.
async function digestSnapshot(raw, expected) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', raw);
  const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (expected !== undefined && actual !== expected) fail('Asset digest does not match candidate bytes.');
  return actual;
}

export async function prepareDraftGlb(bytes, expected) {
  const raw = snapshotGlb(bytes, 'universal');
  const sha256 = await digestSnapshot(raw, expected);
  const summary = await validateOwnedGlb(raw, 'universal', {}, undefined, sha256);
  return { summary, sha256 };
}

async function validateOwnedGlb(raw, profile, options, inspected, snapshotDigest) {
  const decodeImageFn = options.decodeImage;
  const customDecoder = typeof decodeImageFn === 'function';
  const hasDecoder = customDecoder ||
    (typeof createImageBitmap === 'function' && typeof Blob === 'function');
  const suppliedDigest = typeof options.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(options.sha256)
    ? options.sha256.toLowerCase()
    : null;
  let cacheKey = null;
  if (snapshotDigest || (suppliedDigest && !customDecoder && globalThis.crypto?.subtle)) {
    const actualDigest = snapshotDigest ?? await digestSnapshot(raw, suppliedDigest);
    cacheKey = `${GLB_VALIDATOR_VERSION}:${profile}:raster-required:${hasDecoder ? 'bitmap' : 'none'}:${actualDigest}`;
    if (validationCache.has(cacheKey)) return validationCache.get(cacheKey);
  }

  if (inspected) {
    await validateGlbImages(raw, inspected, hasDecoder, decodeImageFn);
    return rememberValidation(cacheKey, inspected);
  }
  const background = !customDecoder && raw.length >= 2 * 1024 * 1024 && typeof Worker === 'function'
    ? await backgroundValidation(raw,profile,hasDecoder) : null;
  const summary = background ?? await validateGlbSnapshot(raw,profile,hasDecoder,decodeImageFn);
  return rememberValidation(cacheKey, summary);
}
