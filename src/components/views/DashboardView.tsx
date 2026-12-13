import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Gamepad2,
  HardDriveDownload,
  Play,
  Plus,
  Upload,
} from 'lucide-react';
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

  const recentSets = [...sets]
    .sort((a, b) => {
      const aDate = a.last_studied_at ?? a.updated_at;
      const bDate = b.last_studied_at ?? b.updated_at;
      return bDate.localeCompare(aDate);
    })
    .slice(0, 4);

  const continueSet = recentSets.find((s) => s.itemCount > 0) ?? null;

  if (sets.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
        <section className="holo-hero rounded-2xl p-8 sm:p-12 text-center space-y-6">
          <div className="holo-emblem mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white">
            <BookOpen className="h-7 w-7" aria-hidden="true" />
          </div>

          <div className="space-y-2.5 max-w-xl mx-auto">
            <p className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
              Welcome to Your Offline Study Studio
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100 text-balance">
              Create your first Study Set
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Everything stays right on your device in a local SQLite library. Build flashcards,
              quizzes, math checks, and ordering exercises, or craft custom interactive study games.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onCreateSet}
              className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create your first Study Set</span>
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Import Study Set JSON</span>
            </button>
            <button
              type="button"
              onClick={onOpenGames}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              <span>Games & IDE</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 mt-4 border-t border-slate-200/70 dark:border-slate-700/50 text-left">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
                01. Build or Import
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Author items visually with live learner preview, or import existing StudyVerse JSON
                files in seconds.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
                02. Practice Eight Formats
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Combine sets into custom queues with flashcards, multiple choice, math numeric,
                matching, ordering, and dot connections.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
                03. Play & Customize
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Launch custom educational game modules or build your own multi-file games inside the
                sandboxed IDE.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="app-mobile-page mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-8 space-y-8">
      {/* Primary Hero / Continue Studying Row */}
      <section className="holo-hero rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-indigo-600 dark:text-sky-300">
            Local Offline Workspace
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 text-balance">
            {continueSet
              ? `Continue studying ${continueSet.title}`
              : 'Ready for your next offline study session'}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {continueSet
              ? `${continueSet.subject} · ${continueSet.itemCount} ${
                  continueSet.itemCount === 1 ? 'item' : 'items'
                } ready for Study Standard or installed game modules.`
              : 'Add items to a Study Set or open the Game Module IDE to customize study modules.'}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {continueSet && (
            <button
              type="button"
              onClick={() => onStudySet(continueSet.id)}
              className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Continue Studying</span>
            </button>
          )}
          {totalItems > 0 && (
            <button
              type="button"
              onClick={onConfigureMultiSetStudy}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <span>Configure Multi-Set Study</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenGames}
            className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="h-4 w-4" aria-hidden="true" />
            <span>Games & IDE</span>
          </button>
          <button
            type="button"
            onClick={onCreateSet}
            className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Set</span>
          </button>
        </div>
      </section>

      {/* Local Progress Summary Strip */}
      <section aria-label="Local learning progress" className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Study Sets</div>
          <div className="mt-1.5 text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {sets.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalItems} total {totalItems === 1 ? 'item' : 'items'}
          </div>
        </div>

        <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Items Practiced
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {totalAttempted}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Tracked locally</div>
        </div>

        <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Graded Accuracy
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {overallAccuracy !== null ? `${overallAccuracy}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across auto-graded items
          </div>
        </div>

        <div className="holo-card min-w-0 rounded-2xl p-3 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Needs Review
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {totalReviewDue}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Ready for retry</div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Study Sets */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Recent Study Sets
            </h2>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-sky-300 hover:underline"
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
                  className="holo-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                      className="holo-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                    >
                      Study
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSet(set.id)}
                      className="holo-btn-secondary rounded-xl px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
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
              Move Study Sets between computers or back up your entire offline SQLite library.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onOpenImport}
                className="holo-btn-secondary inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Study Set JSON</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="holo-btn-secondary inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Backup & Restore Library</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
