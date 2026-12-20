import React, { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  defaultGamePreferences, deviceGraphicsAdvice, graphicsModes, type GamePreferences, type GraphicsMode,
} from '../../engine/studyPlatform';
import { sameOverrides, type GraphicsControl, type GraphicsOverrides, type GraphicsSupport } from '../../engine/advancedGraphics';
import { AdvancedGraphics } from './AdvancedGraphics';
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
  return sameOverrides(a.advanced, b.advanced) && a.graphics === b.graphics && a.overlay === b.overlay &&
    a.menuSide === b.menuSide && a.showProgress === b.showProgress;
}

export function GameProfileControls({owner, id, value, onChange, support, checking}: {
  checking?: boolean;
  support?: GraphicsSupport;
  owner: string;
  id: string;
  value: GamePreferences;
  onChange: (value: GamePreferences) => void;
}) {
  const [saved, setSaved] = useState(() => readGameProfile(owner, id));
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState('');
  const matches = saved && same(value, saved);
  function persist(next: GamePreferences | null) {
    setNotice('');
    if (!writeGameProfile(owner, id, next)) { setError(true); return; }
    setError(false);
    setSaved(next);
    if (!next) onChange({...defaultGamePreferences, temporaryAdvanced: value.temporaryAdvanced});
  }
  function editAdvanced(next: GraphicsOverrides, field?: GraphicsControl) {
    onChange({...value, advanced: next});
    setError(false);
    if (value.temporaryAdvanced) {
      setNotice('Advanced change applied for this session.');
      return;
    }
    // A temporary preset, copied queue settings and unrelated overrides
    // must never become persistent as a side effect of editing one field.
    const previous = readGameProfile(owner, id) ?? defaultGamePreferences;
    const advanced = field ? {...previous.advanced, [field]: next[field]} : {};
    if (field && next[field] === undefined) delete advanced[field];
    const profile = {...previous, advanced};
    if (!writeGameProfile(owner, id, profile)) {setError(true);return;}
    setSaved(profile);
    setNotice(field ? 'Advanced change saved on this device.' : 'Saved overrides cleared.');
  }
  return <div className="space-y-2 border-t border-slate-400/25 pt-3">
    <AdvancedGraphics checking={checking} support={support} value={value.advanced} automatic={!value.temporaryAdvanced}
      onAutomatic={automatic => {
        setError(false);
        setNotice(automatic ? 'Future advanced edits will save automatically.' : 'Future advanced edits apply to this session only.');
        onChange({...value, temporaryAdvanced: !automatic});
      }}
      onEdit={editAdvanced} />
    <p role="status" className="text-xs leading-relaxed">
      {error ? 'This browser could not update the profile. Current settings still work for this session.'
        : <>{notice && <span className="block">{notice}</span>}
          {matches ? 'Using this game’s saved profile on this device.'
            : 'Save profile remembers all current settings for this game.'}</>}
    </p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button + ' disabled:opacity-50'} disabled={!!matches}
        onClick={() => persist(value)}><Save size={14} aria-hidden="true" />Save profile</button>
      {saved && !matches && <button type="button" className={button} onClick={() => {setNotice('');setError(false);onChange({...saved, temporaryAdvanced:value.temporaryAdvanced});}}>
        Use saved
      </button>}
      <button type="button" className={button} onClick={() => saved ? persist(null) : onChange({...defaultGamePreferences, temporaryAdvanced:value.temporaryAdvanced})}
        title={saved ? 'Remove this game’s saved settings and restore defaults' : 'Restore the platform defaults'}>
        <RotateCcw size={14} aria-hidden="true" />{saved ? 'Reset saved profile' : 'Use defaults'}
      </button>
    </div>
  </div>;
}
