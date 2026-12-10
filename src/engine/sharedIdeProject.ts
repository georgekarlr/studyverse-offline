import type { GameFrameworkId, GameModuleFile } from '../types/study';
import { getFileLanguage, isEntryFile, normalizeFilePath, validateProjectFiles } from './multiFileBundler';
import {
  collectAllFolderPaths,
  deleteFolderFromProject,
  importDroppedEntriesIntoProject,
  renameFolderInProject,
  type DroppedFolderEntryInput,
} from './ideHelpers';
import { findHtmlEntry } from './localHtmlEntry';
import { isSessionEntryPath, isSessionSourcePath } from './runtime/sessionFrameworkPolicy';
import { isAdventureEntryPath, isAdventureSourcePath } from './runtime/adventureFrameworkPolicy';
import { isIndependentEntryPath, isIndependentSourcePath } from './runtime/independentFrameworkPolicy';

export type SharedIdeCategoryId = 'standard_study' | 'study_session' | 'study_adventure' | 'independent';

export interface SharedIdeFilePolicy {
  readonly id: SharedIdeCategoryId;
  readonly allowedCreateExtensionsLabel: string;
  readonly strictJsonOnImport: boolean;
  isAllowedSourcePath(
    framework: GameFrameworkId,
    path: string,
    mode?: 'create' | 'rename' | 'import' | 'validate'
  ): boolean;
  isAllowedEntryPath(framework: GameFrameworkId, path: string): boolean;
  createDefaultFileContent(path: string): string;
}

export interface SharedIdeProjectTree {
  framework: GameFrameworkId;
  files: GameModuleFile[];
  folders: string[];
  tabs: string[];
  active: string;
  entryFile: string;
}

export type SharedIdeProjectAction =
  | { kind: 'create'; path: string; content?: string }
  | { kind: 'duplicate'; path: string }
  | { kind: 'delete'; path: string }
  | { kind: 'createFolder'; path: string }
  | { kind: 'deleteFolder'; path: string }
  | { kind: 'entry'; path: string }
  | { kind: 'select'; path: string }
  | { kind: 'closeTab'; path: string }
  | { kind: 'closeOtherTabs'; path: string }
  | { kind: 'changeContent'; path: string; content: string }
  | { kind: 'rename' | 'renameFolder'; path: string; next: string }
  | { kind: 'import'; entries: DroppedFolderEntryInput[]; onConflict?: 'overwrite' | 'reject' }
  | {
      kind: 'replaceProject';
      framework?: GameFrameworkId;
      files: GameModuleFile[];
      folders?: string[];
      entryFile?: string;
      tabs?: string[];
      active?: string;
    };

export type SharedIdeProjectResult =
  | { ok: true; tree: SharedIdeProjectTree; importedFilesCount?: number; importedFoldersCount?: number; skippedPaths?: string[] }
  | { ok: false; error: string };

const STANDARD_CREATE_EXTENSIONS = ['.js', '.css', '.json'];
const STANDARD_IMPORT_EXTENSIONS = ['.js', '.css', '.json', '.html', '.htm'];

function createStandardDefaultFileContent(path: string): string {
  const lang = getFileLanguage(path);
  if (lang === 'json') {
    return '{\n  "enabled": true\n}\n';
  }
  if (lang === 'css') {
    return `/* Styles in ${path} */\n.custom-panel {\n  padding: 12px;\n}\n`;
  }
  if (lang === 'html') {
    return `<!doctype html>\n<html>\n  <body>\n    <div id="app"></div>\n  </body>\n</html>\n`;
  }
  return `// Helper module: ${path}\nexport function createHelperValue() {\n  return 'ready';\n}\n`;
}

export const STANDARD_IDE_FILE_POLICY: SharedIdeFilePolicy = {
  id: 'standard_study',
  allowedCreateExtensionsLabel: '.js, .css, .json',
  strictJsonOnImport: false,
  isAllowedSourcePath(_framework, path, mode = 'validate') {
    const lower = path.toLowerCase();
    const list = mode === 'create' || mode === 'rename' ? STANDARD_CREATE_EXTENSIONS : STANDARD_IMPORT_EXTENSIONS;
    return list.some((ext) => lower.endsWith(ext));
  },
  isAllowedEntryPath(_framework, path) {
    return isEntryFile(path);
  },
  createDefaultFileContent(path) {
    return createStandardDefaultFileContent(path);
  },
};

export const SESSION_IDE_FILE_POLICY: SharedIdeFilePolicy = {
  id: 'study_session',
  allowedCreateExtensionsLabel: '.js, .css, .json',
  strictJsonOnImport: true,
  isAllowedSourcePath(framework, path) {
    return isSessionSourcePath(framework, path);
  },
  isAllowedEntryPath(framework, path) {
    return isSessionEntryPath(framework, path);
  },
  createDefaultFileContent(path) {
    return /\.json$/i.test(path)
      ? '{}\n'
      : /\.css$/i.test(path)
      ? '/* Session styles */\n'
      : '// Session helper\n';
  },
};

export const ADVENTURE_IDE_FILE_POLICY: SharedIdeFilePolicy = {
  id: 'study_adventure',
  allowedCreateExtensionsLabel: '.js, .css, .json',
  strictJsonOnImport: true,
  isAllowedSourcePath(framework, path) {
    return isAdventureSourcePath(framework, path);
  },
  isAllowedEntryPath(framework, path) {
    return isAdventureEntryPath(framework, path);
  },
  createDefaultFileContent(path) {
    return /\.json$/i.test(path)
      ? '{}\n'
      : /\.css$/i.test(path)
      ? '/* Adventure styles */\n'
      : '// Adventure module helper\n';
  },
};

export const INDEPENDENT_IDE_FILE_POLICY: SharedIdeFilePolicy = {
  id: 'independent',
  allowedCreateExtensionsLabel: '.js, .css, .json',
  strictJsonOnImport: true,
  isAllowedSourcePath(framework, path) {
    return isIndependentSourcePath(framework, path);
  },
  isAllowedEntryPath(framework, path) {
    return isIndependentEntryPath(framework, path);
  },
  createDefaultFileContent(path) {
    return /\.json$/i.test(path)
      ? '{}\n'
      : /\.css$/i.test(path)
      ? '/* Game styles */\n'
      : '// Game module helper\n';
  },
};

export function getSharedIdeFilePolicy(category: SharedIdeCategoryId): SharedIdeFilePolicy {
  if (category === 'study_session') return SESSION_IDE_FILE_POLICY;
  if (category === 'study_adventure') return ADVENTURE_IDE_FILE_POLICY;
  if (category === 'independent') return INDEPENDENT_IDE_FILE_POLICY;
  return STANDARD_IDE_FILE_POLICY;
}

export function createEmptyIdeProjectTree(framework: GameFrameworkId = 'vanilla'): SharedIdeProjectTree {
  return {
    framework,
    files: [],
    folders: [],
    tabs: [],
    active: '',
    entryFile: '',
  };
}

export function canonicalIdePath(raw: string): string {
  const path = normalizeFilePath(raw);
  if (
    !path ||
    /[\u0000-\u001f\u007f]/.test(path) ||
    path.length > 512 ||
    raw.split(/[\\/]/).includes('..')
  ) {
    throw new Error('Choose a valid relative project path.');
  }
  return path;
}

function canonicalIdeFolderPath(raw: string): string {
  return canonicalIdePath(raw.replace(/\/+$/, ''));
}

export function pickNextValidEntryFile(
  framework: GameFrameworkId,
  files: readonly GameModuleFile[],
  policy: SharedIdeFilePolicy,
  preferredEntry = ''
): string {
  if (files.length === 0) return '';
  if (preferredEntry && files.some((f) => f.path === preferredEntry) && policy.isAllowedEntryPath(framework, preferredEntry)) {
    return preferredEntry;
  }
  if (policy.id === 'standard_study') {
    const htmlEntry = findHtmlEntry([...files]);
    if (htmlEntry) return htmlEntry;
  }
  return files.find((f) => policy.isAllowedEntryPath(framework, f.path))?.path ?? '';
}

function normalizeValidatedTree(
  tree: SharedIdeProjectTree,
  policy: SharedIdeFilePolicy,
  pathMode: 'create' | 'rename' | 'import' | 'validate' = 'validate'
): SharedIdeProjectTree {
  const seenFiles = new Set<string>();
  const folders = new Map<string, string>();
  const normalizedFiles: GameModuleFile[] = [];

  for (const file of tree.files) {
    const p = canonicalIdePath(file.path);
    const key = p.toLowerCase();
    if (!policy.isAllowedSourcePath(tree.framework, p, pathMode)) {
      throw new Error(
        `Unsupported source extension for ${policy.id === 'study_session' ? 'this session framework' : 'this IDE'}. Supported extensions: ${policy.allowedCreateExtensionsLabel}`
      );
    }
    if (seenFiles.has(key)) {
      throw new Error('A file with that name already exists (case insensitive).');
    }
    seenFiles.add(key);
    normalizedFiles.push({ path: p, content: file.content });
  }

  const normalizedExplicitFolders: string[] = [];
  for (const rawFolder of tree.folders) {
    const p = canonicalIdeFolderPath(rawFolder);
    if (!normalizedExplicitFolders.includes(p)) {
      normalizedExplicitFolders.push(p);
    }
  }

  const allFolders = collectAllFolderPaths(normalizedFiles, normalizedExplicitFolders);
  for (const folderPath of allFolders) {
    const key = canonicalIdePath(folderPath).toLowerCase();
    if (seenFiles.has(key) || (folders.has(key) && folders.get(key) !== folderPath)) {
      throw new Error('File or folder path conflicts with an existing path.');
    }
    folders.set(key, folderPath);
  }

  if (normalizedFiles.length === 0) {
    return {
      framework: tree.framework,
      files: [],
      folders: allFolders,
      tabs: [],
      active: '',
      entryFile: '',
    };
  }

  const nextEntry = pickNextValidEntryFile(tree.framework, normalizedFiles, policy, tree.entryFile);
  const filePathSet = new Set(normalizedFiles.map((f) => f.path));
  const filteredTabs = [...new Set(tree.tabs.filter((p) => filePathSet.has(p)))];
  const nextTabs = filteredTabs;
  const nextActive =
    tree.active && filePathSet.has(tree.active)
      ? tree.active
      : nextTabs[0] ?? '';

  return {
    framework: tree.framework,
    files: normalizedFiles,
    folders: allFolders,
    tabs: nextTabs,
    active: nextActive,
    entryFile: nextEntry,
  };
}

export function mutateSharedIdeFileTree(
  input: SharedIdeProjectTree,
  action: SharedIdeProjectAction,
  policy: SharedIdeFilePolicy
): SharedIdeProjectResult {
  try {
    const tree: SharedIdeProjectTree = structuredClone(input);
    const focus = (path: string) => {
      tree.active = path;
      if (!tree.tabs.includes(path)) {
        tree.tabs = [...tree.tabs, path];
      }
    };

    let pathMode: 'create' | 'rename' | 'import' | 'validate' = 'validate';
    let importedFilesCount: number | undefined;
    let importedFoldersCount: number | undefined;
    let skippedPaths: string[] | undefined;

    if (action.kind === 'replaceProject') {
      const nextTree: SharedIdeProjectTree = {
        framework: action.framework ?? tree.framework,
        files: action.files.map((f) => ({ path: f.path, content: f.content })),
        folders: action.folders ?? [],
        entryFile: action.entryFile ?? '',
        tabs: action.tabs ?? [],
        active: action.active ?? '',
      };
      const normalized = normalizeValidatedTree(nextTree, policy, 'validate');
      if (normalized.files.length > 0 && normalized.tabs.length === 0) {
        const initialTab = normalized.entryFile || normalized.files[0].path;
        normalized.tabs = [initialTab];
        normalized.active = initialTab;
      }
      return { ok: true, tree: normalized };
    }

    if (action.kind === 'import') {
      pathMode = 'import';
      if (!action.entries.length) {
        throw new Error('No source files or folders to import.');
      }

      const allowedIncoming: DroppedFolderEntryInput[] = [];
      const localSkipped: string[] = [];
      const existingLower = new Set(tree.files.map((f) => canonicalIdePath(f.path).toLowerCase()));
      const batchLower = new Set<string>();

      for (const entry of action.entries) {
        if (entry.isDir) {
          const folderPath = canonicalIdeFolderPath(entry.path);
          allowedIncoming.push({ path: folderPath, content: '', isDir: true });
          continue;
        }
        const p = canonicalIdePath(entry.path);
        const key = p.toLowerCase();
        if (!policy.isAllowedSourcePath(tree.framework, p, 'import')) {
          if (policy.id === 'study_session') {
            throw new Error('Unsupported source extension for this session framework.');
          }
          localSkipped.push(p);
          continue;
        }
        if (action.onConflict === 'reject' && (existingLower.has(key) || batchLower.has(key))) {
          throw new Error('A file with that name already exists (case insensitive).');
        }
        batchLower.add(key);
        if (policy.strictJsonOnImport && p.toLowerCase().endsWith('.json')) {
          try {
            JSON.parse(entry.content);
          } catch {
            throw new Error(`Invalid JSON in imported file "${p}".`);
          }
        }
        allowedIncoming.push({ path: p, content: entry.content, isDir: false });
      }

      if (allowedIncoming.length === 0) {
        const rejectedResult = importDroppedEntriesIntoProject({
          files: tree.files,
          explicitFolders: tree.folders,
          openTabs: tree.tabs,
          activeFilePath: tree.active,
          entryFile: tree.entryFile,
          entries: action.entries,
        });
        return {
          ok: true,
          tree: normalizeValidatedTree(tree, policy, 'validate'),
          importedFilesCount: 0,
          importedFoldersCount: rejectedResult.importedFoldersCount,
          skippedPaths: rejectedResult.skippedPaths,
        };
      }

      const imported = importDroppedEntriesIntoProject({
        files: tree.files,
        explicitFolders: tree.folders,
        openTabs: tree.tabs,
        activeFilePath: tree.active,
        entryFile: tree.entryFile,
        entries: allowedIncoming,
      });

      const importedPathsSet = new Set(
        allowedIncoming.filter((e) => !e.isDir).map((e) => e.path)
      );
      if (policy.id === 'standard_study') {
        const currentEntryValid =
          tree.entryFile &&
          imported.files.some((f) => f.path === tree.entryFile) &&
          policy.isAllowedEntryPath(tree.framework, tree.entryFile);
        tree.entryFile = currentEntryValid
          ? tree.entryFile
          : findHtmlEntry(imported.files.filter((f) => importedPathsSet.has(f.path))) ||
            imported.entryFile ||
            pickNextValidEntryFile(tree.framework, imported.files, policy, imported.entryFile);
      } else {
        tree.entryFile = pickNextValidEntryFile(
          tree.framework,
          imported.files,
          policy,
          tree.entryFile || imported.entryFile
        );
      }

      tree.files = imported.files;
      tree.folders = imported.explicitFolders;
      tree.tabs = imported.openTabs;
      tree.active = imported.activeFilePath;
      importedFilesCount = imported.importedFilesCount;
      importedFoldersCount = imported.importedFoldersCount;
      skippedPaths = [...localSkipped, ...imported.skippedPaths];
    } else {
      const p = action.kind === 'createFolder' || action.kind === 'deleteFolder' || action.kind === 'renameFolder'
        ? canonicalIdeFolderPath(action.path)
        : canonicalIdePath(action.path);
      const existingFile = tree.files.find((f) => f.path === p);

      if (action.kind === 'create') {
        pathMode = 'create';
        const leaf = p.split('/').pop() ?? p;
        const targetPath = leaf.includes('.') ? p : `${p}.js`;
        if (!policy.isAllowedSourcePath(tree.framework, targetPath, 'create')) {
          throw new Error(`Supported extensions: ${policy.allowedCreateExtensionsLabel}`);
        }
        if (tree.files.some((f) => f.path.toLowerCase() === targetPath.toLowerCase())) {
          throw new Error(`"${targetPath}" already exists.`);
        }
        const content = action.content ?? policy.createDefaultFileContent(targetPath);
        tree.files.push({ path: targetPath, content });
        focus(targetPath);
        if (!tree.entryFile && policy.isAllowedEntryPath(tree.framework, targetPath)) {
          tree.entryFile = targetPath;
        }
      } else if (action.kind === 'duplicate') {
        if (!existingFile) throw new Error('Source file not found.');
        const dot = p.lastIndexOf('.');
        const base = dot === -1 ? p : p.slice(0, dot);
        const ext = dot === -1 ? '.js' : p.slice(dot);
        let counter = 1;
        let next = `${base}.copy${ext}`;
        while (tree.files.some((f) => f.path.toLowerCase() === next.toLowerCase())) {
          counter += 1;
          next = `${base}.copy${counter}${ext}`;
        }
        tree.files.push({ path: next, content: existingFile.content });
        focus(next);
      } else if (action.kind === 'rename') {
        pathMode = 'rename';
        if (!existingFile) throw new Error('Source file not found.');
        const next = canonicalIdePath(action.next);
        if (!policy.isAllowedSourcePath(tree.framework, next, 'rename')) {
          throw new Error(`Supported extensions: ${policy.allowedCreateExtensionsLabel}`);
        }
        if (next === p) {
          return { ok: true, tree: normalizeValidatedTree(tree, policy, 'validate') };
        }
        if (tree.files.some((f) => f.path !== p && f.path.toLowerCase() === next.toLowerCase())) {
          throw new Error(`"${next}" already exists.`);
        }
        if (tree.entryFile === p && !policy.isAllowedEntryPath(tree.framework, next)) {
          throw new Error('Keep a valid entry script. Set another entry before changing its extension.');
        }
        existingFile.path = next;
        tree.tabs = tree.tabs.map((tab) => (tab === p ? next : tab));
        if (tree.active === p) tree.active = next;
        if (tree.entryFile === p) tree.entryFile = next;
      } else if (action.kind === 'delete') {
        if (!existingFile) throw new Error('Source file not found.');
        const idx = tree.tabs.indexOf(p);
        tree.files = tree.files.filter((f) => f.path !== p);
        tree.tabs = tree.tabs.filter((tab) => tab !== p);
        if (tree.files.length === 0) {
          tree.tabs = [];
          tree.active = '';
          tree.entryFile = '';
        } else {
          if (tree.tabs.length === 0) {
            tree.tabs = [tree.files[0].path];
          }
          if (tree.active === p) {
            tree.active = tree.tabs[Math.max(0, idx - 1)] ?? tree.tabs[0] ?? '';
          }
          if (tree.entryFile === p) {
            tree.entryFile = pickNextValidEntryFile(tree.framework, tree.files, policy, '');
          }
        }
      } else if (action.kind === 'entry') {
        if (!existingFile || !policy.isAllowedEntryPath(tree.framework, p)) {
          throw new Error('Select a valid script or entry file in the project.');
        }
        tree.entryFile = p;
        focus(p);
      } else if (action.kind === 'select') {
        if (!existingFile) throw new Error('File not found.');
        focus(p);
      } else if (action.kind === 'closeTab') {
        const idx = tree.tabs.indexOf(p);
        tree.tabs = tree.tabs.filter((tab) => tab !== p);
        if (tree.active === p) {
          tree.active = tree.tabs[Math.max(0, idx - 1)] ?? tree.tabs[0] ?? '';
        }
      } else if (action.kind === 'closeOtherTabs') {
        if (!existingFile) throw new Error('File not found.');
        tree.tabs = [p];
        tree.active = p;
      } else if (action.kind === 'changeContent') {
        if (!existingFile) throw new Error('File not found.');
        existingFile.content = action.content;
      } else if (action.kind === 'createFolder') {
        const allFolders = collectAllFolderPaths(tree.files, tree.folders);
        if (tree.files.some((f) => f.path.toLowerCase() === p.toLowerCase())) {
          throw new Error(`"${p}" matches an existing file.`);
        }
        if (allFolders.some((dir) => dir.toLowerCase() === p.toLowerCase())) {
          throw new Error(`Folder "${p}" already exists.`);
        }
        tree.folders = collectAllFolderPaths(tree.files, [...tree.folders, p]);
      } else if (action.kind === 'renameFolder' || action.kind === 'deleteFolder') {
        const allFolders = collectAllFolderPaths(tree.files, tree.folders);
        if (!allFolders.includes(p)) {
          throw new Error('Folder not found.');
        }
        const params = {
          files: tree.files,
          explicitFolders: tree.folders,
          openTabs: tree.tabs,
          activeFilePath: tree.active,
          entryFile: tree.entryFile,
          savedSnapshots: {},
        };
        const result =
          action.kind === 'renameFolder'
            ? renameFolderInProject({
                ...params,
                oldFolderPath: p,
                rawNewFolderPath: canonicalIdeFolderPath(action.next),
              })
            : deleteFolderFromProject({
                ...params,
                targetFolderPath: p,
              });
        if (!result.ok) {
          throw new Error(result.error || 'Folder mutation failed.');
        }
        tree.files = result.files;
        tree.folders = result.explicitFolders;
        tree.tabs = result.openTabs;
        tree.active = result.activeFilePath;
        tree.entryFile = pickNextValidEntryFile(tree.framework, result.files, policy, result.entryFile);
      }
    }

    const normalized = normalizeValidatedTree(tree, policy, pathMode);
    if (
      normalized.files.length > 0 &&
      normalized.tabs.length === 0 &&
      action.kind !== 'closeTab'
    ) {
      normalized.tabs = [normalized.entryFile || normalized.files[0].path];
      normalized.active = normalized.tabs[0];
    }

    return {
      ok: true,
      tree: normalized,
      ...(importedFilesCount !== undefined ? { importedFilesCount } : {}),
      ...(importedFoldersCount !== undefined ? { importedFoldersCount } : {}),
      ...(skippedPaths !== undefined ? { skippedPaths } : {}),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'File change rejected.',
    };
  }
}

export function validateProjectTreeForSaveOrRun(
  tree: Pick<SharedIdeProjectTree, 'framework' | 'files' | 'entryFile'>,
  policy: SharedIdeFilePolicy
): { ok: true } | { ok: false; error: string } {
  if (tree.files.length === 0) {
    return {
      ok: false,
      error: 'Project is empty. Drop files/folders, create a script file, or generate a starter before running or saving.',
    };
  }
  if (!tree.entryFile || !tree.files.some((f) => f.path === tree.entryFile)) {
    return {
      ok: false,
      error: 'Select a valid entry file in the project Explorer before running or saving.',
    };
  }
  if (!policy.isAllowedEntryPath(tree.framework, tree.entryFile)) {
    return {
      ok: false,
      error: `Entry file "${tree.entryFile}" is not a supported entry script for ${tree.framework}.`,
    };
  }

  const diagnostics = validateSharedIdeProjectDiagnostics(tree);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    return {
      ok: false,
      error: errors[0].message,
    };
  }

  return { ok: true };
}

/** Local engine availability is a runtime capability, not whether this category
 * exposes a starter button. The bundler restricts imports to Vanilla JS,
 * exact bundled module names, and a single local engine. */
export function validateSharedIdeProjectDiagnostics(tree: Pick<SharedIdeProjectTree,'framework'|'files'|'entryFile'>) {
  return validateProjectFiles(tree.framework, tree.files, tree.entryFile, true, true);
}
