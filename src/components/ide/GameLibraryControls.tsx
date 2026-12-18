import { useId } from 'react';
import type { LibrarySource, LibrarySourceFilter } from '../../marketplace/domain';
import { Check, Cloud, ExternalLink, HardDrive, Store, UploadCloud } from 'lucide-react';

const marketplaceUrl = 'https://studyverse.ceintelly.com/marketplace';

const sections = [
  { id: 'local', label: 'Local', icon: HardDrive },
  { id: 'owned', label: 'Owned Games', icon: Cloud },
  { id: 'publications', label: 'My Publications', icon: UploadCloud },
] as const;

export type LibrarySection = typeof sections[number]['id'];

interface SegmentProps {
  value: LibrarySection;
  onChange: (section: LibrarySection) => void;
  panelId: string;
}

/** The native radio group handles arrow keys, space and a single tab stop. */
function GameLibraryTabs({ value, onChange, panelId }: SegmentProps) {
  return (
    <div role="radiogroup" aria-label="Game library" className="holo-card-subtle grid min-w-0 flex-1 grid-cols-3 gap-1 rounded-2xl p-1">
      {sections.map(({ id, label, icon: Icon }) => (
        <label key={id} className="relative flex min-w-0 cursor-pointer">
          <input
            type="radio"
            name={panelId}
            value={id}
            aria-controls={panelId}
            className="peer sr-only"
            checked={value === id}
            onChange={() => onChange(id)}
          />
          <span className={`flex min-h-11 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-xs font-semibold leading-snug transition-colors [overflow-wrap:anywhere] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-500 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
            value === id
              ? 'holo-btn-primary'
              : 'text-slate-600 hover:bg-indigo-500/10 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-sky-200'
          }`}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label}
          </span>
        </label>
      ))}
    </div>
  );
}

function MarketplaceLink() {
  return (
    <a
      href={marketplaceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="holo-btn-secondary inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
    >
      <Store size={16} aria-hidden="true" />
      Marketplace
      <ExternalLink size={14} aria-hidden="true" />
      <span className="sr-only"> on StudyVerse Online (opens in a new tab)</span>
    </a>
  );
}

export function GameLibrarySegments(props: SegmentProps) {
  const guidance = {
    local: 'Built-in games and projects on this device in the selected category.',
    owned: 'Choose Owned for games you published or Acquired for games from other publishers.',
    publications: 'Manage listings and saved submissions or publish a local game in this category.',
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <GameLibraryTabs {...props} />
        <MarketplaceLink />
      </div>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{guidance[props.value]}</p>
    </div>
  );
}

const sourceLabels = { all: 'All', owned: 'Owned', acquired: 'Acquired', unknown: 'Publisher unknown' };

export function LibrarySourceBadge({ source }: { source: LibrarySource }) {
  const color = {
    owned: 'bg-indigo-500/10 text-indigo-800 dark:text-indigo-200',
    acquired: 'bg-teal-500/10 text-teal-800 dark:text-teal-200',
    unknown: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  }[source];
  return <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + color}>{sourceLabels[source]}</span>;
}

export function LibrarySourcePicker({ value, counts, onChange }: {
  value: LibrarySourceFilter;
  counts: Record<LibrarySourceFilter, number>;
  onChange: (value: LibrarySourceFilter) => void;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Filter games by publisher" className="holo-card-subtle grid w-full min-w-0 grid-cols-3 gap-1 rounded-xl p-1 sm:w-auto">
      {(['all', 'owned', 'acquired'] as const).map(source => (
        <label key={source} className="relative flex min-w-0 cursor-pointer">
          <input type="radio" name={name} className="peer sr-only" checked={source === value}
            value={source} onChange={() => onChange(source)} />
          <span className={`flex min-h-11 w-full flex-wrap items-center justify-center gap-x-1.5 rounded-lg px-1 text-xs font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-500 sm:px-4 ${
            source === value ? 'holo-btn-primary' : 'text-slate-600 hover:bg-indigo-500/10 dark:text-slate-300'
          }`}>
            {sourceLabels[source]} <span className="tabular-nums">({counts[source]})</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function InstallationBadge({ installed }: { installed: boolean }) {
  return installed ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
      <Check className="h-3.5 w-3.5" aria-hidden="true" />Installed
    </span>
  ) : (
    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">Not installed</span>
  );
}

export function InstallationFilter({ count, checked, onChange }: {
  count: number; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
      <input type="checkbox" className="size-4 accent-indigo-600 dark:accent-sky-400"
        checked={checked} onChange={event => onChange(event.currentTarget.checked)} />
      Installed only ({count})
    </label>
  );
}
