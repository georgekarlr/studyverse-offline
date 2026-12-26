import React from 'react';
import { formatIecBytes, type RuntimeDiagnosticsSnapshot } from '../../engine/runtime/graphicsDiagnostics';

export function GameWorkload({ data, compact = false }: {
  data: RuntimeDiagnosticsSnapshot;
  compact?: boolean;
}) {
  const rows: string[] = [];
  const count = (n?: number) => (n ?? 0).toLocaleString();
  if (data.animationSamples || data.animationDeferrals)
    rows.push(`Poses ${count(data.animationSamples)} · deferred ${count(data.animationDeferrals)}`);
  if (data.gpuCullInputs || data.gpuCullBytes)
    rows.push(`GPU bounds checks ${count(data.gpuCullInputs)} · ${formatIecBytes(data.gpuCullBytes)} allocated`);
  if (data.rangeReads)
    rows.push(`Streamed ${formatIecBytes(data.streamedBytes)} · ${count(data.rangeReads)} reads`);
  if (data.physicsWorkers || data.physicsBatches)
    rows.push(`Physics workers ${count(data.physicsWorkers)} · ${count(data.physicsBatches)} batches`);
  if (data.avoidedTextureBytes)
    rows.push(`Texture data avoided (est.) ${formatIecBytes(data.avoidedTextureBytes)}`);
  if (!rows.length) return null;
  if (compact) return <div className="max-w-60 text-[10px] leading-4 text-teal-200">
    {data.animationDeferrals ? <div>Deferred poses {count(data.animationDeferrals)}</div> : null}
    {data.rangeReads ? <div>Streamed {formatIecBytes(data.streamedBytes)}</div> : null}
    {data.physicsWorkers ? <div>Physics workers {data.physicsWorkers}</div> : null}
  </div>;
  return <section className="space-y-1 rounded-lg bg-slate-100/75 p-3 text-xs dark:bg-slate-900/60">
    <h4 className="font-semibold">Game workload</h4>
    <p className="text-[11px] text-slate-500 dark:text-slate-400">Totals since launch. Allocated buffers and active workers show current usage.</p>
    <div className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
      {rows.map(row => <span key={row}>{row}</span>)}
    </div>
  </section>;
}
