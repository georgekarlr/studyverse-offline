// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/private-input-queue.mjs
/** Isolated-frame input FIFO with view-version binding for native clicks.
 * Only trusted frame code passes entries; the payload stays the existing
 * bounded, unmodified VM input shape. No browser objects or game source.
 */
export function createPrivateInputQueue(limit = 32) {
 if (!Number.isSafeInteger(limit) || limit < 1 || limit > 32)
  throw new TypeError('Invalid private input queue capacity');
 const pending = [];
 return Object.freeze({
  enqueue(value, expectedViewSignature = null) {
   if (pending.length >= limit) return false;
   if (expectedViewSignature !== null &&
       (typeof expectedViewSignature !== 'string' ||
        expectedViewSignature.length > 131072))
    return false;
   pending.push({value, expectedViewSignature});
   return true;
  },
  takeForView(currentViewSignature) {
   while (pending.length) {
    const next = pending.shift();
    if (next.expectedViewSignature !== null &&
        next.expectedViewSignature !== currentViewSignature) continue;
    return next.value;
   }
   return null;
  },
  get length() { return pending.length; }
 });
}
