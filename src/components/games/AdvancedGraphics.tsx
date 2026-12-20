import React from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  advancedOptions, graphicsControls, type GraphicsControl, type GraphicsOverrides, type GraphicsSupport,
} from '../../engine/advancedGraphics';

const labels: Record<GraphicsControl, string> = {
  fps: 'FPS limit', scale: 'Render resolution', dynamic: 'Dynamic resolution',
  texture: 'Texture quality', shadows: 'Shadows', antiAliasing: 'Anti-aliasing',
};

function optionLabel(key: GraphicsControl, option: string) {
  if (key === 'scale') return option + '%';
  if (key === 'fps' && option !== 'unlimited') return option + ' FPS';
  return option[0].toUpperCase() + option.slice(1);
}

interface Props {
  value?: GraphicsOverrides;
  /** Only the live game can report capabilities. */
  support?: GraphicsSupport;
  checking?: boolean;
  automatic: boolean;
  onAutomatic: (automatic: boolean) => void;
  onEdit: (next: GraphicsOverrides, field?: GraphicsControl) => void;
}

export function AdvancedGraphics({value = {}, support, checking, automatic, onAutomatic, onEdit}: Props) {
  const count = graphicsControls.filter(key => value[key] !== undefined).length;
  const available = graphicsControls.filter(key => !support || support[key]);
  const skipped = checking ? [] : graphicsControls.filter(key => support && !support[key] && value[key] !== undefined);
  function change(key: GraphicsControl, choice: string) {
    const next = {...value, [key]: choice};
    if (!choice) delete next[key];
    onEdit(next, key);
  }
  return (
    <details className="group rounded-xl border border-slate-400/35">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-semibold focus-visible:outline-sky-400">
        <SlidersHorizontal size={16} aria-hidden="true" />
        Advanced
        {count > 0 && <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs">
          {count} custom
        </span>}
        <ChevronDown size={16} aria-hidden="true" className="ml-auto group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-slate-400/25 p-3 text-xs leading-relaxed">
        {checking ? <p>Checking available controls…</p> : !support ? <p>Choose overrides for this game. Support is checked at launch. Shadows and anti-aliasing require game support.</p>
          : available.length ? <p>Only supported controls are shown. Choose Preset to follow the selected graphics quality.</p>
          : <p>This game has no advanced controls available. Your saved choices will remain available for compatible versions.</p>}
        {skipped.length > 0 && <p role="status">Inactive in this game · {skipped.map(key => labels[key]).join(', ')}</p>}
        {(available.length > 0 || count > 0) && <label className="flex min-h-10 cursor-pointer items-center justify-between gap-2 font-medium">
          Auto-save advanced changes
          <input type="checkbox" className="size-5 shrink-0 accent-indigo-500" checked={automatic}
            onChange={e => onAutomatic(e.target.checked)} />
        </label>}
        {available.length > 0 && <>
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            {available.map(key => (
              <label key={key} className="grid min-w-0 gap-1 font-medium">
                {labels[key]}
                <select className="min-h-11 w-full min-w-0 rounded-lg border border-slate-400/50 bg-white px-2 text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                  value={value[key] ?? ''} onChange={e => change(key, e.target.value)}>
                  <option value="">Preset</option>
                  {advancedOptions[key].map(option => <option key={option} value={option}>{optionLabel(key, option)}</option>)}
                </select>
              </label>
            ))}
          </div>
          {available.includes('fps') && <p>Unlimited removes the platform limit. Game and display limits still apply.</p>}
          {available.includes('scale') && <p>Render resolution is fixed unless dynamic resolution is on. With dynamic resolution on, it sets the maximum.</p>}
          {available.includes('texture') && <p>Texture changes apply to new loads. Existing textures may need a restart.</p>}
        </>}
        {count > 0 && <button type="button" className="min-h-10 rounded-lg border border-slate-400/40 px-3 font-semibold"
          onClick={() => onEdit({})}>Clear advanced overrides</button>}
      </div>
    </details>
  );
}
