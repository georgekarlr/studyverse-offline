import React from 'react';
import {
  ArrowRight, CloudDownload, Layers, Target, RotateCcw, LibraryBig,
  BookOpen,
  Gamepad2,
  HardDriveDownload,
  Play,
  Plus,
  Upload,
} from 'lucide-react';
import { action, BookOrbit, sky, secondary } from '../ui/WorkspaceUi';
import type { SetProgressSummary, StudySet } from '../../types/study';

interface DashboardViewProps {
  sets: Array<StudySet & { itemCount: number }>;
  progressMap: Map<string, SetProgressSummary>;
  recentActivity: Array<{
    kind: 'study' | 'game';
    id: string;
    study_set_id: string;
    set_title: string;
    label: string;
    accuracy: number;
    timestamp: string;
  }>;
  onCreateSet: () => void;
  onOpenLibrary: () => void;
  onOpenGames: () => void;
  onOpenSettings: () => void;
  onOpenImport: () => void;
  onEditSet: (setId: string) => void;
  onStudySet: (setId: string) => void;
  onConfigureMultiSetStudy: () => void;
}

export function DashboardView({
  sets,
  progressMap,
  recentActivity,
  onCreateSet,
  onOpenLibrary,
  onOpenGames,
  onOpenSettings,
  onOpenImport,
  onEditSet,
  onStudySet,
  onConfigureMultiSetStudy,
}: DashboardViewProps) {
  const totalItems = sets.reduce((acc, s) => acc + s.itemCount, 0);
  const progressEntries = Array.from(progressMap.values());
  const totalAttempted = progressEntries.reduce((acc, p) => acc + p.attempted_items, 0);
  const totalReviewDue = progressEntries.reduce((acc, p) => acc + p.needs_review_count, 0);
  const studiedSets = progressEntries.filter((p) => p.attempted_items > 0);
  const overallAccuracy =
    studiedSets.length > 0
      ? Math.round(
          (studiedSets.reduce((acc, p) => acc + p.average_accuracy, 0) / studiedSets.length) *
            100
        )
      : null;

  const ordered = [...sets].sort((a, b) =>
    (b.last_studied_at ?? b.updated_at).localeCompare(a.last_studied_at ?? a.updated_at)
  );
  const recentSets = ordered.slice(0, 4);
  const next = ordered.find(set => set.itemCount > 0);
  const draft = recentSets[0];
  const overview = [
    { label: 'Study sets', value: sets.length, hint: totalItems + (totalItems === 1 ? ' item' : ' items'), Icon: LibraryBig, color: 'text-indigo-600 dark:text-indigo-300' },
    { label: 'Items practiced', value: totalAttempted, hint: 'On this device', Icon: Layers, color: 'text-sky-700 dark:text-sky-300' },
    { label: 'Accuracy', value: overallAccuracy === null ? '—' : overallAccuracy + '%', hint: 'Auto-graded items', Icon: Target, color: 'text-emerald-700 dark:text-emerald-300' },
    { label: 'Needs review', value: totalReviewDue, hint: 'Items to revisit', Icon: RotateCcw, color: 'text-amber-700 dark:text-amber-300' },
  ];
  const shortcuts = [
    { label: 'Library', hint: 'Browse sets or get online sets', Icon: CloudDownload, open: onOpenLibrary },
    { label: 'Import JSON', hint: 'Add a saved study set', Icon: Upload, open: onOpenImport },
    { label: 'Games', hint: 'Play or create a game', Icon: Gamepad2, open: onOpenGames },
  ];

  return (
    <div className="app-mobile-page mx-auto max-w-7xl space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-8">
      <section className={sky + ' flex items-center rounded-3xl px-5 py-7 shadow-lg sm:p-9'}>
        <div className="relative z-10 min-w-0 space-y-3 sm:w-2/3">
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-200">
            <BookOpen size={18} aria-hidden="true" />
            {next ? (next.last_studied_at ? 'Continue studying' : 'Ready for practice') : 'Welcome to StudyVerse'}
          </div>
          <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-4xl">
            {next?.title || (draft ? 'Add your first study item' : 'Build your study library')}
          </h1>
          <p className="max-w-lg text-sm leading-relaxed text-indigo-100 sm:text-base">
            {next ? [next.subject, next.itemCount + (next.itemCount === 1 ? ' item' : ' items')].filter(Boolean).join(' · ')
              : draft ? 'Open “' + draft.title + '” to add questions or flashcards.'
              : 'Create a set here or open your library to save online sets for offline practice.'}
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" className={action + ' bg-white text-indigo-950 hover:bg-sky-100'}
              onClick={() => next ? onStudySet(next.id) : draft ? onEditSet(draft.id) : onCreateSet()}>
              {next ? <Play size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              {next ? 'Start practice' : draft ? 'Add items' : 'Create Study Set'}
            </button>
            {next && <button type="button" onClick={onConfigureMultiSetStudy} className={action + ' border border-white/35 bg-white/10 hover:bg-white/20'}>
              <Layers size={16} aria-hidden="true" />Multi-Set Study
            </button>}
            {draft && <button type="button" className={action + ' hover:bg-white/10'} onClick={onCreateSet}>
              <Plus size={16} aria-hidden="true" />New set
            </button>}
          </div>
        </div>
        <BookOrbit className="absolute right-0 hidden h-full w-1/3 max-w-sm sm:block" />
      </section>

      {!draft ? <section className="grid gap-3 md:grid-cols-3" aria-label="Get started">
        {shortcuts.map(({ label, hint, Icon, open }) => (
          <button key={label} type="button" onClick={open} className="holo-card-interactive flex items-center gap-3 rounded-2xl p-5 text-left">
            <Icon className="shrink-0 text-indigo-600 dark:text-sky-300" size={22} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <strong className="block">{label}</strong>
              <span className="text-sm text-slate-600 dark:text-slate-300">{hint}</span>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        ))}
      </section> : <>
      <section aria-label="Local learning progress" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.map(({ label, value, hint, Icon, color }) => (
          <div key={label} className="holo-card min-w-0 space-y-1 rounded-2xl p-3 sm:p-5">
            <div className={'flex items-center gap-2 text-xs font-semibold sm:text-sm ' + color}>
              <Icon size={17} className="shrink-0" aria-hidden="true" />{label}
            </div>
            <div className="font-display text-2xl font-bold tabular-nums">{value}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{hint}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Study Sets */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Recent Study Sets
            </h2>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-indigo-700 dark:text-sky-300 hover:underline"
            >
              <span>View full library</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {recentSets.map((set) => {
              const prog = progressMap.get(set.id);
              const masteryPct =
                prog && set.itemCount > 0
                  ? Math.min(100, Math.round((prog.mastered_items / set.itemCount) * 100))
                  : 0;
              return (
                <article
                  key={set.id}
                  className="holo-card-interactive min-w-0 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{set.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {set.itemCount} {set.itemCount === 1 ? 'item' : 'items'}
                      </span>
                      {prog && prog.attempted_items > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                            {Math.round(prog.average_accuracy * 100)}% accuracy
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {set.title}
                    </h3>
                    {set.description && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                        {set.description}
                      </p>
                    )}
                    {prog && prog.attempted_items > 0 && set.itemCount > 0 && (
                      <div className="pt-1 space-y-1">
                        <span className="text-xs font-medium">{masteryPct}% mastered</span>
                        <div className="holo-progress-track h-1.5 w-full rounded-full overflow-hidden">
                          <div
                            className="holo-progress-fill h-full rounded-full transition-all duration-200"
                            style={{ width: `${masteryPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/50">
                    <button
                      type="button"
                      disabled={set.itemCount === 0}
                      onClick={() => onStudySet(set.id)}
                      className="holo-btn-primary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40 whitespace-nowrap"
                    >
                      Study
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSet(set.id)}
                      className="holo-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      Edit
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Recent Activity & Backup Shortcuts */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h2>
            {recentActivity.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Complete a study session or educational game to see your local activity log.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200/60 dark:divide-slate-700/50">
                {recentActivity.slice(0, 5).map((act) => (
                  <li key={act.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {act.set_title}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                        {Math.round(act.accuracy * 100)}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {act.kind} · {act.label}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Import & Backups
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Move Study Sets between computers or back up your offline library.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onOpenImport}
                className="holo-btn-secondary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Study Set JSON</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="holo-btn-secondary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Backup & Restore Library</span>
              </button>
            </div>
          </div>
          <button type="button" className={secondary + ' w-full'} onClick={onOpenGames}>
            <Gamepad2 size={17} aria-hidden="true" />Open games
          </button>
        </aside>
      </div>
      </>}
    </div>
  );
}
