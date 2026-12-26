import { WorkspaceLink } from '../ui/WorkspaceLink';
import React, { useMemo, useState } from 'react';
import {
  CloudDownload, CloudUpload, LibraryBig, SearchX,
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
import type { SetProgressSummary, StudySet, StudySetWithItems } from '../../types/study';
import { EmptyState, PageHeading, primary, secondary, link } from '../ui/WorkspaceUi';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CloudStudySetDialog } from '../editor/CloudStudySetDialog';
import { StudyWordExportDialog } from '../editor/StudyWordExportDialog';
import type { WordSource } from '../../engine/studyWordExport';
import { OnlineSetsDialog } from './OnlineSetsDialog';
import { creatorStudySetsUrl } from '../../services/onlineStudySets';

interface LibraryViewProps {
  searchRequest?: { query: string } | null;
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
  searchRequest,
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
  const [subjectFilter, setSubjectFilter] = useState('');
  const searchField = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (!searchRequest) return;
    setSearch(searchRequest.query);
    setSubjectFilter('');
    searchField.current?.focus({ preventScroll: true });
    searchField.current?.scrollIntoView({ block: 'center' });
  }, [searchRequest]);
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'items'>('updated');
  const [deleteTarget, setDeleteTarget] = useState<StudySet | null>(null);
  const [cloudSource, setCloudSource] = useState<StudySetWithItems | null>(null);
  const [wordExport,setWordExport]=useState<{sources:WordSource[];initialSetIds:string[]}|null>(null);
  const openWord=(id?:string)=>{
    const sources=sets.flatMap(s=>{const full=repo.getStudySetWithItems(s.id);return full?[{id:full.id,title:full.title,items:full.items}]:[];});
    setWordExport({sources,initialSetIds:id?[id]:[]});
  };

  const subjects = useMemo(() => {
    const unique = Array.from(new Set(sets.map((s) => s.subject || 'General'))).sort();
    return unique;
  }, [sets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sets
      .filter((s) => {
        if (subjectFilter && (s.subject || 'General') !== subjectFilter) return false;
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
    if (!sets.some(set => set.id !== deleteTarget.id && (set.subject || 'General') === subjectFilter)) {
      setSubjectFilter('');
    }
    if (sets.length === 1) setSearch('');
    setDeleteTarget(null);
    onRefresh();
  };

  const hasAnyItems = sets.some((s) => s.itemCount > 0);

  const clearFilters = () => {
    setSearch('');
    setSubjectFilter('');
  };

  return (
    <div className="app-mobile-page mx-auto max-w-7xl space-y-5 px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
      <PageHeading banner="study" icon={LibraryBig} title="Study Sets Library"
        description={sets.length + (sets.length === 1 ? ' study set' : ' study sets') + ' on this device'}>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onOpenImport} className={secondary}>
            <Upload size={16} aria-hidden="true" />Import JSON
          </button>
          <button type="button" onClick={onCreateSet} className={primary}>
            <Plus size={17} aria-hidden="true" />Create Study Set
          </button>
        </div>
      </PageHeading>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-300/40 bg-indigo-500/5 p-4 dark:border-sky-400/20 dark:bg-sky-400/5">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-semibold">StudyVerse Online</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Get a copy to study offline or select one published set to edit an update. Choose Cloud on a local set to save a draft or publish.</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <button type="button" onClick={() => setOnlineSetsOpen(true)} aria-haspopup="dialog" className={secondary}>
            <CloudDownload size={17} aria-hidden="true" />Get Online Sets
          </button>
          <WorkspaceLink href={creatorStudySetsUrl} target="_blank" rel="noopener noreferrer" className={link + ' inline-flex min-h-11 items-center gap-1'}>
            Edit Online Sets<ExternalLink size={15} aria-hidden="true" />
            <span className="sr-only"> in StudyVerse Creator (opens in a new tab)</span>
          </WorkspaceLink>
        </div>
      </section>

      {sets.length > 0 && <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
            <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input ref={searchField} type="search" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by title, subject or tag" aria-label="Search study sets"
              className="holo-input min-h-11 w-full rounded-xl py-2 pr-3 pl-10 text-sm" />
          </div>
          <select aria-label="Filter by subject" value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}
            className="holo-input min-h-11 min-w-0 rounded-xl px-3 text-sm">
            <option value="">All subjects</option>
            {subjects.map(subject => <option key={subject} value={subject}>{subject}</option>)}
          </select>
          <select aria-label="Sort Study Sets" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
            className="holo-input min-h-11 min-w-0 rounded-xl px-3 text-sm">
            <option value="updated">Recently updated</option>
            <option value="title">Title A–Z</option>
            <option value="items">Most items</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span role="status" className="text-sm font-semibold">{filtered.length} of {sets.length} {sets.length === 1 ? 'set' : 'sets'}</span>
          {(subjectFilter || search) && <button type="button" onClick={clearFilters} className={link}>Clear filters</button>}
          {hasAnyItems && <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={() => openWord()} className={secondary}>
              <Download size={16} aria-hidden="true" />Export to Word
            </button>
            <button type="button" onClick={onConfigureMultiSetStudy} className={secondary}>
              <Play size={16} aria-hidden="true" />Multi-Set Study
            </button>
          </div>}
        </div>
      </div>}

      {sets.length === 0 ? (
        <EmptyState icon={LibraryBig} title="Your first set starts here">
          <p>Create a new set, import JSON or choose Get Online Sets above. Saved sets will appear here.</p>
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState icon={SearchX} title="No matching sets">
          <p>Try a shorter search or select a different subject.</p>
          <button type="button" className={secondary} onClick={clearFilters}>Show all sets</button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-4">
          {filtered.map((set) => {
            const prog = progressMap.get(set.id);
            const masteryPct =
              prog && set.itemCount > 0
                ? Math.min(100, Math.round((prog.mastered_items / set.itemCount) * 100))
                : 0;
            return (
              <article
                key={set.id}
                className="holo-card-interactive holo-feature-card min-w-0 rounded-2xl p-3 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="rounded-lg bg-indigo-500/10 px-2 py-1 font-semibold text-indigo-800 dark:text-sky-300">{set.subject || 'General'}</span>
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
                  <div className="flex w-full items-center gap-2">
                    <button
                      type="button"
                      disabled={set.itemCount === 0}
                      onClick={() => onStudySet(set.id)}
                      className="holo-btn-primary inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold disabled:opacity-40 whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Study</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSet(set.id)}
                      className="holo-btn-secondary inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{set.itemCount ? 'Edit' : 'Add items'}</span>
                    </button>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Duplicate "${set.title}"`}
                      title="Duplicate Study Set"
                      onClick={() => void handleDuplicate(set.id)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />Copy
                    </button>
                    <button
                      type="button"
                      aria-label={`Export "${set.title}" as JSON`}
                      title="Export JSON"
                      onClick={() => handleExport(set.id)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />JSON
                    </button>
                    <button type="button" disabled={!set.itemCount} aria-label={`Save ${set.title} to Cloud or publish`}
                      title="Save to Cloud or publish" onClick={() => setCloudSource(repo.getStudySetWithItems(set.id))}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/10 disabled:opacity-40 dark:text-sky-300">
                      <CloudUpload size={16} aria-hidden="true" />Cloud
                    </button>
                    <button type="button" disabled={!set.itemCount} aria-label={`Export ${set.title} to Word`} title="Export to Word" onClick={()=>openWord(set.id)} className="min-h-10 hover:bg-indigo-500/10 rounded-lg px-2 py-1 text-xs font-medium disabled:opacity-40">Word</button>
                    <button
                      type="button"
                      aria-label={`Delete "${set.title}"`}
                      title="Delete Study Set"
                      onClick={() => setDeleteTarget(set)}
                      className="ml-auto rounded-lg p-3 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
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
        onEditUpdate={id => { setOnlineSetsOpen(false); onEditSet(id); }}
        onClose={() => setOnlineSetsOpen(false)}
        onSaved={() => {
          clearFilters();
          setSortBy('updated');
          onRefresh();
        }} />}
      {cloudSource && <CloudStudySetDialog owner={owner} source={cloudSource} onClose={() => setCloudSource(null)} />}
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
