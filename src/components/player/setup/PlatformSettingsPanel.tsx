import React from 'react';
import { Activity, Check, Monitor, PanelLeft, PanelRight, Volume2, ListOrdered } from 'lucide-react';
import { graphicsModes, type StudyPlatformSettings } from '../../../engine/studyPlatform';

interface Props {
  value: StudyPlatformSettings;
  onChange: (value: StudyPlatformSettings) => void;
  isStandard: boolean;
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

export function PlatformSettingsPanel({value, onChange, isStandard}: Props) {
  const update = (patch: Partial<StudyPlatformSettings>) => onChange({...value, ...patch});
  const description = graphicsModes.find(([mode]) => mode === value.graphics)?.[2];
  return (
    <section id="setup-platform-settings" tabIndex={-1} aria-labelledby="setup-platform-heading"
      className="holo-card-subtle scroll-mt-3 space-y-4 rounded-2xl p-4 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400">
      <div className="flex items-start gap-2.5">
        <Monitor size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-indigo-600 dark:text-sky-300" />
        <div>
          <h4 id="setup-platform-heading" className="text-sm font-semibold">Platform settings</h4>
          <p className={muted}>{isStandard
            ? 'Applies to the games in this queue for this session.'
            : 'Applies to this session only.'} You can change graphics and the overlay in the game menu.</p>
        </div>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Graphics quality</legend>
        <div className="grid grid-cols-2 gap-1.5 md:grid-cols-5 [&>label:first-child]:col-span-2 md:[&>label:first-child]:col-span-1">
          {graphicsModes.map(([mode, label]) => (
            <Option key={mode} name="study-graphics" label={label} selected={value.graphics === mode}
              onSelect={() => update({graphics: mode})} />
          ))}
        </div>
        <p aria-live="polite" className={'mt-2 ' + muted}>
          <strong>{description}.</strong> Each game applies the controls it supports.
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
          {isStandard && <Toggle icon={Volume2} label="Study feedback sounds" hint="Controls StudyVerse tones. Games manage their own audio."
            checked={value.feedbackSounds} onChange={feedbackSounds => update({feedbackSounds})} />}
        </div>
      </div>
    </section>
  );
}
