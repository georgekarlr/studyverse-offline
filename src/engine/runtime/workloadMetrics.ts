// Static, numeric fields only. The host never receives draw lists or per-actor IDs.
const limits = {
  gpuCullInputs: Number.MAX_SAFE_INTEGER,
  gpuCullBytes: 16 * 1024 * 1024,
  animationSamples: Number.MAX_SAFE_INTEGER,
  animationDeferrals: Number.MAX_SAFE_INTEGER,
  rangeReads: Number.MAX_SAFE_INTEGER,
  streamedBytes: Number.MAX_SAFE_INTEGER,
  physicsWorkers: 2,
  physicsBatches: Number.MAX_SAFE_INTEGER,
};

export type WorkloadMetrics = Partial<Record<keyof typeof limits, number>>;
export const workloadFields = Object.freeze(Object.keys(limits) as (keyof typeof limits)[]);

export function readWorkload(input?: WorkloadMetrics | Record<string, unknown>): WorkloadMetrics {
  const output: WorkloadMetrics = {};
  if (input) for (const key of workloadFields) {
    const value = input[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
      output[key] = Math.min(limits[key], Math.floor(value));
  }
  return output;
}
