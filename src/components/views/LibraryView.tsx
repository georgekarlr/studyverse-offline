import React, { useMemo, useState } from 'react';
import {
  CloudDownload,
  ExternalLink,
  Copy,
  Download,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { StudyRepository } from '../../persistence/repository';
import { exportStudySetToBundle, triggerJsonDownload } from '../../services/studyService';
import type { SetProgressSummary, StudySet } from '../../types/study';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { StudyWordExportDialog } from '../editor/StudyWordExportDialog';
import type { WordSource } from '../../engine/studyWordExport';
import { OnlineSetsDialog } from './OnlineSetsDialog';
import { creatorStudySetsUrl } from '../../services/onlineStudySets';

interface LibraryViewProps {
  owner: string;
  sets: Array<StudySet & { itemCount: number }>;
  progressMap: Map<string, SetProgressSummary>;
  repo: StudyRepository;
  onCreateSet: () => void;
  onOpenImport: () => void;
  onEditSet: (setId: string) => void;
  onStudySet: (setId: string) => void;
  onConfigureMultiSetStudy: () => void;
  onRefresh: () => void;
}

export function LibraryView({
  owner,
  sets,
  progressMap,
  repo,
  onCreateSet,
  onOpenImport,
  onEditSet,
  onStudySet,
  onConfigureMultiSetStudy,
  onRefresh,
}: LibraryViewProps) {
  const [onlineSetsOpen, setOnlineSetsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'items'>('updated');
  const [deleteTarget, setDeleteTarget] = useState<StudySet | null>(null);
  const [wordExport,setWordExport]=useState<{sources:WordSource[];initialSetIds:string[]}|null>(null);
  const openWord=(id?:string)=>{
    const sources=sets.flatMap(s=>{const full=repo.getStudySetWithItems(s.id);return full?[{id:full.id,title:full.title,items:full.items}]:[];});
    setWordExport({sources,initialSetIds:id?[id]:[]});
  };

  const subjects = useMemo(() => {
    const unique = Array.from(new Set(sets.map((s) => s.subject || 'General'))).sort();
    return ['All', ...unique];
  }, [sets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sets
      .filter((s) => {
        if (subjectFilter !== 'All' && s.subject !== subjectFilter) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.subject.toLowerCase().includes(q) ||
          s.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'items') return b.itemCount - a.itemCount;
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [sets, search, subjectFilter, sortBy]);

  const handleDuplicate = async (setId: string) => {
    await repo.duplicateStudySet(setId);
    onRefresh();
  };

  const handleExport = (setId: string) => {
    const full = repo.getStudySetWithItems(setId);
    if (!full) return;
    const bundle = exportStudySetToBundle(full);
    const slug = full.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'study-set';
    triggerJsonDownload(`${slug}.json`, bundle);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await repo.deleteStudySet(deleteTarget.id);
    setDeleteTarget(null);
    onRefresh();
  };

  const hasAnyItems = sets.some((s) => s.itemCount > 0);

  return (
    <div className="app-mobile-page mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Study Sets Library
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            {sets.length} {sets.length === 1 ? 'study set' : 'study sets'} on this device
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOnlineSetsOpen(true)} aria-haspopup="dialog"
            className="holo-btn-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold">
            <CloudDownload size={17} aria-hidden="true" />Get Online Sets
          </button>
          <a href={creatorStudySetsUrl} target="_blank" rel="noopener noreferrer"
            className="holo-btn-secondary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium">
            Edit Online Sets<ExternalLink size={15} aria-hidden="true" />
            <span className="sr-only"> in StudyVerse Creator (opens in a new tab)</span>
          </a>
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {hasAnyItems&&<button type="button" onClick={()=>openWord()} className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap"><Download className="h-4 w-4" aria-hidden="true"/> Export to Word</button>}
        {hasAnyItems && (
          <button
            type="button"
            onClick={onConfigureMultiSetStudy}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Multi-Set Study</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenImport}
          className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Import JSON</span>
        </button>
        <button
          type="button"
          onClick={onCreateSet}
          className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create Study Set</span>
        </button>
      </div>

      {/* Search, Subject Filter, Sort */}
      <div className="holo-card flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between rounded-2xl p-3.5">
        <div className="relative flex-1 max-w-md">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, subject, or tag…"
            aria-label="Search study sets"
            className="holo-input w-full rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-200/60 dark:bg-slate-900/50 p-1">
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subj)}
                className={`min-w-0 max-w-full rounded-lg px-3 py-1.5 text-xs font-medium whitespace-normal break-words transition-colors ${
                  subjectFilter === subj
                    ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-sky-300 shadow-sm font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>

          <label className="sr-only" htmlFor="library-sort">
            Sort Study Sets
          </label>
          <select
            id="library-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'items')}
            className="holo-input rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="updated">Sort: Recently Updated</option>
            <option value="title">Sort: Title A–Z</option>
            <option value="items">Sort: Most Items</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="holo-card rounded-2xl p-10 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {sets.length === 0
              ? 'Your library is empty. Create your first Study Set or import a JSON file.'
              : 'No Study Sets match your search or subject filter.'}
          </p>
          {sets.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onCreateSet}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Study Set</span>
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import JSON</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((set) => {
            const prog = progressMap.get(set.id);
            const masteryPct =
              prog && set.itemCount > 0
                ? Math.min(100, Math.round((prog.mastered_items / set.itemCount) * 100))
                : 0;
            return (
              <article
                key={set.id}
                className="holo-card-interactive min-w-0 rounded-2xl p-3 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{set.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {set.itemCount} {set.itemCount === 1 ? 'item' : 'items'}
                    </span>
                    {set.tags.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[160px]">{set.tags.join(', ')}</span>
                      </>
                    )}
                  </div>

                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {set.title}
                  </h2>

                  {set.description && (
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                      {set.description}
                    </p>
                  )}

                  {prog && prog.attempted_items > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                        {prog.mastered_items}/{set.itemCount} mastered ·{' '}
                        {Math.round(prog.average_accuracy * 100)}% accuracy
                      </div>
                      <div className="holo-progress-track h-1.5 w-full rounded-full overflow-hidden">
                        <div
                          className="holo-progress-fill h-full rounded-full"
                          style={{ width: `${masteryPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/50">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={set.itemCount === 0}
                      onClick={() => onStudySet(set.id)}
                      className="holo-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Study</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSet(set.id)}
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Duplicate "${set.title}"`}
                      title="Duplicate Study Set"
                      onClick={() => void handleDuplicate(set.id)}
                      className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Export "${set.title}" as JSON`}
                      title="Export JSON"
                      onClick={() => handleExport(set.id)}
                      className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" disabled={!set.itemCount} aria-label={`Export ${set.title} to Word`} title="Export to Word" onClick={()=>openWord(set.id)} className="holo-btn-secondary rounded-lg px-2 py-1 text-xs font-medium disabled:opacity-40">Word</button>
                    <button
                      type="button"
                      aria-label={`Delete "${set.title}"`}
                      title="Delete Study Set"
                      onClick={() => setDeleteTarget(set)}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {onlineSetsOpen && <OnlineSetsDialog owner={owner} repo={repo} sets={sets}
        onClose={() => setOnlineSetsOpen(false)}
        onSaved={() => {
          setSearch('');
          setSubjectFilter('All');
          setSortBy('updated');
          onRefresh();
        }} />}
      {wordExport&&<StudyWordExportDialog {...wordExport} onClose={()=>setWordExport(null)}/>}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Study Set?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" and all its items? This cannot be undone unless you have a backup.`
            : ''
        }
        confirmLabel="Delete Study Set"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
