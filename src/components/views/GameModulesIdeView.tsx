import {useGameUpdateFocus} from '../notifications/gameUpdateFocus';
import {EditorPublicationAction} from '../ide/EditorPublicationAction';
import { IdePaneSwitcher, type IdePane } from '../ide/IdePaneSwitcher';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  Keyboard,
  Layers,
  Maximize2,
  PackageCheck,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { ITEM_TYPE_CATALOG } from '../../data/seedStudySet';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import {
  type GameIdePolicy,
  STANDARD_STUDY_IDE_POLICY,
  tryGetGameIdePolicy,
  validateModuleAuthoringSupportedTypes,
} from '../../engine/gameIdePolicy';
import {
  filterModulesByIntegrationType,
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from '../../engine/gameIntegrationTypes';
import {
  createDraftSnapshotFromModule,
  getDirtyFilePaths,
  isCurrentGameDraftOperation,
  isGameProjectDraftDirty,
  serializeGameProjectDraft,
  type GameDraftOperationToken,
  type GameProjectDraftSnapshot,
} from '../../engine/gameProjectDraft';
import { collectAllFolderPaths, type DroppedFolderEntryInput } from '../../engine/ideHelpers';
import {
  getDefaultEntryFilePath,
  normalizeProjectFiles,
} from '../../engine/multiFileBundler';
import { MAX_PORTABLE_GAME_BYTES, PORTABLE_GAME_SUFFIX } from '../../engine/portableGamePackage';
import {
  localEngineForProject,
  LOCAL_ENGINE_LABELS,
} from '../../engine/runtime/localEngineProject';
import { validateRunnableTextureApp } from '../../engine/runnableTextureApp';
import { MAX_RUNNABLE_APP_BYTES, parseRunnableAppHtml } from '../../engine/runnableAppBuilder';
import { readSessionRunnableFile } from '../../engine/runtime/sessionRunnableImport';
import {
  parseSessionRequirements,
  sessionRequirementsFromPresetId,
  sessionRequirementsToPresetId,
  type SessionProgressionPresetId,
} from '../../engine/runtime/sessionCompatibility';
import {
  createEmptyIdeProjectTree,
  mutateSharedIdeFileTree,
  validateProjectTreeForSaveOrRun,
  validateSharedIdeProjectDiagnostics,
  type SharedIdeProjectAction,
} from '../../engine/sharedIdeProject';
import {
  buildCategorySampleRunnableHtml,
  buildEditableModuleJsonPayload,
  buildSavedCategoryRunnableHtml,
  prepareGithubFolderImport,
  prepareGithubFolderPull,
  prepareGithubImportedAssets,
  saveCategorySourceModule,
  type ParsedEditableModuleJson,
  type PreparedGithubFolderImport,
} from '../../engine/sharedIdeTransfers';
import { inspectLocalProjectDependencies } from '../../engine/runtime/localEngineProject';
import type { PackageDependencyLock } from '../../engine/runtime/universal/moduleGraphResolver';
import {
  sameProjectSaveToken,
  type ProjectAssetSaveToken,
  type StudyRepository,
} from '../../persistence/repository';
import { LIBRARY_BACKUP_LIMITS } from '../../services/libraryBackupService';
import { IdeDependencyDetailsBar } from '../ide/IdeDependencyDetailsBar';
import { prepareNativeWebGlPreviewAssets } from '../../engine/runtime/nativeWebGlPreview';
import { prepareSessionAssetCandidate } from '../../engine/runtime/sessionAssetPreparation';
import { SESSION_ASSET_LIMITS } from '../../engine/runtime/sessionAssetInspection.js';
import { evaluateProjectResourceDiagnostics } from '../../engine/runtime/universal/resourceBudget';
import type { FolderImport } from '../../services/githubFolderImport';
import { buildOfflinePackageZipBlob, triggerBlobDownload } from '../../engine/runtime/offlinePackageArchive';
import { triggerHtmlDownload, triggerJsonDownload } from '../../services/studyService';
import {
  isActiveStudyItemType,
  type CanonicalStudyItem,
  type GameFrameworkId,
  type GameModuleFile,
  type GameModuleRecord,
  type SessionRequirements,
  type StudyItemType,
  type StudySetWithItems,
} from '../../types/study';
import { type IdeConsoleEntry } from '../games/GeneralModuleGames';
import type { GameDevicePreset } from '../games/gameViewport';
import { AiPromptGuideModal } from '../ide/AiPromptGuideModal';
import { CodeEditorPane } from '../ide/CodeEditorPane';
import { FileExplorer } from '../ide/FileExplorer';
import { splitLocalProjectEntries } from '../../engine/localProjectImport';
import { DraftTexturePanel } from '../ide/DraftTexturePanel';
import { ModelConversionModal, type ApprovedModelConversion } from '../ide/ModelConversionModal';
import {
  convertAndMergeAuthoringModels,
  inspectBatchForUniversalAndModels,
  type PendingModelConversionCandidate,
  type PreparationStage,
} from '../../engine/runtime/assets/candidatePreparation';
import {
  DRAFT_TEXTURE_LIMITS,
  EMPTY_DRAFT_TEXTURES,
  readDraftCategoryAsset,
} from '../../engine/runtime/draftTextureAssets';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { validateUniversalAssetBytes } from '../../engine/runtime/assets/assetFormatRegistry';
import {
  prepareUniversalProjectAssets,
  type UniversalDraftAsset,
} from '../../engine/runtime/assets/universalSessionDraft';
import {
  encodeSessionProjectTransfer,
  encodeUniversalProjectTransfer,
  parseSessionProjectTransfer,
  MAX_SESSION_PROJECT_TRANSFER_BYTES,
} from '../../engine/runtime/sessionProjectTransfer';
import { GameModuleLibrary } from '../ide/GameModuleLibrary';
import { GameSetupStepper, GameSetupSteps, type IdeStep } from '../ide/GameSetupSteps';
import { GameWorkspaceHeader } from '../ide/GameWorkspaceHeader';
import { StudyItemSupportPicker } from '../ide/StudyItemSupportPicker';
import { AdventureAuthoringWorkspace } from '../ide/AdventureAuthoringWorkspace';
import { IndependentAuthoringWorkspace } from '../ide/IndependentAuthoringWorkspace';
import { GithubPushModal, type GithubPushAsset } from '../ide/GithubPushModal';
import { GithubRepoImportModal } from '../ide/GithubRepoImportModal';
import { IdeConsolePanel } from '../ide/IdeConsolePanel';
import { IdeQuickOpenModal } from '../ide/IdeQuickOpenModal';
import { IdeShortcutsModal } from '../ide/IdeShortcutsModal';
import { LiveTestWindow, type LiveTestMode } from '../ide/LiveTestWindow';
import {
  RecoveryConflictError,
  releaseDraftAssetDigests,
  registerRecoveryFlushHandler,
  type StagedDraftAssetRef,
} from '../../persistence/recoveryStore';
import {
  buildGameIdeDraftActivityId,
  captureModuleSaveTokenString,
  deleteGameIdeDraftCheckpoint,
  findLatestCategoryIdeDraft,
  loadGameIdeDraftCheckpoint,
  saveGameIdeDraftCheckpoint,
  stageIdeDraftAssetsToCas,
  type GameIdeDraftCheckpointState,
  type RecoveredIdeDraftBundle,
} from '../../services/ideDraftRecovery';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getItemSummaryText, getItemTypeLabel } from '../ui/ItemTypeIcon';

export interface GameModulesIdeViewProps {
  owner: string;
  integrationType: GameIntegrationType;
  modules: GameModuleRecord[];
  sets: StudySetWithItems[];
  repo: StudyRepository;
  routeGameId?: string;
  onSelectGameRoute?: (gameId: string | undefined) => void;
  onModulesChanged: () => void;
  registerNavigationGuard?: (guard: ((onProceed: () => void) => void) | null) => void;
  onReturnToSafeCategory?: () => void;
  onPlayAdventure?: (mod: GameModuleRecord) => void;
  onPlayIndependent?: (mod: GameModuleRecord) => void;
}

const EMPTY_UNIVERSAL_ASSETS: readonly UniversalDraftAsset[] = [];

type PendingTransition =
  | { type: 'load_module'; mod: GameModuleRecord }
  | { type: 'new_module' }
  | { type: 'reset_starter' }
  | { type: 'open_github_import' }
  | { type: 'import_module_json'; parsed: ParsedEditableModuleJson }
  | { type: 'workspace_callback'; callback: () => void };

function buildInitialProjectFromStored(
  policy: GameIdePolicy,
  mod: GameModuleRecord,
  supportedTypesOverride?: StudyItemType[]
): {
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  entryFile: string;
  files: GameModuleFile[];
} {
  const framework = policy.frameworks.some((fw) => fw.id === mod.framework)
    ? mod.framework
    : policy.defaultFramework;
  const supportedTypes =
    supportedTypesOverride && supportedTypesOverride.length > 0
      ? [...supportedTypesOverride]
      : policy.inspectStoredModuleForEditing(mod).supportedTypes;

  if (mod.files && mod.files.length > 0) {
    if (policy.id === 'study_session') {
      const entry =
        mod.entry_file && mod.files.some((f) => f.path === mod.entry_file)
          ? mod.entry_file
          : mod.files[0].path;
      return {
        framework,
        supportedTypes,
        entryFile: entry,
        files: mod.files.map((f) => ({ path: f.path, content: f.content })),
      };
    }
    const normalized = normalizeProjectFiles(
      framework,
      mod.files,
      mod.entry_file,
      mod.source_code
    );
    return {
      framework,
      supportedTypes,
      entryFile: normalized.entryFile,
      files: normalized.files,
    };
  }
  if (mod.source_code.trim().length > 0) {
    const defaultEntry = getDefaultEntryFilePath(framework);
    return {
      framework,
      supportedTypes,
      entryFile: defaultEntry,
      files: [{ path: defaultEntry, content: mod.source_code }],
    };
  }
  return {
    framework,
    supportedTypes,
    entryFile: '',
    files: [],
  };
}

function buildEmptyWizardBaseline(policy: GameIdePolicy): {
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  name: string;
  bundleName: string;
  description: string;
  installed: boolean;
  entryFile: string;
  files: GameModuleFile[];
  sessionRequirements: SessionRequirements | undefined;
  snapshot: GameProjectDraftSnapshot;
} {
  const defaultTypes = [...policy.defaultSupportedTypes];
  const emptyTree = createEmptyIdeProjectTree(policy.defaultFramework);
  const initialInstalled = policy.id === 'standard_study';
  const snapshot: GameProjectDraftSnapshot = {
    integrationType: policy.id,
    projectId: undefined,
    name: policy.defaultModuleName,
    bundleName: policy.defaultBundleName,
    description: policy.defaultDescription,
    framework: policy.defaultFramework,
    supportedTypes: defaultTypes,
    installed: initialInstalled,
    entryFile: emptyTree.entryFile,
    files: [],
    ...(policy.id === 'study_session' ? { sessionRequirements: undefined } : {}),
  };
  return {
    framework: policy.defaultFramework,
    supportedTypes: defaultTypes,
    name: policy.defaultModuleName,
    bundleName: policy.defaultBundleName,
    description: policy.defaultDescription,
    installed: initialInstalled,
    entryFile: emptyTree.entryFile,
    files: [],
    sessionRequirements: undefined,
    snapshot,
  };
}

export function GameModulesIdeView(props: GameModulesIdeViewProps) {
  if (
    props.integrationType === 'study_adventure' &&
    isIntegrationTypeEnabled('study_adventure')
  ) {
    return <AdventureGameModulesIdeView {...props} />;
  }
  if (props.integrationType === 'independent' && isIntegrationTypeEnabled('independent')) {
    return <IndependentGameModulesIdeView {...props} />;
  }
  return <SharedGameModulesIdeView key={props.integrationType} {...props} />;
}

export function SessionGameModulesIdeView(props: GameModulesIdeViewProps) {
  return <SharedGameModulesIdeView key="study_session" {...props} integrationType="study_session" />;
}

export function AdventureGameModulesIdeView(props: GameModulesIdeViewProps) {
  return (
    <div className="app-mobile-page mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 space-y-4">
      <AdventureAuthoringWorkspace
        key="study_adventure"
        owner={props.owner}
        repo={props.repo}
        routeGameId={props.routeGameId}
        onSelectGameRoute={props.onSelectGameRoute}
        onModulesChanged={props.onModulesChanged}
        registerNavigationGuard={props.registerNavigationGuard}
        onPlayAdventure={props.onPlayAdventure}
        onPlayIndependent={props.onPlayIndependent}
        sharedWorkspace
      />
    </div>
  );
}

export function IndependentGameModulesIdeView(props: GameModulesIdeViewProps) {
  return (
    <div className="app-mobile-page mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 space-y-4">
      <IndependentAuthoringWorkspace
        key="independent"
        owner={props.owner}
        repo={props.repo}
        routeGameId={props.routeGameId}
        onSelectGameRoute={props.onSelectGameRoute}
        onModulesChanged={props.onModulesChanged}
        registerNavigationGuard={props.registerNavigationGuard}
        onPlayIndependent={props.onPlayIndependent}
        onPlayAdventure={props.onPlayAdventure}
        sharedWorkspace
      />
    </div>
  );
}

function SharedGameModulesIdeView({
  onPlayAdventure,
  onPlayIndependent,
  owner,
  integrationType,
  modules,
  sets,
  repo,
  routeGameId,
  onSelectGameRoute,
  onModulesChanged,
  registerNavigationGuard,
  onReturnToSafeCategory,
}: GameModulesIdeViewProps) {
  const policyResult = useMemo(() => tryGetGameIdePolicy(integrationType), [integrationType]);
  const policy = policyResult.ok ? policyResult.policy : STANDARD_STUDY_IDE_POLICY;

  const [repoRefreshTick, setRepoRefreshTick] = useState(0);
  const bumpModulesRefresh = useCallback(() => {
    setRepoRefreshTick((t) => t + 1);
    onModulesChanged();
  }, [onModulesChanged]);

  const categoryModules = useMemo(() => {
    if (!policyResult.ok) return [];
    if (policyResult.policy.id === 'study_session') {
      const fromRepo = [
        ...repo.listSessionSourceProjects(),
        ...repo.listSessionRunnableProjects(),
      ];
      if (fromRepo.length > 0) return fromRepo;
    }
    return filterModulesByIntegrationType(modules, policyResult.policy.id);
  }, [modules, policyResult, repo, repoRefreshTick]);

  const customModules = useMemo(
    () => categoryModules.filter((m) => !m.is_builtin),
    [categoryModules]
  );
  const protectedAssetIds = useMemo(
    () => new Set(repo.listAssetBearingModuleIds()),
    [repo, modules, repoRefreshTick]
  );
  const editableSourceModules = useMemo(
    () => categoryModules.filter((m) => !m.is_builtin && !m.is_compiled_app),
    [categoryModules]
  );

  const initialBootstrap = useMemo(() => {
    const firstCompatible = editableSourceModules.find(
      (mod) =>
        !protectedAssetIds.has(mod.id) && policy.inspectStoredModuleForEditing(mod).compatible
    );
    if (firstCompatible) {
      const proj = buildInitialProjectFromStored(policy, firstCompatible);
      return {
        ideStep: 'code' as IdeStep,
        editingId: firstCompatible.id,
        framework: proj.framework,
        name: firstCompatible.name,
        bundleName: firstCompatible.bundle_name ?? '',
        description: firstCompatible.description,
        supportedTypes: proj.supportedTypes,
        sessionRequirements: firstCompatible.session_requirements,
        installed: firstCompatible.installed,
        entryFile: proj.entryFile,
        files: proj.files,
        persistedDraft: createDraftSnapshotFromModule(firstCompatible) as GameProjectDraftSnapshot | null,
      };
    }
    const wizard = buildEmptyWizardBaseline(policy);
    return {
      ideStep: 'types' as IdeStep,
      editingId: undefined,
      framework: wizard.framework,
      name: wizard.name,
      bundleName: wizard.bundleName,
      description: wizard.description,
      supportedTypes: wizard.supportedTypes,
      sessionRequirements: wizard.sessionRequirements,
      installed: wizard.installed,
      entryFile: wizard.entryFile,
      files: wizard.files,
      persistedDraft: wizard.snapshot as GameProjectDraftSnapshot | null,
    };
  }, []);

  const [tab, setTab] = useState<'modules' | 'ide'>('modules');
  const updateFocus = useGameUpdateFocus();
  useEffect(() => {
    if (updateFocus) setTab('modules');
  }, [updateFocus]);
  const [ideStep, setIdeStep] = useState<IdeStep>(initialBootstrap.ideStep);
  const [editingId, setEditingId] = useState<string | undefined>(initialBootstrap.editingId);
  const [framework, setFramework] = useState<GameFrameworkId>(initialBootstrap.framework);
  const [name, setName] = useState<string>(initialBootstrap.name);
  const [bundleName, setBundleName] = useState<string>(initialBootstrap.bundleName);
  const [description, setDescription] = useState<string>(initialBootstrap.description);
  const [supportedTypes, setSupportedTypes] = useState<StudyItemType[]>(
    initialBootstrap.supportedTypes
  );
  const [sessionRequirements, setSessionRequirements] = useState<SessionRequirements | undefined>(
    initialBootstrap.sessionRequirements
  );
  const [installed, setInstalled] = useState<boolean>(initialBootstrap.installed);

  const [files, setFiles] = useState<GameModuleFile[]>(initialBootstrap.files);
  const [draftTextures, setDraftTextures] = useState<readonly PreparedCandidateAsset[]>(
    EMPTY_DRAFT_TEXTURES
  );
  const [universalDraftAssets, setUniversalDraftAssets] = useState<readonly UniversalDraftAsset[]>(
    EMPTY_UNIVERSAL_ASSETS
  );
  const [textureBusy, setTextureBusy] = useState(false);
  const textureReadRef = useRef<GameDraftOperationToken | null>(null);
  const projectTokenRef = useRef<ProjectAssetSaveToken | null>(
    initialBootstrap.editingId ? repo.getProjectAssetSaveToken(initialBootstrap.editingId) : null
  );
  const saveBusyRef = useRef(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const deleteTokenRef = useRef<ProjectAssetSaveToken | null>(null);
  const [explicitFolders, setExplicitFolders] = useState<string[]>(() =>
    collectAllFolderPaths(initialBootstrap.files)
  );
  const [entryFile, setEntryFile] = useState<string>(initialBootstrap.entryFile);
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    initialBootstrap.files.map((f) => f.path)
  );
  const [activeFilePath, setActiveFilePath] = useState<string>(initialBootstrap.entryFile);
  const [selectedAssetPath, setSelectedAssetPath] = useState<string | null>(null);
  const [persistedDraft, setPersistedDraft] = useState<GameProjectDraftSnapshot | null>(
    initialBootstrap.persistedDraft
  );

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'problems' | 'console'>('problems');
  const [consoleEntries, setConsoleEntries] = useState<IdeConsoleEntry[]>([]);

  const [mobilePane, setMobilePane] = useState<IdePane>(() => initialBootstrap.files.length ? 'editor' : 'files');
  const [sidebarTab, setSidebarTab] = useState<'explorer' | 'search'>('explorer');
  const [searchFocusTick, setSearchFocusTick] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [workbenchLayout, setWorkbenchLayout] = useState<'explorer-code' | 'focus-code'>(
    'explorer-code'
  );
  const [liveTestMode, setLiveTestMode] = useState<LiveTestMode>('window');
  const [liveTestWindowOpen, setLiveTestWindowOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [liveTestMinimized, setLiveTestMinimized] = useState(false);
  const [stageViewport, setStageViewport] = useState<GameDevicePreset>('full');
  const [liveTestCustomSize, setLiveTestCustomSize] = useState({ width: 390, height: 844 });
  const [autoRunLive, setAutoRunLive] = useState(true);
  const [committedPreview, setCommittedPreview] = useState<{
    files: GameModuleFile[];
    entryFile: string;
    framework: GameFrameworkId;
    textures?: readonly PreparedCandidateAsset[];
    universalAssets?: readonly UniversalDraftAsset[];
  }>(() => ({
    files: initialBootstrap.files,
    entryFile: initialBootstrap.entryFile,
    framework: initialBootstrap.framework,
  }));
  const [jumpToLineRequest, setJumpToLineRequest] = useState<{
    filePath: string;
    line: number;
    tick: number;
  } | null>(null);

  const primaryType: StudyItemType = supportedTypes[0] ?? policy.defaultSupportedType;
  const [testRunTick, setTestRunTick] = useState(0);
  const [selectedTestSource, setSelectedTestSource] = useState<string>(
    () => `sample_${primaryType}`
  );
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [pendingDraftRecovery, setPendingDraftRecovery] =
    useState<RecoveredIdeDraftBundle | null>(null);
  const [draftConflictError, setDraftConflictError] = useState<string | null>(null);
  const checkpointRevisionRef = useRef<number | undefined>(undefined);
  const checkpointWriteRef = useRef<Promise<void>|null>(null);
  const checkpointDiscardingRef = useRef(false);
  const checkpointEpochRef = useRef(0);
  const baselineUpdatedAtRef = useRef<string | null>(
    initialBootstrap.editingId
      ? editableSourceModules.find((m) => m.id === initialBootstrap.editingId)?.updated_at ?? null
      : null
  );
  const baselineSaveTokenRef = useRef<string | null>(
    captureModuleSaveTokenString(repo, initialBootstrap.editingId)
  );
  const stagedRefCacheRef = useRef<Map<string, StagedDraftAssetRef>>(new Map());
  const checkpointTimerRef = useRef<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [preparationStage, setPreparationStage] = useState<PreparationStage | null>(null);
  const [pendingModelConversions, setPendingModelConversions] = useState<
    readonly PendingModelConversionCandidate[]
  >([]);
  const [modelConversionError, setModelConversionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GameModuleRecord | null>(null);
  const [retainRunnableOnDelete, setRetainRunnableOnDelete] = useState(false);
  const [legacyEditTarget, setLegacyEditTarget] = useState<{
    mod: GameModuleRecord;
    warningMessage: string;
  } | null>(null);
  const [pendingTransition, setPendingTransition] = useState<PendingTransition | null>(null);
  const [isSavingTransition, setIsSavingTransition] = useState(false);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [pendingGithubSessionConfirm, setPendingGithubSessionConfirm] = useState<{
    prepared: PreparedGithubFolderImport;
    name: string;
    supportedTypes: StudyItemType[];
    sessionRequirements: SessionRequirements | undefined;
    error: string | null;
  } | null>(null);
  const [githubConfirmSaving,setGithubConfirmSaving]=useState(false);
  const githubConfirmSavingRef=useRef(false);
  const [githubPullTarget, setGithubPullTarget] = useState<{
    epoch: number;
    id: string | undefined;
    files: GameModuleFile[];
    entryFile: string;
    framework: GameFrameworkId;
    assets: ReadonlyArray<{ path: string; sha256: string }>;
  } | null>(null);
  const [githubPushFiles, setGithubPushFiles] = useState<{
    files: GameModuleFile[];
    assets: GithubPushAsset[];
    dependencyLock?: PackageDependencyLock;
  } | null>(null);

  const contextEpochRef = useRef(0);
  const [projectEpoch, setProjectEpoch] = useState(0);
  const fileImportRequestRef = useRef(0);
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      contextEpochRef.current += 1;
      fileImportRequestRef.current += 1;
    };
  }, []);
  const previousPolicyIdRef = useRef<GameIntegrationType | null>(
    policyResult.ok ? policyResult.policy.id : null
  );

  const currentDraftSnapshot: GameProjectDraftSnapshot = useMemo(
    () => ({
      integrationType: policy.id,
      projectId: editingId,
      name,
      bundleName,
      description,
      framework,
      supportedTypes: [...supportedTypes],
      installed,
      entryFile,
      files: files.map((f) => ({ path: f.path, content: f.content })),
      assets: (universalDraftAssets.length > 0 ? universalDraftAssets : draftTextures).map(
        (a) => a.descriptor
      ),
      ...(policy.id === 'study_session' && sessionRequirements
        ? { sessionRequirements: parseSessionRequirements(sessionRequirements) }
        : {}),
    }),
    [
      policy.id,
      editingId,
      name,
      bundleName,
      description,
      framework,
      supportedTypes,
      installed,
      entryFile,
      files,
      draftTextures,
      universalDraftAssets,
      sessionRequirements,
    ]
  );

  const useUniversalAssets =
    policy.capabilities.binaryAssets &&
    framework === 'vanilla' &&
    !projectTokenRef.current?.assetRevision;
  const explorerResourceAssets = useMemo<readonly UniversalDraftAsset[]>(() => {
    if (useUniversalAssets) return universalDraftAssets;
    return draftTextures.map((asset) => {
      const cap =
        asset.descriptor.mediaType === 'model/gltf-binary'
          ? { mimeType: 'model/gltf-binary', category: 'model' as const }
          : { mimeType: asset.descriptor.mediaType, category: 'image' as const };
      return {
        descriptor: {
          path: asset.descriptor.path,
          mimeType: cap.mimeType,
          category: cap.category,
          byteLength: asset.descriptor.byteLength,
          sha256: asset.descriptor.sha256,
          referencedPaths: [],
        },
        bytes: asset.bytes,
      };
    });
  }, [useUniversalAssets, universalDraftAssets, draftTextures]);
  const selectedResourceAsset = useMemo(
    () => explorerResourceAssets.find((a) => a.descriptor.path === selectedAssetPath) ?? null,
    [explorerResourceAssets, selectedAssetPath]
  );

  const draftSignature = useMemo(
    () => serializeGameProjectDraft(currentDraftSnapshot),
    [currentDraftSnapshot]
  );
  const draftSignatureRef = useRef(draftSignature);
  draftSignatureRef.current = draftSignature;

  const beginFileImport = (): GameDraftOperationToken => ({
    epoch: contextEpochRef.current,
    request: ++fileImportRequestRef.current,
    draft: draftSignatureRef.current,
  });

  const isFileImportCurrent = (started: GameDraftOperationToken): boolean =>
    mountedRef.current &&
    isCurrentGameDraftOperation(started, {
      epoch: contextEpochRef.current,
      request: fileImportRequestRef.current,
      draft: draftSignatureRef.current,
    });

  const reportStaleFileImport = (started: GameDraftOperationToken) => {
    if (mountedRef.current && fileImportRequestRef.current === started.request) {
      setErrorMessage(
        'The editor changed while reading the file. Reopen the import to continue; your current project was not replaced.'
      );
    }
  };

  const beginExplorerDropImport = () => {
    const started = beginFileImport();
    return async (entries: DroppedFolderEntryInput[]): Promise<string> => {
      if (!isFileImportCurrent(started)) throw new Error('The editor changed during import. No files were applied.');
      if (textureReadRef.current || saveBusyRef.current) throw new Error('Another project operation is in progress.');
      const { textEntries, resourceItems, declaredEntry } = splitLocalProjectEntries(entries);
      if (!textEntries.some(e => !e.isDir) && resourceItems.length === 0) throw new Error('No supported files were selected.');
      textureReadRef.current = started;
      setTextureBusy(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const currentTree = { framework, files, folders: explicitFolders, tabs: openTabs, active: activeFilePath, entryFile };
        const result = textEntries.some(e => !e.isDir)
          ? mutateSharedIdeFileTree(currentTree, { kind: 'import', entries: textEntries }, policy.filePolicy)
          : { ok: true as const, tree: currentTree, importedFilesCount: 0, skippedPaths: [] as string[] };
        if (!result.ok) throw new Error(result.error);
        const nextTree = result.tree;
        if (!entryFile && declaredEntry) {
          if (!nextTree.files.some(f => f.path === declaredEntry) || !policy.filePolicy.isAllowedEntryPath(framework, declaredEntry)) {
            throw new Error('The declared game entry is missing or unsupported.');
          }
          nextTree.entryFile = declaredEntry;
          nextTree.active = declaredEntry;
          nextTree.tabs = Array.from(new Set([...nextTree.tabs, declaredEntry]));
        }
        let nextUniversal = universalDraftAssets;
        let nextTextures = draftTextures;
        let pendingReviews: readonly PendingModelConversionCandidate[] = [];
        const sourcePaths = nextTree.files.map(f => f.path);
        const sourceLower = new Set(sourcePaths.map(p => p.toLowerCase()));
        if ([...universalDraftAssets, ...draftTextures].some(a => sourceLower.has(a.descriptor.path.toLowerCase()))) {
          throw new Error('A source file conflicts with an existing asset path.');
        }
        if (resourceItems.length) {
          if (!policy.capabilities.binaryAssets || framework !== 'vanilla') throw new Error('This project does not support binary assets.');
          if (useUniversalAssets) {
            const inspected = await inspectBatchForUniversalAndModels({
              sourcePaths,
              existing: universalDraftAssets,
              items: resourceItems,
              strictSessionGlb: policy.id === 'study_session',
              onStageChange: (stage) => {
                if (mountedRef.current && textureReadRef.current === started) {
                  setPreparationStage(stage);
                }
              },
            });
            nextUniversal = inspected.nextDirectAssets;
            pendingReviews = inspected.pendingReviews;
          } else {
            const source = { ...draftPreviewModule, files: nextTree.files, entry_file: nextTree.entryFile, source_code: nextTree.files.find(f => f.path === nextTree.entryFile)?.content ?? '' };
            for (const item of resourceItems) nextTextures = await readDraftCategoryAsset(source, nextTextures, item.path, item.file);
          }
        }
        if (textureReadRef.current !== started || !isFileImportCurrent(started)) throw new Error('The editor changed during import. No files were applied.');
        const count = result.importedFilesCount ?? 0;
        const skipped = result.skippedPaths?.length ?? 0;
        if (!count && !resourceItems.length) throw new Error('No supported files were imported.');
        setFiles(nextTree.files);
        setExplicitFolders(nextTree.folders);
        setOpenTabs(nextTree.tabs);
        setActiveFilePath(nextTree.active);
        setEntryFile(nextTree.entryFile);
        setSelectedAssetPath(null);
        setUniversalDraftAssets(nextUniversal);
        setDraftTextures(nextTextures);
        setInstalled(false);
        if (pendingReviews.length > 0) {
          setPendingModelConversions(pendingReviews);
          setModelConversionError(null);
        }
        if (autoRunLive) {
          setCommittedPreview({ files: nextTree.files, entryFile: nextTree.entryFile, framework, textures: nextTextures, universalAssets: nextUniversal });
          setTestRunTick(t => t + 1);
        }
        const attachedCount = resourceItems.length - pendingReviews.length;
        const message =
          `Imported ${count} source file(s) and ${attachedCount} direct asset(s).` +
          (pendingReviews.length ? ` ${pendingReviews.length} 3D model(s) awaiting conversion review.` : '') +
          (skipped ? ` ${skipped} unsupported file(s) skipped.` : '') +
          ' Save Module to keep changes.';
        setStatusMessage(message);
        return message;
      } finally {
        if (textureReadRef.current === started) {
          textureReadRef.current = null;
          if (mountedRef.current) setTextureBusy(false);
        }
      }
    };
  };

  const isDraftDirty = useMemo(
    () =>
      policyResult.ok
        ? textureBusy || saveBusy || isGameProjectDraftDirty(currentDraftSnapshot, persistedDraft)
        : false,
    [policyResult.ok, currentDraftSnapshot, persistedDraft, textureBusy, saveBusy]
  );

  const isDraftDirtyRef = useRef(isDraftDirty);
  isDraftDirtyRef.current = isDraftDirty;

  const latestIdeStateRef = useRef<{
    editingId: string | undefined;
    name: string;
    bundleName: string;
    description: string;
    framework: GameFrameworkId;
    supportedTypes: StudyItemType[];
    installed: boolean;
    sessionRequirements: SessionRequirements | undefined;
    entryFile: string;
    files: GameModuleFile[];
    explicitFolders: string[];
    openTabs: string[];
    activeFilePath: string;
    ideStep: IdeStep;
    tab: 'modules' | 'ide';
    workbenchLayout: 'explorer-code' | 'focus-code';
    selectedAssetPath: string | null;
    draftTextures: readonly PreparedCandidateAsset[];
    universalDraftAssets: readonly UniversalDraftAsset[];
    liveTestMode: LiveTestMode;
    liveTestWindowOpen: boolean;
    liveTestMinimized: boolean;
    stageViewport: GameDevicePreset;
    liveTestCustomSize: { width: number; height: number };
    autoRunLive: boolean;
    selectedTestSource: string;
  } | null>(null);
  latestIdeStateRef.current = {
    editingId,
    name,
    bundleName,
    description,
    framework,
    supportedTypes,
    installed,
    sessionRequirements,
    entryFile,
    files,
    explicitFolders,
    openTabs,
    activeFilePath,
    ideStep,
    tab,
    workbenchLayout,
    selectedAssetPath,
    draftTextures,
    universalDraftAssets,
    liveTestMode,
    liveTestWindowOpen,
    liveTestMinimized,
    stageViewport,
    liveTestCustomSize,
    autoRunLive,
    selectedTestSource,
  };

  const applyRecoveredDraftBundle = useCallback(
    (bundle: RecoveredIdeDraftBundle) => {
      const s = bundle.state;
      const savedMod = s.projectId
        ? categoryModules.find((m) => m.id === s.projectId && !m.is_compiled_app) ?? null
        : null;
      contextEpochRef.current += 1;
      setProjectEpoch(contextEpochRef.current);
      textureReadRef.current = null;
      fileImportRequestRef.current += 1;
      setTextureBusy(false);

      const resolvedProjectId = savedMod ? savedMod.id : undefined;
      setEditingId(resolvedProjectId);
      projectTokenRef.current = resolvedProjectId
        ? repo.getProjectAssetSaveToken(resolvedProjectId)
        : null;
      baselineUpdatedAtRef.current = savedMod?.updated_at ?? s.baselineUpdatedAt;
      baselineSaveTokenRef.current = resolvedProjectId
        ? captureModuleSaveTokenString(repo, resolvedProjectId)
        : s.baselineSaveToken;
      checkpointRevisionRef.current = bundle.checkpoint.revision;

      setFramework(s.framework);
      setName(s.name);
      setBundleName(s.bundleName);
      setDescription(s.description);
      setSupportedTypes([...s.supportedTypes]);
      setSessionRequirements(s.sessionRequirements);
      setInstalled(s.installed);
      setEntryFile(s.entryFile);
      setFiles(s.files.map((f) => ({ ...f })));
      setExplicitFolders(
        s.explicitFolders.length > 0 ? s.explicitFolders : collectAllFolderPaths(s.files)
      );
      setOpenTabs(s.openTabs.length > 0 ? s.openTabs : s.files.map((f) => f.path));
      setActiveFilePath(s.activeFilePath || s.entryFile || s.files[0]?.path || '');
      setSelectedAssetPath(s.selectedAssetPath ?? null);
      setDraftTextures(bundle.legacyTextures);
      setUniversalDraftAssets(bundle.universalAssets);
      setIdeStep(s.ideStep);
      setWorkbenchLayout(s.workbenchLayout ?? 'explorer-code');
      setTab('ide');

      if (s.liveTest.mode) setLiveTestMode(s.liveTest.mode);
      if (typeof s.liveTest.windowOpen === 'boolean') {
        setLiveTestWindowOpen(s.liveTest.windowOpen);
      }
      if (typeof s.liveTest.windowMinimized === 'boolean') {
        setLiveTestMinimized(s.liveTest.windowMinimized);
      }
      if (s.liveTest.stageViewport) setStageViewport(s.liveTest.stageViewport);
      if (s.liveTest.customSize) setLiveTestCustomSize(s.liveTest.customSize);
      if (typeof s.liveTest.autoRunLive === 'boolean') {
        setAutoRunLive(s.liveTest.autoRunLive);
      }
      if (s.liveTest.selectedTestSource) {
        setSelectedTestSource(s.liveTest.selectedTestSource);
      }

      setPersistedDraft(
        savedMod
          ? createDraftSnapshotFromModule(savedMod)
          : buildEmptyWizardBaseline(policy).snapshot
      );
      setCommittedPreview({
        files: s.files,
        entryFile: s.entryFile,
        framework: s.framework,
        textures: bundle.legacyTextures,
        universalAssets: bundle.universalAssets,
      });
      setTestRunTick((t) => t + 1);
      setPendingDraftRecovery(null);
      setDraftConflictError(null);
      if (resolvedProjectId) onSelectGameRoute?.(resolvedProjectId);
      if (bundle.missingAssetsError) {
        setErrorMessage(bundle.missingAssetsError);
      } else {
        setErrorMessage(null);
      }
      setStatusMessage(
        bundle.baselineChanged || (s.projectId && !savedMod)
          ? `Recovered unsaved IDE draft for "${s.name}". Note: the saved project in the library changed after this draft was created — review before saving.`
          : `Recovered unsaved IDE draft for "${s.name}". Save Module to commit changes.`
      );
    },
    [categoryModules, policy, repo, onSelectGameRoute]
  );

  const flushIdeDraftCheckpointNow = useCallback(async (strict = false):Promise<void> => {
    if(checkpointDiscardingRef.current){
      if(strict)throw new Error('Draft discard is in progress.');
      return;
    }
    const epoch=checkpointEpochRef.current;
    const previous=checkpointWriteRef.current;
    if(previous){
      await previous.catch(()=>undefined);
      if(epoch!==checkpointEpochRef.current || checkpointDiscardingRef.current){
        if(strict)throw new Error('The editor changed while protecting its draft.');
        return;
      }
      return flushIdeDraftCheckpointNow(strict);
    }
    if (
      !recoveryReady ||
      pendingDraftRecovery ||
      !policyResult.ok ||
      saveBusyRef.current ||
      textureReadRef.current
    ) {
      if (strict) throw new Error('Resolve pending game editor operations before restarting.');
      return;
    }
    if (!isDraftDirtyRef.current) return;
    const cur = latestIdeStateRef.current;
    if (!cur) {
      if (strict) throw new Error('Game editor draft is not ready.');
      return;
    }
    const write=(async()=>{
    try {
      const expectedRevision = checkpointRevisionRef.current ?? 0;
      const baselineUpdatedAt=baselineUpdatedAtRef.current;
      const baselineSaveToken=baselineSaveTokenRef.current;
      const staged = await stageIdeDraftAssetsToCas({
        ownerId: owner,
        integrationType: policy.id,
        projectId: cur.editingId ?? null,
        repo,
        universalAssets: cur.universalDraftAssets,
        legacyTextures: cur.draftTextures,
        cachedRefsBySha: stagedRefCacheRef.current,
      });
      if(epoch!==checkpointEpochRef.current){
        await releaseDraftAssetDigests(owner,staged.leaseKey);
        throw new Error('The editor changed before the draft was saved.');
      }
      const checkpointState: GameIdeDraftCheckpointState = {
        integrationType: policy.id,
        projectId: cur.editingId ?? null,
        name: cur.name,
        bundleName: cur.bundleName,
        description: cur.description,
        framework: cur.framework,
        supportedTypes: [...cur.supportedTypes],
        installed: cur.installed,
        ...(policy.capabilities.sessionRequirements && cur.sessionRequirements
          ? { sessionRequirements: cur.sessionRequirements }
          : {}),
        entryFile: cur.entryFile,
        files: cur.files.map((f) => ({ ...f })),
        explicitFolders: [...cur.explicitFolders],
        openTabs: [...cur.openTabs],
        activeFilePath: cur.activeFilePath,
        ideStep: cur.ideStep,
        tab: cur.tab,
        workbenchLayout: cur.workbenchLayout,
        selectedAssetPath: cur.selectedAssetPath,
        baselineUpdatedAt,
        baselineSaveToken,
        stagedAssets: staged.refs,
        assetLeaseKey: staged.leaseKey,
        liveTest: {
          mode: cur.liveTestMode,
          windowOpen: cur.liveTestWindowOpen,
          windowMinimized: cur.liveTestMinimized,
          stageViewport: cur.stageViewport,
          customSize: cur.liveTestCustomSize,
          autoRunLive: cur.autoRunLive,
          selectedTestSource: cur.selectedTestSource,
        },
        savedAt: Date.now(),
      };
      const saved = await saveGameIdeDraftCheckpoint(
        owner,
        checkpointState,
        expectedRevision
      );
      if (epoch===checkpointEpochRef.current && latestIdeStateRef.current?.editingId===cur.editingId) checkpointRevisionRef.current = saved.revision;
      setDraftConflictError(null);
    } catch (err) {
      setDraftConflictError(err instanceof RecoveryConflictError ? err.message : 'Could not protect the current draft. Keep this editor open and retry.');
      if (strict) throw err;
    }
    })();
    checkpointWriteRef.current=write;
    try{await write;}finally{if(checkpointWriteRef.current===write)checkpointWriteRef.current=null;}
  }, [recoveryReady, pendingDraftRecovery, policyResult.ok, owner, policy, repo]);

  useEffect(() => {
    if (!policyResult.ok) return;
    const key = buildGameIdeDraftActivityId(policy.id, editingId ?? null);
    return registerRecoveryFlushHandler(
      `game_ide_draft:${owner}:${key}`,
      strict => flushIdeDraftCheckpointNow(strict)
    );
  }, [
    policyResult.ok,
    policy.id,
    owner,
    editingId,
    recoveryReady,
    pendingDraftRecovery,
    flushIdeDraftCheckpointNow,
  ]);

  useEffect(() => {
    let active = true;
    if (!policyResult.ok) {
      setRecoveryReady(true);
      return;
    }
    checkpointEpochRef.current++;
    setRecoveryReady(false);
    setPendingDraftRecovery(null);
    checkpointRevisionRef.current = undefined;
    void (async () => {
      try {
        const currentMod = routeGameId
          ? categoryModules.find((m) => m.id === routeGameId) ?? null
          : null;
        const bundle = routeGameId
          ? await loadGameIdeDraftCheckpoint({
              ownerId: owner,
              repo,
              integrationType: policy.id,
              projectId: routeGameId,
              currentModule: currentMod,
            })
          : await findLatestCategoryIdeDraft({
              ownerId: owner,
              repo,
              integrationType: policy.id,
            });
        if (!active) return;
        if (bundle) {
          const savedMod = bundle.state.projectId
            ? categoryModules.find((m) => m.id === bundle.state.projectId) ?? null
            : null;
          const savedBaseline = savedMod
            ? createDraftSnapshotFromModule(savedMod)
            : buildEmptyWizardBaseline(policy).snapshot;
          const bundleSnap: GameProjectDraftSnapshot = {
            integrationType: bundle.state.integrationType,
            projectId: bundle.state.projectId ?? undefined,
            name: bundle.state.name,
            bundleName: bundle.state.bundleName,
            description: bundle.state.description,
            framework: bundle.state.framework,
            supportedTypes: bundle.state.supportedTypes,
            installed: bundle.state.installed,
            entryFile: bundle.state.entryFile,
            files: bundle.state.files,
            assets: (bundle.universalAssets.length > 0
              ? bundle.universalAssets
              : bundle.legacyTextures
            ).map((a) => a.descriptor),
            ...(bundle.state.sessionRequirements
              ? { sessionRequirements: bundle.state.sessionRequirements }
              : {}),
          };
          const hasChanges =
            bundle.state.stagedAssets.length > 0 ||
            isGameProjectDraftDirty(bundleSnap, savedBaseline);
          if (hasChanges) {
            checkpointRevisionRef.current = bundle.checkpoint.revision;
            setPendingDraftRecovery(bundle);
            setRecoveryReady(true);
            return;
          }
        }
      } catch {
        if(active)setDraftConflictError('Saved draft recovery is unavailable. The stored draft has not been removed.');
      } finally {
        if (active) setRecoveryReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [owner, policy.id, policyResult.ok, routeGameId]);

  useEffect(() => {
    if (!policyResult.ok || !recoveryReady || pendingDraftRecovery) return;
    if (!isDraftDirty) {
      if (checkpointTimerRef.current) {
        window.clearTimeout(checkpointTimerRef.current);
        checkpointTimerRef.current = null;
      }
      // Do not race automatic cleanup with a pending write. Saved drafts are
      // removed only by an explicit successful save or a confirmed discard.
      return;
    }
    if (checkpointTimerRef.current) window.clearTimeout(checkpointTimerRef.current);
    checkpointTimerRef.current = window.setTimeout(() => {
      checkpointTimerRef.current = null;
      void flushIdeDraftCheckpointNow();
    }, 450);
    return () => {
      if (checkpointTimerRef.current) {
        window.clearTimeout(checkpointTimerRef.current);
        checkpointTimerRef.current = null;
      }
    };
  }, [
    policyResult.ok,
    policy.id,
    owner,
    editingId,
    recoveryReady,
    pendingDraftRecovery,
    isDraftDirty,
    draftSignature,
    explicitFolders,
    openTabs,
    activeFilePath,
    ideStep,
    tab,
    workbenchLayout,
    selectedAssetPath,
    liveTestMode,
    liveTestWindowOpen,
    liveTestMinimized,
    stageViewport,
    liveTestCustomSize,
    autoRunLive,
    selectedTestSource,
    flushIdeDraftCheckpointNow,
  ]);

  const guardWorkspaceCallback = useCallback((onProceed: () => void) => {
    if (saveBusyRef.current || checkpointWriteRef.current || checkpointDiscardingRef.current) {
      setErrorMessage('A project or recovery save is in progress.');
      return;
    }
    if (!isDraftDirtyRef.current) {
      onProceed();
      return;
    }
    setPendingTransition({ type: 'workspace_callback', callback: onProceed });
  }, []);

  useEffect(() => {
    if (!policyResult.ok) {
      registerNavigationGuard?.(null);
      return;
    }
    registerNavigationGuard?.(guardWorkspaceCallback);
    return () => registerNavigationGuard?.(null);
  }, [policyResult.ok, registerNavigationGuard, guardWorkspaceCallback]);

  useEffect(() => {
    if (!isDraftDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDraftDirty]);

  const applyProjectState = useCallback(
    (
      proj: {
        entryFile: string;
        files: GameModuleFile[];
      },
      nextFramework: GameFrameworkId
    ) => {
      textureReadRef.current = null;
      fileImportRequestRef.current += 1;
      setTextureBusy(false);
      setDraftTextures(EMPTY_DRAFT_TEXTURES);
      setUniversalDraftAssets(EMPTY_UNIVERSAL_ASSETS);
      setSelectedAssetPath(null);
      setFiles(proj.files);
      setExplicitFolders(collectAllFolderPaths(proj.files));
      setEntryFile(proj.entryFile);
      setOpenTabs(proj.files.map((f) => f.path));
      setActiveFilePath(proj.entryFile || proj.files[0]?.path || '');
      setCommittedPreview({
        files: proj.files,
        entryFile: proj.entryFile,
        framework: nextFramework,
      });
      setConsoleEntries([]);
    },
    []
  );

  // Re-initialize only on an actual integration category transition
  useEffect(() => {
    const nextPolicyId = policyResult.ok ? policyResult.policy.id : null;
    if (previousPolicyIdRef.current === nextPolicyId) return;
    previousPolicyIdRef.current = nextPolicyId;
    contextEpochRef.current += 1;
    setProjectEpoch(contextEpochRef.current);
    textureReadRef.current = null;
    setTextureBusy(false);
    setDraftTextures(EMPTY_DRAFT_TEXTURES);
    setUniversalDraftAssets(EMPTY_UNIVERSAL_ASSETS);
    setPendingTransition(null);
    setLegacyEditTarget(null);
    setDeleteTarget(null);
    setGithubModalOpen(false);
    setPendingGithubSessionConfirm(null);
    setGithubPullTarget(null);
    setGithubPushFiles(null);
    setStatusMessage(null);
    setErrorMessage(null);

    if (!policyResult.ok) return;
    const nextPolicy = policyResult.policy;
    const firstCompatible = editableSourceModules.find(
      (mod) =>
        !protectedAssetIds.has(mod.id) &&
        nextPolicy.inspectStoredModuleForEditing(mod).compatible
    );
    if (firstCompatible) {
      const proj = buildInitialProjectFromStored(nextPolicy, firstCompatible);
      setEditingId(firstCompatible.id);
      projectTokenRef.current = repo.getProjectAssetSaveToken(firstCompatible.id);
      setFramework(proj.framework);
      setName(firstCompatible.name);
      setBundleName(firstCompatible.bundle_name ?? '');
      setDescription(firstCompatible.description);
      setSupportedTypes(proj.supportedTypes);
      setSessionRequirements(firstCompatible.session_requirements);
      setInstalled(firstCompatible.installed);
      applyProjectState({ entryFile: proj.entryFile, files: proj.files }, proj.framework);
      setPersistedDraft(createDraftSnapshotFromModule(firstCompatible));
      setSelectedTestSource(`sample_${proj.supportedTypes[0] ?? nextPolicy.defaultSupportedType}`);
      setIdeStep('code');
    } else {
      const wizard = buildEmptyWizardBaseline(nextPolicy);
      setEditingId(undefined);
      projectTokenRef.current = null;
      setFramework(wizard.framework);
      setName(wizard.name);
      setBundleName(wizard.bundleName);
      setDescription(wizard.description);
      setSupportedTypes(wizard.supportedTypes);
      setSessionRequirements(wizard.sessionRequirements);
      setInstalled(wizard.installed);
      applyProjectState({ entryFile: wizard.entryFile, files: wizard.files }, wizard.framework);
      setPersistedDraft(wizard.snapshot);
      setSelectedTestSource(
        `sample_${wizard.supportedTypes[0] ?? nextPolicy.defaultSupportedType}`
      );
      setIdeStep('types');
    }
    setTab(routeGameId ? 'ide' : 'modules');
  }, [policyResult, editableSourceModules, applyProjectState, repo, protectedAssetIds]);

  useEffect(() => {
    if (!routeGameId) return;
    if (editingId === routeGameId && tab === 'ide') return;
    const match = editableSourceModules.find((m) => m.id === routeGameId);
    if (match && !protectedAssetIds.has(match.id)) {
      openModuleCheckingLegacy(match);
    }
  }, [routeGameId]);

  useEffect(() => {
    if (!policyResult.ok || tab !== 'ide' || ideStep !== 'code') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setMobilePane('files');
        setSidebarTab('search');
        setSearchFocusTick((t) => t + 1);
        if (workbenchLayout === 'focus-code') {
          setWorkbenchLayout('explorer-code');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [policyResult.ok, tab, ideStep, workbenchLayout]);

  useEffect(() => {
    if (autoRunLive) {
      setCommittedPreview({
        files,
        entryFile,
        framework,
        textures: draftTextures,
        universalAssets: universalDraftAssets,
      });
    }
  }, [autoRunLive, files, entryFile, framework, draftTextures, universalDraftAssets]);

  const commitLoadModuleIntoIde = useCallback(
    (requested: GameModuleRecord) => {
      if (requested.is_compiled_app || saveBusyRef.current) return;
      const open = (
        mod: GameModuleRecord,
        token: ProjectAssetSaveToken | null,
        textures: readonly PreparedCandidateAsset[],
        universalAssets: readonly UniversalDraftAsset[] = EMPTY_UNIVERSAL_ASSETS
      ) => {
        contextEpochRef.current += 1;
        setProjectEpoch(contextEpochRef.current);
        projectTokenRef.current = token;
        baselineUpdatedAtRef.current = mod.updated_at;
        baselineSaveTokenRef.current = token ? JSON.stringify(token) : captureModuleSaveTokenString(repo, mod.id);
        checkpointRevisionRef.current = undefined;
        setDraftConflictError(null);
        const compat = policy.inspectStoredModuleForEditing(mod);
        const proj = buildInitialProjectFromStored(policy, mod, compat.supportedTypes);
        setEditingId(mod.id);
        setFramework(proj.framework);
        setName(mod.name);
        setBundleName(mod.bundle_name ?? '');
        setDescription(mod.description);
        setSupportedTypes(proj.supportedTypes);
        setSessionRequirements(mod.session_requirements);
        setInstalled(mod.installed);
        applyProjectState(
          {
            entryFile: proj.entryFile,
            files: proj.files,
          },
          proj.framework
        );
        setDraftTextures(textures);
        setUniversalDraftAssets(universalAssets);
        setCommittedPreview({
          files: proj.files,
          entryFile: proj.entryFile,
          framework: proj.framework,
          textures,
          universalAssets,
        });
        setPersistedDraft({
          ...createDraftSnapshotFromModule(mod),
          assets: (universalAssets.length > 0 ? universalAssets : textures).map((a) => a.descriptor),
        });
        setSelectedTestSource(`sample_${proj.supportedTypes[0] ?? policy.defaultSupportedType}`);
        setIdeStep('code');
        if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
          setLiveTestWindowOpen(true);
          setLiveTestMinimized(false);
        }
        setTestRunTick((t) => t + 1);
        setErrorMessage(null);
        setStatusMessage(
          compat.warningMessage
            ? `Opened "${mod.name}" (${proj.supportedTypes
                .map(getItemTypeLabel)
                .join(', ')}). Stored data is unchanged until you Save.`
            : null
        );
        setTab('ide');
        onSelectGameRoute?.(mod.id);
      };

      const token = repo.getProjectAssetSaveToken(requested.id);
      if (!token) {
        setErrorMessage('Saved project no longer exists.');
        return;
      }
      if (!token.assetRevision && !token.universalRevision) {
        const latest =
          policy.id === 'study_session'
            ? repo.getSavedSessionProject(requested.id)
            : repo.listGameModules().find((m) => m.id === requested.id);
        if (latest) open(latest, token, EMPTY_DRAFT_TEXTURES, EMPTY_UNIVERSAL_ASSETS);
        return;
      }
      const started: GameDraftOperationToken = {
        epoch: contextEpochRef.current,
        request: ++fileImportRequestRef.current,
        draft: draftSignatureRef.current,
      };
      textureReadRef.current = started;
      setTextureBusy(true);
      setErrorMessage(null);
      const current = () =>
        mountedRef.current &&
        textureReadRef.current === started &&
        isCurrentGameDraftOperation(started, {
          epoch: contextEpochRef.current,
          request: fileImportRequestRef.current,
          draft: draftSignatureRef.current,
        });
      void (async () => {
        try {
          if (token.universalRevision) {
            const loaded = await repo.readSavedUniversalProjectAssets(requested.id);
            if (!current()) return;
            open(loaded.module, loaded.token, EMPTY_DRAFT_TEXTURES, loaded.assets);
            return;
          }
          const assetBudget =
            policy.id === 'study_session'
              ? SESSION_ASSET_LIMITS.assets
              : DRAFT_TEXTURE_LIMITS.assets;
          const loaded = await repo.readSavedProjectAssets(
            requested.id,
            assetBudget
          );
          if (!loaded.revision) {
            throw new Error('Saved binary revision is missing. Reopen the project.');
          }
          if (policy.id === 'study_session') {
            await prepareSessionAssetCandidate(
              loaded.module,
              loaded.revision.assets,
              loaded.token.assetRevision
            );
          } else {
            await prepareNativeWebGlPreviewAssets(
              loaded.module,
              loaded.revision.assets,
              DRAFT_TEXTURE_LIMITS
            );
          }
          if (!current()) return;
          open(loaded.module, loaded.token, loaded.revision.assets);
        } catch (error) {
          if (current()) {
            setErrorMessage(
              (error instanceof Error ? error.message : 'Unable to open saved textures.') +
                ' Saved assets are preserved; use a complete library backup.'
            );
          }
        } finally {
          if (textureReadRef.current === started) {
            textureReadRef.current = null;
            if (mountedRef.current) setTextureBusy(false);
          }
        }
      })();
    },
    [policy, applyProjectState, repo]
  );

  const openModuleCheckingLegacy = useCallback(
    (mod: GameModuleRecord) => {
      if (mod.is_compiled_app) return;
      const compat = policy.inspectStoredModuleForEditing(mod);
      if (!compat.compatible && compat.warningMessage) {
        setLegacyEditTarget({ mod, warningMessage: compat.warningMessage });
        return;
      }
      commitLoadModuleIntoIde(mod);
    },
    [policy, commitLoadModuleIntoIde]
  );

  const commitStartNewGameWizard = useCallback(() => {
    contextEpochRef.current += 1;
    setProjectEpoch(contextEpochRef.current);
    const wizard = buildEmptyWizardBaseline(policy);
    setEditingId(undefined);
    projectTokenRef.current = null;
    baselineUpdatedAtRef.current = null;
    baselineSaveTokenRef.current = null;
    checkpointRevisionRef.current = undefined;
    setDraftConflictError(null);
    setFramework(wizard.framework);
    setName(wizard.name);
    setBundleName(wizard.bundleName);
    setDescription(wizard.description);
    setSupportedTypes(wizard.supportedTypes);
    setSessionRequirements(wizard.sessionRequirements);
    setInstalled(wizard.installed);
    applyProjectState(
      {
        entryFile: wizard.entryFile,
        files: wizard.files,
      },
      wizard.framework
    );
    setPersistedDraft(wizard.snapshot);
    setSelectedTestSource(`sample_${wizard.supportedTypes[0] ?? policy.defaultSupportedType}`);
    setIdeStep('types');
    setTestRunTick((t) => t + 1);
    setErrorMessage(null);
    setStatusMessage(null);
    setTab('ide');
  }, [policy, applyProjectState]);

  const commitRegenerateProject = useCallback(() => {
    contextEpochRef.current += 1;
    setProjectEpoch(contextEpochRef.current);
    const starter = policy.buildStarterProject(framework, supportedTypes);
    applyProjectState(
      {
        entryFile: starter.entryFile,
        files: starter.files,
      },
      framework
    );
    setTestRunTick((t) => t + 1);
    setErrorMessage(null);
    setStatusMessage(
      `Generated starter project (${starter.files.length} files) for ${getFrameworkInfo(
        framework
      ).name} · ${supportedTypes.map(getItemTypeLabel).join(', ')}.`
    );
  }, [policy, framework, supportedTypes, applyProjectState]);

  const commitImportModuleJson = useCallback(
    (parsed: ParsedEditableModuleJson) => {
      contextEpochRef.current += 1;
      setProjectEpoch(contextEpochRef.current);
      setEditingId(undefined);
      projectTokenRef.current = null;
      setFramework(parsed.framework);
      setName(parsed.name);
      setBundleName(parsed.bundleName);
      setDescription(parsed.description);
      setSupportedTypes(parsed.supportedTypes);
      setSessionRequirements(parsed.sessionRequirements);
      setInstalled(policy.id === 'standard_study');
      applyProjectState(
        {
          entryFile: parsed.entryFile,
          files: parsed.files,
        },
        parsed.framework
      );
      const importedUniversalSource = parsed.universalAssets ?? (parsed.assets?.length
        ? parsed.assets.map((a) => {
            const checked = validateUniversalAssetBytes(a.descriptor.path, a.bytes, {
              strictSessionGlb: policy.id === 'study_session',
            });
            return Object.freeze({
              descriptor: Object.freeze({
                path: checked.path,
                mimeType: checked.mimeType,
                category: checked.category,
                byteLength: checked.byteLength,
                sha256: a.descriptor.sha256,
                ...(checked.width !== undefined ? { width: checked.width } : {}),
                ...(checked.height !== undefined ? { height: checked.height } : {}),
                referencedPaths: checked.referencedPaths,
              }),
              bytes: checked.bytes,
            });
          })
        : null);
      if (importedUniversalSource?.length) {
        setUniversalDraftAssets(importedUniversalSource);
        setCommittedPreview({
          files: parsed.files,
          entryFile: parsed.entryFile,
          framework: parsed.framework,
          universalAssets: importedUniversalSource,
        });
      }
      // Imported JSON is not yet saved to SQLite; mark dirty until user saves.
      setPersistedDraft(null);
      setSelectedTestSource(`sample_${parsed.supportedTypes[0] ?? policy.defaultSupportedType}`);
      setIdeStep('code');
      setTestRunTick((t) => t + 1);
      setErrorMessage(null);
      setStatusMessage(
        `Imported "${parsed.name}" (${parsed.files.length} files) into IDE. Click Save Module to save.`
      );
      setTab('ide');
    },
    [policy.id, policy.defaultSupportedType, applyProjectState]
  );

  const executeTransition = useCallback(
    (transition: PendingTransition) => {
      if (transition.type === 'load_module') {
        openModuleCheckingLegacy(transition.mod);
      } else if (transition.type === 'new_module') {
        commitStartNewGameWizard();
      } else if (transition.type === 'reset_starter') {
        commitRegenerateProject();
      } else if (transition.type === 'open_github_import') {
        setGithubModalOpen(true);
      } else if (transition.type === 'import_module_json') {
        commitImportModuleJson(transition.parsed);
      } else if (transition.type === 'workspace_callback') {
        transition.callback();
      }
    },
    [
      openModuleCheckingLegacy,
      commitStartNewGameWizard,
      commitRegenerateProject,
      commitImportModuleJson,
    ]
  );

  const requestGuardedTransition = useCallback(
    (transition: PendingTransition) => {
      if (saveBusyRef.current || checkpointWriteRef.current || checkpointDiscardingRef.current) {
        setErrorMessage('A project or recovery save is in progress.');
        return;
      }
      if (!isDraftDirty) {
        executeTransition(transition);
        return;
      }
      setPendingTransition(transition);
    },
    [isDraftDirty, executeTransition]
  );

  const requestLoadModule = (mod: GameModuleRecord) => {
    if (mod.is_compiled_app) return;
    if (editingId === mod.id) {
      setTab('ide');
      return;
    }
    requestGuardedTransition({ type: 'load_module', mod });
  };

  const handleStartNewGameWizard = () => {
    requestGuardedTransition({ type: 'new_module' });
  };

  const handleOpenGithubModal = () => {
    requestGuardedTransition({ type: 'open_github_import' });
  };

  const completeGithubImportSave = async (params: {
    prepared: PreparedGithubFolderImport;
    finalName: string;
    finalTypes: StudyItemType[];
    finalSessionRequirements?: SessionRequirements;
  }) => {
    const startEpoch = contextEpochRef.current;
    const entryContentText =
      params.prepared.files.find((f) => f.path === params.prepared.entryFile)?.content ??
      params.prepared.files[0]?.content ??
      '';
    const validatedTypes = policy.validateSupportedTypes(params.finalTypes);
    const preparedAssets = await prepareGithubImportedAssets(
      params.prepared.assets,
      params.prepared.files.map((f) => f.path),
      policy.id === 'study_session'
    );
    const moduleName = params.finalName.trim() || 'Imported project';
    const { module: saved, universalAssets: savedUniversal } = await saveCategorySourceModule(
      repo,
      {
        policyId: policy.id,
        name: moduleName,
        bundleName: params.prepared.bundleName ?? '',
        description: params.prepared.description,
        framework: params.prepared.framework,
        supportedTypes: validatedTypes,
        installed: false,
        entryFile: params.prepared.entryFile,
        files: params.prepared.files,
        entryContent: entryContentText,
        sessionRequirements: params.finalSessionRequirements,
        expectedToken: null,
        saveWithAssets:
          preparedAssets.length > 0
            ? async () => {
                const res = await repo.saveEditableProjectWithUniversalAssets(
                  {
                    name: moduleName,
                    bundle_name: params.prepared.bundleName ?? null,
                    description: params.prepared.description,
                    game_type: policy.id,
                    framework: params.prepared.framework,
                    supported_types: validatedTypes,
                    session_requirements: params.finalSessionRequirements
                      ? parseSessionRequirements(params.finalSessionRequirements)
                      : undefined,
                    installed: false,
                    source_code: entryContentText,
                    files: params.prepared.files,
                    entry_file: params.prepared.entryFile,
                  },
                  {
                    expected: null,
                    inputs: preparedAssets.map((a) => ({
                      path: a.descriptor.path,
                      bytes: a.bytes,
                    })),
                  }
                );
                return {
                  module: res.module,
                  revision: null,
                  universalAssets: res.universalAssets,
                };
              }
            : undefined,
      }
    );
    bumpModulesRefresh();
    if (!mountedRef.current || contextEpochRef.current !== startEpoch) {
      return;
    }
    contextEpochRef.current += 1;
    setProjectEpoch(contextEpochRef.current);
    setEditingId(saved.id);
    projectTokenRef.current = repo.getProjectAssetSaveToken(saved.id);
    setFramework(saved.framework);
    setName(saved.name);
    setBundleName(saved.bundle_name ?? '');
    setDescription(saved.description);
    setSupportedTypes([...saved.supported_types]);
    setSessionRequirements(saved.session_requirements);
    setInstalled(false);
    setAutoRunLive(false);
    setLiveTestMode('window');
    setLiveTestWindowOpen(false);
    setLiveTestMinimized(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    applyProjectState(
      { entryFile: params.prepared.entryFile, files: params.prepared.files },
      saved.framework
    );
    const loadedAssets = savedUniversal ?? EMPTY_UNIVERSAL_ASSETS;
    setUniversalDraftAssets(loadedAssets);
    setCommittedPreview({
      files: [],
      entryFile: '',
      framework: saved.framework,
      universalAssets: loadedAssets,
    });
    setPersistedDraft({
      ...createDraftSnapshotFromModule(saved),
      assets: loadedAssets.map((a) => a.descriptor),
    });
    setSelectedTestSource(`sample_${validatedTypes[0] ?? policy.defaultSupportedType}`);
    setIdeStep('code');
    setTab('ide');
    setErrorMessage(null);
    setStatusMessage(
      `Imported ${params.prepared.files.length} source file(s)` +
        (loadedAssets.length ? ` and ${loadedAssets.length} asset(s)` : '') +
        ` into a new local project.` +
        (params.prepared.skipped
          ? ` Skipped ${params.prepared.skipped} unsupported entries.`
          : '') +
        ' Preview is not started automatically.'
    );
  };

  const handleImportGithubFolder = async (result: FolderImport) => {
    const prepared = prepareGithubFolderImport(result, policy);
    const readiness = validateProjectTreeForSaveOrRun(prepared, policy.filePolicy);
    if (!readiness.ok) {
      const first = validateSharedIdeProjectDiagnostics(prepared).find((d) => d.severity === 'error');
      throw new Error(
        first
          ? 'Imported project has a source problem: ' +
              first.message +
              ' Check the selected game folder and update the source before retrying.'
          : readiness.error
      );
    }
    if (prepared.assets?.length) {
      await prepareGithubImportedAssets(
        prepared.assets,
        prepared.files.map((f) => f.path),
        policy.id === 'study_session'
      );
    }
    if (prepared.requiresSessionMetadataConfirmation) {
      setPendingGithubSessionConfirm({
        prepared,
        name: prepared.name,
        supportedTypes: [...prepared.supportedTypes],
        sessionRequirements: prepared.sessionRequirements,
        error: null,
      });
      return;
    }
    await completeGithubImportSave({
      prepared,
      finalName: prepared.name,
      finalTypes: prepared.supportedTypes,
      finalSessionRequirements: prepared.sessionRequirements,
    });
  };

  const handlePullGithubFolder = async (result: FolderImport) => {
    if (textureReadRef.current || saveBusyRef.current) {
      throw new Error('Wait for the current save or resource import operation to finish.');
    }
    const target = githubPullTarget;
    if (
      !target ||
      target.epoch !== contextEpochRef.current ||
      tab !== 'ide' ||
      ideStep !== 'code' ||
      target.id !== editingId ||
      target.files !== files ||
      target.entryFile !== entryFile ||
      target.framework !== framework
    ) {
      throw new Error(
        'The editor changed while preparing this pull. Close and reopen Pull from GitHub.'
      );
    }
    const pulled = prepareGithubFolderPull(
      result,
      { framework, entryFile },
      policy
    );
    const nextUniversalAssets = await prepareGithubImportedAssets(
      pulled.assets,
      pulled.files.map((f) => f.path),
      policy.id === 'study_session'
    );
    // Preserve local identity, metadata, framework, types, session requirements & saved baseline.
    // Never execute pulled code automatically or alter stored copy before Save.
    setAutoRunLive(false);
    setLiveTestMode('window');
    setLiveTestWindowOpen(false);
    setLiveTestMinimized(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setFiles(pulled.files);
    setExplicitFolders(collectAllFolderPaths(pulled.files));
    setEntryFile(pulled.entryFile);
    setOpenTabs([pulled.entryFile]);
    setActiveFilePath(pulled.entryFile);
    setSelectedAssetPath(null);
    setDraftTextures(EMPTY_DRAFT_TEXTURES);
    setUniversalDraftAssets(nextUniversalAssets);
    setCommittedPreview({
      files: [],
      entryFile: '',
      framework,
      universalAssets: nextUniversalAssets,
    });
    setConsoleEntries([]);
    setConsoleTab('problems');
    setErrorMessage(null);
    setStatusMessage(
      `Pulled ${pulled.files.length} source file(s)` +
        (nextUniversalAssets.length ? ` and ${nextUniversalAssets.length} asset(s)` : '') +
        ` into the current editor.` +
        (pulled.skipped ? ` Skipped ${pulled.skipped} unsupported entries.` : '') +
        ' Review Problems, then Run Stage and Save when ready. The saved game is unchanged.'
    );
  };

  const handleToggleInstall = async (mod: GameModuleRecord) => {
    if (saveBusyRef.current || textureReadRef.current) return;
    if (editingId === mod.id && isDraftDirty) {
      setErrorMessage('Save or discard the current draft before changing its installation.');
      return;
    }
    const epoch = contextEpochRef.current;
    const original = repo.getProjectAssetSaveToken(mod.id);
    saveBusyRef.current = true;
    setSaveBusy(true);
    setErrorMessage(null);
    try {
      const updated = await repo.setCatalogGameModuleInstalled(
        mod,
        !mod.installed,
        original ?? undefined
      );
      if (mountedRef.current && contextEpochRef.current === epoch) {
        const current = projectTokenRef.current;
        if (
          editingId === mod.id &&
          current &&
          original &&
          current.sourceSignature === original.sourceSignature &&
          current.assetRevision === original.assetRevision &&
          current.universalRevision === original.universalRevision
        ) {
          projectTokenRef.current = repo.getProjectAssetSaveToken(mod.id);
          setInstalled(updated.installed);
          setPersistedDraft((prev) => (prev ? { ...prev, installed: updated.installed } : null));
        }
        setStatusMessage(
          mod.installed
            ? 'Module uninstalled. Saved project retained.'
            : `Module installed into ${policy.installTargetLabel}.`
        );
      }
      bumpModulesRefresh();
    } catch (err) {
      if (mountedRef.current) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to update game installation status.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleSelectSupportedType = (t: StudyItemType) => {
    let nextTypes: StudyItemType[];
    if (policy.wizardMode === 'single_item_type') {
      nextTypes = [t];
    } else {
      const exists = supportedTypes.includes(t);
      if (exists) {
        if (supportedTypes.length === 1) return;
        nextTypes = supportedTypes.filter((item) => item !== t);
      } else {
        nextTypes = policy.validateSupportedTypes([...supportedTypes, t]);
      }
    }
    setSupportedTypes(nextTypes);
    setSelectedTestSource(`sample_${nextTypes[0] ?? policy.defaultSupportedType}`);
    if (!editingId && files.length === 0) {
      setPersistedDraft((prev) =>
        prev
          ? {
              ...prev,
              supportedTypes: nextTypes,
            }
          : prev
      );
    }
  };

  const handleProceedToCode = () => {
    setSelectedTestSource(`sample_${supportedTypes[0] ?? policy.defaultSupportedType}`);
    setIdeStep('code');
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setLiveTestWindowOpen(true);
      setLiveTestMinimized(false);
    }
    setTestRunTick((t) => t + 1);
  };

  const handleRegenerateProject = () => {
    if (files.length === 0 && !editingId && !isDraftDirty) {
      commitRegenerateProject();
      return;
    }
    requestGuardedTransition({ type: 'reset_starter' });
  };

  const applyTreeMutation = useCallback(
    (action: SharedIdeProjectAction): { ok: boolean; error?: string } => {
      const res = mutateSharedIdeFileTree(
        {
          framework,
          files,
          folders: explicitFolders,
          tabs: openTabs,
          active: activeFilePath,
          entryFile,
        },
        action,
        policy.filePolicy
      );
      if (!res.ok) {
        setErrorMessage(res.error);
        return { ok: false, error: res.error };
      }
      setFiles(res.tree.files);
      setExplicitFolders(res.tree.folders);
      setOpenTabs(res.tree.tabs);
      setActiveFilePath(res.tree.active);
      setEntryFile(res.tree.entryFile);
      setErrorMessage(null);
      if (autoRunLive) {
        setCommittedPreview({
          files: res.tree.files,
          entryFile: res.tree.entryFile,
          framework,
          textures: draftTextures,
          universalAssets: universalDraftAssets,
        });
      }
      return { ok: true };
    },
    [
      framework,
      files,
      explicitFolders,
      openTabs,
      activeFilePath,
      entryFile,
      policy.filePolicy,
      autoRunLive,
      draftTextures,
      universalDraftAssets,
    ]
  );

  const handleSelectFile = (path: string, line?: number) => {
    if (!files.some((f) => f.path === path)) return;
    setMobilePane('editor');
    setSelectedAssetPath(null);
    applyTreeMutation({ kind: 'select', path });
    if (line && line > 0) {
      setJumpToLineRequest({ filePath: path, line, tick: Date.now() });
    }
  };

  const handleCloseTab = (path: string) => {
    applyTreeMutation({ kind: 'closeTab', path });
  };

  const handleCloseOtherTabs = (keepPath: string) => {
    applyTreeMutation({ kind: 'closeOtherTabs', path: keepPath });
  };

  const handleChangeFileContent = (path: string, nextContent: string) => {
    applyTreeMutation({ kind: 'changeContent', path, content: nextContent });
  };

  const handleCreateFile = (rawPath: string) => {
    const result = applyTreeMutation({ kind: 'create', path: rawPath });
    if (result.ok) setMobilePane('editor');
    return result;
  };

  const handleDuplicateFile = (sourcePath: string) =>
    applyTreeMutation({ kind: 'duplicate', path: sourcePath });

  const handleRenameFile = (oldPath: string, rawNewPath: string) =>
    applyTreeMutation({ kind: 'rename', path: oldPath, next: rawNewPath });

  const handleDeleteFile = (targetPath: string) => {
    applyTreeMutation({ kind: 'delete', path: targetPath });
  };

  const handleCreateFolder = (rawFolderPath: string) =>
    applyTreeMutation({ kind: 'createFolder', path: rawFolderPath });

  const handleRenameFolder = (oldFolderPath: string, newFolderPath: string) =>
    applyTreeMutation({ kind: 'renameFolder', path: oldFolderPath, next: newFolderPath });

  const handleDeleteFolder = (folderPath: string) => {
    const res = mutateSharedIdeFileTree(
      {
        framework,
        files,
        folders: explicitFolders,
        tabs: openTabs,
        active: activeFilePath,
        entryFile,
      },
      { kind: 'deleteFolder', path: folderPath },
      policy.filePolicy
    );
    if (!res.ok) return { ok: false, error: res.error };
    setFiles(res.tree.files);
    setExplicitFolders(res.tree.folders);
    setOpenTabs(res.tree.tabs);
    setActiveFilePath(res.tree.active);
    setEntryFile(res.tree.entryFile);
    setErrorMessage(null);
    if (autoRunLive) {
      setCommittedPreview({
        files: res.tree.files,
        entryFile: res.tree.entryFile,
        framework,
        textures: draftTextures,
        universalAssets: universalDraftAssets,
      });
    }
    if (res.tree.files.length === 0) {
      setStatusMessage(
        `Deleted folder "${folderPath}". Project is now empty — drop a folder, create a script file, or generate a starter.`
      );
    }
    return { ok: true };
  };

  const handleImportDroppedEntries = (entries: Parameters<typeof mutateSharedIdeFileTree>[1] extends infer A ? A extends { kind: 'import'; entries: infer E } ? E : never : never) => {
    setErrorMessage(null);
    const res = mutateSharedIdeFileTree(
      {
        framework,
        files,
        folders: explicitFolders,
        tabs: openTabs,
        active: activeFilePath,
        entryFile,
      },
      { kind: 'import', entries },
      policy.filePolicy
    );
    if (!res.ok) {
      setErrorMessage(res.error);
      return;
    }
    if ((res.importedFilesCount ?? 0) === 0 && (res.importedFoldersCount ?? 0) === 0) {
      setErrorMessage(
        (res.skippedPaths?.length ?? 0) > 0
          ? `No supported IDE files (${policy.filePolicy.allowedCreateExtensionsLabel}) found in dropped folder. Skipped ${res.skippedPaths!.length} unsupported file(s).`
          : 'Dropped folder contained no supported files or folders.'
      );
      return;
    }
    setFiles(res.tree.files);
    setExplicitFolders(res.tree.folders);
    setOpenTabs(res.tree.tabs);
    setActiveFilePath(res.tree.active);
    setEntryFile(res.tree.entryFile);
    if (autoRunLive) {
      setCommittedPreview({
        files: res.tree.files,
        entryFile: res.tree.entryFile,
        framework,
        textures: draftTextures,
        universalAssets: universalDraftAssets,
      });
      setTestRunTick((t) => t + 1);
    }
    const skippedNote =
      (res.skippedPaths?.length ?? 0) > 0
        ? ` (${res.skippedPaths!.length} unsupported file(s) skipped)`
        : '';
    setStatusMessage(
      `Imported ${res.importedFilesCount ?? 0} file(s) across ${res.importedFoldersCount ?? 0} folder(s)${skippedNote}.`
    );
  };

  const handleSetEntryFile = (path: string) => {
    const res = applyTreeMutation({ kind: 'entry', path });
    if (res.ok) {
      if (autoRunLive) setTestRunTick((t) => t + 1);
      setStatusMessage(`Entry file set to "${path}".`);
    }
  };

  const handleRunStageNow = () => {
    setMobilePane('preview');
    setCommittedPreview({
      files,
      entryFile,
      framework,
      textures: draftTextures,
      universalAssets: universalDraftAssets,
    });
    setTestRunTick((t) => t + 1);
    if (liveTestMode === 'window') {
      setLiveTestWindowOpen(true);
      setLiveTestMinimized(false);
    }
  };

  const handleOpenSecondWindow = () => {
    setLiveTestMode('window');
    setLiveTestWindowOpen(true);
    setLiveTestMinimized(false);
  };

  const handleOpenFullscreenStage = () => {
    setLiveTestMode('fullscreen');
    setLiveTestWindowOpen(true);
    setLiveTestMinimized(false);
  };

  const entryContent = useMemo(
    () => files.find((f) => f.path === entryFile)?.content ?? files[0]?.content ?? '',
    [files, entryFile]
  );

  const localEngine = useMemo(
    () => localEngineForProject({ framework, files, entryFile, sourceCode: entryContent }),
    [framework, files, entryFile, entryContent]
  );

  const assetDescriptors = useMemo(
    () =>
      universalDraftAssets.length > 0
        ? universalDraftAssets.map((a) => ({
            path: a.descriptor.path,
            mimeType: a.descriptor.mimeType,
            byteLength: a.descriptor.byteLength,
            digest: a.descriptor.sha256,
            width: a.descriptor.width,
            height: a.descriptor.height,
          }))
        : draftTextures.map((a) => ({
            path: a.descriptor.path,
            mimeType: a.descriptor.mediaType,
            byteLength: a.descriptor.byteLength,
            digest: a.descriptor.sha256,
          })),
    [universalDraftAssets, draftTextures]
  );

  const diagnostics = useMemo(
    () =>
      files.length === 0
        ? []
        : [
            ...validateSharedIdeProjectDiagnostics({ framework, files, entryFile }),
            ...evaluateProjectResourceDiagnostics(files, assetDescriptors),
          ],
    [framework, files, entryFile, assetDescriptors]
  );

  const dirtyPaths = useMemo(
    () => getDirtyFilePaths(files, persistedDraft),
    [files, persistedDraft]
  );

  const handleConsoleMessage = useCallback((entry: IdeConsoleEntry) => {
    setConsoleEntries((prev) => [...prev.slice(-99), entry]);
  }, []);

  const handleSaveModule = useCallback(async (): Promise<boolean> => {
    setErrorMessage(null);
    if (saveBusyRef.current || textureReadRef.current) {
      setErrorMessage('Finish the current asset operation before saving.');
      return false;
    }
    if (!policyResult.ok) {
      setErrorMessage(policyResult.error);
      return false;
    }
    if (!name.trim()) {
      setErrorMessage('Enter a game module name before saving.');
      return false;
    }
    const saveReadyCheck = validateProjectTreeForSaveOrRun(
      { framework, files, entryFile },
      policy.filePolicy
    );
    if (!saveReadyCheck.ok) {
      setErrorMessage(saveReadyCheck.error);
      return false;
    }
    const typeCheck = validateModuleAuthoringSupportedTypes(policy.id, supportedTypes);
    if (!typeCheck.ok) {
      setErrorMessage(typeCheck.error);
      return false;
    }
    const saveEpoch = contextEpochRef.current;
    const startSignature = draftSignatureRef.current;
    const expected = projectTokenRef.current?.moduleId === editingId ? projectTokenRef.current : null;
    const hasUniversalDraft = universalDraftAssets.length > 0;
    const hasLegacyDraft = draftTextures.length > 0;
    const usingUniversalSave =
      policy.capabilities.binaryAssets &&
      framework === 'vanilla' &&
      !expected?.assetRevision &&
      (hasUniversalDraft || Boolean(expected?.universalRevision));
    const coordinated =
      policy.capabilities.binaryAssets &&
      (usingUniversalSave || hasLegacyDraft || Boolean(expected?.assetRevision));
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      await checkpointWriteRef.current;
      const parsedReqs =
        policy.id === 'study_session' &&
        policy.capabilities.sessionRequirements &&
        sessionRequirements
          ? parseSessionRequirements(sessionRequirements)
          : undefined;
      const saveInput = {
        id: editingId,
        name,
        bundle_name: bundleName || null,
        description,
        game_type: policy.id,
        framework,
        supported_types: typeCheck.supportedTypes,
        ...(parsedReqs ? { session_requirements: parsedReqs } : {}),
        installed: hasUniversalDraft || hasLegacyDraft || localEngine ? false : installed,
        source_code: entryContent,
        files,
        entry_file: entryFile,
      };
      if (coordinated && editingId && !expected) {
        throw new Error('Reopen the saved project before changing its assets.');
      }
      if (usingUniversalSave && hasUniversalDraft) {
        await prepareUniversalProjectAssets(
          universalDraftAssets.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
          [...files.map((f) => f.path), entryFile],
          { strictSessionGlb: policy.id === 'study_session' }
        );
      } else if (hasLegacyDraft) {
        const candidateModule: GameModuleRecord = {
          id: editingId ?? 'ide_preview',
          name,
          bundle_name: bundleName || null,
          description,
          game_type: policy.id,
          framework,
          supported_types: typeCheck.supportedTypes,
          ...(parsedReqs ? { session_requirements: parsedReqs } : {}),
          installed: false,
          is_builtin: false,
          source_code: entryContent,
          files,
          entry_file: entryFile,
          created_at: '',
          updated_at: '',
        };
        if (policy.id === 'study_session') {
          await prepareSessionAssetCandidate(candidateModule, draftTextures, null);
        } else {
          await prepareNativeWebGlPreviewAssets(
            candidateModule,
            draftTextures,
            DRAFT_TEXTURE_LIMITS
          );
        }
      }
      if (
        !mountedRef.current ||
        contextEpochRef.current !== saveEpoch ||
        draftSignatureRef.current !== startSignature
      ) {
        throw new Error('The editor changed during validation. Save the current draft again.');
      }

      const result = await saveCategorySourceModule(repo, {
        policyId: policy.id,
        editingId,
        name,
        bundleName,
        description,
        framework,
        supportedTypes: typeCheck.supportedTypes,
        installed: hasUniversalDraft || hasLegacyDraft || localEngine ? false : installed,
        entryFile,
        files,
        entryContent,
        sessionRequirements: policy.capabilities.sessionRequirements
          ? sessionRequirements
          : undefined,
        expectedToken: expected,
        draftTextures,
        saveWithAssets: coordinated
          ? () =>
              usingUniversalSave
                ? repo.saveEditableProjectWithUniversalAssets(saveInput, {
                    expected,
                    inputs: universalDraftAssets.map((a) => ({
                      path: a.descriptor.path,
                      bytes: a.bytes,
                    })),
                  })
                : policy.id === 'study_session'
                ? repo.saveSessionSourceProjectWithAssets(saveInput, {
                    expected,
                    inputs: draftTextures.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
                    budget: SESSION_ASSET_LIMITS.assets,
                    backupLimits: LIBRARY_BACKUP_LIMITS,
                  })
                : repo.saveCustomGameModuleWithAssets(saveInput, {
                    expected,
                    inputs: draftTextures.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
                    budget: DRAFT_TEXTURE_LIMITS.assets,
                    backupLimits: LIBRARY_BACKUP_LIMITS,
                  })
          : undefined,
      });

      const saved = result.module;
      if (!mountedRef.current || contextEpochRef.current !== saveEpoch) {
        bumpModulesRefresh();
        return false;
      }
      const unchanged = draftSignatureRef.current === startSignature;
      const previousEditingId = editingId;
      projectTokenRef.current = repo.getProjectAssetSaveToken(saved.id);
      baselineUpdatedAtRef.current = saved.updated_at;
      baselineSaveTokenRef.current = captureModuleSaveTokenString(repo, saved.id);
      setEditingId(saved.id);
      onSelectGameRoute?.(saved.id);
      const savedTextures = result.assets ?? EMPTY_DRAFT_TEXTURES;
      const savedUniversal = result.universalAssets ?? EMPTY_UNIVERSAL_ASSETS;
      setPersistedDraft({
        ...createDraftSnapshotFromModule(saved),
        assets: (savedUniversal.length > 0 ? savedUniversal : savedTextures).map((a) => a.descriptor),
      });
      if (unchanged) {
        if (checkpointTimerRef.current) {
          window.clearTimeout(checkpointTimerRef.current);
          checkpointTimerRef.current = null;
        }
        void deleteGameIdeDraftCheckpoint(owner, policy.id, previousEditingId ?? null, checkpointRevisionRef.current);
        if (previousEditingId !== saved.id) {
          void deleteGameIdeDraftCheckpoint(owner, policy.id, saved.id);
        }
        checkpointRevisionRef.current = undefined;
        setDraftConflictError(null);
        setDraftTextures(savedTextures);
        setUniversalDraftAssets(savedUniversal);
        setInstalled(saved.installed);
        if (autoRunLive) {
          setCommittedPreview({
            files: saved.files ?? files,
            entryFile,
            framework,
            textures: savedTextures,
            universalAssets: savedUniversal,
          });
        }
      }
      bumpModulesRefresh();
      if (autoRunLive) setTestRunTick((t) => t + 1);
      setStatusMessage(
        `"${saved.name}" (${(saved.files ?? files).length} files · ${getFrameworkInfo(
          saved.framework
        ).name} · ${supportedTypes.map(getItemTypeLabel).join(', ')}) saved${
          saved.installed ? ` and installed into ${policy.installTargetLabel}` : ''
        }.`
      );
      if (!unchanged) {
        setStatusMessage('Earlier project snapshot saved; newer draft changes still need saving.');
      }
      return unchanged;
    } catch (err) {
      if (mountedRef.current && contextEpochRef.current === saveEpoch) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to save game module.');
      }
      return false;
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  }, [
    policyResult,
    policy,
    files,
    supportedTypes,
    sessionRequirements,
    repo,
    editingId,
    name,
    bundleName,
    description,
    framework,
    installed,
    entryContent,
    entryFile,
    bumpModulesRefresh,
    draftTextures,
    universalDraftAssets,
    autoRunLive,
    localEngine,
  ]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || saveBusyRef.current) return;
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      const token = deleteTokenRef.current;
      if (!token || token.moduleId !== deleteTarget.id) {
        throw new Error('Project changed before deletion. Reopen the library and confirm again.');
      }
      if (policy.id === 'study_session') {
        if (retainRunnableOnDelete) {
          await repo.retainSessionRunnableAndDeleteSource(token);
        } else {
          await repo.deleteSessionProject(token);
        }
      } else {
        if (retainRunnableOnDelete) {
          await repo.retainRunnableAndDeleteSource(token);
        } else if (token.assetRevision) {
          await repo.deleteCustomGameModuleWithAssets(token);
        } else {
          await repo.deleteCustomGameModule(deleteTarget.id, token);
        }
      }
      if (!mountedRef.current) return;
      void deleteGameIdeDraftCheckpoint(owner, policy.id, deleteTarget.id);
      if (editingId === deleteTarget.id) commitStartNewGameWizard();
      setDeleteTarget(null);
      bumpModulesRefresh();
      if (retainRunnableOnDelete) {
        setTab('modules');
        setStatusMessage('Editable code deleted. Runnable application retained.');
      }
    } catch (error) {
      if (mountedRef.current) {
        setDeleteTarget(null);
        setErrorMessage(error instanceof Error ? error.message : 'Unable to delete project.');
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleExportModuleJson = async () => {
    setErrorMessage(null);
    if (saveBusyRef.current || textureReadRef.current) return;
    if (draftTextures.length > 0 || projectTokenRef.current?.assetRevision) {
      setErrorMessage(
        'Save or re-attach legacy slot assets under the universal workspace or export a .studyverse-package.zip.'
      );
      return;
    }
    const canTransferLegacySessionAssets =
      policy.id === 'study_session' &&
      universalDraftAssets.length > 0 &&
      universalDraftAssets.every(
        (a) => a.descriptor.mimeType === 'image/png' || a.descriptor.mimeType === 'model/gltf-binary'
      );
    const hasUniversalAssets = universalDraftAssets.length > 0;
    const payload = buildEditableModuleJsonPayload({
      policyId: policy.id,
      name,
      bundleName,
      description,
      framework,
      supportedTypes,
      entryFile,
      files,
      sourceCode: entryContent,
      sessionRequirements: policy.capabilities.sessionRequirements
        ? sessionRequirements
        : undefined,
    });
    const slug =
      name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'game-module';
    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      let output: unknown = payload;
      if (canTransferLegacySessionAssets) {
        const transferAssets: PreparedCandidateAsset[] = universalDraftAssets.map((a) => ({
          descriptor: {
            path: a.descriptor.path,
            mediaType: a.descriptor.mimeType as 'image/png' | 'model/gltf-binary',
            byteLength: a.descriptor.byteLength,
            sha256: a.descriptor.sha256,
          },
          bytes: a.bytes,
        }));
        output = await encodeSessionProjectTransfer(payload, transferAssets);
      } else if (hasUniversalAssets) {
        output = await encodeUniversalProjectTransfer(payload, universalDraftAssets);
      }
      if (!isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      triggerJsonDownload(slug + '.studyverse-module.json', output);
      if (hasUniversalAssets) {
        setStatusMessage('Editable project, dependency lock, and verified binary assets exported.');
      }
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(error instanceof Error ? error.message : 'Unable to export project.');
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const compatibleLibraryItems = useMemo(() => {
    const items: Array<{ key: string; label: string; data: CanonicalStudyItem }> = [];
    for (const s of sets) {
      for (const it of s.items) {
        if (it.item_type !== primaryType) continue;
        items.push({
          key: it.id,
          label: `${s.title} · ${getItemSummaryText(it.data).slice(0, 48)}`,
          data: it.data,
        });
      }
    }
    return items;
  }, [sets, primaryType]);

  const activeTestItem: CanonicalStudyItem = useMemo(() => {
    if (selectedTestSource.startsWith('sample_')) {
      return policy.getSampleItem(primaryType);
    }
    return (
      compatibleLibraryItems.find((i) => i.key === selectedTestSource)?.data ??
      policy.getSampleItem(primaryType)
    );
  }, [selectedTestSource, compatibleLibraryItems, policy, primaryType]);

  const handleDownloadRunnableAppFromIde = async () => {
    setErrorMessage(null);
    if (universalDraftAssets.length || projectTokenRef.current?.universalRevision) {
      setErrorMessage(
        'Standalone export of quota-backed assets is not available yet. Save source and assets locally; retain original files.'
      );
      return;
    }
    if (textureReadRef.current || saveBusyRef.current) return;
    const readyCheck = validateProjectTreeForSaveOrRun(
      { framework, files, entryFile },
      policy.filePolicy
    );
    if (!readyCheck.ok) {
      setErrorMessage(readyCheck.error);
      setConsoleTab('problems');
      return;
    }

    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      // Sample content only — never export private user Study Set items.
      const html = await buildCategorySampleRunnableHtml(policy.id, {
        name,
        bundleName: bundleName || null,
        description,
        framework,
        supportedTypes,
        files,
        entryFile,
        sourceCode: entryContent,
        sessionRequirements: policy.capabilities.sessionRequirements
          ? sessionRequirements
          : undefined,
        textures: draftTextures,
      });
      if (!isFileImportCurrent(started)) return;
      const slug =
        name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'game-app';
      triggerHtmlDownload(`${slug}.studyverse-app.html`, html);
      setStatusMessage(
        policy.id === 'study_session'
          ? `${name} exported as a standalone sample session.`
          : `Downloaded runnable application for ${name}.`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to build runnable application.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleDownloadPackageFromIde = async () => {
    setErrorMessage(null);
    if (textureReadRef.current || saveBusyRef.current) return;
    const readyCheck = validateProjectTreeForSaveOrRun(
      { framework, files, entryFile },
      policy.filePolicy
    );
    if (!readyCheck.ok) {
      setErrorMessage(readyCheck.error);
      setConsoleTab('problems');
      return;
    }
    const assets: Array<{ path: string; bytes: Uint8Array }> = (
      universalDraftAssets.length > 0 ? universalDraftAssets : draftTextures
    ).map((a) => ({
      path: a.descriptor.path,
      bytes: a.bytes,
    }));
    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      const pkg = await buildOfflinePackageZipBlob({
        packageKind: 'source',
        name,
        bundle_name: bundleName || null,
        description,
        game_type: policy.id,
        framework,
        supported_types: supportedTypes,
        session_requirements: policy.capabilities.sessionRequirements
          ? sessionRequirements
          : undefined,
        entry_file: entryFile,
        files,
        source_code: entryContent,
        assets,
      });
      if (!isFileImportCurrent(started)) return;
      triggerBlobDownload(pkg.blob, pkg.filename);
      setStatusMessage(
        `Downloaded verifiable offline package ${pkg.filename} (${pkg.manifest.assets.length} asset(s)).`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to export offline package.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleDownloadPackageFromCard = async (mod: GameModuleRecord) => {
    if (saveBusyRef.current || textureReadRef.current) return;
    setErrorMessage(null);
    let cardToken: ProjectAssetSaveToken;
    try {
      cardToken = repo.verifyDisplayedModuleToken(mod);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Saved project changed. Reopen the library.'
      );
      return;
    }
    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      const pkg = await repo.exportProjectPackageZip(mod.id);
      if (!sameProjectSaveToken(repo.getProjectAssetSaveToken(mod.id), cardToken)) {
        throw new Error('Saved project changed during export. Try again.');
      }
      if (!isFileImportCurrent(started)) return;
      triggerBlobDownload(pkg.blob, pkg.filename);
      setStatusMessage(
        `Downloaded verifiable offline package ${pkg.filename} (${pkg.manifest.assets.length} asset(s)).`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to export offline package.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleDownloadRunnableAppFromCard = async (mod: GameModuleRecord) => {
    if (saveBusyRef.current || textureReadRef.current) return;
    setErrorMessage(null);
    let cardToken: ProjectAssetSaveToken;
    try {
      cardToken = repo.verifyDisplayedModuleToken(mod);
      if (cardToken.universalRevision) {
        throw Error(
          'Standalone HTML export is unavailable for quota-backed assets. Use Download Package (.studyverse-package.zip) instead.'
        );
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Saved project changed. Reopen the library.'
      );
      return;
    }
    const slug =
      mod.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'game-app';
    const filename = `${slug}.studyverse-app.html`;

    if (policy.capabilities.portablePackages && mod.portable_package) {
      const url = URL.createObjectURL(
        new Blob([mod.portable_package], { type: 'application/json' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = slug + PORTABLE_GAME_SUFFIX;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      return;
    }

    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    try {
      let html: string;
      if (policy.id === 'study_session') {
        const savedProj = repo.getSavedSessionProject(mod.id);
        if (!savedProj) throw new Error('Saved session project is no longer available.');
        if (!savedProj.is_compiled_app && repo.listAssetBearingModuleIds().includes(mod.id)) {
          const loaded = await repo.readSavedProjectAssets(
            mod.id,
            SESSION_ASSET_LIMITS.assets
          );
          if (!loaded.revision) {
            throw new Error('Choose a compatible saved Vanilla Session asset project.');
          }
          html = await buildSavedCategoryRunnableHtml(
            'study_session',
            loaded.module,
            loaded.revision.assets
          );
        } else {
          html = await buildSavedCategoryRunnableHtml('study_session', savedProj);
        }
      } else if (mod.is_compiled_app && mod.compiled_html) {
        await validateRunnableTextureApp(mod.compiled_html);
        html = mod.compiled_html;
      } else if (repo.listAssetBearingModuleIds().includes(mod.id)) {
        const loaded = await repo.readSavedProjectAssets(
          mod.id,
          DRAFT_TEXTURE_LIMITS.assets
        );
        if (!loaded.revision || loaded.module.supported_types.length !== 1) {
          throw new Error('Choose a compatible saved single-type PNG project.');
        }
        const m = loaded.module;
        html = await buildCategorySampleRunnableHtml('standard_study', {
          name: m.name,
          bundleName: m.bundle_name,
          description: m.description,
          framework: m.framework ?? 'vanilla',
          supportedTypes: m.supported_types,
          files: m.files,
          entryFile: m.entry_file,
          sourceCode: m.source_code,
          textures: loaded.revision.assets,
        });
      } else {
        const proj = buildInitialProjectFromStored(policy, mod);
        html = await buildCategorySampleRunnableHtml('standard_study', {
          name: mod.name,
          bundleName: mod.bundle_name,
          description: mod.description,
          framework: proj.framework,
          supportedTypes: proj.supportedTypes,
          files: proj.files,
          entryFile: proj.entryFile,
          sourceCode: mod.source_code,
        });
      }
      if (!sameProjectSaveToken(repo.getProjectAssetSaveToken(mod.id), cardToken)) {
        throw new Error('Saved project changed during export. Try again.');
      }
      if (!isFileImportCurrent(started)) return;
      triggerHtmlDownload(filename, html);
      setStatusMessage(
        policy.id === 'study_session'
          ? `${mod.name} exported as a standalone sample session.`
          : `Downloaded runnable application for ${mod.name}.`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to export runnable application.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleImportPackageZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || saveBusyRef.current || textureReadRef.current) return;
    const started = beginFileImport();
    saveBusyRef.current = true;
    setSaveBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const imported = await repo.importProjectPackageZip(file, policy.id);
      if (!isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      bumpModulesRefresh();
      setTab('modules');
      setStatusMessage(
        `Imported offline package "${imported.module.name}" (${imported.manifest.assets.length} asset(s)). Install when ready.`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Failed to import offline package.'
        );
      }
    } finally {
      saveBusyRef.current = false;
      if (mountedRef.current) setSaveBusy(false);
    }
  };

  const handleImportRunnableApp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const started = beginFileImport();
    setErrorMessage(null);
    setStatusMessage(null);
    e.target.value = '';

    if (
      policy.capabilities.portablePackages &&
      file.name.toLowerCase().endsWith(PORTABLE_GAME_SUFFIX)
    ) {
      try {
        if (file.size > MAX_PORTABLE_GAME_BYTES) {
          throw new Error('This Game package is too large.');
        }
        const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          await file.arrayBuffer()
        );
        if (!isFileImportCurrent(started)) {
          reportStaleFileImport(started);
          return;
        }
        const saved = await repo.installPortableGamePackage(raw);
        bumpModulesRefresh();
        if (!isFileImportCurrent(started)) return;
        setTab('modules');
        setStatusMessage(
          `${saved.name} is installed for ${
            ITEM_TYPE_CATALOG.find((cat) => cat.type === saved.supported_types[0])?.label ??
            'its supported Study Item type'
          } in ${policy.installTargetLabel}.`
        );
      } catch (error) {
        if (isFileImportCurrent(started)) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Could not install this Game.'
          );
        }
      }
      return;
    }

    if (policy.id === 'study_session') {
      try {
        const raw = await readSessionRunnableFile(file);
        if (!isFileImportCurrent(started)) {
          reportStaleFileImport(started);
          return;
        }
        const saved = await repo.saveSessionRunnableProject(raw);
        bumpModulesRefresh();
        if (!isFileImportCurrent(started)) return;
        setTab('modules');
        setStatusMessage(`${saved.name} imported. Install the saved app when ready.`);
      } catch (error) {
        if (isFileImportCurrent(started)) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Failed to import session application.'
          );
        }
      }
      return;
    }

    try {
      if (file.size <= 0 || file.size > MAX_RUNNABLE_APP_BYTES) {
        throw new Error('Runnable application must fit 14 MiB of UTF-8 HTML. Use .studyverse-package.zip for larger games.');
      }
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== file.size) throw new Error('File changed during read.');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const parsed = parseRunnableAppHtml(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      await validateRunnableTextureApp(parsed.compiled_html);
      if (!isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      const saved = await repo.installCompiledRunnableApp({
        name: parsed.manifest.name,
        bundle_name: parsed.manifest.bundle_name,
        description: parsed.manifest.description,
        game_type: policy.id,
        framework: parsed.manifest.framework,
        supported_types: parsed.manifest.supported_types,
        compiled_html: parsed.compiled_html,
        installed: true,
      });
      bumpModulesRefresh();
      if (!isFileImportCurrent(started)) return;
      setTab('modules');
      setStatusMessage(
        `Imported and installed runnable application ${saved.name}. Ready to use in ${policy.installTargetLabel}.`
      );
    } catch (error) {
      if (isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Failed to install runnable application.'
        );
      }
    }
  };

  const handleImportModuleJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || saveBusyRef.current || textureReadRef.current) return;
    const started = beginFileImport();
    textureReadRef.current=started;setTextureBusy(true);setErrorMessage(null);
    try {
      if (!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_SESSION_PROJECT_TRANSFER_BYTES)throw Error('Project JSON must fit 96 MiB.');
      const bytes=await file.arrayBuffer();
      if(bytes.byteLength!==file.size)throw Error('Project file changed while reading.');
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const result=await parseSessionProjectTransfer(raw,policy);
      if(!isFileImportCurrent(started)){reportStaleFileImport(started);return;}
      if(!result.ok)throw Error(result.error);
      requestGuardedTransition({type:'import_module_json',parsed:result.parsed});
    }catch(error){if(isFileImportCurrent(started))setErrorMessage(error instanceof Error?error.message:'Unable to import module.');}
    finally{if(textureReadRef.current===started){textureReadRef.current=null;if(mountedRef.current)setTextureBusy(false);}}
  };

  if (!policyResult.ok) {
    return (
      <div className="app-mobile-page mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 space-y-4">
        <div
          role="alert"
          className="rounded-2xl border border-amber-400/50 bg-amber-50 p-6 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 space-y-3"
        >
          <h1 className="text-lg font-bold">Game Category Not Available</h1>
          <p className="text-sm">{policyResult.error}</p>
          {onReturnToSafeCategory && (
            <button
              type="button"
              onClick={onReturnToSafeCategory}
              className="holo-btn-primary inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold"
            >
              Return to Standard Study Games
            </button>
          )}
        </div>
      </div>
    );
  }

  const activeFrameworkInfo =
    policy.frameworks.find((fw) => fw.id === framework) ?? getFrameworkInfo(framework);
  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0] ?? null;
  const previewTextures = autoRunLive
    ? draftTextures
    : committedPreview.textures ?? EMPTY_DRAFT_TEXTURES;
  const previewUniversalAssets = autoRunLive
    ? universalDraftAssets
    : committedPreview.universalAssets ?? EMPTY_UNIVERSAL_ASSETS;
  const previewFiles = autoRunLive ? files : committedPreview.files;
  const previewEntryFile = autoRunLive ? entryFile : committedPreview.entryFile;
  const previewFramework = autoRunLive ? framework : committedPreview.framework;
  const previewEntryContent =
    previewFiles.find((f) => f.path === previewEntryFile)?.content ??
    previewFiles[0]?.content ??
    '';

  const hasPendingDraftChanges =
    !autoRunLive &&
    (files !== committedPreview.files ||
      entryFile !== committedPreview.entryFile ||
      framework !== committedPreview.framework ||
      draftTextures !== (committedPreview.textures ?? EMPTY_DRAFT_TEXTURES) ||
      universalDraftAssets !== (committedPreview.universalAssets ?? EMPTY_UNIVERSAL_ASSETS));

  const draftPreviewModule: GameModuleRecord = useMemo(
    () => ({
      id: editingId ?? 'ide_preview',
      name: name || 'IDE Preview',
      bundle_name: bundleName || null,
      description,
      game_type: policy.id,
      framework: previewFramework,
      supported_types: [...supportedTypes],
      ...(policy.capabilities.sessionRequirements && sessionRequirements
        ? { session_requirements: sessionRequirements }
        : {}),
      installed: true,
      is_builtin: false,
      source_code: previewEntryContent,
      files: previewFiles,
      entry_file: previewEntryFile,
      created_at: '',
      updated_at: '',
    }),
    [
      editingId,
      name,
      bundleName,
      description,
      policy.id,
      policy.capabilities.sessionRequirements,
      previewFramework,
      supportedTypes,
      sessionRequirements,
      previewEntryContent,
      previewFiles,
      previewEntryFile,
    ]
  );

  const handleClearConsole = useCallback(() => {
    setConsoleEntries([]);
  }, []);

  const handleImportUniversalBatch = async (items: Array<{ path: string; file: File }>) => {
    if (
      !useUniversalAssets ||
      textureReadRef.current ||
      saveBusyRef.current ||
      items.length === 0
    ) {
      return;
    }
    const started = beginFileImport();
    textureReadRef.current = started;
    setTextureBusy(true);
    setPreparationStage('checking_resources');
    setErrorMessage(null);
    setModelConversionError(null);
    try {
      const inspected = await inspectBatchForUniversalAndModels({
        sourcePaths: files.map((f) => f.path),
        existing: universalDraftAssets,
        items,
        strictSessionGlb: policy.id === 'study_session',
        onStageChange: (stage) => {
          if (textureReadRef.current === started && isFileImportCurrent(started)) {
            setPreparationStage(stage);
          }
        },
      });
      if (textureReadRef.current !== started || !isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      if (inspected.nextDirectAssets !== universalDraftAssets) {
        setUniversalDraftAssets(inspected.nextDirectAssets);
        setInstalled(false);
        if (autoRunLive) setTestRunTick((t) => t + 1);
      }
      if (inspected.pendingReviews.length > 0) {
        setPendingModelConversions(inspected.pendingReviews);
        setStatusMessage(
          inspected.pendingReviews.length === 1
            ? 'Review model conversion settings or Blender export checklist to finish importing.'
            : `Review ${inspected.pendingReviews.length} 3D model conversion items.`
        );
      } else {
        setStatusMessage(
          items.length === 1
            ? 'Asset ready. Save Module, then install the saved project from the module library.'
            : `${items.length} project assets ready. Save Module, then install the saved project from the module library.`
        );
      }
    } catch (error) {
      if (textureReadRef.current === started && isFileImportCurrent(started)) {
        setPreparationStage('needs_attention');
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to validate project asset.'
        );
      }
    } finally {
      if (textureReadRef.current === started) {
        textureReadRef.current = null;
        if (mountedRef.current) setTextureBusy(false);
      }
    }
  };

  const handleConfirmModelConversions = async (conversions: readonly ApprovedModelConversion[]) => {
    if (
      !useUniversalAssets ||
      textureReadRef.current ||
      saveBusyRef.current ||
      conversions.length === 0
    ) {
      return;
    }
    const started = beginFileImport();
    textureReadRef.current = started;
    setTextureBusy(true);
    setModelConversionError(null);
    setPreparationStage('converting');
    try {
      const res = await convertAndMergeAuthoringModels({
        sourcePaths: files.map((f) => f.path),
        existing: universalDraftAssets,
        conversions,
        strictSessionGlb: policy.id === 'study_session',
        onStageChange: (stage) => {
          if (textureReadRef.current === started && isFileImportCurrent(started)) {
            setPreparationStage(stage);
          }
        },
      });
      if (textureReadRef.current !== started || !isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      setUniversalDraftAssets(res.assets);
      setInstalled(false);
      setPendingModelConversions([]);
      setStatusMessage(
        res.convertedPaths.length === 1
          ? `Converted and attached ${res.convertedPaths[0]}. Save Module, then install when ready.`
          : `Converted and attached ${res.convertedPaths.length} GLB models. Save Module, then install when ready.`
      );
      if (autoRunLive) setTestRunTick((t) => t + 1);
    } catch (error) {
      if (textureReadRef.current === started && isFileImportCurrent(started)) {
        setPreparationStage('needs_attention');
        setModelConversionError(
          error instanceof Error ? error.message : 'Unable to convert model to GLB.'
        );
      }
    } finally {
      if (textureReadRef.current === started) {
        textureReadRef.current = null;
        if (mountedRef.current) setTextureBusy(false);
      }
    }
  };

  const handleImportTexture = async (path: string, file: File) => {
    if (
      !policy.capabilities.binaryAssets ||
      framework !== 'vanilla' ||
      textureReadRef.current ||
      saveBusyRef.current
    ) {
      return;
    }
    if (useUniversalAssets) {
      await handleImportUniversalBatch([{ path, file }]);
      return;
    }
    const started = beginFileImport();
    textureReadRef.current = started;
    setTextureBusy(true);
    setErrorMessage(null);
    const source: GameModuleRecord = {
      ...draftPreviewModule,
      framework,
      files,
      entry_file: entryFile,
      source_code: entryContent,
    };
    try {
      const next = await readDraftCategoryAsset(source, draftTextures, path, file);
      if (textureReadRef.current !== started || !isFileImportCurrent(started)) {
        reportStaleFileImport(started);
        return;
      }
      setDraftTextures(next);
      setInstalled(false);
      setStatusMessage(
        policy.id === 'study_session'
          ? 'Asset ready. Save Module, then install the saved project from the module library.'
          : 'Texture ready. Save Module, then install the saved project from the module library.'
      );
      if (autoRunLive) setTestRunTick((t) => t + 1);
    } catch (error) {
      if (textureReadRef.current === started && isFileImportCurrent(started)) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : policy.id === 'study_session'
            ? 'Unable to validate Session PNG or GLB asset.'
            : 'Unable to validate PNG texture.'
        );
      }
    } finally {
      if (textureReadRef.current === started) {
        textureReadRef.current = null;
        if (mountedRef.current) setTextureBusy(false);
      }
    }
  };

  const handleRemoveTexture = (path: string) => {
    if (saveBusyRef.current) return;
    textureReadRef.current = null;
    fileImportRequestRef.current += 1;
    setTextureBusy(false);
    setSelectedAssetPath((curr) => (curr === path ? null : curr));
    if (useUniversalAssets) {
      setUniversalDraftAssets((prev) => prev.filter((asset) => asset.descriptor.path !== path));
      setErrorMessage(null);
      setStatusMessage('Asset removed from draft. Save Module to keep the change.');
    } else {
      setDraftTextures((prev) => prev.filter((asset) => asset.descriptor.path !== path));
      setErrorMessage(null);
      setStatusMessage(
        policy.id === 'study_session'
          ? 'Asset removed from draft. Save Module to keep the change.'
          : 'Texture removed from draft. Save Module to keep the change.'
      );
    }
    if (autoRunLive) setTestRunTick((t) => t + 1);
  };

  return (
    <div className="app-mobile-page mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 space-y-5">
      <GameWorkspaceHeader
        policy={policy}
        busy={saveBusy || textureBusy}
        newProjectBusy={saveBusy}
        tab={tab}
        ideStep={ideStep}
        canPushFiles={
          policy.capabilities.githubTransfer &&
          files.length > 0 &&
          !textureBusy &&
          !saveBusy &&
          !projectTokenRef.current?.assetRevision
        }
        onChangeTab={(nextTab) => {
          setTab(nextTab);
          if (nextTab === 'modules') {
            onSelectGameRoute?.(undefined);
          } else if (editingId) {
            onSelectGameRoute?.(editingId);
          }
        }}
        onOpenGithubImport={
          policy.capabilities.githubTransfer ? handleOpenGithubModal : undefined
        }
        onOpenGithubPull={
          policy.capabilities.githubTransfer
            ? () => {
                if (textureReadRef.current || projectTokenRef.current?.assetRevision) {
                  setErrorMessage('Wait for the current resource operation to finish before pulling.');
                  return;
                }
                setGithubPullTarget({
                  epoch: contextEpochRef.current,
                  id: editingId,
                  files,
                  entryFile,
                  framework,
                  assets: explorerResourceAssets.map((a) => ({
                    path: a.descriptor.path,
                    sha256: a.descriptor.sha256,
                  })),
                });
              }
            : undefined
        }
        onOpenGithubPush={
          policy.capabilities.githubTransfer
            ? () => {
                if (textureReadRef.current || projectTokenRef.current?.assetRevision) {
                  setErrorMessage('Wait for the current resource operation to finish before pushing.');
                  return;
                }
                let lock: PackageDependencyLock | undefined;
                try {
                  lock = inspectLocalProjectDependencies({
                    framework,
                    files,
                    entryFile,
                    sourceCode: entryContent,
                  }).lock;
                } catch {
                  lock = undefined;
                }
                setGithubPushFiles({
                  files: files.map((f) => ({ ...f })),
                  assets: explorerResourceAssets.map((a) => ({
                    path: a.descriptor.path,
                    bytes: a.bytes,
                  })),
                  dependencyLock: lock,
                });
              }
            : undefined
        }
        onOpenAiGuide={() => setAiGuideOpen(true)}
        onStartNewGame={handleStartNewGameWizard}
      />

      {pendingDraftRecovery && (
        <div
          role="region"
          aria-label="Recover unsaved IDE draft"
          className="rounded-xl border border-indigo-400/50 bg-indigo-50/90 dark:bg-indigo-950/40 px-4 py-3 text-sm text-indigo-950 dark:text-indigo-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">
              Unsaved IDE draft found for “{pendingDraftRecovery.state.name || 'Untitled'}”
            </p>
            <p className="text-xs opacity-85">
              Saved {new Date(pendingDraftRecovery.state.savedAt).toLocaleString()} ·{' '}
              {pendingDraftRecovery.state.files.length} source file(s)
              {pendingDraftRecovery.state.stagedAssets.length > 0
                ? ` · ${pendingDraftRecovery.state.stagedAssets.length} staged asset(s)`
                : ''}
              {pendingDraftRecovery.baselineChanged
                ? ' · Warning: stored project changed after this draft was written.'
                : ''}
              {pendingDraftRecovery.missingAssetsError
                ? ` · ${pendingDraftRecovery.missingAssetsError}`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(pendingDraftRecovery.missingAssetsError)}
              onClick={() => applyRecoveredDraftBundle(pendingDraftRecovery)}
              className="holo-btn-primary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteGameIdeDraftCheckpoint(owner, policy.id, pendingDraftRecovery.state.projectId, pendingDraftRecovery.checkpoint.revision).then(ok=>{
                  if(!ok){setDraftConflictError('The saved draft changed or could not be discarded. Load the newer draft first.');return;}
                  checkpointRevisionRef.current=undefined;
                  setPendingDraftRecovery(null);
                });
              }}
              className="holo-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {draftConflictError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/50 bg-amber-50/90 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{draftConflictError}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadGameIdeDraftCheckpoint({
                  ownerId: owner,
                  repo,
                  integrationType: policy.id,
                  projectId: editingId ?? null,
                }).then((bundle) => {
                  if (bundle?.missingAssetsError) setDraftConflictError(bundle.missingAssetsError);
                  else if (bundle) applyRecoveredDraftBundle(bundle);
                  else setDraftConflictError(null);
                });
              }}
              className="holo-btn-primary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Load Newer Draft
            </button>
            <button
              type="button"
              onClick={() => {
                void (async()=>{
                  
                  const current=await loadGameIdeDraftCheckpoint({ownerId:owner,repo,integrationType:policy.id,projectId:editingId ?? null});
                  checkpointRevisionRef.current=current?.checkpoint.revision??0;
                  await flushIdeDraftCheckpointNow();
                })().catch(()=>setDraftConflictError('Unable to read the current saved draft. Keep your editor open.'));
              }}
              className="holo-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Keep My Draft
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-100"
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-900 dark:text-rose-100"
        >
          {errorMessage}
        </div>
      )}

      {tab === 'modules' ? (
        <GameModuleLibrary
          onPlayAdventure={onPlayAdventure}
          onPlayIndependent={onPlayIndependent}
          marketplaceContext={repo?{owner,repo,onChanged:onModulesChanged}:undefined}
          policy={policy}
          sessionLibrary={policy.id === 'study_session'}
          modules={categoryModules}
          customModulesCount={customModules.length}
          protectedAssetIds={protectedAssetIds}
          quotaAssetIds={new Set(categoryModules.filter(m=>repo.getProjectAssetSaveToken(m.id)?.universalRevision).map(m=>m.id))}
          installationBusy={saveBusy || textureBusy}
          onOpenGithubImport={
            policy.capabilities.githubTransfer ? handleOpenGithubModal : undefined
          }
          onImportPackageZip={(event) => void handleImportPackageZip(event)}
          onImportRunnableApp={(event) => void handleImportRunnableApp(event)}
          onToggleInstall={(mod) => void handleToggleInstall(mod)}
          onDownloadPackage={handleDownloadPackageFromCard}
          onDownloadApp={handleDownloadRunnableAppFromCard}
          onEditInIde={requestLoadModule}
          onRequestDelete={(mod) => {
            if (saveBusyRef.current) return;
            try {
              setRetainRunnableOnDelete(false);
              deleteTokenRef.current = repo.verifyDisplayedModuleToken(mod);
              setDeleteTarget(mod);
            } catch (error) {
              setErrorMessage(
                error instanceof Error
                  ? error.message
                  : 'Project changed before deletion. Reopen the library.'
              );
            }
          }}
          onRequestDeleteCode={(mod) => {
            if (saveBusyRef.current || textureReadRef.current) return;
            const open = () => {
              try {
                setRetainRunnableOnDelete(true);
                deleteTokenRef.current = repo.verifyDisplayedModuleToken(mod);
                setDeleteTarget(mod);
              } catch (error) {
                setErrorMessage(
                  error instanceof Error
                    ? error.message
                    : 'Project changed before deletion. Reopen the library.'
                );
              }
            };
            if (editingId === mod.id && isDraftDirty) {
              requestGuardedTransition({ type: 'workspace_callback', callback: open });
            } else {
              open();
            }
          }}
          onStartNewGame={handleStartNewGameWizard}
        />
      ) : (
        <div className="space-y-4">
          <GameSetupStepper
            ideStep={ideStep}
            framework={framework}
            frameworkLabel={activeFrameworkInfo.name}
            supportedTypes={supportedTypes}
            filesCount={files.length}
            onSelectStep={(step) => {
              if (step === 'code') {
                handleProceedToCode();
              } else {
                setIdeStep(step);
              }
            }}
          />

          {ideStep !== 'code' ? (
            <GameSetupSteps
              policy={policy}
              ideStep={ideStep}
              editingId={editingId}
              framework={framework}
              supportedTypes={supportedTypes}
              editableSourceModules={editableSourceModules}
              onStartNewGame={handleStartNewGameWizard}
              onLoadModule={requestLoadModule}
              onImportModuleJson={handleImportModuleJson}
              onSelectSupportedType={handleSelectSupportedType}
              onProceedToCode={handleProceedToCode}
            />
          ) : (
            /* Step 3: Unified Shared IDE Workbench */
            <div className="space-y-3 min-w-0">
              <div className="ide-project-toolbar holo-card rounded-2xl p-3.5 space-y-3">
                <div className="ide-project-heading">
                  <div className="ide-project-identity">
                    <label htmlFor="ide-mod-name" className="sr-only">
                      Module Name
                    </label>
                    <input
                      id="ide-mod-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Module Name"
                      className="ide-project-name holo-input rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
                    />

                    <div className="ide-project-meta text-xs text-slate-600 dark:text-slate-400">
                      <span className="ide-project-framework inline-flex items-center gap-1.5">
                        <Layers
                          className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 font-medium text-slate-800 dark:text-slate-200">
                          {activeFrameworkInfo.name}
                          {localEngine ? ' · ' + LOCAL_ENGINE_LABELS[localEngine] : ''}
                        </span>
                      </span>

                      <button
                        type="button"
                        onClick={handleRegenerateProject}
                        className="ide-project-starter holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                      >
                        {files.length === 0 ? 'Generate Starter' : 'Reset Starter'}
                      </button>

                      <div className="ide-project-support">
                        {policy.wizardMode === 'multiple_item_types'
                          ? 'Study Item Support:'
                          : 'Study Type:'}{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {supportedTypes.map(getItemTypeLabel).join(', ')}
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIdeStep('types')}
                        className="ide-project-change-type text-indigo-600 dark:text-sky-400 font-semibold hover:underline"
                      >
                        Change Type
                      </button>
                    </div>
                  </div>

                  <div className="ide-project-primary-actions">
                    <span className="ide-project-status text-xs text-slate-500 dark:text-slate-400">
                      {isDraftDirty
                        ? 'Unsaved changes'
                        : editingId
                        ? installed
                          ? 'Saved · Installed'
                          : 'Saved draft'
                        : 'New project'}
                    </span>

                    <button
                      type="button"
                      onClick={handleRunStageNow}
                      className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Run Stage</span>
                    </button>

                    <button
                      type="button"
                      disabled={saveBusy || textureBusy}
                      onClick={() => void handleSaveModule()}
                      className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Save Module</span>
                    </button>
                  </div>
                </div>

                <div className="ide-project-secondary-actions pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80">
                  <div className="ide-project-tools">
                    <div
                      role="group"
                      aria-label="Workspace layout"
                      className="ide-project-desktop-layout holo-card-subtle items-center rounded-xl p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={workbenchLayout === 'explorer-code'}
                        onClick={() => setWorkbenchLayout('explorer-code')}
                        title="Show Explorer and Code Editor"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                          workbenchLayout === 'explorer-code'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PanelLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Explorer</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={workbenchLayout === 'focus-code'}
                        onClick={() => setWorkbenchLayout('focus-code')}
                        title="Focus Code Editor"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                          workbenchLayout === 'focus-code'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Code2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Focus</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={liveTestMode === 'docked'}
                        onClick={() => {
                          setLiveTestMode('docked');
                          if (workbenchLayout === 'focus-code') {
                            setWorkbenchLayout('explorer-code');
                          }
                        }}
                        title="Dock Live Test Stage in Right Sidebar"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                          liveTestMode === 'docked'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PanelRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Dock</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setQuickOpen(true)}
                      title="Quick Open File (Ctrl/Cmd + P)"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Quick Open</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShortcutsOpen(true)}
                      aria-label="Keyboard Shortcuts"
                      title="Keyboard Shortcuts"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailsOpen((v) => !v)}
                      aria-expanded={detailsOpen}
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Details</span>
                      {detailsOpen ? (
                        <ChevronUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="ide-project-export-tools">
                    {repo&&<EditorPublicationAction repo={repo} owner={owner} category={policy.id} projectId={editingId}
                      expected={projectTokenRef.current} disabled={isDraftDirty||saveBusy||Boolean(textureReadRef.current)}
                      onPublished={onModulesChanged}/>} 
                    <button
                      type="button"
                      onClick={handleExportModuleJson}
                      title="Export editable IDE project JSON, including supported quota-backed assets"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Export Source</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownloadPackageFromIde()}
                      title="Download verifiable offline package (.studyverse-package.zip)"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Export Package (.zip)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadRunnableAppFromIde}
                      title="Build and download standalone runnable application (.studyverse-app.html) without editable source code"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl border border-emerald-500/50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Download App</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenSecondWindow}
                      aria-pressed={
                        liveTestMode === 'window' && liveTestWindowOpen && !liveTestMinimized
                      }
                      title="Open Live Test in floating Second Window"
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        liveTestMode === 'window' && liveTestWindowOpen && !liveTestMinimized
                          ? 'holo-btn-secondary !border-sky-400/60 text-indigo-700 dark:text-sky-300'
                          : 'holo-btn-secondary text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <AppWindow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Second Window</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenFullscreenStage}
                      title="Open Live Test Stage in Full Screen"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Full Screen</span>
                    </button>
                  </div>
                </div>

                {detailsOpen && (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                    <div className="md:col-span-3">
                      <label
                        htmlFor="ide-mod-bundle"
                        className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                      >
                        Bundle Name (Optional)
                      </label>
                      <input
                        id="ide-mod-bundle"
                        type="text"
                        value={bundleName}
                        onChange={(e) => setBundleName(e.target.value)}
                        className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <label
                        htmlFor="ide-mod-desc"
                        className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                      >
                        Description
                      </label>
                      <input
                        id="ide-mod-desc"
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="md:col-span-3 flex items-end pb-1.5">
                      {policy.id === 'study_session' ? (
                        editingId ? (
                          <button
                            type="button"
                            disabled={saveBusy || isDraftDirty}
                            onClick={() => {
                              const savedMod = categoryModules.find((m) => m.id === editingId);
                              if (savedMod) void handleToggleInstall(savedMod);
                            }}
                            className="holo-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            {installed
                              ? 'Uninstall Module'
                              : `Install into ${policy.installTargetLabel}`}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Save project first, then install into Study Session.
                          </span>
                        )
                      ) : (
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={installed}
                            disabled={
                              draftTextures.length > 0 ||
                              universalDraftAssets.length > 0 ||
                              saveBusy ||
                              textureBusy
                            }
                            onChange={(e) => setInstalled(e.target.checked)}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                          <span>
                            {draftTextures.length || universalDraftAssets.length
                              ? 'Install saved asset project from the module library'
                              : `Install inside ${policy.installTargetLabel}`}
                          </span>
                        </label>
                      )}
                    </div>

                    {policy.capabilities.sessionRequirements && (
                      <div className="md:col-span-12 flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                        <div className="w-full min-w-0 sm:w-auto sm:min-w-[260px]">
                          <label
                            htmlFor="ide-session-requirements"
                            className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                          >
                            Session Progression Requirements
                          </label>
                          <select
                            id="ide-session-requirements"
                            value={sessionRequirementsToPresetId(sessionRequirements)}
                            onChange={(e) =>
                              setSessionRequirements(
                                sessionRequirementsFromPresetId(
                                  e.target.value as SessionProgressionPresetId
                                )
                              )
                            }
                            className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="default">
                              Default (Continuous Completion or Mastery)
                            </option>
                            <option value="continuous_completion_and_mastery">
                              Continuous only (Completion or Mastery)
                            </option>
                            <option value="continuous_completion_only">
                              Continuous Completion only
                            </option>
                            <option value="continuous_mastery_only">
                              Continuous Mastery only
                            </option>
                            <option value="legacy_normal_compatible">
                              Legacy Normal-compatible (allows Normal, Completion, Mastery)
                            </option>
                            <option value="legacy_normal_only">
                              Legacy Normal only
                            </option>
                          </select>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex-1 min-w-0 sm:min-w-[220px]">
                          Unmarked Session Games default to Continuous Completion with After Answering. Choose an option here for Mastery-only games or explicitly compatible legacy Normal modules.
                        </p>
                      </div>
                    )}

                    <div className="md:col-span-12">
                      <IdeDependencyDetailsBar
                        repo={repo}
                        editingId={editingId ?? null}
                        framework={framework}
                        files={files}
                        entryFile={entryFile}
                        draftAssetCount={universalDraftAssets.length || draftTextures.length}
                        draftAssetBytes={(
                          universalDraftAssets.length ? universalDraftAssets : draftTextures
                        ).reduce((sum, a) => sum + a.descriptor.byteLength, 0)}
                      />
                    </div>
                  </div>
                )}
              </div>

              <IdePaneSwitcher pane={mobilePane} onChange={(pane) => {
                setMobilePane(pane);
                if (pane !== 'editor') setWorkbenchLayout('explorer-code');
                if (pane === 'preview') { setLiveTestMode('docked'); setLiveTestWindowOpen(true); setLiveTestMinimized(false); }
              }} />
              <div className="ide-responsive-workbench" data-ide-pane={mobilePane} data-ide-layout={workbenchLayout}>
                {workbenchLayout !== 'focus-code' && (
                  <div className="ide-files-pane min-w-0"><FileExplorer
                    projectName={name}
                    assetPanel={
                      policy.capabilities.binaryAssets && framework === 'vanilla' ? (
                        <DraftTexturePanel
                          assets={useUniversalAssets ? undefined : draftTextures}
                          universalAssets={useUniversalAssets ? universalDraftAssets : undefined}
                          busy={textureBusy || saveBusy}
                          mode={policy.id === 'study_session' ? 'session' : 'standard'}
                          universal={useUniversalAssets}
                          preparationStage={useUniversalAssets ? preparationStage : undefined}
                          onImport={(path, file) => void handleImportTexture(path, file)}
                          onImportBatch={
                            useUniversalAssets
                              ? (items) => void handleImportUniversalBatch(items)
                              : undefined
                          }
                          onRemove={handleRemoveTexture}
                        />
                      ) : undefined
                    }
                    resourceAssets={explorerResourceAssets}
                    selectedAssetPath={selectedAssetPath}
                    onSelectAsset={(assetPath) => {
                      setSelectedAssetPath(assetPath);
                      setMobilePane('editor');
                    }}
                    onRemoveAsset={handleRemoveTexture}
                    onImportResourceEntries={
                      useUniversalAssets
                        ? (items) => void handleImportUniversalBatch(items)
                        : policy.capabilities.binaryAssets && framework === 'vanilla'
                        ? (items) => {
                            for (const item of items) {
                              void handleImportTexture(item.path, item.file);
                            }
                          }
                        : undefined
                    }
                    files={files}
                    explicitFolders={explicitFolders}
                    activeFilePath={selectedResourceAsset ? '' : activeFile?.path ?? ''}
                    entryFilePath={entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    customModules={editableSourceModules}
                    editingModuleId={editingId}
                    sidebarTab={sidebarTab}
                    searchFocusTick={searchFocusTick}
                    acceptsEntry={(path) => policy.filePolicy.isAllowedEntryPath(framework, path)}
                    fileExtensionsLabel=".js, .css, .json"
                    strictTextImport={policy.id === 'study_session'}
                    beginProjectImport={beginExplorerDropImport}
                    projectImportBusy={textureBusy || saveBusy}
                    projectImportEpoch={projectEpoch}
                    onChangeSidebarTab={setSidebarTab}
                    onSelectFile={handleSelectFile}
                    onCreateFile={handleCreateFile}
                    onDuplicateFile={handleDuplicateFile}
                    onRenameFile={handleRenameFile}
                    onDeleteFile={handleDeleteFile}
                    onCreateFolder={handleCreateFolder}
                    onRenameFolder={handleRenameFolder}
                    onDeleteFolder={handleDeleteFolder}
                    onImportDroppedEntries={handleImportDroppedEntries}
                    onSetEntryFile={handleSetEntryFile}
                    onLoadModule={requestLoadModule}
                    onStartNewModule={handleStartNewGameWizard}
                    onImportModuleJson={handleImportModuleJson}
                  /></div>
                )}

                <div className="ide-editor-pane min-w-0 space-y-3">
                  <CodeEditorPane
                    openTabs={openTabs}
                    activeFile={selectedResourceAsset ? null : activeFile}
                    activeAsset={selectedResourceAsset}
                    onRemoveActiveAsset={handleRemoveTexture}
                    totalFilesCount={files.length}
                    entryFilePath={entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    jumpToLineRequest={jumpToLineRequest}
                    acceptsEntry={(path) => policy.filePolicy.isAllowedEntryPath(framework, path)}
                    onSelectTab={(p) => handleSelectFile(p)}
                    onCloseTab={handleCloseTab}
                    onCloseOtherTabs={handleCloseOtherTabs}
                    onChangeContent={handleChangeFileContent}
                    onSetEntryFile={handleSetEntryFile}
                    onResetProject={handleRegenerateProject}
                    onSaveModule={() => void handleSaveModule()}
                    onRunStage={handleRunStageNow}
                  />

                  <IdeConsolePanel
                    activeTab={consoleTab}
                    diagnostics={diagnostics}
                    consoleEntries={consoleEntries}
                    onChangeTab={setConsoleTab}
                    onSelectProblemFile={handleSelectFile}
                    onClearConsole={() => setConsoleEntries([])}
                  />
                </div>

                {/* One persistent preview: display changes never reparent the iframe. */}
                <div
                  hidden={liveTestMode === 'docked' && workbenchLayout === 'focus-code'}
                  className={liveTestMode === 'docked' ? 'ide-preview-pane min-w-0' : 'contents'}
                  data-ide-docked={liveTestMode === 'docked' ? 'true' : 'false'}
                >
                  <LiveTestWindow
                    integrationType={policy.id}
                    projectEpoch={projectEpoch}
                    mode={liveTestMode}
                    windowOpen={liveTestWindowOpen}
                    windowMinimized={liveTestMinimized}
                    entryFile={previewEntryFile}
                    supportedType={primaryType}
                    supportedTypes={supportedTypes}
                    sessionRequirements={sessionRequirements}
                    selectedTestSource={selectedTestSource}
                    compatibleLibraryItems={compatibleLibraryItems}
                    activeTestItem={activeTestItem}
                    itemKey={`ide_test_${policy.id}_${previewFramework}_${selectedTestSource}_${previewEntryFile}_${testRunTick}`}
                    runTick={testRunTick}
                    hasPendingDraftChanges={hasPendingDraftChanges}
                    module={draftPreviewModule}
                    textures={useUniversalAssets ? undefined : previewTextures}
                    universalAssets={useUniversalAssets ? previewUniversalAssets : undefined}
                    universalSessionAssets={
                      policy.id === 'study_session' && !projectTokenRef.current?.assetRevision
                    }
                    autoRunLive={autoRunLive}
                    stageViewport={stageViewport}
                    customSize={liveTestCustomSize}
                    onChangeCustomSize={setLiveTestCustomSize}
                    consoleEntries={consoleEntries}
                    onChangeMode={(next) => {
                      setLiveTestMode(next);
                      if (next === 'docked' && workbenchLayout === 'focus-code') {
                        setWorkbenchLayout('explorer-code');
                      }
                    }}
                    onSetWindowOpen={setLiveTestWindowOpen}
                    onSetWindowMinimized={setLiveTestMinimized}
                    onSelectTestSource={(src) => {
                      setSelectedTestSource(src);
                      setTestRunTick((t) => t + 1);
                    }}
                    onToggleAutoRun={() => setAutoRunLive((v) => !v)}
                    onChangeStageViewport={setStageViewport}
                    onRunStage={handleRunStageNow}
                    onConsoleMessage={handleConsoleMessage}
                    onClearConsole={handleClearConsole}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <IdeQuickOpenModal
        open={quickOpen}
        files={files}
        entryFilePath={entryFile}
        dirtyPaths={dirtyPaths}
        onSelectFile={(path) => handleSelectFile(path)}
        onClose={() => setQuickOpen(false)}
      />

      <IdeShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <AiPromptGuideModal
        open={aiGuideOpen}
        integrationType={policy.id}
        initialFramework={framework}
        initialSupportedType={primaryType}
        initialSupportedTypes={supportedTypes}
        onClose={() => setAiGuideOpen(false)}
      />

      {githubModalOpen && (
        <GithubRepoImportModal
          open
          onClose={() => setGithubModalOpen(false)}
          onImport={handleImportGithubFolder}
        />
      )}
      {githubPullTarget && (
        <GithubRepoImportModal
          open
          mode="pull"
          localFiles={githubPullTarget.files}
          localAssets={githubPullTarget.assets}
          onClose={() => setGithubPullTarget(null)}
          onImport={handlePullGithubFolder}
        />
      )}
      {githubPushFiles && (
        <GithubPushModal
          files={githubPushFiles.files}
          assets={githubPushFiles.assets}
          dependencyLock={githubPushFiles.dependencyLock}
          onClose={() => setGithubPushFiles(null)}
        />
      )}

      {pendingGithubSessionConfirm && (
        <TopLayerDialog titleId="github-session-confirm-title" busy={githubConfirmSaving} onCancel={()=>setPendingGithubSessionConfirm(null)}>
          <div className="app-top-layer-panel holo-modal w-full rounded-2xl text-left">
            <header className="app-top-layer-heading p-4 sm:p-5 space-y-1">
              <h2
                id="github-session-confirm-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Confirm Session Game Metadata
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                The selected folder does not declare all Session Game metadata. If the game has a manifest, cancel and choose the complete game folder rather than its source subfolder. Otherwise, confirm the supported item types and progression.
              </p>
            </header>
            <div className="app-top-layer-body p-4 sm:px-5 space-y-4" aria-busy={githubConfirmSaving}>
            {pendingGithubSessionConfirm.error && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
                {pendingGithubSessionConfirm.error}
              </p>
            )}

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
              <span>Project Name</span>
              <input
                type="text"
                disabled={githubConfirmSaving}
                value={pendingGithubSessionConfirm.name}
                onChange={(e) =>
                  setPendingGithubSessionConfirm((prev) =>
                    prev ? { ...prev, name: e.target.value, error: null } : null
                  )
                }
                className="holo-input w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Supported Study Item Types
              </div>
              <StudyItemSupportPicker
                selectedTypes={pendingGithubSessionConfirm.supportedTypes}
                onSelectType={(type) =>
                  !githubConfirmSavingRef.current && setPendingGithubSessionConfirm((prev) => {
                    if (!prev) return null;
                    const exists = prev.supportedTypes.includes(type);
                    const nextTypes = exists
                      ? prev.supportedTypes.length > 1
                        ? prev.supportedTypes.filter((t) => t !== type)
                        : prev.supportedTypes
                      : [...prev.supportedTypes, type];
                    return { ...prev, supportedTypes: nextTypes, error: null };
                  })
                }
              />
            </div>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
              <span>Session Progression Requirements</span>
              <select
                disabled={githubConfirmSaving}
                value={sessionRequirementsToPresetId(
                  pendingGithubSessionConfirm.sessionRequirements
                )}
                onChange={(e) =>
                  setPendingGithubSessionConfirm((prev) =>
                    prev
                      ? {
                          ...prev,
                          sessionRequirements: sessionRequirementsFromPresetId(
                            e.target.value as SessionProgressionPresetId
                          ),
                        }
                      : null
                  )
                }
                className="holo-input w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="default">Default (Continuous Completion or Mastery)</option>
                <option value="continuous_completion_and_mastery">
                  Continuous only (Completion or Mastery)
                </option>
                <option value="continuous_completion_only">Continuous Completion only</option>
                <option value="continuous_mastery_only">Continuous Mastery only</option>
                <option value="legacy_normal_compatible">
                  Legacy Normal-compatible (allows Normal, Completion, Mastery)
                </option>
                <option value="legacy_normal_only">Legacy Normal only</option>
              </select>
            </label>

            </div>
            <footer className="app-top-layer-actions flex flex-wrap justify-end gap-2 p-4 sm:px-5 border-t border-slate-200/70 dark:border-slate-800/80">
              <button
                type="button"
                className="holo-btn-secondary rounded-xl px-4 py-2 text-xs font-semibold"
                disabled={githubConfirmSaving}
                onClick={() => setPendingGithubSessionConfirm(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="holo-btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
                disabled={githubConfirmSaving}
                onClick={() => {
                  const current = pendingGithubSessionConfirm;
                  if (!current || githubConfirmSavingRef.current) return;
                  githubConfirmSavingRef.current=true;setGithubConfirmSaving(true);
                  void (async () => {
                    try {
                      await completeGithubImportSave({
                        prepared: current.prepared,
                        finalName: current.name,
                        finalTypes: current.supportedTypes,
                        finalSessionRequirements: current.sessionRequirements,
                      });
                      setPendingGithubSessionConfirm(null);
                    } catch (err) {
                      setPendingGithubSessionConfirm((prev) =>
                        prev
                          ? {
                              ...prev,
                              error:
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to save imported project.',
                            }
                          : null
                      );
                    } finally {githubConfirmSavingRef.current=false;setGithubConfirmSaving(false);}
                  })();
                }}
              >
                {githubConfirmSaving?'Saving…':'Save Imported Session Project'}
              </button>
            </footer>
          </div>
        </TopLayerDialog>
      )}

      <ConfirmDialog
        open={pendingTransition !== null}
        title="Unsaved game changes"
        description={
          policy.id === 'study_session'
            ? 'Save your session source and asset changes before opening another project or leaving the editor. Saving a binary-asset revision uninstalls that revision; install the saved project from the module library.'
            : 'Save your source and texture changes before opening another project or leaving the editor. Saving a texture project uninstalls that revision; install the saved project from the module library.'
        }
        cancelLabel="Cancel"
        discardLabel="Discard changes"
        confirmLabel={isSavingTransition ? 'Saving…' : 'Save and continue'}
        confirmDisabled={isSavingTransition || saveBusy || textureBusy}
        onCancel={() => {
          if (isSavingTransition) return;
          setPendingTransition(null);
        }}
        onDiscard={() => {
          if (isSavingTransition || saveBusyRef.current || !pendingTransition) return;
          const next = pendingTransition;
          if (checkpointTimerRef.current) {
            window.clearTimeout(checkpointTimerRef.current);
            checkpointTimerRef.current = null;
          }
          if(checkpointDiscardingRef.current)return;
          checkpointDiscardingRef.current=true;
          void (async()=>{
            try{
              await checkpointWriteRef.current?.catch(()=>undefined);
              const removed=await deleteGameIdeDraftCheckpoint(owner,policy.id,editingId ?? null,checkpointRevisionRef.current??0);
              if(!removed){
                setDraftConflictError('The stored draft changed or could not be discarded. Load the newer draft before leaving.');
                return;
              }
              checkpointEpochRef.current++;
              checkpointRevisionRef.current=undefined;
              setDraftConflictError(null);
              setPendingTransition(null);
              executeTransition(next);
            }finally{checkpointDiscardingRef.current=false;}
          })();
        }}
        onConfirm={() => {
          if (isSavingTransition || saveBusyRef.current || !pendingTransition) return;
          const next = pendingTransition;
          void (async () => {
            setIsSavingTransition(true);
            const savedOk = await handleSaveModule();
            setIsSavingTransition(false);
            setPendingTransition(null);
            if (savedOk) {
              executeTransition(next);
            }
          })();
        }}
      />

      <ConfirmDialog
        open={legacyEditTarget !== null}
        title={
          policy.id === 'study_session'
            ? 'Edit session game module?'
            : 'Edit legacy multi-type game module?'
        }
        description={legacyEditTarget?.warningMessage ?? ''}
        confirmLabel={policy.id === 'study_session' ? 'Open in IDE' : 'Open in 1-type IDE'}
        cancelLabel="Cancel"
        onConfirm={() => {
          if (!legacyEditTarget) return;
          const mod = legacyEditTarget.mod;
          setLegacyEditTarget(null);
          commitLoadModuleIntoIde(mod);
        }}
        onCancel={() => setLegacyEditTarget(null)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={retainRunnableOnDelete ? 'Delete Editable Code?' : 'Delete Custom Game Module?'}
        description={
          deleteTarget
            ? retainRunnableOnDelete
              ? `Permanently remove editable code and separate saved assets for "${deleteTarget.name}"? A validated compiled runnable application will remain in your library with its current installation status. Test the saved project first and export a complete backup if you may need to edit it again. Compiled code remains inside the runnable HTML.`
              : `Permanently delete "${deleteTarget.name}" and its saved assets from your local library? Export a complete backup first if needed.`
            : ''
        }
        confirmLabel={retainRunnableOnDelete ? 'Delete Code & Keep App' : 'Delete Module'}
        confirmDisabled={saveBusy}
        destructive
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => {
          if (!saveBusyRef.current) setDeleteTarget(null);
        }}
      />
      <ModelConversionModal
        candidates={pendingModelConversions}
        busy={textureBusy || saveBusy}
        error={modelConversionError}
        onConfirm={(conversions) => void handleConfirmModelConversions(conversions)}
        onCancel={() => {
          if (textureBusy || saveBusy) return;
          setPendingModelConversions([]);
          setModelConversionError(null);
          setPreparationStage(null);
        }}
      />
    </div>
  );
}

