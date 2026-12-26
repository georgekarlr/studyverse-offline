import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CloudDownload, RefreshCw, Search, X } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { StudyRepository } from '../../persistence/repository';
import { listOnlineSets, onlineSetPageSize, saveOnlineSet, type OnlineSet } from '../../services/onlineStudySets';
import { editOnlineDraft } from '../../services/studyCloudSync';
import { editOnlineRevision } from '../../services/studySetRevisions';
import { formatPrice } from '../../services/studyCloudModel';
import { TopLayerDialog } from '../ui/TopLayerDialog';

interface Props {
  owner: string;
  repo: StudyRepository;
  sets: readonly {title: string}[];
  onSaved: () => void;
  onEditUpdate: (id: string) => void;
  onClose: () => void;
}

const secondary = 'holo-btn-secondary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50';
const primary = 'holo-btn-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';

function errorText(reason: unknown) {
  if (reason instanceof DOMException && reason.name === 'TimeoutError') return 'Request timed out. Try again.';
  if (reason instanceof TypeError) return 'Could not connect to StudyVerse. Check your connection and try again.';
  return reason instanceof Error ? reason.message : 'Unable to get study sets.';
}

export function OnlineSetsDialog({owner, repo, sets, onSaved, onEditUpdate, onClose}: Props) {
  const titleId = useId();
  const online = useOnlineStatus();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState({offset:0, attempt:0});
  const [result, setResult] = useState<Awaited<ReturnType<typeof listOnlineSets>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(new Map<string, OnlineSet>());
  const [saved, setSaved] = useState(new Map<string, string>());
  const [failures, setFailures] = useState(new Map<string, string>());
  const [progress, setProgress] = useState('');
  const saving = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const busy = !!progress;
  const localTitles = useMemo(() => new Set(sets.map(s => s.title.trim().toLowerCase())), [sets]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; saving.current?.abort(); };
  }, []);

  useEffect(() => {
    setError('');
    setLoading(online);
    setResult(null);
    if (!online) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      listOnlineSets(owner, query, page.offset, request.signal)
        .then(data => { if (!request.signal.aborted) setResult(data); })
        .catch(reason => { if (!request.signal.aborted) setError(errorText(reason)); })
        .finally(() => { if (!request.signal.aborted) setLoading(false); });
    }, query ? 280 : 0);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [owner, online, query, page]);

  function toggle(set: OnlineSet) {
    setSelected(previous => {
      const next = new Map(previous);
      if (next.has(set.id)) next.delete(set.id);
      else next.set(set.id, set);
      return next;
    });
  }

  const single = selected.size === 1 ? [...selected.values()][0] : null;
  const draft = single?.state === 'draft';
  const emptySelected = [...selected.values()].some(set => !set.item_count);
  const [opening, setOpening] = useState(false);

  async function editSelected() {
    if (!online || !single || saving.current) return;
    const controller = new AbortController();
    saving.current = controller;
    setOpening(true);
    setFailures(new Map());
    setProgress(draft ? 'Opening your draft…' : 'Opening your private update…');
    try {
      const localId = draft
        ? await editOnlineDraft(repo, owner, single, controller.signal)
        : await editOnlineRevision(repo, owner, single.id, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      onSaved();
      onEditUpdate(localId);
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) {
        const message = reason instanceof Error && reason.name === 'ZodError'
          ? 'This version contains fields that Offline cannot edit yet.' : errorText(reason);
        setFailures(new Map([[single.id, message]]));
      }
    } finally {
      saving.current = null;
      if (mounted.current) { setProgress(''); setOpening(false); }
    }
  }

  async function download() {
    if (!online || !selected.size || saving.current) return;
    const controller = new AbortController();
    saving.current = controller;
    setFailures(new Map());
    try {
      const queue = [...selected.values()];
      for (const [index, set] of queue.entries()) {
        if (controller.signal.aborted || !mounted.current) break;
        const label = (index + 1) + ' of ' + queue.length + ' · ' + set.title;
        setProgress(label);
        try {
          const copy = await saveOnlineSet(repo, owner, set, controller.signal, (done, total, unit = 'items') => {
            if (mounted.current) setProgress(label + ' · ' + done + '/' + total + ' ' + unit);
          });
          if (!mounted.current) return;
          setSaved(previous => new Map(previous).set(set.id, copy.title));
          setSelected(previous => {
            const remaining = new Map(previous);
            remaining.delete(set.id);
            return remaining;
          });
          onSaved();
        } catch (reason) {
          if (controller.signal.aborted || !mounted.current) break;
          setFailures(previous => new Map(previous).set(set.id, set.title + ' — ' + errorText(reason)));
          if (!navigator.onLine) break;
        }
      }
    } finally {
      saving.current = null;
      if (mounted.current) setProgress('');
    }
  }

  return (
    <TopLayerDialog titleId={titleId} onCancel={onClose} busy={busy}>
      <div className="holo-card flex max-h-[88dvh] flex-col rounded-2xl [overflow-wrap:anywhere]">
        <header className="flex items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">Get Online Sets</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Save sets with their images for offline study, or select one set to edit its draft or publication.
            </p>
          </div>
          <button type="button" aria-label="Close" className={secondary} disabled={busy} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 space-y-3 overflow-y-auto px-5 py-4">
          <div className="flex gap-2">
            <label className="holo-card-subtle flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-sky-500">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Search online sets" placeholder="Search online sets" maxLength={120}
                className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" value={query} disabled={busy}
                onChange={event => {setQuery(event.target.value); setPage({offset:0, attempt:0});}} />
            </label>
            <button type="button" className={secondary} aria-label="Refresh online sets" disabled={busy || loading || !online}
              onClick={() => {setPage(p => ({offset:0, attempt:p.attempt+1})); setSelected(new Map()); setFailures(new Map());}}>
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          </div>
          {!online && <p role="status" className="text-sm">Connect to the internet to get online sets.</p>}
          {loading && <p role="status" className="text-sm">Loading your online sets…</p>}
          {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error} Use Refresh to retry.</p>}
          {failures.size > 0 && <div role="alert" className="space-y-1 text-sm text-rose-700 dark:text-rose-300">
            {[...failures].map(([id, message]) => <p key={id}>{message}</p>)}
          </div>}
          {result && !result.items.length && <p className="text-sm">{query.trim()
            ? 'No matching study sets.' : 'No sets found. Choose Cloud on a local set to save an online draft.'}</p>}
          {result?.items.map(set => {
            const copy = saved.get(set.id);
            const checked = selected.has(set.id);
            const eligible = set.state === 'published' || set.state === 'draft';
            const canSelect = eligible && (set.item_count > 0 || set.state === 'draft') && !copy;
            return (
              <label key={set.id} className={'flex items-center gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-sky-500 ' +
                (checked ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-400/30') +
                (canSelect && !busy ? ' cursor-pointer hover:bg-indigo-500/5' : '')}>
                {copy ? <CheckCircle2 size={18} className="shrink-0 text-emerald-600" aria-hidden="true"/> :
                  <input type="checkbox" className="size-4 shrink-0 accent-indigo-600" checked={checked}
                    disabled={busy || !canSelect} onChange={() => toggle(set)} />}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{set.title}</span>
                  <span className="block text-xs text-slate-600 dark:text-slate-300">
                    {set.subject && set.subject + ' · '}{set.item_count} {set.item_count === 1 ? 'item' : 'items'}
                    {set.access_mode === 'free' ? ' · Free' : set.access_mode === 'purchase'
                      ? ' · ' + (set.price_centavos ? formatPrice(set.price_centavos) : 'Paid') : ''}
                    {copy ? ' · Saved as ' + copy : !eligible ? ' · Unavailable' : !set.item_count ? ' · Empty set' :
                      localTitles.has(set.title.toLowerCase()) ? ' · Also on this device' : ''}
                  </span>
                </span>
                {eligible && <span className="holo-card-subtle rounded-lg px-2 py-1 text-xs font-medium">{set.state === 'draft' ? 'Draft' : 'Published'}</span>}
              </label>
            );
          })}
          {result && (page.offset > 0 || result.has_more) && (
            <div className="flex items-center justify-between gap-3">
              <button type="button" className={secondary} disabled={busy || !page.offset}
                onClick={() => setPage({offset:Math.max(0, page.offset - onlineSetPageSize), attempt:0})}>Previous</button>
              <span className="text-xs">Page {1 + Math.floor(page.offset / onlineSetPageSize)}</span>
              <button type="button" className={secondary} disabled={busy || !result.has_more}
                onClick={() => setPage({offset:result.next_offset ?? 0, attempt:0})}>Next</button>
            </div>
          )}
        </div>
        <footer className="space-y-2 border-t border-slate-400/20 p-4">
          {single && !busy && <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {draft ? 'Edit Draft opens a local working copy. Save to Cloud to update the same draft.'
              : 'Edit for Update opens a copy linked to your private update, creating the draft if needed.'}
            {!emptySelected && ' Save to Local keeps the copy independent.'}
          </p>}
          {emptySelected && !single && <p>Select an empty draft by itself to edit it.</p>}
          <p role="status" className="line-clamp-2 text-sm font-medium">
            {progress || (saved.size ? saved.size + ' saved to your local library · ' : '') + selected.size + ' selected'}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {busy ? opening ? null : <button type="button" className={secondary} onClick={() => saving.current?.abort()}>Stop download</button> : <>
              {selected.size > 0 && <button type="button" className="mr-auto px-2 text-sm underline"
                onClick={() => {setSelected(new Map());setFailures(new Map());}}>Clear selection</button>}
              <button type="button" className={secondary} onClick={onClose}>{saved.size ? 'Done' : 'Cancel'}</button>
              {single && <button type="button" className={secondary} disabled={!online}
                onClick={() => void editSelected()}>{draft ? 'Edit Draft' : 'Edit for Update'}</button>}
              <button type="button" className={primary} disabled={!online || !selected.size || emptySelected} onClick={() => void download()}>
                <CloudDownload size={16} aria-hidden="true" />Save to Local
              </button>
            </>}
          </div>
        </footer>
      </div>
    </TopLayerDialog>
  );
}
