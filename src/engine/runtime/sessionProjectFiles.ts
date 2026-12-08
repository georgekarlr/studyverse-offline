import type { GameFrameworkId, GameModuleFile } from '../../types/study';
import type { DroppedFolderEntryInput } from '../ideHelpers';
import {
  mutateSharedIdeFileTree,
  SESSION_IDE_FILE_POLICY,
  type SharedIdeProjectAction,
} from '../sharedIdeProject';

export interface SessionFileTree {
  framework: GameFrameworkId;
  files: GameModuleFile[];
  folders: string[];
  tabs: string[];
  active: string;
  entryFile: string;
}

export type SessionFileAction =
  | { kind: 'create' | 'duplicate' | 'delete' | 'createFolder' | 'deleteFolder' | 'entry'; path: string }
  | { kind: 'rename' | 'renameFolder'; path: string; next: string }
  | { kind: 'import'; entries: DroppedFolderEntryInput[] };

export type SessionFileResult = { ok: true; tree: SessionFileTree } | { ok: false; error: string };

export function mutateSessionFileTree(
  input: SessionFileTree,
  action: SessionFileAction
): SessionFileResult {
  const sharedAction: SharedIdeProjectAction =
    action.kind === 'import'
      ? { kind: 'import', entries: action.entries, onConflict: 'reject' }
      : (action as SharedIdeProjectAction);
  const result = mutateSharedIdeFileTree(
    input,
    sharedAction,
    SESSION_IDE_FILE_POLICY
  );
  if (!result.ok) {
    return result;
  }
  return {
    ok: true,
    tree: result.tree,
  };
}
