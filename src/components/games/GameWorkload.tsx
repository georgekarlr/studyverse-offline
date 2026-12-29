import React from 'react';
import { formatIecBytes, type RuntimeDiagnosticsSnapshot } from '../../engine/runtime/graphicsDiagnostics';

export function GameWorkload({ data, compact = false }: {
  data: RuntimeDiagnosticsSnapshot;
  compact?: boolean;
}) {
  const rows: string[] = [];
  const count = (n?: number) => (n ?? 0).toLocaleString();
  const frame = [
    data.engineFps != null && data.engineFps + ' ticks/s',
    data.engineFrameMs != null && data.engineFrameMs + ' ms per tick',
    data.drawCalls != null && count(data.drawCalls) + ' draws',
  ].filter(Boolean).join(' · ');
  const cpu = [
    data.engineUpdateMs != null && 'Update ' + data.engineUpdateMs + ' ms',
    data.engineRenderMs != null && 'Render ' + data.engineRenderMs + ' ms',
  ].filter(Boolean).join(' · ');
  if (frame) rows.push('PlayCanvas · ' + frame);
  if (cpu) rows.push('Engine CPU · ' + cpu);
  if (data.engineAnimationMs) rows.push('Animation CPU ' + data.engineAnimationMs + ' ms');
  if (data.enginePhysicsMs) rows.push('Physics CPU ' + data.enginePhysicsMs + ' ms');
  if (data.vertexBufferBytes) rows.push('Vertex buffers ' + formatIecBytes(data.vertexBufferBytes));
  if (data.indexBufferBytes) rows.push('Index buffers ' + formatIecBytes(data.indexBufferBytes));
  if (data.textureBytes != null) rows.push('Textures ' + formatIecBytes(data.textureBytes));
  if (data.animationSamples || data.animationDeferrals)
    rows.push(`Poses ${count(data.animationSamples)} · deferred ${count(data.animationDeferrals)}`);
  if (data.rangeReads)
    rows.push(`Streamed ${formatIecBytes(data.streamedBytes)} · ${count(data.rangeReads)} reads`);
  if (data.physicsWorkers || data.physicsBatches)
    rows.push(`Physics workers ${count(data.physicsWorkers)} · ${count(data.physicsBatches)} batches`);
  if (data.avoidedTextureBytes)
    rows.push(`Texture data avoided (est.) ${formatIecBytes(data.avoidedTextureBytes)}`);
  if (!rows.length) return null;
  if (compact) return <div className="max-w-60 text-[10px] leading-4 text-teal-200">
    {data.drawCalls != null && <div>{count(data.drawCalls)} draws{data.textureBytes != null && ' · Textures ' + formatIecBytes(data.textureBytes)}</div>}
    {cpu && <div>{cpu}</div>}
    {data.animationDeferrals ? <div>Deferred poses {count(data.animationDeferrals)}</div> : null}
    {data.rangeReads ? <div>Streamed {formatIecBytes(data.streamedBytes)}</div> : null}
    {data.physicsWorkers ? <div>Physics workers {data.physicsWorkers}</div> : null}
  </div>;
  return <section className="space-y-1 rounded-lg bg-slate-100/75 p-3 text-xs dark:bg-slate-900/60">
    <h4 className="font-semibold">Game workload</h4>
    <p className="text-[11px] text-slate-500 dark:text-slate-400">Engine values show recent samples. Poses and streamed bytes accumulate since launch.</p>
    <div className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
      {rows.map(row => <span key={row}>{row}</span>)}
    </div>
  </section>;
}
