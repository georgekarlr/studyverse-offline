import {SESSION_ASSET_LIMITS} from './runtime/sessionAssetInspection.js';
import {
  isActiveStudyItemType,
  type GameFrameworkId,
  type GameModuleFile,
  type GameModuleRecord,
  type SessionRequirements,
  type StudyItemType,
} from '../types/study';
import type { FolderImport } from '../services/githubFolderImport';
import type { ProjectAssetSaveToken, StudyRepository } from '../persistence/repository';
import {
  assertValidModuleAuthoringSupportedTypes,
  validateModuleAuthoringSupportedTypes,
  type GameIdePolicy,
} from './gameIdePolicy';
import { isGameIntegrationType } from './gameIntegrationTypes';
import {
  detectUnsupportedFrameworkInFiles,
  inferFrameworkFromFiles,
  inferStudyItemTypeFromFiles,
} from './githubRepoParser';
import {
  getDefaultEntryFilePath,
  normalizeFilePath,
  normalizeProjectFiles,
} from './multiFileBundler';
import {
  buildPreparedSessionRunnableApp,
  buildSavedSessionRunnableApp,
} from './runtime/sessionRunnableBuilder';
import {
  CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  parseSessionRequirements,
} from './runtime/sessionCompatibility';
import { buildPreparedRunnableApp } from './runtime/localEngineProject';
import type { PreparedCandidateAsset } from './runtime/assetPreflight';
import {
  canonicalIdePath,
  createEmptyIdeProjectTree,
  mutateSharedIdeFileTree,
  pickNextValidEntryFile,
} from './sharedIdeProject';

export interface ParsedEditableModuleJson {
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  entryFile: string;
  files: GameModuleFile[];
  sessionRequirements?: SessionRequirements;
  assets?: readonly PreparedCandidateAsset[];
}

export interface EditableModuleJsonExportPayload {
  name: string;
  bundle_name: string | null;
  description: string;
  game_type: 'standard_study' | 'study_session';
  framework: GameFrameworkId;
  supported_types: StudyItemType[];
  entry_file: string;
  files: GameModuleFile[];
  source_code: string;
  session_requirements?: SessionRequirements;
}

export function buildEditableModuleJsonPayload(input: {
  policyId: 'standard_study' | 'study_session';
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: readonly StudyItemType[];
  entryFile: string;
  files: readonly GameModuleFile[];
  sourceCode: string;
  sessionRequirements?: SessionRequirements;
}): EditableModuleJsonExportPayload {
  const payload: EditableModuleJsonExportPayload = {
    name: input.name,
    bundle_name: input.bundleName || null,
    description: input.description,
    game_type: input.policyId,
    framework: input.framework,
    supported_types: [...input.supportedTypes],
    entry_file: input.entryFile,
    files: input.files.map((f) => ({ path: f.path, content: f.content })),
    source_code: input.sourceCode,
  };
  if (input.policyId === 'study_session' && input.sessionRequirements) {
    payload.session_requirements = parseSessionRequirements(input.sessionRequirements);
  }
  return payload;
}

export function parseEditableModuleJsonImport(
  rawJson: string,
  targetPolicy: GameIdePolicy
): { ok: true; parsed: ParsedEditableModuleJson } | { ok: false; error: string } {
  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(rawJson);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: 'Invalid module JSON file.' };
    }
    parsed = value as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'Invalid module JSON file.' };
  }

  if (parsed.assets !== undefined || parsed.binary_assets !== undefined) {
    return {
      ok: false,
      error:
        'Editable module JSON transfers source files only and cannot embed binary assets. Use Download App (.studyverse-app.html) or Full Library Backup for binary assets.',
    };
  }
  if (parsed.game_type !== undefined) {
    if (!isGameIntegrationType(parsed.game_type) || parsed.game_type !== targetPolicy.id) {
      return {
        ok: false,
        error: `This module file targets "${String(parsed.game_type)}" and cannot be opened in ${targetPolicy.descriptor.label}.`,
      };
    }
  } else if (targetPolicy.id !== 'standard_study') {
    return {
      ok: false,
      error: `This module file has no "game_type" for ${targetPolicy.descriptor.label}. Export or tag it as "${targetPolicy.id}" first.`,
    };
  }

  const rawFramework = parsed.framework;
  let framework: GameFrameworkId = targetPolicy.defaultFramework;
  if (rawFramework !== undefined) {
    if (
      typeof rawFramework !== 'string' ||
      !targetPolicy.frameworks.some((fw) => fw.id === rawFramework)
    ) {
      return {
        ok: false,
        error: `Unsupported framework "${String(rawFramework)}" for ${targetPolicy.descriptor.label}.`,
      };
    }
    framework = rawFramework as GameFrameworkId;
  }

  let supportedTypes: StudyItemType[] = [...targetPolicy.defaultSupportedTypes];
  if (parsed.supported_types !== undefined) {
    const typeCheck = validateModuleAuthoringSupportedTypes(
      targetPolicy.id,
      parsed.supported_types
    );
    if (!typeCheck.ok) {
      return { ok: false, error: typeCheck.error };
    }
    supportedTypes = typeCheck.supportedTypes;
  }

  let sessionRequirements: SessionRequirements | undefined;
  if (targetPolicy.id === 'study_session' && parsed.session_requirements !== undefined) {
    try {
      sessionRequirements = parseSessionRequirements(parsed.session_requirements);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid session_requirements metadata.',
      };
    }
  }

  let rawEntryFile = '';
  if (typeof parsed.entry_file === 'string' && parsed.entry_file.trim()) {
    try {
      rawEntryFile = canonicalIdePath(parsed.entry_file);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid entry_file path in module JSON.',
      };
    }
  }
  const rawSourceCode = typeof parsed.source_code === 'string' ? parsed.source_code : '';

  let initialFiles: GameModuleFile[] = [];
  if (Array.isArray(parsed.files)) {
    for (const item of parsed.files) {
      if (!item || typeof item !== 'object') {
        return { ok: false, error: 'Invalid file entry inside module JSON.' };
      }
      const entry = item as { path?: unknown; content?: unknown };
      if (typeof entry.path !== 'string' || typeof entry.content !== 'string') {
        return { ok: false, error: 'Each imported file must include string path and content.' };
      }
      let path = '';
      try {
        path = canonicalIdePath(entry.path);
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Imported module contains an invalid file path.',
        };
      }
      initialFiles.push({ path, content: entry.content });
    }
  } else if (rawSourceCode.trim().length > 0) {
    const defaultEntry = getDefaultEntryFilePath(framework);
    initialFiles = [{ path: rawEntryFile || defaultEntry, content: rawSourceCode }];
  }

  const replaced = mutateSharedIdeFileTree(
    createEmptyIdeProjectTree(framework),
    {
      kind: 'replaceProject',
      framework,
      files: initialFiles,
      entryFile: rawEntryFile,
    },
    targetPolicy.filePolicy
  );

  if (!replaced.ok) {
    return { ok: false, error: replaced.error };
  }

  return {
    ok: true,
    parsed: {
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : 'Imported Game Module',
      bundleName: typeof parsed.bundle_name === 'string' ? parsed.bundle_name : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      framework,
      supportedTypes,
      entryFile: replaced.tree.entryFile,
      files: replaced.tree.files,
      ...(sessionRequirements ? { sessionRequirements } : {}),
    },
  };
}

interface ParsedFolderManifest {
  gameType?: unknown;
  name?: string;
  bundleName?: string | null;
  description?: string;
  framework?: GameFrameworkId;
  supportedTypes?: StudyItemType[];
  declaredSupportedTypes: boolean;
  entryFile?: string;
  sessionRequirements?: SessionRequirements;
  declaredSessionRequirements: boolean;
}

function readOptionalFolderManifest(
  files: readonly GameModuleFile[],
  policy: GameIdePolicy
): ParsedFolderManifest {
  const manifestFile =
    files.find((f) => normalizeFilePath(f.path) === 'studyverse.game.json') ??
    files.find((f) => normalizeFilePath(f.path).endsWith('.studyverse-module.json'));
  if (!manifestFile) {
    return { declaredSupportedTypes: false, declaredSessionRequirements: false };
  }
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(manifestFile.content);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Malformed folder manifest.');
    }
    parsed = raw as Record<string, unknown>;
  } catch {
    throw new Error(`Invalid JSON in "${manifestFile.path}".`);
  }

  if (parsed.game_type !== undefined) {
    if (!isGameIntegrationType(parsed.game_type) || parsed.game_type !== policy.id) {
      throw new Error(
        `Folder manifest "${manifestFile.path}" targets "${String(parsed.game_type)}" and cannot be imported into ${policy.descriptor.label}.`
      );
    }
  }

  let framework: GameFrameworkId | undefined;
  if (parsed.framework !== undefined) {
    if (
      typeof parsed.framework !== 'string' ||
      !policy.frameworks.some((fw) => fw.id === parsed.framework)
    ) {
      throw new Error(
        `Folder manifest "${manifestFile.path}" uses unsupported framework "${String(parsed.framework)}" for ${policy.descriptor.label}.`
      );
    }
    framework = parsed.framework as GameFrameworkId;
  }

  let supportedTypes: StudyItemType[] | undefined;
  let declaredSupportedTypes = false;
  if (parsed.supported_types !== undefined || parsed.supported_type !== undefined) {
    const rawList =
      parsed.supported_types !== undefined ? parsed.supported_types : [parsed.supported_type];
    const check = validateModuleAuthoringSupportedTypes(policy.id, rawList);
    if (!check.ok) {
      throw new Error(check.error);
    }
    supportedTypes = check.supportedTypes;
    declaredSupportedTypes = true;
  }

  let sessionRequirements: SessionRequirements | undefined;
  let declaredSessionRequirements = false;
  if (parsed.session_requirements !== undefined) {
    sessionRequirements = parseSessionRequirements(parsed.session_requirements);
    declaredSessionRequirements = true;
  }

  return {
    gameType: parsed.game_type,
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
    bundleName:
      parsed.bundle_name === null
        ? null
        : typeof parsed.bundle_name === 'string'
        ? parsed.bundle_name
        : undefined,
    description:
      typeof parsed.description === 'string' && parsed.description.trim()
        ? parsed.description.trim()
        : undefined,
    framework,
    supportedTypes,
    declaredSupportedTypes,
    entryFile: typeof parsed.entry_file === 'string' ? normalizeFilePath(parsed.entry_file) : undefined,
    sessionRequirements,
    declaredSessionRequirements,
  };
}

export interface PreparedGithubFolderImport {
  name: string;
  bundleName: string | null;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  entryFile: string;
  files: GameModuleFile[];
  skipped: number;
  sessionRequirements?: SessionRequirements;
  requiresSessionMetadataConfirmation: boolean;
}

export function prepareGithubFolderImport(
  result: FolderImport,
  policy: GameIdePolicy
): PreparedGithubFolderImport {
  const normalizedRawFiles: GameModuleFile[] = result.files
    .map((f) => ({ path: normalizeFilePath(f.path), content: f.content }))
    .filter((f) => Boolean(f.path));

  if(policy.id==='study_session'&&!normalizedRawFiles.some(f=>f.path==='studyverse.game.json'||(!f.path.includes('/')&&f.path.endsWith('.studyverse-module.json')))&&normalizedRawFiles.some(f=>f.path.includes('/')&&(f.path.endsWith('/studyverse.game.json')||f.path.endsWith('.studyverse-module.json')))){
    throw new Error('The selected folder contains nested game metadata. Open the individual Session Game folder and import it directly.');
  }
  const manifest = readOptionalFolderManifest(normalizedRawFiles, policy);

  const nonManifestFiles = normalizedRawFiles.filter(
    (f) => f.path !== 'studyverse.game.json' && f.path !== 'studyverse.repo.json'
  );

  const detectedUnsupported = detectUnsupportedFrameworkInFiles(nonManifestFiles);
  if (detectedUnsupported) {
    throw new Error(
      `Unsupported "${detectedUnsupported}" game files detected. Only Vanilla JavaScript (.js) modules are supported.`
    );
  }
  const inferredFramework = inferFrameworkFromFiles(nonManifestFiles);
  const framework: GameFrameworkId = manifest.framework ?? inferredFramework;

  const filteredFiles: GameModuleFile[] = [];
  let extraSkipped = 0;
  for (const file of normalizedRawFiles) {
    if (file.path === 'studyverse.game.json' || file.path === 'studyverse.repo.json') {
      continue;
    }
    if (!policy.filePolicy.isAllowedSourcePath(framework, file.path, 'import')) {
      extraSkipped += 1;
      continue;
    }
    filteredFiles.push(file);
  }

  if (filteredFiles.length === 0) {
    throw new Error(`No supported ${policy.descriptor.label} files were found in that folder.`);
  }

  const hasAllowedEntry = filteredFiles.some((f) =>
    policy.filePolicy.isAllowedEntryPath(framework, f.path)
  );
  if (!hasAllowedEntry) {
    throw new Error(
      `The selected folder has no valid ${framework} entry file for ${policy.descriptor.label}.`
    );
  }

  const project =
    policy.id === 'standard_study'
      ? normalizeProjectFiles(framework, filteredFiles, manifest.entryFile, '')
      : {
          entryFile: pickNextValidEntryFile(
            framework,
            filteredFiles,
            policy.filePolicy,
            manifest.entryFile ?? ''
          ),
          files: filteredFiles,
        };

  if (
    !project.files.length ||
    !project.entryFile ||
    !policy.filePolicy.isAllowedEntryPath(framework, project.entryFile)
  ) {
    throw new Error(
      `The selected folder has no valid entry script for ${policy.descriptor.label}.`
    );
  }

  let supportedTypes: StudyItemType[];
  if (manifest.declaredSupportedTypes && manifest.supportedTypes) {
    supportedTypes = manifest.supportedTypes;
  } else {
    const inferred = inferStudyItemTypeFromFiles(project.files);
    const activeInferred = isActiveStudyItemType(inferred)
      ? inferred
      : policy.defaultSupportedType;
    supportedTypes = assertValidModuleAuthoringSupportedTypes(policy.id, [activeInferred]);
  }

  return {
    name: manifest.name ?? 'Imported project',
    bundleName: manifest.bundleName ?? null,
    description: manifest.description ?? 'Independent local project.',
    framework,
    supportedTypes,
    entryFile: project.entryFile,
    files: project.files,
    skipped: result.skipped + extraSkipped,
    ...(policy.id === 'study_session' && manifest.sessionRequirements
      ? { sessionRequirements: manifest.sessionRequirements }
      : {}),
    requiresSessionMetadataConfirmation:
      policy.id === 'study_session' &&
      (!manifest.declaredSupportedTypes || !manifest.declaredSessionRequirements),
  };
}

export function prepareGithubFolderPull(
  result: FolderImport,
  current: { framework: GameFrameworkId; entryFile: string },
  policy: GameIdePolicy
): { files: GameModuleFile[]; entryFile: string; skipped: number } {
  const normalizedRawFiles: GameModuleFile[] = result.files
    .map((f) => ({ path: normalizeFilePath(f.path), content: f.content }))
    .filter((f) => Boolean(f.path));

  readOptionalFolderManifest(normalizedRawFiles, policy);
  const detectedUnsupported = detectUnsupportedFrameworkInFiles(normalizedRawFiles);
  if (detectedUnsupported) {
    throw new Error(
      `Unsupported "${detectedUnsupported}" game files detected. Only Vanilla JavaScript (.js) modules are supported.`
    );
  }

  const filteredFiles: GameModuleFile[] = [];
  let extraSkipped = 0;
  for (const file of normalizedRawFiles) {
    if (!policy.filePolicy.isAllowedSourcePath(current.framework, file.path, 'import')) {
      extraSkipped += 1;
      continue;
    }
    filteredFiles.push(file);
  }

  if (
    filteredFiles.length === 0 ||
    !filteredFiles.some((f) => policy.filePolicy.isAllowedEntryPath(current.framework, f.path))
  ) {
    throw new Error('The selected folder has no valid entry. Choose the game source folder.');
  }

  const project =
    policy.id === 'standard_study'
      ? normalizeProjectFiles(current.framework, filteredFiles, current.entryFile, '')
      : {
          entryFile: pickNextValidEntryFile(
            current.framework,
            filteredFiles,
            policy.filePolicy,
            current.entryFile
          ),
          files: filteredFiles,
        };

  if (
    !project.files.length ||
    !project.entryFile ||
    !project.files.some(
      (f) => f.path === project.entryFile && policy.filePolicy.isAllowedEntryPath(current.framework, f.path)
    )
  ) {
    throw new Error('The selected folder has no valid entry. Choose the game source folder.');
  }

  return {
    files: project.files,
    entryFile: project.entryFile,
    skipped: result.skipped + extraSkipped,
  };
}

export async function saveCategorySourceModule(
  repo: StudyRepository,
  params: {
    policyId: 'standard_study' | 'study_session';
    editingId?: string;
    name: string;
    bundleName: string;
    description: string;
    framework: GameFrameworkId;
    supportedTypes: StudyItemType[];
    installed: boolean;
    entryFile: string;
    files: GameModuleFile[];
    entryContent: string;
    sessionRequirements?: SessionRequirements;
    expectedToken: ProjectAssetSaveToken | null;
    draftTextures?: readonly PreparedCandidateAsset[];
    saveWithAssets?: () => Promise<{
      module: GameModuleRecord;
      revision: { assets: readonly PreparedCandidateAsset[] } | null;
      universalAssets?: readonly import('./runtime/assets/universalSessionDraft').UniversalDraftAsset[];
    }>;
  }
): Promise<{
  module: GameModuleRecord;
  assets: readonly PreparedCandidateAsset[];
  universalAssets?: readonly import('./runtime/assets/universalSessionDraft').UniversalDraftAsset[];
}> {
  if (params.policyId === 'study_session') {
    const hasAssetWork =
      (params.draftTextures?.length ?? 0) > 0 ||
      Boolean(params.expectedToken?.assetRevision) ||
      Boolean(params.saveWithAssets);
    if (hasAssetWork) {
      if (params.framework !== 'vanilla') {
        throw new Error('Only editable Vanilla Session Games support binary assets.');
      }
      if (params.saveWithAssets) {
        const res = await params.saveWithAssets();
        return {
          module: res.module,
          assets: res.revision?.assets ?? [],
          universalAssets: res.universalAssets,
        };
      }
      const res = await repo.saveSessionSourceProjectWithAssets(
        {
          id: params.editingId,
          name: params.name,
          bundle_name: params.bundleName || null,
          description: params.description,
          game_type: 'study_session',
          framework: params.framework,
          supported_types: params.supportedTypes,
          session_requirements: params.sessionRequirements
            ? parseSessionRequirements(params.sessionRequirements)
            : undefined,
          installed: false,
          source_code: params.entryContent,
          files: params.files,
          entry_file: params.entryFile,
        },
        {
          expected: params.expectedToken,
          inputs: (params.draftTextures ?? []).map((a) => ({
            path: a.descriptor.path,
            bytes: a.bytes,
          })),
          budget: SESSION_ASSET_LIMITS.assets,
        }
      );
      return { module: res.module, assets: res.revision?.assets ?? [] };
    }
    const saved = await repo.saveSessionSourceProject(
      {
        id: params.editingId,
        name: params.name,
        bundle_name: params.bundleName || null,
        description: params.description,
        game_type: 'study_session',
        framework: params.framework,
        supported_types: params.supportedTypes,
        session_requirements: params.sessionRequirements
          ? parseSessionRequirements(params.sessionRequirements)
          : undefined,
        installed: params.editingId ? params.installed : false,
        source_code: params.entryContent,
        files: params.files,
        entry_file: params.entryFile,
      },
      params.expectedToken
    );
    return { module: saved, assets: [] };
  }

  if (params.saveWithAssets) {
    const res = await params.saveWithAssets();
    return {
      module: res.module,
      assets: res.revision?.assets ?? [],
      universalAssets: res.universalAssets,
    };
  }

  const saved = await repo.saveCustomGameModule({
    id: params.editingId,
    name: params.name,
    bundle_name: params.bundleName || null,
    description: params.description,
    game_type: 'standard_study',
    framework: params.framework,
    supported_types: params.supportedTypes,
    installed: params.installed,
    source_code: params.entryContent,
    files: params.files,
    entry_file: params.entryFile,
  });
  return { module: saved, assets: [] };
}

export async function buildCategorySampleRunnableHtml(
  policyId: 'standard_study' | 'study_session',
  params: {
    name: string;
    bundleName: string | null;
    description: string;
    framework: GameFrameworkId;
    supportedTypes: readonly StudyItemType[];
    files?: GameModuleFile[];
    entryFile?: string;
    sourceCode: string;
    sessionRequirements?: SessionRequirements;
    textures?: readonly PreparedCandidateAsset[];
  }
): Promise<string> {
  if (policyId === 'study_session') {
    return buildPreparedSessionRunnableApp({
      name: params.name,
      bundle_name: params.bundleName,
      description: params.description,
      framework: params.framework,
      supportedTypes: [...params.supportedTypes],
      sessionRequirements:
        params.sessionRequirements ?? CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      files: params.files ?? [],
      entryFile: params.entryFile ?? getDefaultEntryFilePath(params.framework),
      sourceCode: params.sourceCode,
      assets: params.textures,
    });
  }
  return buildPreparedRunnableApp(
    {
      name: params.name,
      bundle_name: params.bundleName,
      description: params.description,
      framework: params.framework,
      supportedType: params.supportedTypes[0] ?? 'multiple_choice',
      files: params.files,
      entryFile: params.entryFile,
      sourceCode: params.sourceCode,
    },
    params.textures ?? []
  );
}

export async function buildSavedCategoryRunnableHtml(
  policyId: 'standard_study' | 'study_session',
  mod: GameModuleRecord,
  textures: readonly PreparedCandidateAsset[] = []
): Promise<string> {
  if (policyId === 'study_session') {
    if (!mod.is_compiled_app && !mod.session_requirements) {
      return buildSavedSessionRunnableApp(
        {
          ...mod,
          session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
        },
        textures
      );
    }
    return buildSavedSessionRunnableApp(mod, textures);
  }
  return buildCategorySampleRunnableHtml('standard_study', {
    name: mod.name,
    bundleName: mod.bundle_name,
    description: mod.description,
    framework: mod.framework ?? 'vanilla',
    supportedTypes: mod.supported_types,
    files: mod.files,
    entryFile: mod.entry_file,
    sourceCode: mod.source_code,
    textures,
  });
}
