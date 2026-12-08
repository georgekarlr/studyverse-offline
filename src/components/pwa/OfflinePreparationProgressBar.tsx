import React, { useId } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { resolveOfflineProgress } from '../../pwa/offlineState';
import type { PwaRegistrationState } from '../../pwa/pwaRegistration';

export function OfflinePreparationProgressBar({state,isOnline}: {
  state: PwaRegistrationState;
  isOnline: boolean;
}) {
  const view = resolveOfflineProgress({...state,isOnline});
  const labelId = useId();
  const detailId = useId();
  return (
    <div className="space-y-2 rounded-xl border border-slate-300/50 dark:border-slate-600/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <span id={labelId} role="status" className="inline-flex items-center gap-1.5">
          {state.offlineReady && <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />}
          {view.label}
        </span>
        {view.percent !== null && <span className="tabular-nums">{view.percent}%</span>}
      </div>
      {view.percent !== null ? (
        <progress aria-labelledby={labelId} aria-describedby={detailId} max={100} value={view.percent}
          className="block h-2 w-full overflow-hidden rounded-full accent-sky-600 dark:accent-sky-400" />
      ) : view.busy ? (
        <div role="progressbar" aria-labelledby={labelId} aria-describedby={detailId}
          className="h-2 w-full overflow-hidden rounded-full bg-slate-300/50 dark:bg-slate-700">
          <div className="h-full w-1/3 rounded-full bg-sky-500 motion-safe:animate-pulse" />
        </div>
      ) : null}
      <p id={detailId} className="text-xs text-slate-600 dark:text-slate-300">{view.detail || 'Offline cache is not verified.'}</p>
      {view.busy && <p className="text-xs text-slate-600 dark:text-slate-300">Keep this page open while connected. This measures cached assets, not download bytes.</p>}
    </div>
  );
}
