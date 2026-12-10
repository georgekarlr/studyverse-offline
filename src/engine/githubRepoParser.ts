import type {
  GameFrameworkId,
  GameModuleFile,
  SessionRequirements,
  StudyItemType,
} from '../types/study';
import { isActiveStudyItemType } from '../types/study';
import { ALL_ITEM_TYPES } from './gameRegistry';
import {
  getDefaultEntryFilePath,
  normalizeFilePath,
  normalizeProjectFiles,
} from './multiFileBundler';
import { MANIFEST_START_MARKER, parseRunnableAppHtml } from './runnableAppBuilder';
import { parseSessionRequirements } from './runtime/sessionCompatibility';

export interface RepoRawFile {
  path: string;
  content: string;
}

export interface DiscoveredGithubGame {
  /** Stable relative path key within the repo ("" for root, "games/car-parking", or file path for packaged apps) */
  repoPath: string;
  kind: 'source_module' | 'compiled_app';
  name: string;
  bundleName: string | null;
  description: string;
  framework: GameFrameworkId;
  supportedType: StudyItemType;
  supportedTypes?: StudyItemType[];
  sessionRequirements?: SessionRequirements;
  entryFile?: string;
  files?: GameModuleFile[];
  sourceCode: string;
  compiledHtml?: string;
  fileCount: number;
  detectionSource: 'repo_manifest' | 'game_manifest' | 'compiled_app' | 'module_json' | 'auto_folder';
}

export interface ParsedGithubRepoSpec {
  owner: string;
  repo: string;
  fullName: string;
  branch?: string;
}

interface RepoManifestGameEntry {
  path: string;
  name?: string;
  bundle_name?: string | null;
  description?: string;
  framework?: string;
  supported_types?: unknown;
  supported_type?: unknown;
  session_requirements?: unknown;
  entry_file?: string;
}

interface GameManifestJson {
  name?: string;
  bundle_name?: string | null;
  description?: string;
  framework?: string;
  supported_types?: unknown;
  supported_type?: unknown;
  session_requirements?: unknown;
  entry_file?: string;
}

const VALID_FRAMEWORKS = new Set<GameFrameworkId>(['vanilla']);

const STRATEGY_TO_ITEM_TYPE: Record<string, StudyItemType> = {
  flashcard: 'flashcard',
  single_choice: 'multiple_choice',
  multiple_select: 'multiple_select',
  exact_text: 'fill_blank',
  matching_pairs: 'matching',
  sequence_order: 'ordering',
};

const ROOT_TOOLING_FILES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'jsconfig.json',
  'vite.config.js',
  'vite.config.ts',
  'eslint.config.js',
  '.eslintrc.json',
  '.prettierrc.json',
  'studyverse.repo.json',
]);

const SOURCE_EXTENSIONS = new Set(['.js', '.css', '.json']);

function isSourceExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 && SOURCE_EXTENSIONS.has(lower.slice(dot));
}

function isScriptPath(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.js');
}

function prettifyFolderName(raw: string): string {
  const leaf = raw.split('/').filter(Boolean).pop() || 'Imported Game';
  return leaf
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function normalizeFrameworkValue(value: unknown): GameFrameworkId | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim() as GameFrameworkId;
  return VALID_FRAMEWORKS.has(trimmed) ? trimmed : null;
}

function normalizeSupportedTypeValue(
  supportedTypes: unknown,
  supportedTypeSingle?: unknown
): StudyItemType | null {
  if (typeof supportedTypeSingle === 'string') {
    const trimmed = supportedTypeSingle.trim() as StudyItemType;
    if (ALL_ITEM_TYPES.includes(trimmed)) return trimmed;
  }
  if (Array.isArray(supportedTypes) && supportedTypes.length > 0) {
    const first = String(supportedTypes[0]).trim() as StudyItemType;
    if (ALL_ITEM_TYPES.includes(first)) return first;
  }
  return null;
}

function normalizeSupportedTypesList(
  supportedTypes: unknown,
  supportedTypeSingle?: unknown
): StudyItemType[] | null {
  const result: StudyItemType[] = [];
  if (Array.isArray(supportedTypes)) {
    for (const raw of supportedTypes) {
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (isActiveStudyItemType(trimmed) && !result.includes(trimmed)) {
        result.push(trimmed);
      }
    }
  }
  if (result.length > 0) return result;
  if (typeof supportedTypeSingle === 'string') {
    const trimmed = supportedTypeSingle.trim();
    if (isActiveStudyItemType(trimmed)) return [trimmed];
  }
  return null;
}

export type UnsupportedLegacyFrameworkId = 'react' | 'canvas2d' | 'web_components';

export function detectUnsupportedFrameworkInFiles(
  files: GameModuleFile[]
): UnsupportedLegacyFrameworkId | null {
  const jsOrJsx = files.filter((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith('.js') || lower.endsWith('.jsx');
  });
  const combined = jsOrJsx.map((f) => f.content).join('\n');

  if (
    jsOrJsx.some((f) => f.path.toLowerCase().endsWith('.jsx')) ||
    /\bfrom\s+['"]react(?:-dom(?:\/client)?)?['"]|\bReact\.createElement\b/.test(combined)
  ) {
    return 'react';
  }
  if (/StudyGameElement\b|StudySessionElement\b|StudyAdventureElement\b|StudyIndependentElement\b/.test(combined)) {
    return 'web_components';
  }
  if (/\bctx\.g\b|\bonFrame\s*\(|\bonPointer\s*\(/.test(combined)) {
    return 'canvas2d';
  }
  return null;
}

export function inferFrameworkFromFiles(files: GameModuleFile[]): GameFrameworkId {
  const legacy = detectUnsupportedFrameworkInFiles(files);
  if (legacy) {
    throw new Error(
      `Unsupported legacy "${legacy}" game framework markers detected. Only Vanilla JS (.js) modules are supported.`
    );
  }
  return 'vanilla';
}

export function inferStudyItemTypeFromFiles(files: GameModuleFile[]): StudyItemType {
  const scripts = files.filter((f) => isScriptPath(f.path));
  const combined = scripts.map((f) => f.content).join('\n');

  const commentMatch = combined.match(
    /Supported\s+Study\s+Item\s+Type\s*:\s*([a-z_]+)/i
  );
  if (commentMatch) {
    const candidate = commentMatch[1].toLowerCase() as StudyItemType;
    if (ALL_ITEM_TYPES.includes(candidate)) {
      return candidate;
    }
  }

  const submitMatch = combined.match(/submit\s*\(\s*\{[\s\S]{0,120}?kind\s*:\s*['"]([a-z_]+)['"]/);
  if (submitMatch) {
    const mapped = STRATEGY_TO_ITEM_TYPE[submitMatch[1].toLowerCase()];
    if (mapped) return mapped;
  }

  return 'multiple_choice';
}

function selectEntryFile(
  files: GameModuleFile[],
  framework: GameFrameworkId,
  explicitEntry?: string
): string {
  const normalizedExplicit = explicitEntry ? normalizeFilePath(explicitEntry) : '';
  if (normalizedExplicit && files.some((f) => f.path === normalizedExplicit)) {
    return normalizedExplicit;
  }

  const preferredCandidates = [
    getDefaultEntryFilePath(framework),
    'src/main.js',
    'src/index.js',
    'main.js',
    'index.js',
  ];

  for (const candidate of preferredCandidates) {
    if (files.some((f) => f.path === candidate)) {
      return candidate;
    }
  }

  const exportMatch = files.find(
    (f) =>
      isScriptPath(f.path) &&
      /export\s+(?:default|function\s+(?:renderGame|renderSession|renderAdventure|renderIndependent))/.test(
        f.content
      )
  );
  if (exportMatch) return exportMatch.path;

  return files.find((f) => isScriptPath(f.path))?.path ?? files[0].path;
}

function buildSourceGameFromFiles(opts: {
  folderPath: string;
  folderFiles: GameModuleFile[];
  repoName: string;
  manifest?: GameManifestJson | RepoManifestGameEntry;
  detectionSource: DiscoveredGithubGame['detectionSource'];
}): DiscoveredGithubGame | null {
  const cleanFiles = opts.folderFiles.filter(
    (f) =>
      isSourceExtension(f.path) &&
      f.path !== 'studyverse.game.json' &&
      f.path !== 'studyverse.repo.json' &&
      !(opts.folderPath === '' && ROOT_TOOLING_FILES.has(f.path))
  );

  const hasScript = cleanFiles.some((f) => isScriptPath(f.path));
  if (!hasScript) return null;

  if (opts.manifest?.framework !== undefined && normalizeFrameworkValue(opts.manifest.framework) === null) {
    return null;
  }
  if (detectUnsupportedFrameworkInFiles(opts.folderFiles) !== null) {
    return null;
  }
  const framework = normalizeFrameworkValue(opts.manifest?.framework) ?? inferFrameworkFromFiles(cleanFiles);

  const explicitTypes = normalizeSupportedTypesList(
    opts.manifest?.supported_types,
    opts.manifest?.supported_type
  );
  const supportedType =
    normalizeSupportedTypeValue(
      opts.manifest?.supported_types,
      opts.manifest?.supported_type
    ) ?? inferStudyItemTypeFromFiles(cleanFiles);
  let parsedSessionReqs: SessionRequirements | undefined;
  if (opts.manifest?.session_requirements !== undefined) {
    try {
      parsedSessionReqs = parseSessionRequirements(opts.manifest.session_requirements);
    } catch {
      parsedSessionReqs = undefined;
    }
  }

  const chosenEntry = selectEntryFile(cleanFiles, framework, opts.manifest?.entry_file);
  const normalized = normalizeProjectFiles(framework, cleanFiles, chosenEntry, '');
  const entryContent =
    normalized.files.find((f) => f.path === normalized.entryFile)?.content ??
    normalized.files[0]?.content ??
    '';

  const fallbackName = opts.folderPath
    ? prettifyFolderName(opts.folderPath)
    : prettifyFolderName(opts.repoName || 'GitHub Game Module');

  return {
    repoPath: opts.folderPath,
    kind: 'source_module',
    name: opts.manifest?.name?.trim() || fallbackName,
    bundleName:
      opts.manifest && 'bundle_name' in opts.manifest && opts.manifest.bundle_name !== undefined
        ? opts.manifest.bundle_name
        : opts.repoName || null,
    description:
      opts.manifest?.description?.trim() ||
      `Imported from ${opts.repoName || 'GitHub'}${opts.folderPath ? ` (${opts.folderPath})` : ''}.`,
    framework,
    supportedType,
    ...(explicitTypes ? { supportedTypes: explicitTypes } : {}),
    ...(parsedSessionReqs ? { sessionRequirements: parsedSessionReqs } : {}),
    entryFile: normalized.entryFile,
    files: normalized.files,
    sourceCode: entryContent,
    fileCount: normalized.files.length,
    detectionSource: opts.detectionSource,
  };
}

function tryParseModuleJson(
  file: RepoRawFile,
  repoName: string,
  override?: RepoManifestGameEntry
): DiscoveredGithubGame | null {
  try {
    const parsed = JSON.parse(file.content) as {
      name?: string;
      bundle_name?: string | null;
      description?: string;
      framework?: unknown;
      supported_types?: unknown;
      supported_type?: unknown;
      entry_file?: string;
      files?: Array<{ path?: unknown; content?: unknown }>;
      source_code?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return null;

    const hasFilesArray =
      Array.isArray(parsed.files) &&
      parsed.files.length > 0 &&
      parsed.files.every(
        (f) => f && typeof f.path === 'string' && typeof f.content === 'string'
      );
    const hasSourceCode =
      typeof parsed.source_code === 'string' && parsed.source_code.trim().length > 0;

    if (!hasFilesArray && !hasSourceCode) return null;

    const rawFiles: GameModuleFile[] = hasFilesArray
      ? (parsed.files as Array<{ path: string; content: string }>).map((f) => ({
          path: normalizeFilePath(f.path),
          content: f.content,
        }))
      : [];

    if (override?.framework !== undefined && normalizeFrameworkValue(override.framework) === null) {
      return null;
    }
    if (parsed.framework !== undefined && normalizeFrameworkValue(parsed.framework) === null) {
      return null;
    }
    if (detectUnsupportedFrameworkInFiles(rawFiles) !== null) {
      return null;
    }

    const framework =
      normalizeFrameworkValue(override?.framework) ??
      normalizeFrameworkValue(parsed.framework) ??
      (rawFiles.length > 0 ? inferFrameworkFromFiles(rawFiles) : 'vanilla');

    const supportedType =
      normalizeSupportedTypeValue(override?.supported_types, override?.supported_type) ??
      normalizeSupportedTypeValue(parsed.supported_types, parsed.supported_type) ??
      (rawFiles.length > 0 ? inferStudyItemTypeFromFiles(rawFiles) : 'multiple_choice');

    const normalized = normalizeProjectFiles(
      framework,
      rawFiles,
      override?.entry_file ?? parsed.entry_file,
      typeof parsed.source_code === 'string' ? parsed.source_code : ''
    );

    const entryContent =
      normalized.files.find((f) => f.path === normalized.entryFile)?.content ??
      normalized.files[0]?.content ??
      '';

    return {
      repoPath: file.path,
      kind: 'source_module',
      name:
        override?.name?.trim() ||
        parsed.name?.trim() ||
        prettifyFolderName(file.path),
      bundleName:
        override?.bundle_name !== undefined
          ? override.bundle_name
          : parsed.bundle_name !== undefined
          ? parsed.bundle_name
          : repoName || null,
      description:
        override?.description?.trim() ||
        parsed.description?.trim() ||
        `Imported from ${repoName || 'GitHub'} (${file.path}).`,
      framework,
      supportedType,
      entryFile: normalized.entryFile,
      files: normalized.files,
      sourceCode: entryContent,
      fileCount: normalized.files.length,
      detectionSource: override ? 'repo_manifest' : 'module_json',
    };
  } catch {
    return null;
  }
}

function tryParseCompiledAppFile(
  file: RepoRawFile,
  repoName: string,
  override?: RepoManifestGameEntry
): DiscoveredGithubGame | null {
  const lower = file.path.toLowerCase();
  const looksLikeRunnableApp =
    lower.endsWith('.studyverse-app.html') ||
    ((lower.endsWith('.html') || lower.endsWith('.htm')) &&
      file.content.includes(MANIFEST_START_MARKER));
  if (!looksLikeRunnableApp) return null;

  const parsed = parseRunnableAppHtml(file.content);
  if (!parsed.ok) return null;

  return {
    repoPath: file.path,
    kind: 'compiled_app',
    name: override?.name?.trim() || parsed.manifest.name,
    bundleName:
      override?.bundle_name !== undefined
        ? override.bundle_name
        : parsed.manifest.bundle_name ?? (repoName || null),
    description:
      override?.description?.trim() ||
      parsed.manifest.description ||
      `Compiled runnable app from ${repoName || 'GitHub'} (${file.path}).`,
    framework: parsed.manifest.framework,
    supportedType: parsed.manifest.supported_types[0] ?? 'multiple_choice',
    sourceCode: '',
    compiledHtml: parsed.compiled_html,
    fileCount: 1,
    detectionSource: override ? 'repo_manifest' : 'compiled_app',
  };
}

function deriveGameFolderKey(filePath: string): string {
  const normalized = normalizeFilePath(filePath);
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return '';

  // Match "<game-root>/src/..." pattern anywhere in path
  const srcIndex = parts.indexOf('src');
  if (srcIndex === 0) return '';
  if (srcIndex > 0) {
    return parts.slice(0, srcIndex).join('/');
  }

  // Match container folders like "games/<name>/..." or "modules/<name>/..."
  const first = parts[0].toLowerCase();
  if ((first === 'games' || first === 'modules' || first === 'apps') && parts.length >= 3) {
    return `${parts[0]}/${parts[1]}`;
  }

  // Otherwise group by top-level subfolder "<name>/..."
  return parts[0];
}

export function parseGithubRepoSpecifier(rawInput: string): ParsedGithubRepoSpec | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Accept full GitHub URL (with optional /tree/<branch>)
  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/tree\/([^?#\s]+))?(?:[/?#].*)?$/i
  );
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    const branch = urlMatch[3] ? decodeURIComponent(urlMatch[3]).replace(/\/+$/, '') : undefined;
    return branch
      ? {
          owner,
          repo,
          fullName: `${owner}/${repo}`,
          branch,
        }
      : {
          owner,
          repo,
          fullName: `${owner}/${repo}`,
        };
  }

  // Accept shorthand "owner/repo"
  const shortMatch = trimmed
    .replace(/\.git$/i, '')
    .match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    const owner = shortMatch[1];
    const repo = shortMatch[2];
    if (repo === '.' || repo === '..') return null;
    return {
      owner,
      repo,
      fullName: `${owner}/${repo}`,
    };
  }

  return null;
}

/**
 * Discovers one or multiple StudyVerse games inside a GitHub repository.
 * Supports:
 * 1. Root `studyverse.repo.json` manifest listing multiple games
 * 2. Compiled `.studyverse-app.html` runnable game apps anywhere in the repo
 * 3. Per-folder `studyverse.game.json` manifests
 * 4. Exported StudyVerse Module `.json` bundles
 * 5. Multi-folder `src/` or subfolder game projects (`games/game-a/src/...`, `game-b/src/...`)
 */
export function discoverGamesInRepository(
  repoFiles: RepoRawFile[],
  options?: { repoName?: string }
): DiscoveredGithubGame[] {
  const repoName = options?.repoName?.trim() || 'GitHub Repository';
  const files: RepoRawFile[] = repoFiles
    .map((f) => ({ path: normalizeFilePath(f.path), content: f.content }))
    .filter((f) => f.path.length > 0);

  const discovered: DiscoveredGithubGame[] = [];
  const claimedPaths = new Set<string>();

  const claimFolder = (folderPrefix: string) => {
    const prefix = normalizeFilePath(folderPrefix);
    for (const f of files) {
      if (!prefix || f.path === prefix || f.path.startsWith(`${prefix}/`)) {
        claimedPaths.add(f.path);
      }
    }
  };

  // 1. Root studyverse.repo.json manifest
  const repoManifestFile = files.find((f) => f.path === 'studyverse.repo.json');
  if (repoManifestFile) {
    claimedPaths.add(repoManifestFile.path);
    try {
      const parsed = JSON.parse(repoManifestFile.content) as {
        games?: RepoManifestGameEntry[];
      };
      if (Array.isArray(parsed?.games)) {
        for (const entry of parsed.games) {
          if (!entry || typeof entry.path !== 'string') continue;
          const entryPath = normalizeFilePath(entry.path);

          const exactFile = files.find((f) => f.path === entryPath);
          if (exactFile) {
            claimedPaths.add(exactFile.path);
            const appGame = tryParseCompiledAppFile(exactFile, repoName, entry);
            if (appGame) {
              discovered.push(appGame);
              continue;
            }
            const jsonGame = tryParseModuleJson(exactFile, repoName, entry);
            if (jsonGame) {
              discovered.push(jsonGame);
              continue;
            }
          }

          const folderPrefix = entryPath === '.' ? '' : entryPath;
          const prefixSlash = folderPrefix ? `${folderPrefix}/` : '';
          const matchingFiles = files
            .filter((f) => (!prefixSlash ? true : f.path.startsWith(prefixSlash)))
            .map((f) => ({
              path: prefixSlash ? f.path.slice(prefixSlash.length) : f.path,
              content: f.content,
            }));

          const gameManifestRaw = matchingFiles.find((f) => f.path === 'studyverse.game.json');
          let mergedManifest: GameManifestJson | RepoManifestGameEntry = entry;
          if (gameManifestRaw) {
            try {
              const gm = JSON.parse(gameManifestRaw.content) as GameManifestJson;
              mergedManifest = { ...gm, ...entry };
            } catch {
              // ignore malformed game manifest
            }
          }

          const built = buildSourceGameFromFiles({
            folderPath: folderPrefix,
            folderFiles: matchingFiles,
            repoName,
            manifest: mergedManifest,
            detectionSource: 'repo_manifest',
          });
          if (built) {
            claimFolder(folderPrefix);
            discovered.push(built);
          }
        }
      }
    } catch {
      // Fall back to automatic discovery if repo manifest JSON is malformed
    }
  }

  // 2. Compiled runnable apps (*.studyverse-app.html)
  for (const file of files) {
    if (claimedPaths.has(file.path)) continue;
    const appGame = tryParseCompiledAppFile(file, repoName);
    if (appGame) {
      claimedPaths.add(file.path);
      discovered.push(appGame);
    }
  }

  // 3. Per-folder studyverse.game.json manifests
  const gameManifestFiles = files.filter(
    (f) => !claimedPaths.has(f.path) && (f.path === 'studyverse.game.json' || f.path.endsWith('/studyverse.game.json'))
  );
  for (const manifestFile of gameManifestFiles) {
    if (claimedPaths.has(manifestFile.path)) continue;
    const folderPrefix =
      manifestFile.path === 'studyverse.game.json'
        ? ''
        : manifestFile.path.slice(0, -'/studyverse.game.json'.length);
    const prefixSlash = folderPrefix ? `${folderPrefix}/` : '';

    let manifestData: GameManifestJson = {};
    try {
      manifestData = JSON.parse(manifestFile.content) as GameManifestJson;
    } catch {
      manifestData = {};
    }

    const folderFiles = files
      .filter((f) => !claimedPaths.has(f.path) && (!prefixSlash || f.path.startsWith(prefixSlash)))
      .map((f) => ({
        path: prefixSlash ? f.path.slice(prefixSlash.length) : f.path,
        content: f.content,
      }));

    const built = buildSourceGameFromFiles({
      folderPath: folderPrefix,
      folderFiles,
      repoName,
      manifest: manifestData,
      detectionSource: 'game_manifest',
    });
    if (built) {
      claimFolder(folderPrefix);
      discovered.push(built);
    }
  }

  // 4. Standalone exported module JSON files (outside src/ folders)
  for (const file of files) {
    if (claimedPaths.has(file.path)) continue;
    const lower = file.path.toLowerCase();
    if (!lower.endsWith('.json')) continue;
    if (file.path.split('/').includes('src')) continue;
    if (ROOT_TOOLING_FILES.has(file.path)) continue;
    const jsonGame = tryParseModuleJson(file, repoName);
    if (jsonGame) {
      claimedPaths.add(file.path);
      discovered.push(jsonGame);
    }
  }

  // 5. Auto-discover remaining multi-file source game folders
  const folderGroups = new Map<string, GameModuleFile[]>();
  for (const file of files) {
    if (claimedPaths.has(file.path)) continue;
    if (!isSourceExtension(file.path)) continue;
    if (ROOT_TOOLING_FILES.has(file.path)) continue;

    const folderKey = deriveGameFolderKey(file.path);
    const prefixSlash = folderKey ? `${folderKey}/` : '';
    const relPath = prefixSlash && file.path.startsWith(prefixSlash)
      ? file.path.slice(prefixSlash.length)
      : file.path;

    const existing = folderGroups.get(folderKey) ?? [];
    existing.push({ path: relPath, content: file.content });
    folderGroups.set(folderKey, existing);
  }

  for (const [folderKey, groupFiles] of folderGroups.entries()) {
    const built = buildSourceGameFromFiles({
      folderPath: folderKey,
      folderFiles: groupFiles,
      repoName,
      detectionSource: 'auto_folder',
    });
    if (built) {
      claimFolder(folderKey);
      discovered.push(built);
    }
  }

  return discovered.sort((a, b) => a.name.localeCompare(b.name));
}
