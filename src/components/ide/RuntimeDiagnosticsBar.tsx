import React, { useId, useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, ChevronRight, HelpCircle } from 'lucide-react';
import {
  formatIecBytes,
  getLaunchPhaseLabel,
  redactUnsafeDiagnosticDetails,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';

interface RuntimeDiagnosticsBarProps {
  diagnostics: RuntimeDiagnosticsSnapshot | null;
  paused?: boolean;
}

function formatSupportBadge(status: RuntimeDiagnosticsSnapshot['rendererSupport']): {
  label: string;
  tone: string;
} {
  switch (status) {
    case 'supported':
      return {
        label: 'Supported',
        tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      };
    case 'unsupported':
      return {
        label: 'Unsupported',
        tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
      };
    default:
      return {
        label: 'Unknown',
        tone: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
      };
  }
}

export function RuntimeDiagnosticsBar({ diagnostics, paused = false }: RuntimeDiagnosticsBarProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (!diagnostics) return null;

  const support = formatSupportBadge(diagnostics.rendererSupport);
  const hasError = Boolean(diagnostics.lastError);
  const recentEvents = diagnostics.events.slice(-12).reverse();

  return (
    <section
      aria-label="Runtime Diagnostics"
      className="holo-card-subtle rounded-xl border border-slate-200/70 dark:border-slate-700/60 p-2.5 text-xs space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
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
            <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Paused
            </span>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${support.tone}`}>
            Renderer: {support.label}
            {diagnostics.rendererKind !== 'unknown' ? ` (${diagnostics.rendererKind})` : ''}
          </span>
          <span className="rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {getLaunchPhaseLabel(diagnostics.launchPhase)}
          </span>
          <span
            title="Compressed encoded asset bytes cached inside the guest runtime."
            className="rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
          >
            Cache: {formatIecBytes(diagnostics.encodedCachedBytes)}
          </span>
          {hasError && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Code {String(diagnostics.lastError?.code)}</span>
            </span>
          )}
        </div>
      </div>

      {open && (
        <div id={panelId} className="space-y-2.5 border-t border-slate-200/60 dark:border-slate-700/60 pt-2">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="rounded-lg bg-slate-900/5 dark:bg-slate-950/40 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Encoded Cache</span>
                <span title="Encoded asset files and blob URLs cached inside the guest sandbox.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {formatIecBytes(diagnostics.encodedCachedBytes)}
              </dd>
            </div>

            <div className="rounded-lg bg-slate-900/5 dark:bg-slate-950/40 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Transfer Reserved</span>
                <span title="Active broker transfer bytes reserved between the host and guest sandbox.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {formatIecBytes(diagnostics.transferReservedBytes)}
                <span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  ({diagnostics.activeRequests} act / {diagnostics.queuedRequests} q)
                </span>
              </dd>
            </div>

            <div className="rounded-lg bg-slate-900/5 dark:bg-slate-950/40 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Resource Est.</span>
                <span title="Estimated decoded memory tracked by the guest resource manager; protected pinned bytes cannot be evicted.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {formatIecBytes(diagnostics.decodedEstimatedBytes)}
                <span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  (pin {formatIecBytes(diagnostics.pinnedBytes)})
                </span>
              </dd>
            </div>

            <div className="rounded-lg bg-slate-900/5 dark:bg-slate-950/40 p-2">
              <dt className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span>Reported GPU</span>
                <span title="Actual GPU memory reported by the browser when supported. Never fabricated or guessed.">
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                </span>
              </dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {diagnostics.reportedGpuBytes === null
                  ? 'Unknown'
                  : formatIecBytes(diagnostics.reportedGpuBytes)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              Generation: <strong>#{diagnostics.generation}</strong>
            </span>
            <span>
              Recovery: <strong>{diagnostics.recoveryStatus}</strong>
            </span>
            <span>
              Ranges (v2): <strong>{diagnostics.v2RangeSupported ? 'Supported' : 'Full Read'}</strong>
            </span>
            {diagnostics.activeZoneId && (
              <span>
                Active Zone: <strong>{diagnostics.activeZoneId}</strong>
              </span>
            )}
            {diagnostics.fps !== null && (
              <span>
                FPS: <strong>{diagnostics.fps}</strong> (dropped {diagnostics.droppedFrames})
              </span>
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
            {recentEvents.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">No runtime warnings or recovery events recorded.</p>
            ) : (
              <ul className="max-h-28 overflow-y-auto space-y-1 font-mono text-[11px]">
                {recentEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-wrap items-baseline gap-1.5 rounded bg-slate-900/5 dark:bg-slate-950/35 px-2 py-1"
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
