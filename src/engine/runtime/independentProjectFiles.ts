import type { GameFrameworkId, GameModuleFile } from '../../types/study';
import { normalizeFilePath } from '../multiFileBundler';
import {
  collectAllFolderPaths,
  deleteFolderFromProject,
  renameFolderInProject,
  type DroppedFolderEntryInput,
} from '../ideHelpers';
import { isIndependentEntryPath, isIndependentSourcePath } from './independentFrameworkPolicy';

export interface IndependentFileTree {
  framework: GameFrameworkId;
  files: GameModuleFile[];
  folders: string[];
  tabs: string[];
  active: string;
  entryFile: string;
}

export type IndependentFileAction =
  | { kind: 'create' | 'duplicate' | 'delete' | 'createFolder' | 'deleteFolder' | 'entry'; path: string }
  | { kind: 'rename' | 'renameFolder'; path: string; next: string }
  | { kind: 'import'; entries: DroppedFolderEntryInput[] };

export type IndependentFileResult =
  | { ok: true; tree: IndependentFileTree }
  | { ok: false; error: string };

function canonical(raw: string): string {
  const path = normalizeFilePath(raw);
  if (!path || /[\u0000-\u001f\u007f]/.test(path) || path.length > 512 || raw.split(/[\\/]/).includes('..')) {
    throw new Error('Choose a valid relative project path.');
  }
  return path;
}

function validate(tree: IndependentFileTree): void {
  const files = new Set<string>();
  const folders = new Map<string, string>();
  for (const file of tree.files) {
    const p = canonical(file.path);
    const key = p.toLowerCase();
    if (p !== file.path || !isIndependentSourcePath(tree.framework, p)) {
      throw new Error('Unsupported source extension for this independent game framework.');
    }
    if (files.has(key)) {
      throw new Error('A file with that name already exists (case insensitive).');
    }
    files.add(key);
  }
  for (const p of collectAllFolderPaths(tree.files, tree.folders)) {
    const key = canonical(p).toLowerCase();
    if (files.has(key) || (folders.has(key) && folders.get(key) !== p)) {
      throw new Error('File or folder path conflicts with an existing path.');
    }
    folders.set(key, p);
  }
  if (!tree.files.some((f) => f.path === tree.entryFile) || !isIndependentEntryPath(tree.framework, tree.entryFile)) {
    throw new Error('Keep a valid entry script. Set another entry before deleting it.');
  }
}

export function mutateIndependentFileTree(
  input: IndependentFileTree,
  action: IndependentFileAction
): IndependentFileResult {
  try {
    const tree: IndependentFileTree = structuredClone(input);
    const focus = (p: string) => {
      tree.active = p;
      tree.tabs = [...new Set([...tree.tabs, p])];
    };

    if (action.kind === 'import') {
      if (!action.entries.length) throw new Error('No source files or folders to import.');
      for (const e of action.entries) {
        const p = canonical(e.path);
        if (e.isDir) {
          if (!tree.folders.includes(p)) tree.folders.push(p);
          continue;
        }
        tree.files.push({ path: p, content: e.content });
        focus(p);
      }
    } else {
      const p = canonical(action.path);
      const file = tree.files.find((f) => f.path === p);
      if (action.kind === 'create') {
        const path = p.split('/').pop()!.includes('.') ? p : p + '.js';
        const content = /\.json$/i.test(path)
          ? '{}\n'
          : /\.css$/i.test(path)
          ? '/* Game styles */\n'
          : '// Game module\n';
        tree.files.push({ path, content });
        focus(path);
      } else if (action.kind === 'duplicate') {
        if (!file) throw new Error('Source file not found.');
        const dot = p.lastIndexOf('.');
        const base = p.slice(0, dot);
        const ext = p.slice(dot);
        let n = 1;
        let next = base + '.copy' + ext;
        while (tree.files.some((f) => f.path.toLowerCase() === next.toLowerCase())) {
          next = base + '.copy' + ++n + ext;
        }
        tree.files.push({ path: next, content: file.content });
        focus(next);
      } else if (action.kind === 'rename') {
        if (!file) throw new Error('Source file not found.');
        const next = canonical(action.next);
        file.path = next;
        tree.tabs = tree.tabs.map((v) => (v === p ? next : v));
        if (tree.active === p) tree.active = next;
        if (tree.entryFile === p) tree.entryFile = next;
      } else if (action.kind === 'delete') {
        if (!file) throw new Error('Source file not found.');
        tree.files = tree.files.filter((f) => f.path !== p);
      } else if (action.kind === 'entry') {
        tree.entryFile = p;
        focus(p);
      } else if (action.kind === 'createFolder') {
        if (collectAllFolderPaths(tree.files, tree.folders).some((v) => v.toLowerCase() === p.toLowerCase())) {
          throw new Error('Folder already exists.');
        }
        tree.folders.push(p);
      } else if (action.kind === 'renameFolder' || action.kind === 'deleteFolder') {
        if (!collectAllFolderPaths(tree.files, tree.folders).includes(p)) {
          throw new Error('Folder not found.');
        }
        if (action.kind === 'deleteFolder' && (tree.entryFile === p || tree.entryFile.startsWith(p + '/'))) {
          throw new Error('Set another entry before deleting this folder.');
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
            ? renameFolderInProject({ ...params, oldFolderPath: p, rawNewFolderPath: canonical(action.next) })
            : deleteFolderFromProject({ ...params, targetFolderPath: p });
        if (!result.ok) throw new Error(result.error);
        Object.assign(tree, {
          files: result.files,
          folders: result.explicitFolders,
          tabs: result.openTabs,
          active: result.activeFilePath,
          entryFile: result.entryFile,
        });
      }
    }

    validate(tree);
    tree.tabs = [...new Set(tree.tabs.filter((path) => tree.files.some((f) => f.path === path)))];
    if (!tree.tabs.length) tree.tabs = [tree.entryFile];
    if (!tree.tabs.includes(tree.active)) tree.active = tree.tabs[0];
    return { ok: true, tree };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Independent game file change rejected.',
    };
  }
}
