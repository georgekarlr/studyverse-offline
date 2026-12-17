import { Check, Cloud, HardDrive, UploadCloud } from 'lucide-react';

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
export function GameLibrarySegments({ value, onChange, panelId }: SegmentProps) {
  return (
    <div role="radiogroup" aria-label="Game library" className="holo-card-subtle grid grid-cols-3 gap-1 rounded-2xl p-1">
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
