import React, { useEffect, useState } from 'react';
import { BUNDLE_PATHS_BY_ID } from '../../engine/runtime/localPackageBundles';
import {checkOfflinePackages, offlinePackages as packages, packageStatusChanged, type PackageId} from '../../pwa/offlineGamePackages';

interface Props {
  online: boolean;
  locked: boolean;
}

export function OfflineGamePackages({ online, locked }: Props) {
  const [cached, setCached] = useState<string[]>([]);
  const [request, setRequest] = useState<{ prepare?: PackageId } | null>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!request) return;
    let current = true;
    const path = request.prepare && BUNDLE_PATHS_BY_ID[request.prepare];
    setError('');
    void checkOfflinePackages(request.prepare).then(result => {
      if (result.verified) window.dispatchEvent(new Event(packageStatusChanged));
      if (!current) return;
      setCached(result.cached);
      if (!result.verified) {
        setError('Unable to check packages. Restart the app and try again.');
      } else if (path && !result.cached.includes(path)) {
        setError('Could not save this package. Check your connection and available device storage, then try again.');
      }
    }).catch(() => {
      if (current) setError('Unable to check packages. Please try again.');
    }).finally(() => {
      if (current) setRequest(null);
    });
    return () => { current = false; };
  }, [request]);

  return (
    <div id="settings-game-packages" tabIndex={-1} className="settings-section space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Offline game packages</h3>
        <button type="button" disabled={locked || !!request} onClick={() => setRequest({})}
          className="holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50">
          {request && !request.prepare ? 'Checking…' : 'Check packages'}
        </button>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        PlayCanvas downloads when you first open a game that uses it. Prepare it here before going offline.
        Prepare KTX2 textures or rigid-body physics only for games that need them. WebGPU requires a compatible browser and device.
      </p>
      <ul className="space-y-2" aria-live="polite" aria-busy={!!request}>
        {packages.map(({ id, label }) => {
          const ready = cached.includes(BUNDLE_PATHS_BY_ID[id]);
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-500/5 p-3 text-sm">
              <span>{label}</span>
              {ready ? <span className="font-semibold text-emerald-700 dark:text-emerald-300">Ready offline</span> :
                <button type="button" disabled={locked || !!request || !online}
                  aria-label={'Prepare ' + label + ' for offline use'}
                  onClick={() => setRequest({ prepare: id })}
                  className="holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50">
                  {request?.prepare === id ? 'Preparing…' : online ? 'Prepare' : 'Reconnect to prepare'}
                </button>}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    </div>
  );
}
