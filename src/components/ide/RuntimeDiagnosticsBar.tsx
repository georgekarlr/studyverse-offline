import { GameWorkload } from '../games/GameWorkload';
import React, { useId, useState } from 'react';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';
import { Activity, ChartLine, AlertTriangle, ChevronDown, ChevronRight, HelpCircle } from 'lucide-react';
import {
  formatIecBytes,
  getLaunchPhaseLabel,
  redactUnsafeDiagnosticDetails,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';

interface RuntimeDiagnosticsBarProps {
  diagnostics: RuntimeDiagnosticsSnapshot | null;
  paused?: boolean;
  analyzer?: boolean;
}

function formatSupportStatus(status: RuntimeDiagnosticsSnapshot['rendererSupport']): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'supported':
      return {
        label: 'Supported',
        toneClass: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'unsupported':
      return {
        label: 'Unsupported',
        toneClass: 'text-rose-700 dark:text-rose-300',
      };
    default:
      return {
        label: 'Unknown',
        toneClass: 'text-slate-600 dark:text-slate-300',
      };
  }
}

function formatMs(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return '—';
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ms`;
}

export function RuntimeDiagnosticsBar({ diagnostics, paused = false, analyzer = false }: RuntimeDiagnosticsBarProps) {
  const [panel, setPanel] = useState<'details'|'analysis'|null>(null);
  const open = panel==='details';
  const analyzerId = useId();
  const panelId = useId();

  if (!diagnostics) return null;

  const support = formatSupportStatus(diagnostics.rendererSupport);
  const hasError = Boolean(diagnostics.lastError);
  const recentEvents = open && !paused ? diagnostics.events.slice(-12).reverse() : [];
  const timings = diagnostics.stageTimingsMs;

  return (
    <section
      aria-label="Runtime Diagnostics"
      className="runtime-diagnostics holo-card-subtle min-w-0 rounded-xl border border-slate-200/70 dark:border-slate-700/60 p-2.5 text-xs space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setPanel(open ? null : 'details')}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-sky-300"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <Activity className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
          <span>Runtime Diagnostics</span>
          {paused && (
            <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
              (Paused)
            </span>
          )}
        </button>
        {analyzer && <button
          type="button" aria-controls={analyzerId} aria-expanded={panel==='analysis'}
          onClick={()=>setPanel(panel==='analysis' ? null : 'analysis')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-indigo-500/10 px-2.5 font-semibold text-indigo-700 transition-colors hover:bg-indigo-500/20 aria-expanded:bg-indigo-600 aria-expanded:text-white dark:text-sky-300 dark:aria-expanded:text-white"
        >
          <ChartLine size={15} aria-hidden="true"/>Performance
        </button>}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
          <span className={support.toneClass}>
            Renderer: {support.label}
            {diagnostics.rendererKind !== 'unknown' ? ` (${diagnostics.rendererKind})` : ''}
          </span>
          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
          <span>{getLaunchPhaseLabel(diagnostics.launchPhase)}</span>
          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
          <span title="Compressed encoded asset bytes cached inside the guest runtime.">
            Cache {diagnostics.hasCacheReport ? formatIecBytes(diagnostics.encodedCachedBytes) : 'Unknown'}
          </span>
          {diagnostics.fps !== null && (
            <>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span>{diagnostics.fps} FPS</span>
            </>
          )}
          {hasError && (
            <>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Code {String(diagnostics.lastError?.code)}</span>
              </span>
            </>
          )}
        </div>
      </div>

      {analyzer && <PerformanceAnalyzer key={diagnostics.generation} id={analyzerId}
        diagnostics={diagnostics} paused={paused} open={panel==='analysis'}/>}
      {open && (
        <div id={panelId} className="space-y-2.5 border-t border-slate-200/60 dark:border-slate-700/60 pt-2">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-800/80 rounded-lg overflow-hidden tabular-nums">
            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Encoded Cache</span>
                <span title="Encoded asset files and blob URLs cached inside the guest sandbox.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.hasCacheReport ? formatIecBytes(diagnostics.encodedCachedBytes) : 'Unknown'}
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Transfer Reserved</span>
                <span title="Active broker transfer bytes reserved between the host and guest sandbox.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                {formatIecBytes(diagnostics.transferReservedBytes)}
                <span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  ({diagnostics.activeRequests} act / {diagnostics.queuedRequests} q)
                </span>
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Resource Est.</span>
                <span title="Estimated decoded memory tracked by the guest resource manager; pinned bytes cannot be evicted.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.hasDecodedEstimate ? formatIecBytes(diagnostics.decodedEstimatedBytes) : 'Unknown'}
                <span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  (pin {formatIecBytes(diagnostics.pinnedBytes)})
                </span>
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Reported GPU</span>
                <span title="Memory reported by this game, when available. This does not measure total graphics memory.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.reportedGpuBytes === null
                  ? 'Unknown'
                  : formatIecBytes(diagnostics.reportedGpuBytes)}
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Frame Cadence
              </dt>
              <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.fps !== null ? `${diagnostics.fps} FPS` : '—'}
                <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  p50 {formatMs(diagnostics.frameIntervalP50Ms)} · p95 {formatMs(diagnostics.frameIntervalP95Ms)} · worst {formatMs(diagnostics.worstFrameIntervalMs)}
                </span>
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Frame Work
              </dt>
              <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.cpuSubmissionMs != null && <>
                  {diagnostics.engineRenderMs != null ? 'Scene preparation' : 'Callback CPU'} {formatMs(diagnostics.cpuSubmissionMs)}
                </>}
                <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  GPU {diagnostics.gpuElapsedMs === null ? 'Unknown' : formatMs(diagnostics.gpuElapsedMs)} · long {diagnostics.longFrameCount}
                </span>
                {diagnostics.animationMs!=null && <span className="block">Animation {formatMs(diagnostics.animationMs)}</span>}
                {diagnostics.physicsMs!=null && <span className="block">Physics {formatMs(diagnostics.physicsMs)}</span>}
                {diagnostics.effectsMs!=null && <span className="block">Effects {formatMs(diagnostics.effectsMs)}</span>}
                {diagnostics.renderMs!=null && <span className="block">Render CPU {formatMs(diagnostics.renderMs)}</span>}
                {diagnostics.canvasWidth && diagnostics.canvasHeight ? <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400" title="Canvas dimensions in rendered pixels">Canvas {diagnostics.canvasWidth} × {diagnostics.canvasHeight}</span> : null}
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Stage Timings
              </dt>
              <dd className="mt-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-200 leading-snug">
                <span>imp {formatMs(timings.importMs)} · val {formatMs(timings.validationMs)}</span>
                <span className="block">dec {formatMs(timings.decodeMs)} · xfer {formatMs(timings.transferMs)} · launch {formatMs(timings.launchMs)}</span>
              </dd>
            </div>

            <div className="bg-white/75 dark:bg-slate-950/60 p-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Asset Inventory
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.modelCount} models · {diagnostics.imageCount} images
                <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  {diagnostics.cachedResourceCount} cached · dropped {diagnostics.droppedFrames}
                </span>
              </dd>
            </div>
          </dl>
          <GameWorkload data={diagnostics} />

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            <span>Gen #{diagnostics.generation}</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span>Recovery: {diagnostics.recoveryStatus}</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span>Ranges (v2): {diagnostics.v2RangeSupported ? 'Supported' : 'Full Read'}</span>
            {diagnostics.activeZoneId && (
              <>
                <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                <span>Zone: {diagnostics.activeZoneId}</span>
              </>
            )}
          </div>

          {diagnostics.lastError && (
            <div
              role="status"
              className="rounded-lg border border-rose-400/40 bg-rose-500/10 p-2 text-[11px] space-y-0.5 text-rose-900 dark:text-rose-200"
            >
              <div className="font-semibold">
                Safe Error ({String(diagnostics.lastError.code)}): {diagnostics.lastError.title}
              </div>
              <p>{diagnostics.lastError.message}</p>
              <p className="opacity-85">Next step: {diagnostics.lastError.remediation}</p>
            </div>
          )}

          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Recent Safe Events ({diagnostics.events.length}/50)
            </div>
            {paused ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Diagnostics live capture paused while hidden or minimized.</p>
            ) : recentEvents.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">No runtime warnings or recovery events recorded.</p>
            ) : (
              <ul className="max-h-28 overflow-y-auto divide-y divide-slate-200/50 dark:divide-slate-800/70 font-mono text-[11px] border border-slate-200/60 dark:border-slate-800/70 rounded-lg">
                {recentEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-wrap items-baseline gap-1.5 px-2 py-1"
                  >
                    <span className="uppercase font-semibold text-slate-500 dark:text-slate-400">
                      [{ev.severity}]
                    </span>
                    <span className="font-semibold">
                      {ev.stage}/{String(ev.code)}
                    </span>
                    <span className="break-words text-slate-700 dark:text-slate-200">
                      {redactUnsafeDiagnosticDetails(ev.summary)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
