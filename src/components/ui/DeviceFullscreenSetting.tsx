import React from 'react';
import {Maximize2,Minimize2} from 'lucide-react';
import {useDeviceFullscreen} from './useDeviceFullscreen';

export function DeviceFullscreenSetting() {
  const fullscreen = useDeviceFullscreen();
  const system = fullscreen.mode === 'system';
  const active = fullscreen.mode === 'app' || system;
  return (
    <div className="space-y-2 border-t border-slate-200/70 pt-4 dark:border-slate-700/50">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">Device Fullscreen</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Use the entire display and request hidden browser navigation. System bars and gestures remain controlled by your device.
          </p>
        </div>
        <button type="button" aria-pressed={active} disabled={system || fullscreen.pending || fullscreen.mode === 'other' || (!fullscreen.supported && !active)}
          onClick={() => void fullscreen.toggle()}
          className="holo-btn-secondary inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {active ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
          {system ? 'Fullscreen active' : fullscreen.pending ? 'Changing fullscreen…' : active ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        </button>
      </div>
      <p role="status" className="text-xs text-slate-600 dark:text-slate-300">
        {system ? 'Your device controls this fullscreen window. Use its system gestures or window controls to exit.' : fullscreen.notice || (active ? 'Fullscreen active. Use Exit Fullscreen, Escape or your device’s fullscreen exit gesture.'
          : fullscreen.mode === 'other' ? 'A game or preview is currently fullscreen. Exit it using its own controls.'
          : fullscreen.supported ? 'Available on this browser. Orientation follows your device settings.'
          : 'Not available in this browser. The installed app or normal website remains usable; system bars may stay visible.')}
      </p>
    </div>
  );
}

export function DeviceFullscreenToggleButton() {
  const fullscreen = useDeviceFullscreen();
  const system = fullscreen.mode === 'system';
  const active = fullscreen.mode === 'app' || system;
  if (system) return null;
  const unavailable = fullscreen.mode === 'other' || (!fullscreen.supported && !active);
  const label = active ? 'Exit app fullscreen' : 'Enter app fullscreen';
  return (
    <button type="button" aria-label={label} title={fullscreen.notice || (unavailable ? 'Device fullscreen is unavailable or owned by a game' : label)}
      aria-pressed={active} disabled={fullscreen.pending || unavailable} onClick={() => void fullscreen.toggle()}
      className="app-header-fullscreen inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-50">
      {active ? <Minimize2 className="h-5 w-5" aria-hidden="true" /> : <Maximize2 className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}
