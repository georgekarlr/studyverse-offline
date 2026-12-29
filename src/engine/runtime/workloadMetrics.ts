// Static, numeric fields only. The host never receives draw lists or per-actor IDs.
const limits = {
  engineFps: 1000,
  engineFrameMs: 60000,
  engineUpdateMs: 10000,
  engineRenderMs: 10000,
  engineAnimationMs: 10000,
  enginePhysicsMs: 10000,
  drawCalls: 10000000,
  textureBytes: 16 * 1024 ** 3,
  vertexBufferBytes: 16 * 1024 ** 3,
  indexBufferBytes: 16 * 1024 ** 3,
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
      output[key] = Math.min(limits[key], key.endsWith('Ms') ? Math.round(value * 100) / 100 : Math.floor(value));
  }
  return output;
}
