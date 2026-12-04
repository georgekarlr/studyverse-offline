import type { GameFileLanguage, GameModuleFile } from '../types/study';
import { isEntryFile, isScriptFile, normalizeFilePath } from './multiFileBundler';
import {findHtmlEntry} from './localHtmlEntry';

export interface IdeTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: IdeTreeNode[];
}

export interface ProjectSearchMatch {
  filePath: string;
  line: number;
  column: number;
  lineText: string;
  matchStart: number;
  matchLength: number;
}

export interface ProjectSearchFileGroup {
  filePath: string;
  matches: ProjectSearchMatch[];
}

export type SyntaxTokenType =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'tag'
  | 'property'
  | 'operator';

export interface SyntaxToken {
  type: SyntaxTokenType;
  text: string;
}

export function normalizeFolderPath(rawPath: string): string {
  return normalizeFilePath(rawPath.replace(/\/+$/, ''));
}

export function getAncestorFolderPaths(fileOrFolderPath: string): string[] {
  const norm = normalizeFilePath(fileOrFolderPath);
  if (!norm) return [];
  const parts = norm.split('/').filter(Boolean);
  const ancestors: string[] = [];
  let acc = '';
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    ancestors.push(acc);
  }
  return ancestors;
}

export function collectAllFolderPaths(
  files: GameModuleFile[],
  explicitFolders: string[] = []
): string[] {
  const set = new Set<string>();
  for (const file of files) {
    for (const dir of getAncestorFolderPaths(file.path)) {
      set.add(dir);
    }
  }
  for (const rawFolder of explicitFolders) {
    const folder = normalizeFolderPath(rawFolder);
    if (!folder) continue;
    const parts = folder.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      set.add(acc);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function buildFileTree(
  files: GameModuleFile[],
  explicitFolders: string[] = []
): IdeTreeNode[] {
  const root: IdeTreeNode[] = [];

  const ensureDirNode = (folderPath: string) => {
    const parts = normalizeFolderPath(folderPath).split('/').filter(Boolean);
    let level = root;
    let currentPath = '';
    for (const part of parts) {
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let existing = level.find((n) => n.name === part && n.isDir);
      if (!existing) {
        existing = {
          name: part,
          path: currentPath,
          isDir: true,
          children: [],
        };
        level.push(existing);
      }
      level = existing.children;
    }
  };

  for (const folder of explicitFolders) {
    ensureDirNode(folder);
  }

  for (const file of files) {
    const norm = normalizeFilePath(file.path);
    if (!norm) continue;
    const parts = norm.split('/').filter(Boolean);
    let level = root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isDir = i < parts.length - 1;
      let existing = level.find((n) => n.name === part && n.isDir === isDir);
      if (!existing) {
        existing = {
          name: part,
          path: currentPath,
          isDir,
          children: [],
        };
        level.push(existing);
      }
      level = existing.children;
    }
  }

  const sortNodes = (nodes: IdeTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children.length > 0) sortNodes(node.children);
    }
  };
  sortNodes(root);
  return root;
}

export interface FolderMutationResult {
  ok: boolean;
  error?: string;
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  entryFile: string;
  savedSnapshots: Record<string, string>;
}

function isSameOrDescendantPath(candidatePath: string, folderPath: string): boolean {
  return candidatePath === folderPath || candidatePath.startsWith(`${folderPath}/`);
}

function replacePrefixPath(targetPath: string, oldFolder: string, newFolder: string): string {
  if (targetPath === oldFolder) return newFolder;
  if (targetPath.startsWith(`${oldFolder}/`)) {
    return `${newFolder}${targetPath.slice(oldFolder.length)}`;
  }
  return targetPath;
}

export function renameFolderInProject(params: {
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  entryFile: string;
  savedSnapshots: Record<string, string>;
  oldFolderPath: string;
  rawNewFolderPath: string;
}): FolderMutationResult {
  const oldFolder = normalizeFolderPath(params.oldFolderPath);
  const newFolder = normalizeFolderPath(params.rawNewFolderPath);

  if (!oldFolder || !newFolder) {
    return {
      ok: false,
      error: 'Folder path cannot be empty.',
      files: params.files,
      explicitFolders: params.explicitFolders,
      openTabs: params.openTabs,
      activeFilePath: params.activeFilePath,
      entryFile: params.entryFile,
      savedSnapshots: params.savedSnapshots,
    };
  }

  if (oldFolder === newFolder) {
    return {
      ok: true,
      files: params.files,
      explicitFolders: params.explicitFolders,
      openTabs: params.openTabs,
      activeFilePath: params.activeFilePath,
      entryFile: params.entryFile,
      savedSnapshots: params.savedSnapshots,
    };
  }

  if (newFolder.startsWith(`${oldFolder}/`)) {
    return {
      ok: false,
      error: 'Cannot move a folder inside itself.',
      files: params.files,
      explicitFolders: params.explicitFolders,
      openTabs: params.openTabs,
      activeFilePath: params.activeFilePath,
      entryFile: params.entryFile,
      savedSnapshots: params.savedSnapshots,
    };
  }

  // Check collisions with existing files outside oldFolder
  for (const file of params.files) {
    if (isSameOrDescendantPath(file.path, oldFolder)) {
      const targetPath = replacePrefixPath(file.path, oldFolder, newFolder);
      const conflict = params.files.some(
        (other) => !isSameOrDescendantPath(other.path, oldFolder) && other.path === targetPath
      );
      if (conflict) {
        return {
          ok: false,
          error: `A file named "${targetPath}" already exists.`,
          files: params.files,
          explicitFolders: params.explicitFolders,
          openTabs: params.openTabs,
          activeFilePath: params.activeFilePath,
          entryFile: params.entryFile,
          savedSnapshots: params.savedSnapshots,
        };
      }
    } else if (file.path === newFolder) {
      return {
        ok: false,
        error: `"${newFolder}" conflicts with an existing file.`,
        files: params.files,
        explicitFolders: params.explicitFolders,
        openTabs: params.openTabs,
        activeFilePath: params.activeFilePath,
        entryFile: params.entryFile,
        savedSnapshots: params.savedSnapshots,
      };
    }
  }

  const nextFiles = params.files.map((f) => ({
    ...f,
    path: replacePrefixPath(f.path, oldFolder, newFolder),
  }));

  const nextFoldersSet = new Set<string>();
  for (const dir of params.explicitFolders) {
    const norm = normalizeFolderPath(dir);
    if (!norm) continue;
    nextFoldersSet.add(replacePrefixPath(norm, oldFolder, newFolder));
  }

  const nextTabs = params.openTabs.map((p) => replacePrefixPath(p, oldFolder, newFolder));
  const nextActive = replacePrefixPath(params.activeFilePath, oldFolder, newFolder);
  const nextEntry = replacePrefixPath(params.entryFile, oldFolder, newFolder);
  const nextSnaps: Record<string, string> = {};
  for (const [k, v] of Object.entries(params.savedSnapshots)) {
    nextSnaps[replacePrefixPath(k, oldFolder, newFolder)] = v;
  }

  return {
    ok: true,
    files: nextFiles,
    explicitFolders: Array.from(nextFoldersSet),
    openTabs: nextTabs,
    activeFilePath: nextActive,
    entryFile: nextEntry,
    savedSnapshots: nextSnaps,
  };
}

export function deleteFolderFromProject(params: {
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  entryFile: string;
  savedSnapshots: Record<string, string>;
  targetFolderPath: string;
}): FolderMutationResult {
  const folder = normalizeFolderPath(params.targetFolderPath);
  if (!folder) {
    return {
      ok: false,
      error: 'Invalid folder path.',
      files: params.files,
      explicitFolders: params.explicitFolders,
      openTabs: params.openTabs,
      activeFilePath: params.activeFilePath,
      entryFile: params.entryFile,
      savedSnapshots: params.savedSnapshots,
    };
  }

  const remainingFiles = params.files.filter((f) => !isSameOrDescendantPath(f.path, folder));
  const remainingFolders = params.explicitFolders.filter(
    (dir) => !isSameOrDescendantPath(normalizeFolderPath(dir), folder)
  );

  const nextEntry =
    remainingFiles.length === 0
      ? ''
      : params.entryFile && remainingFiles.some((f) => f.path === params.entryFile)
      ? params.entryFile
      : remainingFiles.find((f) => isEntryFile(f.path))?.path ?? '';

  const filteredTabs = params.openTabs.filter(
    (p) => !isSameOrDescendantPath(p, folder) && remainingFiles.some((f) => f.path === p)
  );
  const nextTabs =
    remainingFiles.length === 0
      ? []
      : filteredTabs.length > 0
      ? filteredTabs
      : [nextEntry || remainingFiles[0].path];

  const nextActive =
    remainingFiles.length === 0
      ? ''
      : isSameOrDescendantPath(params.activeFilePath, folder) ||
        !remainingFiles.some((f) => f.path === params.activeFilePath)
      ? nextTabs[0] ?? ''
      : params.activeFilePath;

  const nextSnaps: Record<string, string> = {};
  for (const [k, v] of Object.entries(params.savedSnapshots)) {
    if (!isSameOrDescendantPath(k, folder)) {
      nextSnaps[k] = v;
    }
  }

  return {
    ok: true,
    files: remainingFiles,
    explicitFolders: remainingFolders,
    openTabs: nextTabs,
    activeFilePath: nextActive,
    entryFile: nextEntry,
    savedSnapshots: nextSnaps,
  };
}

export function searchProjectFiles(
  files: GameModuleFile[],
  query: string,
  options: { caseSensitive?: boolean; wholeWord?: boolean } = {}
): ProjectSearchFileGroup[] {
  const needle = query;
  if (!needle.trim()) return [];

  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = options.wholeWord ? `\\b${escaped}\\b` : escaped;
  const regex = new RegExp(pattern, options.caseSensitive ? 'g' : 'gi');

  const groups: ProjectSearchFileGroup[] = [];
  for (const file of files) {
    const lines = file.content.split('\n');
    const matches: ProjectSearchMatch[] = [];

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineText = lines[lineIdx];
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(lineText)) !== null) {
        matches.push({
          filePath: file.path,
          line: lineIdx + 1,
          column: match.index + 1,
          lineText,
          matchStart: match.index,
          matchLength: match[0].length,
        });
        if (match[0].length === 0) break;
      }
    }

    if (matches.length > 0) {
      groups.push({ filePath: file.path, matches });
    }
  }

  return groups;
}

export function filterQuickOpenFiles(files: GameModuleFile[], query: string): GameModuleFile[] {
  const q = query.trim().toLowerCase();
  if (!q) return files;

  return [...files]
    .map((file) => {
      const lowerPath = file.path.toLowerCase();
      const fileName = lowerPath.split('/').pop() ?? lowerPath;
      let score = -1;
      if (fileName === q) score = 100;
      else if (fileName.startsWith(q)) score = 80;
      else if (fileName.includes(q)) score = 60;
      else if (lowerPath.includes(q)) score = 40;
      else {
        // Subsequence fuzzy check
        let qi = 0;
        for (let i = 0; i < lowerPath.length && qi < q.length; i++) {
          if (lowerPath[i] === q[qi]) qi++;
        }
        if (qi === q.length) score = 20;
      }
      return { file, score };
    })
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
    .map((item) => item.file);
}

const JS_KEYWORDS = new Set([
  'import',
  'from',
  'export',
  'default',
  'function',
  'const',
  'let',
  'var',
  'return',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'new',
  'class',
  'extends',
  'super',
  'this',
  'typeof',
  'instanceof',
  'in',
  'of',
  'try',
  'catch',
  'finally',
  'throw',
  'async',
  'await',
  'true',
  'false',
  'null',
  'undefined',
]);

function tokenizeLineSimple(
  line: string,
  lang: GameFileLanguage,
  inBlockComment: boolean
): { tokens: SyntaxToken[]; nextBlockComment: boolean } {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  let block = inBlockComment;

  const pushToken = (type: SyntaxTokenType, text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      tokens.push({ type, text });
    }
  };

  while (i < line.length) {
    if (block) {
      const closeIdx = line.indexOf('*/', i);
      if (closeIdx === -1) {
        pushToken('comment', line.slice(i));
        i = line.length;
      } else {
        pushToken('comment', line.slice(i, closeIdx + 2));
        i = closeIdx + 2;
        block = false;
      }
      continue;
    }

    const ch = line[i];

    // HTML comments and tags
    if (lang === 'html' && line.startsWith('<!--', i)) {
      const closeIdx = line.indexOf('-->', i + 4);
      if (closeIdx === -1) {
        pushToken('comment', line.slice(i));
        break;
      } else {
        pushToken('comment', line.slice(i, closeIdx + 3));
        i = closeIdx + 3;
        continue;
      }
    }

    if (lang === 'html' && ch === '<') {
      const tagMatch = line.slice(i).match(/^<\/?[A-Za-z!][A-Za-z0-9_.:-]*|^\/>|^>/);
      if (tagMatch) {
        pushToken('tag', tagMatch[0]);
        i += tagMatch[0].length;
        continue;
      }
    }

    // Comments
    if ((lang === 'js' || lang === 'jsx') && ch === '/' && line[i + 1] === '/') {
      pushToken('comment', line.slice(i));
      break;
    }
    if (lang !== 'html' && ch === '/' && line[i + 1] === '*') {
      const closeIdx = line.indexOf('*/', i + 2);
      if (closeIdx === -1) {
        pushToken('comment', line.slice(i));
        block = true;
        break;
      } else {
        pushToken('comment', line.slice(i, closeIdx + 2));
        i = closeIdx + 2;
        continue;
      }
    }

    // Strings & template literals (single-line chunk)
    if (ch === '"' || ch === "'" || (ch === '`' && lang !== 'json' && lang !== 'html')) {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      const raw = line.slice(i, j);
      if (lang === 'json' && quote === '"' && /^\s*:/.test(line.slice(j))) {
        pushToken('property', raw);
      } else {
        pushToken('string', raw);
      }
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      const match = line.slice(i).match(/^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)(?:px|rem|em|vh|vw|%|s|ms)?/);
      if (match) {
        pushToken('number', match[0]);
        i += match[0].length;
        continue;
      }
    }

    // JSX tags or CSS selectors/properties
    if (lang === 'jsx' && ch === '<') {
      const tagMatch = line.slice(i).match(/^<\/?[A-Za-z][A-Za-z0-9_.-]*|^\/>|^>/);
      if (tagMatch) {
        pushToken('tag', tagMatch[0]);
        i += tagMatch[0].length;
        continue;
      }
    }

    if (lang === 'css') {
      if (ch === '#' || ch === '.') {
        const selMatch = line.slice(i).match(/^[#.][A-Za-z_-][A-Za-z0-9_-]*/);
        if (selMatch) {
          pushToken(ch === '#' && /^#[0-9a-fA-F]{3,8}\b/.test(selMatch[0]) ? 'number' : 'tag', selMatch[0]);
          i += selMatch[0].length;
          continue;
        }
      }
      if (/[A-Za-z-]/.test(ch)) {
        const wordMatch = line.slice(i).match(/^[A-Za-z-][A-Za-z0-9-]*/);
        if (wordMatch) {
          const word = wordMatch[0];
          const after = line.slice(i + word.length);
          if (/^\s*:/.test(after)) {
            pushToken('property', word);
          } else if (after.startsWith('(')) {
            pushToken('keyword', word);
          } else {
            pushToken('plain', word);
          }
          i += word.length;
          continue;
        }
      }
    }

    // Identifiers & keywords (JS/JSX/JSON/HTML attributes)
    if (/[A-Za-z_$]/.test(ch)) {
      const idMatch = line.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$-]*/);
      if (idMatch) {
        const word = idMatch[0];
        if (lang === 'html') {
          const after = line.slice(i + word.length);
          pushToken(/^\s*=/.test(after) ? 'property' : 'plain', word);
        } else if (JS_KEYWORDS.has(word)) {
          pushToken('keyword', word);
        } else if (/^[A-Z]/.test(word) && (lang === 'jsx' || lang === 'js')) {
          pushToken('tag', word);
        } else if (line[i + word.length] === '(') {
          pushToken('property', word);
        } else {
          pushToken('plain', word);
        }
        i += word.length;
        continue;
      }
    }

    if ('{}[]()+-=*/<>!&|?:;,.'.includes(ch)) {
      pushToken('operator', ch);
      i++;
      continue;
    }

    pushToken('plain', ch);
    i++;
  }

  return { tokens, nextBlockComment: block };
}

export function tokenizeCodeLines(code: string, lang: GameFileLanguage): SyntaxToken[][] {
  const lines = code.split('\n');
  const result: SyntaxToken[][] = [];
  let inBlock = false;

  for (const line of lines) {
    const parsed = tokenizeLineSimple(line, lang, inBlock);
    result.push(parsed.tokens);
    inBlock = parsed.nextBlockComment;
  }
  return result;
}

export function formatCodeContent(code: string, lang: GameFileLanguage): string {
  if (lang === 'json') {
    return JSON.stringify(JSON.parse(code), null, 2) + '\n';
  }
  if (lang === 'html') {
    return (
      code
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.replace(/\s+$/, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trimEnd() + '\n'
    );
  }

  // Clean trailing spaces & normalize 2-space block indentation where clean brace depth applies
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let depth = 0;
  const formatted: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      formatted.push('');
      continue;
    }
    const leadingClosers = trimmed.match(/^[}\])]+/);
    const dropBefore = leadingClosers ? leadingClosers[0].length : 0;
    const effectiveDepth = Math.max(0, depth - dropBefore);
    formatted.push(`${'  '.repeat(effectiveDepth)}${trimmed}`);

    // Count net brace delta ignoring simple strings
    const stripped = trimmed
      .replace(/\/\/.*$/, '')
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '');
    const opens = (stripped.match(/[{([]/g) ?? []).length;
    const closes = (stripped.match(/[})\]]/g) ?? []).length;
    depth = Math.max(0, depth + opens - closes);
  }

  return formatted.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

export function toggleLineComment(
  code: string,
  selStart: number,
  selEnd: number,
  lang: GameFileLanguage
): { nextCode: string; nextStart: number; nextEnd: number } {
  if (lang === 'json') {
    return { nextCode: code, nextStart: selStart, nextEnd: selEnd };
  }

  const lineStart = code.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const afterEnd = code.indexOf('\n', selEnd);
  const blockEnd = afterEnd === -1 ? code.length : afterEnd;
  const segment = code.slice(lineStart, blockEnd);
  const lines = segment.split('\n');

  let updatedLines: string[];
  if (lang === 'html') {
    const allCommented = lines.every(
      (l) => l.trim().length === 0 || (l.trim().startsWith('<!--') && l.trim().endsWith('-->'))
    );
    updatedLines = lines.map((l) => {
      if (!l.trim()) return l;
      if (allCommented) {
        return l.replace(/^(\s*)<!--\s?/, '$1').replace(/\s?-->(\s*)$/, '$1');
      }
      const indent = l.match(/^(\s*)/)?.[1] ?? '';
      return `${indent}<!-- ${l.slice(indent.length)} -->`;
    });
  } else if (lang === 'css') {
    const allCommented = lines.every(
      (l) => l.trim().length === 0 || (l.trim().startsWith('/*') && l.trim().endsWith('*/'))
    );
    updatedLines = lines.map((l) => {
      if (!l.trim()) return l;
      if (allCommented) {
        return l.replace(/^(\s*)\/\*\s?/, '$1').replace(/\s?\*\/(\s*)$/, '$1');
      }
      const indent = l.match(/^(\s*)/)?.[1] ?? '';
      return `${indent}/* ${l.slice(indent.length)} */`;
    });
  } else {
    const allCommented = lines.every((l) => l.trim().length === 0 || /^\s*\/\//.test(l));
    updatedLines = lines.map((l) => {
      if (!l.trim()) return l;
      if (allCommented) {
        return l.replace(/^(\s*)\/\/\s?/, '$1');
      }
      const indent = l.match(/^(\s*)/)?.[1] ?? '';
      return `${indent}// ${l.slice(indent.length)}`;
    });
  }

  const updatedSegment = updatedLines.join('\n');
  const nextCode = code.slice(0, lineStart) + updatedSegment + code.slice(blockEnd);
  return {
    nextCode,
    nextStart: lineStart,
    nextEnd: lineStart + updatedSegment.length,
  };
}

export function duplicateCurrentLine(
  code: string,
  selStart: number,
  selEnd: number
): { nextCode: string; nextStart: number; nextEnd: number } {
  const lineStart = code.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const afterEnd = code.indexOf('\n', selEnd);
  const blockEnd = afterEnd === -1 ? code.length : afterEnd;
  const segment = code.slice(lineStart, blockEnd);
  const insertion = `\n${segment}`;
  const nextCode = code.slice(0, blockEnd) + insertion + code.slice(blockEnd);
  return {
    nextCode,
    nextStart: blockEnd + 1,
    nextEnd: blockEnd + 1 + segment.length,
  };
}

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clampWindowRect(
  rect: FloatingWindowRect,
  viewportWidth: number,
  viewportHeight: number
): FloatingWindowRect {
  // Minimum preferred window dimensions must yield to the actual viewport.
  const safeVw = Math.max(25, viewportWidth);
  const safeVh = Math.max(25, viewportHeight);
  const maxWidth = Math.max(1, safeVw - 24);
  const maxHeight = Math.max(1, safeVh - 24);
  const width = Math.min(Math.max(320, rect.width), maxWidth);
  const height = Math.min(Math.max(340, rect.height), maxHeight);

  const minX = 12;
  const maxX = Math.max(minX, safeVw - width - 12);
  const minY = 12;
  const maxY = Math.max(minY, safeVh - height - 12);

  return {
    x: Math.min(Math.max(minX, rect.x), maxX),
    y: Math.min(Math.max(minY, rect.y), maxY),
    width,
    height,
  };
}

export interface DroppedFolderEntryInput {
  path: string;
  content: string;
  isDir?: boolean;
}

export interface FolderImportResult {
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  entryFile: string;
  importedFilesCount: number;
  importedFoldersCount: number;
  skippedPaths: string[];
}

const ALLOWED_DROP_EXTENSIONS = ['.js', '.jsx', '.css', '.json', '.html', '.htm'];
const IGNORED_PATH_SEGMENTS = new Set(['node_modules', '.git', '.svn', '.hg', '__MACOSX']);
const IGNORED_FILE_NAMES = new Set(['.ds_store', 'thumbs.db']);

function hasIgnoredSegment(path: string): boolean {
  const parts = path.split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (IGNORED_PATH_SEGMENTS.has(seg)) return true;
    if (i === parts.length - 1 && IGNORED_FILE_NAMES.has(seg.toLowerCase())) return true;
  }
  return false;
}

function isAllowedIdeFile(path: string): boolean {
  const lower = path.toLowerCase();
  return ALLOWED_DROP_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function pickPreferredEntryScript(paths: string[]): string {
  const scripts = paths.filter((p) => isScriptFile(p));
  if (scripts.length === 0) return '';
  const priorityNames = ['main.js', 'game.jsx', 'studygameelement.js', 'index.js', 'index.jsx'];
  for (const name of priorityNames) {
    const match = scripts.find((p) => (p.split('/').pop() ?? '').toLowerCase() === name);
    if (match) return match;
  }
  return scripts[0];
}

export function importDroppedEntriesIntoProject(params: {
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  entryFile: string;
  entries: DroppedFolderEntryInput[];
}): FolderImportResult {
  const fileMap = new Map<string, GameModuleFile>();
  for (const f of params.files) {
    const norm = normalizeFilePath(f.path);
    if (norm) fileMap.set(norm, { path: norm, content: f.content });
  }

  const folderSet = new Set<string>(
    params.explicitFolders.map((dir) => normalizeFolderPath(dir)).filter(Boolean)
  );

  const importedFilePaths: string[] = [];
  const importedFolderPaths = new Set<string>();
  const skippedPaths: string[] = [];

  for (const entry of params.entries) {
    if (entry.isDir) {
      const normDir = normalizeFolderPath(entry.path);
      if (!normDir || hasIgnoredSegment(normDir)) continue;
      folderSet.add(normDir);
      importedFolderPaths.add(normDir);
      continue;
    }

    const normPath = normalizeFilePath(entry.path);
    if (!normPath || hasIgnoredSegment(normPath)) continue;
    if (!isAllowedIdeFile(normPath)) {
      skippedPaths.push(normPath);
      continue;
    }

    fileMap.set(normPath, { path: normPath, content: entry.content });
    importedFilePaths.push(normPath);
    for (const dir of getAncestorFolderPaths(normPath)) {
      importedFolderPaths.add(dir);
    }
  }

  const nextFiles = Array.from(fileMap.values());
  const nextFolders = collectAllFolderPaths(nextFiles, Array.from(folderSet));

  const currentEntryValid =
    params.entryFile &&
    fileMap.has(params.entryFile) &&
    isEntryFile(params.entryFile);

  const nextEntry = currentEntryValid
    ? params.entryFile
    : findHtmlEntry(nextFiles.filter(f=>importedFilePaths.includes(f.path))) ||
      findHtmlEntry(nextFiles) || pickPreferredEntryScript(importedFilePaths) ||
      pickPreferredEntryScript(nextFiles.map((f) => f.path));

  const existingTabs = params.openTabs.filter((p) => fileMap.has(p));
  const nextTabsSet = new Set<string>(existingTabs);
  if (nextEntry && fileMap.has(nextEntry)) {
    nextTabsSet.add(nextEntry);
  }
  if (existingTabs.length === 0) {
    for (const p of importedFilePaths.slice(0, 6)) {
      nextTabsSet.add(p);
    }
  } else if (importedFilePaths.length > 0 && nextTabsSet.size < 8) {
    nextTabsSet.add(importedFilePaths[0]);
  }
  const nextTabs = Array.from(nextTabsSet);

  const nextActive =
    nextEntry && existingTabs.length === 0
      ? nextEntry
      : importedFilePaths.length > 0 && (!params.activeFilePath || !fileMap.has(params.activeFilePath))
      ? nextEntry || importedFilePaths[0]
      : params.activeFilePath && fileMap.has(params.activeFilePath)
      ? params.activeFilePath
      : nextTabs[0] ?? nextFiles[0]?.path ?? '';

  return {
    files: nextFiles,
    explicitFolders: nextFolders,
    openTabs: nextTabs,
    activeFilePath: nextActive,
    entryFile: nextEntry,
    importedFilesCount: importedFilePaths.length,
    importedFoldersCount: importedFolderPaths.size,
    skippedPaths,
  };
}


