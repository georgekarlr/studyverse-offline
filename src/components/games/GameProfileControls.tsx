import React, { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  defaultGamePreferences, deviceGraphicsAdvice, graphicsModes, type GamePreferences, type GraphicsMode,
} from '../../engine/studyPlatform';
import { readGameProfile, writeGameProfile } from '../../services/gameProfiles';

const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-400/40 px-3 text-xs font-semibold hover:bg-slate-400/10';

export function DeviceAdvice({mode, onSelect, supports}: {
  mode: GraphicsMode;
  onSelect: (mode: GraphicsMode) => void;
  supports?: readonly GraphicsMode[];
}) {
  const advice = deviceGraphicsAdvice();
  if (supports && !supports.includes(advice.mode)) return null;
  const label = graphicsModes.find(([key]) => key === advice.mode)?.[1];
  return <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-sky-500/10 px-3 py-2 text-xs">
    <span className="flex-1 basis-48"><strong>Recommended · {label}</strong>
      <span className="mt-0.5 block opacity-80">{advice.reason}</span>
    </span>
    {mode !== advice.mode && <button type="button" className={button} onClick={() => onSelect(advice.mode)}>
      Use {label}
    </button>}
  </div>;
}

function same(a: GamePreferences, b: GamePreferences) {
  return a.graphics === b.graphics && a.overlay === b.overlay &&
    a.menuSide === b.menuSide && a.showProgress === b.showProgress;
}

export function GameProfileControls({owner, id, value, onChange}: {
  owner: string;
  id: string;
  value: GamePreferences;
  onChange: (value: GamePreferences) => void;
}) {
  const [saved, setSaved] = useState(() => readGameProfile(owner, id));
  const [error, setError] = useState(false);
  const matches = saved && same(value, saved);
  function persist(next: GamePreferences | null) {
    if (!writeGameProfile(owner, id, next)) { setError(true); return; }
    setError(false);
    setSaved(next);
    if (!next) onChange(defaultGamePreferences);
  }
  return <div className="space-y-2 border-t border-slate-400/25 pt-3">
    <p role="status" className="text-xs leading-relaxed">
      {error ? 'This browser could not update the profile. Current settings still work for this session.'
        : matches ? 'Using this game’s saved profile on this device.'
        : 'Changes apply to this session. Save to use these settings next time on this device.'}
    </p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button + ' disabled:opacity-50'} disabled={!!matches}
        onClick={() => persist(value)}><Save size={14} aria-hidden="true" />Save profile</button>
      {saved && !matches && <button type="button" className={button} onClick={() => onChange(saved)}>
        Use saved
      </button>}
      <button type="button" className={button} onClick={() => saved ? persist(null) : onChange(defaultGamePreferences)}
        title={saved ? 'Remove this game’s saved settings and restore defaults' : 'Restore the platform defaults'}>
        <RotateCcw size={14} aria-hidden="true" />{saved ? 'Reset saved profile' : 'Use defaults'}
      </button>
    </div>
  </div>;
}
