import React from 'react';
import {
  Gamepad2,
  Code2,
  Download,
  FolderGit2,
  Library,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { GameIdePolicy } from '../../engine/gameIdePolicy';

import { PageHeading } from '../ui/WorkspaceUi';
import type { IdeStep } from './GameSetupSteps';

interface GameWorkspaceHeaderProps {
  policy: Pick<GameIdePolicy,'descriptor'|'headerSubtitle'>;
  busy?:boolean;
  newProjectBusy?:boolean;
  tab: 'modules' | 'ide';
  ideStep: IdeStep;
  canPushFiles: boolean;
  onChangeTab: (tab: 'modules' | 'ide') => void;
  onOpenGithubImport?: () => void;
  onOpenGithubPull?: () => void;
  onOpenGithubPush?: () => void;
  onOpenAiGuide: () => void;
  onStartNewGame: () => void;
}

const libraryGuide = {
  standard_study: 'Use a game for one type of question during standard practice.',
  study_session: 'Play through a full study session in one game.',
  study_adventure: 'Explore a world, complete study activities and save your progress.',
  independent: 'Play a standalone game without selecting a study set.',
};

export function GameWorkspaceHeader({
  policy,
  busy=false,
  newProjectBusy=busy,
  tab,
  ideStep,
  canPushFiles,
  onChangeTab,
  onOpenGithubImport,
  onOpenGithubPull,
  onOpenGithubPush,
  onOpenAiGuide,
  onStartNewGame,
}: GameWorkspaceHeaderProps) {
  return (
    <div className={'ide-header min-w-0' + (tab === 'ide' ? ' editor-heading rounded-3xl p-4 sm:p-6' : '')}>
      <PageHeading
        banner={tab === 'modules' ? 'market' : undefined}
        icon={tab === 'modules' ? Gamepad2 : Code2}
        title={policy.descriptor.label}
        description={tab === 'modules' ? libraryGuide[policy.descriptor.id] : policy.headerSubtitle}
      >
        <div className="ide-header-actions flex min-w-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onChangeTab(tab === 'modules' ? 'ide' : 'modules')}
            className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold disabled:opacity-50"
          >
            {tab === 'modules'
              ? <><Code2 size={16} aria-hidden="true" />Game Module IDE</>
              : <><Library size={16} aria-hidden="true" />Game Library</>}
          </button>
          {onOpenGithubImport && tab === 'ide' && <button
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
            className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold min-w-0 max-w-full whitespace-normal"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Game Module</span>
          </button>

        </div>
      </PageHeading>
    </div>
  );
}
