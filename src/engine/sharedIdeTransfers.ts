import {assertOrdinaryProjectIdentity} from '../marketplace/moduleIdentity';
import type {RunnableCodeOptimizer} from './runtime/runnableCodeOptimizer';
import {SESSION_ASSET_LIMITS} from './runtime/sessionAssetInspection.js';
import {
  isActiveStudyItemType,
  type GameFrameworkId,
  type GameModuleFile,
  type GameModuleRecord,
  type SessionRequirements,
  type StudyItemType,
} from '../types/study';
import type { FolderImport, FolderImportAsset } from '../services/githubFolderImport';
import type { ProjectAssetSaveToken, StudyRepository } from '../persistence/repository';
import {
  ADVENTURE_STUDY_IDE_POLICY,
  INDEPENDENT_STUDY_IDE_POLICY,
  assertValidModuleAuthoringSupportedTypes,
  validateModuleAuthoringSupportedTypes,
  type GameIdePolicy,
} from './gameIdePolicy';
import type { GameIntegrationDescriptor, GameIntegrationType } from './gameIntegrationTypes';
import { isGameIntegrationType } from './gameIntegrationTypes';
import type { GameFrameworkInfo } from './frameworkCompiler';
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
import { normalizeSaveStateVersion } from './runtime/gameSaveCodec';
import {
  buildPreparedRunnableApp,
  inspectLocalProjectDependencies,
} from './runtime/localEngineProject';
import { createPackageDependencyLock, type PackageDependencyLock } from './runtime/universal/moduleGraphResolver';
import type { PreparedCandidateAsset } from './runtime/assetPreflight';
import {
  prepareUniversalProjectAssets,
  type UniversalDraftAsset,
} from './runtime/assets/universalSessionDraft';
import {
  ADVENTURE_IDE_FILE_POLICY,
  INDEPENDENT_IDE_FILE_POLICY,
  canonicalIdePath,
  createEmptyIdeProjectTree,
  mutateSharedIdeFileTree,
  pickNextValidEntryFile,
  type SharedIdeFilePolicy,
} from './sharedIdeProject';

export type TransferTargetPolicy =
  | GameIdePolicy
  | typeof ADVENTURE_STUDY_IDE_POLICY
  | typeof INDEPENDENT_STUDY_IDE_POLICY;

interface ResolvedTransferPolicy {
  id: GameIntegrationType;
  descriptor: GameIntegrationDescriptor;
  frameworks: readonly GameFrameworkInfo[];
  defaultFramework: GameFrameworkId;
  defaultSupportedType: StudyItemType;
  defaultSupportedTypes: readonly StudyItemType[];
  filePolicy: SharedIdeFilePolicy;
  validateSupportedTypes(types: unknown): StudyItemType[];
}

function resolveTransferPolicy(policy: TransferTargetPolicy): ResolvedTransferPolicy {
  if ('filePolicy' in policy) {
    return policy;
  }
  if (policy.id === 'study_adventure') {
    return {
      id: 'study_adventure',
      descriptor: policy.descriptor,
      frameworks: policy.frameworks,
      defaultFramework: policy.defaultFramework,
      defaultSupportedType: policy.defaultSupportedTypes[0] ?? 'multiple_choice',
      defaultSupportedTypes: policy.defaultSupportedTypes,
      filePolicy: ADVENTURE_IDE_FILE_POLICY,
      validateSupportedTypes: policy.validateSupportedTypes,
    };
  }
  return {
    id: 'independent',
    descriptor: policy.descriptor,
    frameworks: policy.frameworks,
    defaultFramework: policy.defaultFramework,
    defaultSupportedType: 'multiple_choice',
    defaultSupportedTypes: [],
    filePolicy: INDEPENDENT_IDE_FILE_POLICY,
    validateSupportedTypes: policy.validateSupportedTypes,
  };
}

export interface ParsedEditableModuleJson {
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  entryFile: string;
  files: GameModuleFile[];
  stateVersion?: number;
  sessionRequirements?: SessionRequirements;
  dependencyLock?: PackageDependencyLock;
  assets?: readonly PreparedCandidateAsset[];
  universalAssets?: readonly UniversalDraftAsset[];
}

export interface EditableModuleJsonExportPayload {
  name: string;
  bundle_name: string | null;
  description: string;
  game_type: GameIntegrationType;
  framework: GameFrameworkId;
  supported_types: StudyItemType[];
  entry_file: string;
  files: GameModuleFile[];
  source_code: string;
  state_version?: number;
  session_requirements?: SessionRequirements;
  dependency_lock?: PackageDependencyLock;
}

export function verifyProjectDependencyLock(
  rawLock: unknown,
  project: {
    framework: GameFrameworkId;
    files: readonly GameModuleFile[];
    entryFile: string;
  }
): PackageDependencyLock {
  if (!rawLock || typeof rawLock !== 'object' || Array.isArray(rawLock)) {
    throw new Error('Invalid dependency lock format.');
  }
  const lock = rawLock as Record<string, unknown>;
  if (
    lock.schemaVersion !== 1 ||
    typeof lock.entryFile !== 'string' ||
    !Array.isArray(lock.packages) ||
    !Array.isArray(lock.reachableFiles) ||
    typeof lock.lockHash !== 'string' ||
    !lock.lockHash
  ) {
    throw new Error('Incomplete or unsupported dependency lock schema.');
  }

  const inspection = inspectLocalProjectDependencies({
    framework: project.framework,
    files: project.files.map((f) => ({ path: f.path, content: f.content })),
    entryFile: project.entryFile,
    sourceCode: project.files.find((f) => f.path === project.entryFile)?.content ?? '',
  });
  const actual = inspection.lock;

  // Recreate the shipped versions from the imported source. Never trust
  // an archive to choose a package path or bypass source verification.
  const previousEngine = lock.packages.some(pkg =>
    pkg?.name === 'playcanvas' && pkg.version === '2.10.0'
  );
  const previousSdk = lock.packages.find(pkg => pkg?.name === 'studyverse/sdk')?.version;
  const knownSdk = ['1.0.0', '2.0.0', '3.0.0', '4.0.0', '4.1.0', '4.2.0', '4.3.0', '4.4.0', '4.5.0', '4.6.0', '4.7.0', '4.8.0', '4.9.0'].includes(previousSdk);
  const expected = previousEngine || knownSdk
    ? createPackageDependencyLock(
        actual.entryFile,
        actual.reachableFiles,
        inspection.graph.packages.map(pkg => {
          if (previousEngine && pkg.name === 'playcanvas') {
            return { ...pkg, version: '2.10.0', assetPath: '/assets/studyverse-playcanvas-2.10.0.js' };
          }
          if (knownSdk && pkg.name === 'studyverse/sdk') return { ...pkg, version: previousSdk };
          return pkg;
        }),
        project.files
      )
    : actual;
  const expectedEntry = normalizeFilePath(lock.entryFile);
  if (expectedEntry !== actual.entryFile || lock.lockHash !== expected.lockHash) {
    throw new Error(
      `Dependency lock mismatch for "${actual.entryFile}": imported source or entry does not match the locked graph (${String(lock.lockHash).slice(0, 14)}).`
    );
  }
  if (lock.packages.length !== expected.packages.length) {
    throw new Error('Dependency lock package list does not match the resolved project packages.');
  }
  const expectedByName = new Map(expected.packages.map((p) => [p.name, p]));
  for (const pkg of lock.packages) {
    if (!pkg || typeof pkg !== 'object') {
      throw new Error('Malformed package entry in dependency lock.');
    }
    const rec = pkg as Record<string, unknown>;
    const matched = typeof rec.name === 'string' ? expectedByName.get(rec.name) : undefined;
    if (
      !matched ||
      rec.version !== matched.version ||
      rec.builtinId !== matched.builtinId ||
      rec.assetPath !== matched.assetPath ||
      rec.integrityScheme !== matched.integrityScheme ||
      rec.license !== matched.license
    ) {
      throw new Error(
        `Dependency lock package "${String(rec.name ?? 'unknown')}@${String(rec.version ?? '')}" conflicts with resolved runtime version.`
      );
    }
    expectedByName.delete(matched.name);
  }
  return actual;
}

export function buildEditableModuleJsonPayload(input: {
  policyId: GameIntegrationType;
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: readonly StudyItemType[];
  entryFile: string;
  files: readonly GameModuleFile[];
  sourceCode: string;
  stateVersion?: number;
  sessionRequirements?: SessionRequirements;
  dependencyLock?: PackageDependencyLock;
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
  if (
    (input.policyId === 'study_adventure' || input.policyId === 'independent') &&
    input.stateVersion !== undefined
  ) {
    payload.state_version = normalizeSaveStateVersion(input.stateVersion);
  }
  if (input.dependencyLock) {
    payload.dependency_lock = input.dependencyLock;
  } else {
    try {
      payload.dependency_lock = inspectLocalProjectDependencies({
        framework: input.framework,
        files: payload.files,
        entryFile: input.entryFile,
        sourceCode: input.sourceCode,
      }).lock;
    } catch {
      // Leave dependency_lock unset only if project source is incomplete.
    }
  }
  return payload;
}

export function parseEditableModuleJsonImport(
  rawJson: string,
  targetPolicyInput: TransferTargetPolicy
): { ok: true; parsed: ParsedEditableModuleJson } | { ok: false; error: string } {
  const targetPolicy = resolveTransferPolicy(targetPolicyInput);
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
        'Editable module JSON transfers source files only and cannot embed binary assets without asset_format_version. Use the full package/transfer importer instead.',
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

  let stateVersion: number | undefined;
  if (targetPolicy.id === 'study_adventure' || targetPolicy.id === 'independent') {
    try {
      stateVersion =
        parsed.state_version !== undefined ? normalizeSaveStateVersion(parsed.state_version) : 1;
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid state_version in module JSON.',
      };
    }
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

  let dependencyLock: PackageDependencyLock | undefined;
  if (parsed.dependency_lock !== undefined) {
    try {
      dependencyLock = verifyProjectDependencyLock(parsed.dependency_lock, {
        framework,
        files: replaced.tree.files,
        entryFile: replaced.tree.entryFile,
      });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Dependency lock verification failed.',
      };
    }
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
      ...(stateVersion !== undefined ? { stateVersion } : {}),
      ...(sessionRequirements ? { sessionRequirements } : {}),
      ...(dependencyLock ? { dependencyLock } : {}),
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
  stateVersion?: number;
  sessionRequirements?: SessionRequirements;
  declaredSessionRequirements: boolean;
}

const RESERVED_FOLDER_META_PATHS = new Set([
  'studyverse.game.json',
  'studyverse.repo.json',
  'studyverse.lock.json',
]);

function readOptionalFolderManifest(
  files: readonly GameModuleFile[],
  policy: ResolvedTransferPolicy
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

  let stateVersion: number | undefined;
  if (parsed.state_version !== undefined) {
    stateVersion = normalizeSaveStateVersion(parsed.state_version);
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
    stateVersion,
    sessionRequirements,
    declaredSessionRequirements,
  };
}

function readOptionalFolderLock(
  files: readonly GameModuleFile[],
  project: {
    framework: GameFrameworkId;
    files: readonly GameModuleFile[];
    entryFile: string;
  }
): PackageDependencyLock | undefined {
  const lockFile = files.find((f) => normalizeFilePath(f.path) === 'studyverse.lock.json');
  if (!lockFile) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(lockFile.content);
  } catch {
    throw new Error('Invalid JSON inside "studyverse.lock.json".');
  }
  return verifyProjectDependencyLock(parsed, project);
}

export interface PreparedGithubFolderImport {
  name: string;
  bundleName: string | null;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  entryFile: string;
  files: GameModuleFile[];
  assets?: readonly FolderImportAsset[];
  dependencyLock?: PackageDependencyLock;
  stateVersion?: number;
  skipped: number;
  sessionRequirements?: SessionRequirements;
  requiresSessionMetadataConfirmation: boolean;
}

export function prepareGithubFolderImport(
  result: FolderImport,
  policyInput: TransferTargetPolicy
): PreparedGithubFolderImport {
  const policy = resolveTransferPolicy(policyInput);
  const normalizedRawFiles: GameModuleFile[] = result.files
    .map((f) => ({ path: normalizeFilePath(f.path), content: f.content }))
    .filter((f) => Boolean(f.path));

  if (
    policy.id === 'study_session' &&
    !normalizedRawFiles.some(
      (f) =>
        f.path === 'studyverse.game.json' ||
        (!f.path.includes('/') && f.path.endsWith('.studyverse-module.json'))
    ) &&
    normalizedRawFiles.some(
      (f) =>
        f.path.includes('/') &&
        (f.path.endsWith('/studyverse.game.json') || f.path.endsWith('.studyverse-module.json'))
    )
  ) {
    throw new Error(
      'The selected folder contains nested game metadata. Open the individual Session Game folder and import it directly.'
    );
  }
  const manifest = readOptionalFolderManifest(normalizedRawFiles, policy);

  const nonManifestFiles = normalizedRawFiles.filter(
    (f) => !RESERVED_FOLDER_META_PATHS.has(f.path)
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
  for (const file of nonManifestFiles) {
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

  const dependencyLock = readOptionalFolderLock(normalizedRawFiles, {
    framework,
    files: project.files,
    entryFile: project.entryFile,
  });

  let supportedTypes: StudyItemType[];
  if (policy.id === 'independent') {
    supportedTypes = [];
  } else if (manifest.declaredSupportedTypes && manifest.supportedTypes) {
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
    ...(result.assets?.length ? { assets: result.assets } : {}),
    ...(dependencyLock ? { dependencyLock } : {}),
    ...(manifest.stateVersion !== undefined ? { stateVersion: manifest.stateVersion } : {}),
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
  policyInput: TransferTargetPolicy
): {
  files: GameModuleFile[];
  assets?: readonly FolderImportAsset[];
  dependencyLock?: PackageDependencyLock;
  entryFile: string;
  skipped: number;
} {
  const policy = resolveTransferPolicy(policyInput);
  const normalizedRawFiles: GameModuleFile[] = result.files
    .map((f) => ({ path: normalizeFilePath(f.path), content: f.content }))
    .filter((f) => Boolean(f.path));

  readOptionalFolderManifest(normalizedRawFiles, policy);
  const nonManifestFiles = normalizedRawFiles.filter(
    (f) => !RESERVED_FOLDER_META_PATHS.has(f.path)
  );
  const detectedUnsupported = detectUnsupportedFrameworkInFiles(nonManifestFiles);
  if (detectedUnsupported) {
    throw new Error(
      `Unsupported "${detectedUnsupported}" game files detected. Only Vanilla JavaScript (.js) modules are supported.`
    );
  }

  const filteredFiles: GameModuleFile[] = [];
  let extraSkipped = 0;
  for (const file of nonManifestFiles) {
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

  const dependencyLock = readOptionalFolderLock(normalizedRawFiles, {
    framework: current.framework,
    files: project.files,
    entryFile: project.entryFile,
  });

  return {
    files: project.files,
    ...(result.assets?.length ? { assets: result.assets } : {}),
    ...(dependencyLock ? { dependencyLock } : {}),
    entryFile: project.entryFile,
    skipped: result.skipped + extraSkipped,
  };
}

export async function prepareGithubImportedAssets(
  assets: readonly FolderImportAsset[] | undefined,
  sourcePaths: readonly string[],
  strictSessionGlb = false
): Promise<readonly UniversalDraftAsset[]> {
  if (!assets || assets.length === 0) return Object.freeze([]);
  return prepareUniversalProjectAssets(
    assets.map((a) => ({ path: a.path, bytes: a.bytes })),
    sourcePaths,
    { strictSessionGlb }
  );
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
      universalAssets?: readonly UniversalDraftAsset[];
    }>;
  }
): Promise<{
  module: GameModuleRecord;
  assets: readonly PreparedCandidateAsset[];
  universalAssets?: readonly UniversalDraftAsset[];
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
    codeOptimizer?:RunnableCodeOptimizer;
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
    },params.codeOptimizer);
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
      codeOptimizer:params.codeOptimizer,
    },
    params.textures ?? []
  );
}

export async function buildSavedCategoryRunnableHtml(
  policyId: 'standard_study' | 'study_session',
  mod: GameModuleRecord,
  textures: readonly PreparedCandidateAsset[] = [],
  codeOptimizer?:RunnableCodeOptimizer
): Promise<string> {
  assertOrdinaryProjectIdentity(mod.id);
  if (policyId === 'study_session') {
    if (!mod.is_compiled_app && !mod.session_requirements) {
      return buildSavedSessionRunnableApp(
        {
          ...mod,
          session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
        },
        textures,undefined,codeOptimizer
      );
    }
    return buildSavedSessionRunnableApp(mod, textures,undefined,codeOptimizer);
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
    textures,codeOptimizer,
  });
}
