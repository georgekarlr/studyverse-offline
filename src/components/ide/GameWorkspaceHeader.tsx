import React from 'react';
import {
  ChevronRight,
  Code2,
  Download,
  FolderGit2,
  Package,
  Play,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { GameIdePolicy } from '../../engine/gameIdePolicy';

import type { IdeStep } from './GameSetupSteps';

interface GameWorkspaceHeaderProps {
  policy: Pick<GameIdePolicy,'descriptor'|'headerSubtitle'>;
  busy?:boolean;
  newProjectBusy?:boolean;
  tab: 'modules' | 'ide';
  ideStep: IdeStep;
  installedCount: number;
  totalCount: number;
  canConfigureStudy: boolean;
  canPushFiles: boolean;
  onChangeTab: (tab: 'modules' | 'ide') => void;
  onOpenGithubImport?: () => void;
  onOpenGithubPull?: () => void;
  onOpenGithubPush?: () => void;
  onOpenAiGuide: () => void;
  onStartNewGame: () => void;
  onOpenStudyConfigurator: () => void;
}

export function GameWorkspaceHeader({
  policy,
  busy=false,
  newProjectBusy=busy,
  tab,
  ideStep,
  installedCount,
  totalCount,
  canConfigureStudy,
  canPushFiles,
  onChangeTab,
  onOpenGithubImport,
  onOpenGithubPull,
  onOpenGithubPush,
  onOpenAiGuide,
  onStartNewGame,
  onOpenStudyConfigurator,
}: GameWorkspaceHeaderProps) {
  return (
    <>
      <div className="ide-header flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              disabled={busy}
              onClick={() => onChangeTab('modules')}
              className="rounded px-1 py-0.5 font-medium hover:text-slate-900 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              Games
            </button>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span
              aria-current="page"
              className="font-semibold text-indigo-700 dark:text-sky-300"
            >
              {policy.descriptor.label}
            </span>
          </nav>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {policy.descriptor.label}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {policy.headerSubtitle}
          </p>
        </div>

        <div className="ide-header-actions flex min-w-0 flex-wrap items-center gap-2.5">
          {onOpenGithubImport&&<button
            type="button"
            disabled={busy}
            onClick={onOpenGithubImport}
            className="holo-btn-secondary rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-2 min-w-0 max-w-full whitespace-normal"
          >
            <FolderGit2 size={16} aria-hidden="true" />
            <span>Import from GitHub</span>
          </button>}

          {onOpenGithubPull && tab === 'ide' && ideStep === 'code' && (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenGithubPull}
              className="holo-btn-secondary rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-2 min-w-0 max-w-full whitespace-normal"
            >
              <Download size={16} aria-hidden="true" />
              <span>Pull from GitHub</span>
            </button>
          )}

          {onOpenGithubPush && tab === 'ide' && ideStep === 'code' && (
            <button
              type="button"
              disabled={busy||!canPushFiles}
              onClick={onOpenGithubPush}
              className="holo-btn-secondary rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-2 disabled:opacity-50 min-w-0 max-w-full whitespace-normal"
            >
              <Upload size={16} aria-hidden="true" />
              <span>Push to GitHub</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onOpenAiGuide}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 px-3.5 py-2 text-sm font-semibold text-indigo-700 dark:text-sky-300 min-w-0 max-w-full whitespace-normal"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>AI Prompt Guide</span>
          </button>

          <button
            type="button"
            disabled={newProjectBusy}
            onClick={onStartNewGame}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 min-w-0 max-w-full whitespace-normal"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Game Module</span>
          </button>

          {canConfigureStudy && (
            <button
              type="button"
              disabled={busy}
            onClick={onOpenStudyConfigurator}
              className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold min-w-0 max-w-full whitespace-normal"
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Configure Study Session</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-slate-200/80 dark:border-slate-800/80">
        <button
          type="button"
          disabled={busy}
              onClick={() => onChangeTab('modules')}
          className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === 'modules'
              ? 'text-indigo-700 dark:text-sky-300'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            Installed Modules ({installedCount}/{totalCount})
          </span>
          {tab === 'modules' && (
            <span
              aria-hidden="true"
              className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-indigo-500 via-sky-400 to-purple-500"
            />
          )}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => onChangeTab('ide')}
          className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === 'ide'
              ? 'text-indigo-700 dark:text-sky-300'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Game Module IDE</span>
          {tab === 'ide' && (
            <span
              aria-hidden="true"
              className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-indigo-500 via-sky-400 to-purple-500"
            />
          )}
        </button>
      </div>
    </>
  );
}
