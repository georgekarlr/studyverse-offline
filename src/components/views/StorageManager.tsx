import { useId, useRef, useState } from 'react';
import { AlertTriangle, LockKeyhole, Search, Trash2, X } from 'lucide-react';
import type { StudyRepository } from '../../persistence/repository';
import type { CleanupSelection, StorageCategory } from '../../persistence/storageCleanup';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { link, muted, secondary } from '../ui/WorkspaceUi';

const categories = {
  studySets: { title: 'Study Sets', unit: 'study set' },
  studyItems: { title: 'Items', unit: 'item' },
  revisions: { title: 'Revisions', unit: 'revision' },
  studySessions: { title: 'Study Sessions', unit: 'study session' },
  gameModules: { title: 'Game Modules', unit: 'game module' },
} satisfies Record<StorageCategory, { title: string; unit: string }>;

function countLabel(count: number, noun: string) {
  return count + ' ' + noun + (count === 1 ? '' : 's');
}

function impact(category: StorageCategory, related: number) {
  switch (category) {
    case 'studySets':
      return 'This also deletes ' + countLabel(related, 'item') + ' in these sets, including archived items. Session history and earlier revisions stay saved.';
    case 'studyItems':
      return 'The selected items will be removed from their sets. The sets, previous revisions and session history stay saved.';
    case 'revisions':
      return 'This removes the selected older versions. The current items and study history stay saved.';
    case 'studySessions':
      return 'This also deletes ' + countLabel(related, 'recorded answer') + ' across all sets used in these sessions. Progress and review flags will reflect the remaining history. You keep your game scores and saves.';
    case 'gameModules':
      return 'This removes the local game, any saved project code, asset links, game saves and reward receipts. Online publications and account ownership stay unchanged.';
  }
}

interface Props {
  repo: StudyRepository;
  disabled: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}

export function StorageManager({ repo, disabled, onOpenChange, onChanged }: Props) {
  const stats = repo.getStorageStats();
  const [selection, setSelection] = useState<CleanupSelection | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function open(category: StorageCategory) {
    setNotice('');
    setError('');
    try {
      setSelection(repo.reviewStorage(category));
      onOpenChange(true);
    } catch {
      setError('Unable to load these records. Reopen Settings and try again.');
    }
  }

  function close() {
    setSelection(null);
    onOpenChange(false);
  }

  return (
    <div className="space-y-3 border-y border-slate-400/25 py-4">
      <h3 className="font-semibold">Manage local data</h3>
      <p className={muted}>
        These are saved records on this device. Choose a category to review what to delete.
        To free space without deleting your work, use Clean Up Unused Asset Cache below.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {(Object.keys(categories) as StorageCategory[]).map(category => (
          <button key={category} type="button" onClick={() => open(category)}
            disabled={disabled || !stats[category]} aria-haspopup="dialog"
            aria-label={'Manage ' + categories[category].title + ' (' + stats[category] + ')'}
            className="holo-card-subtle flex min-w-0 disabled:cursor-default flex-col items-center justify-between gap-1 rounded-xl px-2 py-3 enabled:hover:border-indigo-400 dark:enabled:hover:border-sky-300">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{categories[category].title}</span>
            <strong className="text-2xl tabular-nums">{stats[category]}</strong>
            <span className={stats[category] ? 'text-sm font-semibold text-indigo-700 dark:text-sky-300' : 'text-sm text-slate-500 dark:text-slate-400'}>
              {stats[category] ? 'Manage' : 'Empty'}
            </span>
          </button>
        ))}
      </div>
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {selection && <StorageDialog selection={selection} onClose={close} onDeleted={count => {
        close();
        setNotice('Deleted ' + countLabel(count, categories[selection.category].unit) + ' from this device.');
        onChanged();
      }} />}
    </div>
  );
}

const pageSize = 40;
function StorageDialog({ selection, onClose, onDeleted }: {
  selection: CleanupSelection;
  onClose: () => void;
  onDeleted: (count: number) => void;
}) {
  const titleId = useId();
  const { category, entries } = selection;
  const { title, unit } = categories[category];
  const single = category === 'gameModules';
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [selected, setSelected] = useState(new Set<string>());
  const [review, setReview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const needle = query.trim().toLowerCase();
  const matches = entries.filter(row => (row.title + ' ' + row.detail).toLowerCase().includes(needle));
  const chosen = entries.filter(row => selected.has(row.id));
  const related = chosen.reduce((sum, row) => sum + (row.related ?? 0), 0);
  const rows = review ? chosen : matches;
  const label = countLabel(chosen.length, unit);

  function toggle(id: string) {
    if (single) return setSelected(new Set([id]));
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function remove() {
    if (!review || !confirmed || !chosen.length || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await selection.remove(chosen.map(row => row.id));
    } catch {
      setError('Couldn’t complete deletion. Close this window and reopen Manage to check the latest records.');
      setBusy(false);
      running.current = false;
      return;
    }
    onDeleted(chosen.length);
  }

  return (
    <TopLayerDialog titleId={titleId} onCancel={onClose} busy={busy}>
      <div className="app-top-layer-panel rounded-2xl">
        <div className="app-top-layer-heading flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <h2 id={titleId} className="text-lg font-bold">{review ? 'Delete ' + label + '?' : 'Manage ' + title}</h2>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-400/10">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div key={review ? 'review' : 'select'} className="app-top-layer-body space-y-3 p-4 sm:p-6">
          {review ? (
            <div role="alert" className="space-y-2 rounded-xl border border-rose-400/40 bg-rose-500/10 p-4 text-sm leading-6 text-rose-900 dark:text-rose-100">
              <p className="flex items-center gap-2 font-bold"><AlertTriangle size={18} aria-hidden="true" />Permanent deletion on this device</p>
              <p>{impact(category, related)}</p>
              <p>Cancel and export a backup first if you want a copy.</p>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                <input type="checkbox" disabled={busy || !!error} checked={confirmed} onChange={e => setConfirmed(e.target.checked)}
                  className="size-5 shrink-0 accent-rose-700" />
                I understand this can’t be undone.
              </label>
            </div>
          ) : (
            <>
              <p className={muted}>{single
                ? 'Choose one local game at a time. Built-in games are protected. Manage downloaded games in Owned Games.'
                : 'Select records to remove from this device. You’ll review the selection before deleting.'}</p>
              <label className="relative block">
                <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                <input type="search" value={query} onChange={e => { setQuery(e.target.value); setLimit(pageSize); }}
                  placeholder={'Search ' + title.toLowerCase()} aria-label={'Search ' + title}
                  className="holo-input min-h-11 w-full rounded-xl py-2 pr-3 pl-10 text-sm" />
              </label>
              <div className="flex flex-wrap items-center gap-x-4 text-sm">
                <span role="status" className="mr-auto">{chosen.length} selected</span>
                {!single && <button type="button" className={link} disabled={!matches.length}
                  onClick={() => setSelected(new Set([...selected, ...matches.map(row => row.id)]))}>
                  {needle ? 'Select matches' : 'Select all'} ({matches.length})
                </button>}
                {selected.size > 0 && <button type="button" className={link} onClick={() => setSelected(new Set())}>Clear selection</button>}
              </div>
            </>
          )}
          {!rows.length && <p className={muted}>No matching records.</p>}
          <div className="space-y-2">
            {rows.slice(0, limit).map(row => {
              const content = <span className="block min-w-0 space-y-1 [overflow-wrap:anywhere]">
                <span className="block text-sm font-semibold">{row.title}</span>
                <span className="block text-xs leading-5 text-slate-600 dark:text-slate-300">{row.detail}</span>
              </span>;
              if (review) return <div key={row.id} className="holo-card-subtle rounded-xl p-3">{content}</div>;
              return (
                <label key={row.id} className={'flex items-center gap-3 rounded-xl border p-3 ' +
                  (selected.has(row.id) ? 'border-indigo-400 bg-indigo-500/10 dark:border-sky-400' : 'border-slate-400/30') +
                  (row.protected ? '' : ' cursor-pointer')}>
                  {row.protected ? <LockKeyhole className="shrink-0" size={18} aria-hidden="true" /> :
                    <input type={single ? 'radio' : 'checkbox'} name={titleId} checked={selected.has(row.id)}
                      className="size-5 shrink-0 accent-indigo-600" onChange={() => toggle(row.id)} />}
                  {content}
                </label>
              );
            })}
          </div>
          {limit < rows.length && <button type="button" className={link} onClick={() => setLimit(limit + pageSize)}>
            Show more ({rows.length - limit} remaining)
          </button>}
        </div>
        <div className="app-top-layer-actions space-y-3 border-t border-slate-400/25 p-4">
          {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondary} disabled={busy} onClick={onClose}>Cancel</button>
            {review && !error && <button type="button" className={secondary} disabled={busy} onClick={() => { setConfirmed(false); setReview(false); }}>Back</button>}
            {!review ? <button type="button" className={secondary} disabled={!chosen.length} onClick={() => { setLimit(pageSize); setReview(true); }}>
              Review deletion ({chosen.length})
            </button> : <button type="button" disabled={busy || !!error || !confirmed} onClick={() => void remove()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50">
              <Trash2 size={16} aria-hidden="true" />{busy ? 'Deleting…' : 'Delete ' + label}
            </button>}
          </div>
        </div>
      </div>
    </TopLayerDialog>
  );
}
