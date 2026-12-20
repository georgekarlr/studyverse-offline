import React from 'react';
import { Activity, Check, Monitor, PanelLeft, PanelRight, Volume2, ListOrdered } from 'lucide-react';
import { DeviceAdvice, GameProfileControls } from '../../games/GameProfileControls';
import { graphicsModes, type GamePreferences } from '../../../engine/studyPlatform';

interface Props {
  owner: string;
  games: {id: string; name: string}[];
  resolveGame: (id: string) => GamePreferences;
  updateGames: (ids: string[], value: GamePreferences) => void;
  feedbackSounds?: boolean;
  onChangeSounds: (enabled: boolean) => void;
}

const muted = 'text-xs leading-relaxed text-slate-600 dark:text-slate-400';

function Option({name, label, selected, onSelect, children}: {
  name: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  children?: React.ReactNode;
}) {
  return (
    <label className="relative min-w-0 cursor-pointer">
      <input type="radio" name={name} value={label} checked={selected} onChange={onSelect}
        className="peer sr-only" />
      <span className="flex min-h-11 h-full items-center justify-center gap-1.5 rounded-xl border border-slate-300/70 px-1.5 py-2 text-xs font-medium dark:border-slate-600 peer-checked:border-indigo-500 peer-checked:bg-indigo-500/10 peer-checked:text-indigo-800 dark:peer-checked:border-sky-400 dark:peer-checked:text-sky-200 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-500">
        {children}
        {label}
        {selected && <Check size={14} className="shrink-0" aria-hidden="true" />}
      </span>
    </label>
  );
}

function Toggle({icon: Icon, label, hint, checked, onChange}: {
  icon: typeof Activity;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2.5">
      <Icon size={17} className="shrink-0 text-indigo-600 dark:text-sky-300" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className={muted}>{hint}</span>
      </span>
      <input type="checkbox" className="size-5 shrink-0 accent-indigo-600"
        checked={checked} onChange={event => onChange(event.target.checked)} />
    </label>
  );
}

export function PlatformSettingsPanel({owner, games, resolveGame, updateGames, feedbackSounds, onChangeSounds}: Props) {
  const [selected, setSelected] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const game = games.find(g => g.id === selected) ?? games[0];
  if (!game) return null;
  const value = resolveGame(game.id);
  const onChange = (next: GamePreferences) => {
    setApplied('');
    updateGames([game.id], next);
  };
  const group = JSON.stringify(games.map(g => g.id));
  const update = (patch: Partial<GamePreferences>) => onChange({...value, ...patch});
  const description = graphicsModes.find(([mode]) => mode === value.graphics)?.[2];
  return (
    <section id="setup-platform-settings" tabIndex={-1} aria-labelledby="setup-platform-heading"
      className="holo-card-subtle scroll-mt-3 space-y-4 rounded-2xl p-4 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400">
      <div className="flex items-start gap-2.5">
        <Monitor size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-indigo-600 dark:text-sky-300" />
        <div>
          <h4 id="setup-platform-heading" className="text-sm font-semibold">Platform settings</h4>
          <p className={muted}>Choose graphics and menu settings for each game. You can adjust them during play.</p>
        </div>
      </div>
      {games.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 basis-56 items-center gap-3 text-sm font-medium">Game
            <select className="holo-input min-h-11 min-w-0 flex-1 rounded-xl px-3" value={game.id}
              onChange={e => setSelected(e.target.value)}>
              {games.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <button type="button" className="holo-btn-secondary min-h-11 rounded-xl px-3 text-xs font-semibold"
            onClick={() => {
              updateGames(games.map(g => g.id), value);
              setApplied(group);
            }}>Use for all this session</button>
          {applied === group && <p className={muted + ' w-full'} role="status">
            Applied to {games.length} games for this session. Saved profiles are unchanged.
          </p>}
        </div>
      ) : <p className="break-words text-sm font-medium">{game.name}</p>}
      <DeviceAdvice mode={value.graphics} onSelect={graphics => update({graphics})} />
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Graphics quality</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
          {graphicsModes.map(([mode, label]) => (
            <Option key={mode} name="study-graphics" label={label} selected={value.graphics === mode}
              onSelect={() => update({graphics: mode})} />
          ))}
        </div>
        <p aria-live="polite" className={'mt-2 ' + muted}>
          <strong>{description}.</strong> {value.advanced && Object.keys(value.advanced).length
            ? 'Advanced settings override this preset where supported.'
            : 'Each game applies the controls it supports.'}
        </p>
      </fieldset>
      <div className="grid items-start gap-x-6 gap-y-2 border-t border-slate-300/60 pt-3 dark:border-slate-700 sm:grid-cols-[2fr_3fr]">
        <fieldset className="min-w-0 pt-1">
          <legend className="mb-1 text-sm font-semibold">Game menu position</legend>
          <div className="grid grid-cols-2 gap-2">
            <Option name="study-menu" label="Left" selected={value.menuSide === 'left'} onSelect={() => update({menuSide:'left'})}>
              <PanelLeft size={15} aria-hidden="true" />
            </Option>
            <Option name="study-menu" label="Right" selected={value.menuSide === 'right'} onSelect={() => update({menuSide:'right'})}>
              <PanelRight size={15} aria-hidden="true" />
            </Option>
          </div>
        </fieldset>
        <div className="divide-y divide-slate-300/60 dark:divide-slate-700">
          <Toggle icon={Activity} label="Show performance overlay" hint="See FPS and resource usage when available."
            checked={value.overlay} onChange={overlay => update({overlay})} />
          <Toggle icon={ListOrdered} label="Show item progress" hint="Display the item number on the floating menu."
            checked={value.showProgress} onChange={showProgress => update({showProgress})} />
        </div>
      </div>
      <GameProfileControls key={game.id} owner={owner} id={game.id} value={value} onChange={onChange} />
      {feedbackSounds !== undefined && <div className="border-t border-slate-400/25">
        <Toggle icon={Volume2} label="Study feedback sounds" hint="Session only. Games manage their own audio."
          checked={feedbackSounds} onChange={onChangeSounds} />
      </div>}
    </section>
  );
}
