import type { CandidateAssetDescriptor } from './runtime/assetPreflight';
import type { AppRoute } from '../components/ui/navigationState';
import type {
  GameFrameworkId,
  GameIntegrationType,
  GameModuleFile,
  GameModuleRecord,
  SessionRequirements,
  StudyItemType,
} from '../types/study';
import { parseSessionRequirements } from './runtime/sessionCompatibility';
import { getDefaultEntryFilePath, normalizeProjectFiles } from './multiFileBundler';

export interface GameProjectDraftAssetEntry {
  readonly path: string;
  readonly mediaType?: string;
  readonly mimeType?: string;
  readonly byteLength: number;
  readonly sha256: string;
}

export interface GameProjectDraftSnapshot {
  integrationType: GameIntegrationType;
  projectId: string | undefined;
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  installed: boolean;
  entryFile: string;
  files: Array<{ path: string; content: string }>;
  assets?: readonly (CandidateAssetDescriptor | GameProjectDraftAssetEntry)[];
  stateVersion?: number;
  sessionRequirements?: SessionRequirements;
}

export type GameDraftTransitionIntent =
  | { kind: 'switch_category'; integrationType: GameIntegrationType }
  | { kind: 'leave_route'; route: AppRoute }
  | { kind: 'load_module'; module: GameModuleRecord }
  | { kind: 'new_module' }
  | { kind: 'reset_starter' }
  | { kind: 'open_github_import' }
  | {
      kind: 'import_module_json';
      parsed: {
        name: string;
        bundleName: string;
        description: string;
        framework: GameFrameworkId;
        supportedType: StudyItemType;
        entryFile: string;
        files: GameModuleFile[];
      };
    };

export function serializeGameProjectDraft(draft: GameProjectDraftSnapshot): string {
  const sortedFiles = [...draft.files]
    .map((f) => ({ path: f.path, content: f.content }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return JSON.stringify({
    integrationType: draft.integrationType,
    projectId: draft.projectId ?? null,
    name: draft.name,
    bundleName: draft.bundleName,
    description: draft.description,
    framework: draft.framework,
    supportedTypes: [...draft.supportedTypes],
    installed: Boolean(draft.installed),
    entryFile: draft.entryFile,
    files: sortedFiles,
    assets: [...(draft.assets ?? [])]
      .map((a) => ({
        path: a.path,
        mediaType: a.mediaType ?? a.mimeType ?? '',
        byteLength: a.byteLength,
        sha256: a.sha256,
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    ...(draft.stateVersion !== undefined ? { stateVersion: draft.stateVersion } : {}),
    ...(draft.integrationType === 'study_session' && draft.sessionRequirements
      ? { sessionRequirements: parseSessionRequirements(draft.sessionRequirements) }
      : {}),
  });
}

export function isGameProjectDraftDirty(
  current: GameProjectDraftSnapshot,
  persisted: GameProjectDraftSnapshot | null
): boolean {
  if (!persisted) return true;
  return serializeGameProjectDraft(current) !== serializeGameProjectDraft(persisted);
}

export function getDirtyFilePaths(
  currentFiles: readonly GameModuleFile[],
  persisted: GameProjectDraftSnapshot | null
): Set<string> {
  const dirty = new Set<string>();
  if (!persisted) {
    for (const file of currentFiles) dirty.add(file.path);
    return dirty;
  }
  const persistedMap = new Map(persisted.files.map((f) => [f.path, f.content]));
  for (const file of currentFiles) {
    if (persistedMap.get(file.path) !== file.content) {
      dirty.add(file.path);
    }
  }
  return dirty;
}

export function createDraftSnapshotFromModule(mod: GameModuleRecord): GameProjectDraftSnapshot {
  const framework = mod.framework ?? 'vanilla';
  const normalized =
    mod.files && mod.files.length > 0
      ? normalizeProjectFiles(framework, mod.files, mod.entry_file, mod.source_code)
      : mod.source_code.trim().length > 0
      ? {
          entryFile: mod.entry_file || getDefaultEntryFilePath(framework),
          files: [
            {
              path: mod.entry_file || getDefaultEntryFilePath(framework),
              content: mod.source_code,
            },
          ],
        }
      : { entryFile: mod.entry_file || getDefaultEntryFilePath(framework), files: [] };

  return {
    integrationType: mod.game_type,
    projectId: mod.id,
    name: mod.name,
    bundleName: mod.bundle_name ?? '',
    description: mod.description,
    framework,
    supportedTypes: [...mod.supported_types],
    installed: mod.installed,
    entryFile: normalized.entryFile,
    files: normalized.files.map((f) => ({ path: f.path, content: f.content })),
    ...(mod.state_version !== undefined ? { stateVersion: mod.state_version } : {}),
    ...(mod.game_type === 'study_session' && mod.session_requirements
      ? { sessionRequirements: parseSessionRequirements(mod.session_requirements) }
      : {}),
  };
}

export function resolveGuardedTransitionDecision(options: {
  isDirty: boolean;
  choice: 'cancel' | 'discard' | 'save_and_continue';
  saveSucceeded?: boolean;
}): 'stay' | 'proceed' {
  if (!options.isDirty) return 'proceed';
  if (options.choice === 'discard') return 'proceed';
  if (options.choice === 'save_and_continue' && options.saveSucceeded) return 'proceed';
  return 'stay';
}

/** A file read belongs to the exact draft and request which started it. */
export interface GameDraftOperationToken {
  epoch: number;
  request: number;
  draft: string;
}

export function isCurrentGameDraftOperation(
  started: GameDraftOperationToken,
  current: GameDraftOperationToken
): boolean {
  return started.epoch === current.epoch &&
    started.request === current.request &&
    started.draft === current.draft;
}
