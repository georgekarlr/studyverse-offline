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
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import {
  assertValidModuleAuthoringSupportedTypes,
  STANDARD_STUDY_IDE_POLICY,
  tryGetGameIdePolicy,
  validateModuleAuthoringSupportedTypes,
  type GameIdePolicy,
} from '../../engine/gameIdePolicy';
import {
  filterModulesByIntegrationType,
  isGameIntegrationType,
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from '../../engine/gameIntegrationTypes';
import {
  createDraftSnapshotFromModule,
  getDirtyFilePaths,
  isGameProjectDraftDirty,
  isCurrentGameDraftOperation,
  serializeGameProjectDraft,
  type GameDraftOperationToken,
  type GameProjectDraftSnapshot,
} from '../../engine/gameProjectDraft';
import { inferFrameworkFromFiles, inferStudyItemTypeFromFiles } from '../../engine/githubRepoParser';
import {
  collectAllFolderPaths,
  deleteFolderFromProject,
  importDroppedEntriesIntoProject,
  normalizeFolderPath,
  renameFolderInProject,
  type DroppedFolderEntryInput,
} from '../../engine/ideHelpers';
import {
  getDefaultEntryFilePath,
  getFileLanguage,
  isEntryFile,
  normalizeFilePath,
  normalizeProjectFiles,
  validateProjectFiles,
} from '../../engine/multiFileBundler';
import { MAX_PORTABLE_GAME_BYTES, PORTABLE_GAME_SUFFIX } from '../../engine/portableGamePackage';
import {buildPreparedRunnableApp,createLocalEngineStarter,localEngineForProject,LOCAL_ENGINE_LABELS} from '../../engine/runtime/localEngineProject';
import { validateRunnableTextureApp } from '../../engine/runnableTextureApp';
import { parseRunnableAppHtml, MAX_RUNNABLE_APP_BYTES } from '../../engine/runnableAppBuilder';
import type { StudyRepository,ProjectAssetSaveToken,SaveCustomGameModuleInput } from '../../persistence/repository';
import { LIBRARY_BACKUP_LIMITS } from '../../services/libraryBackupService';
import { prepareNativeWebGlPreviewAssets } from '../../engine/runtime/nativeWebGlPreview';
import type { FolderImport } from '../../services/githubFolderImport';
import { triggerHtmlDownload, triggerJsonDownload } from '../../services/studyService';
import {
  isActiveStudyItemType,
  type CanonicalStudyItem,
  type GameFrameworkId,
  type GameModuleFile,
  type GameModuleRecord,
  type StudyItemType,
  type StudySetWithItems,
} from '../../types/study';
import { type IdeConsoleEntry } from '../games/GeneralModuleGames';
import type { GameDevicePreset } from '../games/gameViewport';
import { AiPromptGuideModal } from '../ide/AiPromptGuideModal';
import { CodeEditorPane } from '../ide/CodeEditorPane';
import { FileExplorer } from '../ide/FileExplorer';
import { DraftTexturePanel } from '../ide/DraftTexturePanel';
import { DRAFT_TEXTURE_LIMITS,EMPTY_DRAFT_TEXTURES, readDraftTexture } from '../../engine/runtime/draftTextureAssets';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { GameModuleLibrary } from '../ide/GameModuleLibrary';
import { GameSetupStepper, GameSetupSteps, type IdeStep } from '../ide/GameSetupSteps';
import { GameWorkspaceHeader } from '../ide/GameWorkspaceHeader';
import {SessionAuthoringWorkspace} from '../ide/SessionAuthoringWorkspace';
import {AdventureAuthoringWorkspace} from '../ide/AdventureAuthoringWorkspace';
import { GithubPushModal } from '../ide/GithubPushModal';
import { GithubRepoImportModal } from '../ide/GithubRepoImportModal';
import { IdeConsolePanel } from '../ide/IdeConsolePanel';
import { IdeQuickOpenModal } from '../ide/IdeQuickOpenModal';
import { IdeShortcutsModal } from '../ide/IdeShortcutsModal';
import { LiveTestWindow, type LiveTestMode } from '../ide/LiveTestWindow';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { getItemSummaryText, getItemTypeLabel } from '../ui/ItemTypeIcon';

interface GameModulesIdeViewProps {
  integrationType: GameIntegrationType;
  modules: GameModuleRecord[];
  sets: StudySetWithItems[];
  repo: StudyRepository;
  onModulesChanged: () => void;
  onOpenStudyConfigurator: () => void;
  registerNavigationGuard?: (guard: ((onProceed: () => void) => void) | null) => void;
  onReturnToSafeCategory?: () => void;
  onPlayAdventure?: (mod: GameModuleRecord) => void;
}

interface ParsedModuleJsonImport {
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedType: StudyItemType;
  entryFile: string;
  files: GameModuleFile[];
}

type PendingTransition =
  | { type: 'load_module'; mod: GameModuleRecord }
  | { type: 'new_module' }
  | { type: 'reset_starter' }
  | { type: 'open_github_import' }
  | { type: 'import_module_json'; parsed: ParsedModuleJsonImport }
  | { type: 'workspace_callback'; callback: () => void };

const ALLOWED_EXTENSIONS = ['.js', '.jsx', '.css', '.json'];

function buildInitialProject(
  policy: GameIdePolicy,
  mod?: GameModuleRecord,
  preferredType?: StudyItemType
): {
  framework: GameFrameworkId;
  supportedType: StudyItemType;
  entryFile: string;
  files: GameModuleFile[];
} {
  if (!mod) {
    const starter = policy.buildStarterProject(
      policy.defaultFramework,
      policy.defaultSupportedType
    );
    return {
      framework: policy.defaultFramework,
      supportedType: policy.defaultSupportedType,
      entryFile: starter.entryFile,
      files: starter.files,
    };
  }
  const framework = mod.framework ?? policy.defaultFramework;
  const supportedType =
    preferredType ??
    mod.supported_types.find(isActiveStudyItemType) ??
    policy.defaultSupportedType;
  if (mod.files && mod.files.length > 0) {
    const normalized = normalizeProjectFiles(
      framework,
      mod.files,
      mod.entry_file,
      mod.source_code
    );
    return {
      framework,
      supportedType,
      entryFile: normalized.entryFile,
      files: normalized.files,
    };
  }
  if (mod.source_code.trim().length > 0) {
    const defaultEntry = getDefaultEntryFilePath(framework);
    return {
      framework,
      supportedType,
      entryFile: defaultEntry,
      files: [{ path: defaultEntry, content: mod.source_code }],
    };
  }
  const starter = policy.buildStarterProject(framework, supportedType);
  return {
    framework,
    supportedType,
    entryFile: starter.entryFile,
    files: starter.files,
  };
}

function buildNewWizardBaseline(policy: GameIdePolicy): {
  framework: GameFrameworkId;
  supportedType: StudyItemType;
  name: string;
  bundleName: string;
  description: string;
  installed: boolean;
  entryFile: string;
  files: GameModuleFile[];
  snapshot: GameProjectDraftSnapshot;
} {
  const starter = policy.buildStarterProject(
    policy.defaultFramework,
    policy.defaultSupportedType
  );
  const snapshot: GameProjectDraftSnapshot = {
    integrationType: policy.id,
    projectId: undefined,
    name: policy.defaultModuleName,
    bundleName: policy.defaultBundleName,
    description: policy.defaultDescription,
    framework: policy.defaultFramework,
    supportedTypes: [policy.defaultSupportedType],
    installed: true,
    entryFile: starter.entryFile,
    files: starter.files.map((f) => ({ path: f.path, content: f.content })),
  };
  return {
    framework: policy.defaultFramework,
    supportedType: policy.defaultSupportedType,
    name: policy.defaultModuleName,
    bundleName: policy.defaultBundleName,
    description: policy.defaultDescription,
    installed: true,
    entryFile: starter.entryFile,
    files: starter.files,
    snapshot,
  };
}

function getNewFileBoilerplate(path: string): string {
  const lang = getFileLanguage(path);
  if (lang === 'json') {
    return '{\n  "enabled": true\n}\n';
  }
  if (lang === 'css') {
    return `/* Styles in ${path} */\n.custom-panel {\n  padding: 12px;\n}\n`;
  }
  if (lang === 'jsx') {
    const baseName = (path.split('/').pop() ?? 'Part').replace(/\.[^.]+$/, '');
    const compName = baseName.replace(/[^A-Za-z0-9]/g, '') || 'SubComponent';
    return `import React from 'react';\n\nexport function ${compName}({ label }) {\n  return <div>{label}</div>;\n}\n`;
  }
  return `// Helper module: ${path}\nexport function createLabel(text) {\n  return String(text || '');\n}\n`;
}

/** The production route uses only the registry readiness decision. The explicit
 * candidate component is also exercised by disposable browser verification. */
export function GameModulesIdeView(props:GameModulesIdeViewProps){
  if(props.integrationType==='study_session'&&isIntegrationTypeEnabled('study_session'))return <SessionGameModulesIdeView {...props}/>;
  if(props.integrationType==='study_adventure'&&isIntegrationTypeEnabled('study_adventure'))return <AdventureGameModulesIdeView {...props}/>;
  return <StandardGameModulesIdeView key={props.integrationType} {...props}/>;
}

export function SessionGameModulesIdeView(props:GameModulesIdeViewProps){
  return <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-4"><SessionAuthoringWorkspace key="study_session" repo={props.repo} onModulesChanged={props.onModulesChanged} registerNavigationGuard={props.registerNavigationGuard} onOpenStudyConfigurator={props.onOpenStudyConfigurator} canConfigureStudy={props.sets.some(set=>set.items.length>0)} sharedWorkspace/></div>;
}

export function AdventureGameModulesIdeView(props:GameModulesIdeViewProps){
  return <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-4"><AdventureAuthoringWorkspace key="study_adventure" repo={props.repo} onModulesChanged={props.onModulesChanged} registerNavigationGuard={props.registerNavigationGuard} onPlayAdventure={props.onPlayAdventure} sharedWorkspace/></div>;
}

function StandardGameModulesIdeView({
  integrationType,
  modules,
  sets,
  repo,
  onModulesChanged,
  onOpenStudyConfigurator,
  registerNavigationGuard,
  onReturnToSafeCategory,
}: GameModulesIdeViewProps) {
  const policyResult = useMemo(() => tryGetGameIdePolicy(integrationType), [integrationType]);
  const policy = policyResult.ok ? policyResult.policy : STANDARD_STUDY_IDE_POLICY;

  const categoryModules = useMemo(
    () =>
      policyResult.ok
        ? filterModulesByIntegrationType(modules, policyResult.policy.id)
        : [],
    [modules, policyResult]
  );
  const customModules = useMemo(
    () => categoryModules.filter((m) => !m.is_builtin),
    [categoryModules]
  );
  const protectedAssetIds=useMemo(()=>new Set(repo.listAssetBearingModuleIds()),[repo,modules]);
  const editableSourceModules = useMemo(
    () => categoryModules.filter((m) => !m.is_builtin && !m.is_compiled_app),
    [categoryModules]
  );

  const initialBootstrap = useMemo(() => {
    const firstCompatible = editableSourceModules.find(
      (mod) => !protectedAssetIds.has(mod.id)&&policy.inspectStoredModuleForEditing(mod).compatible
    );
    if (firstCompatible) {
      const proj = buildInitialProject(policy, firstCompatible);
      return {
        ideStep: 'code' as IdeStep,
        editingId: firstCompatible.id,
        framework: proj.framework,
        name: firstCompatible.name,
        bundleName: firstCompatible.bundle_name ?? '',
        description: firstCompatible.description,
        supportedType: proj.supportedType,
        installed: firstCompatible.installed,
        entryFile: proj.entryFile,
        files: proj.files,
        persistedDraft: createDraftSnapshotFromModule(firstCompatible) as GameProjectDraftSnapshot | null,
        hasStarterEdits: true,
      };
    }
    const wizard = buildNewWizardBaseline(policy);
    return {
      ideStep: 'framework' as IdeStep,
      editingId: undefined,
      framework: wizard.framework,
      name: wizard.name,
      bundleName: wizard.bundleName,
      description: wizard.description,
      supportedType: wizard.supportedType,
      installed: wizard.installed,
      entryFile: wizard.entryFile,
      files: wizard.files,
      persistedDraft: wizard.snapshot as GameProjectDraftSnapshot | null,
      hasStarterEdits: false,
    };
  }, []);

  const [tab, setTab] = useState<'modules' | 'ide'>('modules');
  const [ideStep, setIdeStep] = useState<IdeStep>(initialBootstrap.ideStep);
  const [editingId, setEditingId] = useState<string | undefined>(initialBootstrap.editingId);
  const [framework, setFramework] = useState<GameFrameworkId>(initialBootstrap.framework);
  const [name, setName] = useState<string>(initialBootstrap.name);
  const [bundleName, setBundleName] = useState<string>(initialBootstrap.bundleName);
  const [description, setDescription] = useState<string>(initialBootstrap.description);
  const [supportedType, setSupportedType] = useState<StudyItemType>(initialBootstrap.supportedType);
  const [installed, setInstalled] = useState<boolean>(initialBootstrap.installed);

  const [files, setFiles] = useState<GameModuleFile[]>(initialBootstrap.files);
  const [draftTextures,setDraftTextures]=useState<readonly PreparedCandidateAsset[]>(EMPTY_DRAFT_TEXTURES);
  const [textureBusy,setTextureBusy]=useState(false);
  const textureReadRef=useRef<GameDraftOperationToken|null>(null);
  const projectTokenRef=useRef<ProjectAssetSaveToken|null>(initialBootstrap.editingId?repo.getProjectAssetSaveToken(initialBootstrap.editingId):null);
  const saveBusyRef=useRef(false);
  const [saveBusy,setSaveBusy]=useState(false);
  const deleteTokenRef=useRef<ProjectAssetSaveToken|null>(null);
  const [explicitFolders, setExplicitFolders] = useState<string[]>(() =>
    collectAllFolderPaths(initialBootstrap.files)
  );
  const [entryFile, setEntryFile] = useState<string>(initialBootstrap.entryFile);
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    initialBootstrap.files.map((f) => f.path)
  );
  const [activeFilePath, setActiveFilePath] = useState<string>(initialBootstrap.entryFile);
  const [persistedDraft, setPersistedDraft] = useState<GameProjectDraftSnapshot | null>(
    initialBootstrap.persistedDraft
  );
  const [hasStarterEdits, setHasStarterEdits] = useState<boolean>(initialBootstrap.hasStarterEdits);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'problems' | 'console'>('problems');
  const [consoleEntries, setConsoleEntries] = useState<IdeConsoleEntry[]>([]);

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
  const [autoRunLive, setAutoRunLive] = useState(true);
  const [committedPreview, setCommittedPreview] = useState<{
    files: GameModuleFile[];
    entryFile: string;
    framework: GameFrameworkId;
    textures?: readonly PreparedCandidateAsset[];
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

  const [testRunTick, setTestRunTick] = useState(0);
  const [selectedTestSource, setSelectedTestSource] = useState<string>(
    () => `sample_${initialBootstrap.supportedType}`
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GameModuleRecord | null>(null);
  const [retainRunnableOnDelete,setRetainRunnableOnDelete]=useState(false);
  const [legacyEditTarget, setLegacyEditTarget] = useState<{
    mod: GameModuleRecord;
    warningMessage: string;
  } | null>(null);
  const [pendingTransition, setPendingTransition] = useState<PendingTransition | null>(null);
  const [isSavingTransition, setIsSavingTransition] = useState(false);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubPullTarget, setGithubPullTarget] = useState<{
    epoch: number;
    id: string | undefined;
    files: GameModuleFile[];
    entryFile: string;
    framework: GameFrameworkId;
  } | null>(null);
  const [githubPushFiles, setGithubPushFiles] = useState<GameModuleFile[] | null>(null);

  const contextEpochRef = useRef(0);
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
      supportedTypes: [supportedType],
      installed,
      entryFile,
      files: files.map((f) => ({ path: f.path, content: f.content })),
      assets: draftTextures.map(a=>a.descriptor),
    }),
    [policy.id, editingId, name, bundleName, description, framework, supportedType, installed, entryFile, files,draftTextures]
  );

  const draftSignature = useMemo(() => serializeGameProjectDraft(currentDraftSnapshot), [currentDraftSnapshot]);
  const draftSignatureRef = useRef(draftSignature);
  draftSignatureRef.current = draftSignature;
  const beginFileImport = (): GameDraftOperationToken => ({
    epoch: contextEpochRef.current,
    request: ++fileImportRequestRef.current,
    draft: draftSignatureRef.current,
  });
  const isFileImportCurrent = (started: GameDraftOperationToken): boolean =>
    mountedRef.current && isCurrentGameDraftOperation(started, {
      epoch: contextEpochRef.current,
      request: fileImportRequestRef.current,
      draft: draftSignatureRef.current,
    });
  const reportStaleFileImport = (started: GameDraftOperationToken) => {
    if (mountedRef.current && fileImportRequestRef.current === started.request) {
      setErrorMessage('The editor changed while reading the file. Reopen the import to continue; your current project was not replaced.');
    }
  };

  const isDraftDirty = useMemo(
    () => (policyResult.ok ? textureBusy || saveBusy || isGameProjectDraftDirty(currentDraftSnapshot, persistedDraft) : false),
    [policyResult.ok, currentDraftSnapshot, persistedDraft,textureBusy,saveBusy]
  );

  const isDraftDirtyRef = useRef(isDraftDirty);
  isDraftDirtyRef.current = isDraftDirty;

  // Guard parent Workspace route/category switches while editing an unsaved IDE draft
  const guardWorkspaceCallback = useCallback((onProceed: () => void) => {
    if(saveBusyRef.current){setErrorMessage('A project save is in progress.');return;}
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

  // Warn browser tab close/reload when there are genuinely unsaved IDE edits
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
      textureReadRef.current=null;
      fileImportRequestRef.current+=1;
      setTextureBusy(false);
      setDraftTextures(EMPTY_DRAFT_TEXTURES);
      setFiles(proj.files);
      setExplicitFolders(collectAllFolderPaths(proj.files));
      setEntryFile(proj.entryFile);
      setOpenTabs(proj.files.map((f) => f.path));
      setActiveFilePath(proj.entryFile);
      setCommittedPreview({
        files: proj.files,
        entryFile: proj.entryFile,
        framework: nextFramework,
      });
      setConsoleEntries([]);
    },
    []
  );

  // Re-initialize only on an actual integration category transition (never on sidebar/refresh)
  useEffect(() => {
    const nextPolicyId = policyResult.ok ? policyResult.policy.id : null;
    if (previousPolicyIdRef.current === nextPolicyId) return;
    previousPolicyIdRef.current = nextPolicyId;
    contextEpochRef.current += 1;
    textureReadRef.current=null;
    setTextureBusy(false);
    setDraftTextures(EMPTY_DRAFT_TEXTURES);
    setPendingTransition(null);
    setLegacyEditTarget(null);
    setDeleteTarget(null);
    setGithubModalOpen(false);
    setGithubPullTarget(null);
    setGithubPushFiles(null);
    setStatusMessage(null);
    setErrorMessage(null);

    if (!policyResult.ok) return;
    const nextPolicy = policyResult.policy;
    const firstCompatible = editableSourceModules.find(
      (mod) => !protectedAssetIds.has(mod.id)&&nextPolicy.inspectStoredModuleForEditing(mod).compatible
    );
    if (firstCompatible) {
      const proj = buildInitialProject(nextPolicy, firstCompatible);
      setEditingId(firstCompatible.id);
      projectTokenRef.current=repo.getProjectAssetSaveToken(firstCompatible.id);
      setFramework(proj.framework);
      setName(firstCompatible.name);
      setBundleName(firstCompatible.bundle_name ?? '');
      setDescription(firstCompatible.description);
      setSupportedType(proj.supportedType);
      setInstalled(firstCompatible.installed);
      applyProjectState({ entryFile: proj.entryFile, files: proj.files }, proj.framework);
      setPersistedDraft(createDraftSnapshotFromModule(firstCompatible));
      setHasStarterEdits(true);
      setSelectedTestSource(`sample_${proj.supportedType}`);
      setIdeStep('code');
    } else {
      const wizard = buildNewWizardBaseline(nextPolicy);
      setEditingId(undefined);
      projectTokenRef.current=null;
      setFramework(wizard.framework);
      setName(wizard.name);
      setBundleName(wizard.bundleName);
      setDescription(wizard.description);
      setSupportedType(wizard.supportedType);
      setInstalled(wizard.installed);
      applyProjectState({ entryFile: wizard.entryFile, files: wizard.files }, wizard.framework);
      setPersistedDraft(wizard.snapshot);
      setHasStarterEdits(false);
      setSelectedTestSource(`sample_${wizard.supportedType}`);
      setIdeStep('framework');
    }
    setTab('modules');
  }, [policyResult, editableSourceModules, applyProjectState,repo,protectedAssetIds]);

  useEffect(() => {
    if (!policyResult.ok || tab !== 'ide' || ideStep !== 'code') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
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
      setCommittedPreview({ files, entryFile, framework,textures:draftTextures });
    }
  }, [autoRunLive, files, entryFile, framework,draftTextures]);

  const commitLoadModuleIntoIde = useCallback(
    (requested: GameModuleRecord) => {
      if(requested.is_compiled_app||saveBusyRef.current)return;
      const open=(mod:GameModuleRecord,token:ProjectAssetSaveToken|null,textures:readonly PreparedCandidateAsset[])=>{
      contextEpochRef.current += 1;
      projectTokenRef.current=token;
      const compat = policy.inspectStoredModuleForEditing(mod);
      const proj = buildInitialProject(policy, mod, compat.primaryType);
      setEditingId(mod.id);
      setFramework(proj.framework);
      setName(mod.name);
      setBundleName(mod.bundle_name ?? '');
      setDescription(mod.description);
      setSupportedType(proj.supportedType);
      setInstalled(mod.installed);
      applyProjectState(
        {
          entryFile: proj.entryFile,
          files: proj.files,
        },
        proj.framework
      );
      setDraftTextures(textures);
      setCommittedPreview({files:proj.files,entryFile:proj.entryFile,framework:proj.framework,textures});
      setPersistedDraft({...createDraftSnapshotFromModule(mod),assets:textures.map(a=>a.descriptor)});
      setHasStarterEdits(true);
      setSelectedTestSource(`sample_${proj.supportedType}`);
      setIdeStep('code');
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        setLiveTestWindowOpen(true);
        setLiveTestMinimized(false);
      }
      setTestRunTick((t) => t + 1);
      setErrorMessage(null);
      setStatusMessage(
        compat.warningMessage
          ? `Opened "${mod.name}" in the 1-type editor (${getItemTypeLabel(proj.supportedType)}). Saving will update its supported type; stored data is unchanged until you Save.`
          : null
      );
      setTab('ide');
      };
      const token=repo.getProjectAssetSaveToken(requested.id);
      if(!token){setErrorMessage('Saved project no longer exists.');return;}
      if(!token.assetRevision){
        const latest=repo.listGameModules().find(m=>m.id===requested.id);
        if(latest)open(latest,token,EMPTY_DRAFT_TEXTURES);
        return;
      }
      const started:GameDraftOperationToken={epoch:contextEpochRef.current,request:++fileImportRequestRef.current,draft:draftSignatureRef.current};
      textureReadRef.current=started;setTextureBusy(true);setErrorMessage(null);
      const current=()=>mountedRef.current&&textureReadRef.current===started&&isCurrentGameDraftOperation(started,{epoch:contextEpochRef.current,request:fileImportRequestRef.current,draft:draftSignatureRef.current});
      void (async()=>{
        try{
          const loaded=await repo.readSavedProjectAssets(requested.id,DRAFT_TEXTURE_LIMITS.assets);
          if(!loaded.revision)throw Error('Saved binary revision is missing. Reopen the project.');
          await prepareNativeWebGlPreviewAssets(loaded.module,loaded.revision.assets,DRAFT_TEXTURE_LIMITS);
          if(!current())return;
          open(loaded.module,loaded.token,loaded.revision.assets);
        }catch(error){if(current())setErrorMessage((error instanceof Error?error.message:'Unable to open saved textures.')+' Saved assets are preserved; use a complete library backup.');}
        finally{if(textureReadRef.current===started){textureReadRef.current=null;if(mountedRef.current)setTextureBusy(false);}}
      })();
    },
    [policy, applyProjectState,repo]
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
    const wizard = buildNewWizardBaseline(policy);
    setEditingId(undefined);
    projectTokenRef.current=null;
    setFramework(wizard.framework);
    setName(wizard.name);
    setBundleName(wizard.bundleName);
    setDescription(wizard.description);
    setSupportedType(wizard.supportedType);
    setInstalled(wizard.installed);
    applyProjectState(
      {
        entryFile: wizard.entryFile,
        files: wizard.files,
      },
      wizard.framework
    );
    setPersistedDraft(wizard.snapshot);
    setHasStarterEdits(false);
    setSelectedTestSource(`sample_${wizard.supportedType}`);
    setIdeStep('framework');
    setTestRunTick((t) => t + 1);
    setErrorMessage(null);
    setStatusMessage(null);
    setTab('ide');
  }, [policy, applyProjectState]);

  const commitRegenerateProject = useCallback(() => {
    contextEpochRef.current += 1;
    const starter = policy.buildStarterProject(framework, supportedType);
    applyProjectState(
      {
        entryFile: starter.entryFile,
        files: starter.files,
      },
      framework
    );
    if (!editingId) {
      setPersistedDraft({
        integrationType: policy.id,
        projectId: undefined,
        name,
        bundleName,
        description,
        framework,
        supportedTypes: [supportedType],
        installed,
        entryFile: starter.entryFile,
        files: starter.files.map((f) => ({ path: f.path, content: f.content })),
      });
    }
    setHasStarterEdits(false);
    setTestRunTick((t) => t + 1);
    setErrorMessage(null);
    setStatusMessage(
      `Reset starter project (${starter.files.length} files) for ${getFrameworkInfo(framework).name} · ${getItemTypeLabel(supportedType)}.`
    );
  }, [policy, framework, supportedType, applyProjectState, editingId, name, bundleName, description, installed]);

  const commitImportModuleJson = useCallback(
    (parsed: ParsedModuleJsonImport) => {
      contextEpochRef.current += 1;
      setEditingId(undefined);
      projectTokenRef.current=null;
      setFramework(parsed.framework);
      setName(parsed.name);
      setBundleName(parsed.bundleName);
      setDescription(parsed.description);
      setSupportedType(parsed.supportedType);
      setInstalled(true);
      applyProjectState(
        {
          entryFile: parsed.entryFile,
          files: parsed.files,
        },
        parsed.framework
      );
      // Imported JSON is not yet saved to SQLite; mark dirty until user saves.
      setPersistedDraft(null);
      setHasStarterEdits(true);
      setSelectedTestSource(`sample_${parsed.supportedType}`);
      setIdeStep('code');
      setTestRunTick((t) => t + 1);
      setErrorMessage(null);
      setStatusMessage(
        `Imported "${parsed.name}" (${parsed.files.length} files) into IDE. Click Save Module to save and install.`
      );
      setTab('ide');
    },
    [applyProjectState]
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
      if(saveBusyRef.current){setErrorMessage('A project save is in progress.');return;}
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

  const handleImportGithubFolder = async (result: FolderImport) => {
    const startEpoch = contextEpochRef.current;
    const nextFramework = inferFrameworkFromFiles(result.files);
    const nextType = inferStudyItemTypeFromFiles(result.files);
    const validatedTypes = assertValidModuleAuthoringSupportedTypes(policy.id, [nextType]);
    const project = normalizeProjectFiles(nextFramework, result.files, undefined, '');
    const saved = await repo.saveCustomGameModule({
      name: 'Imported project',
      bundle_name: null,
      description: 'Independent local project.',
      game_type: policy.id,
      framework: nextFramework,
      supported_types: validatedTypes,
      installed: false,
      source_code: project.files.find((f) => f.path === project.entryFile)?.content || '',
      files: project.files,
      entry_file: project.entryFile,
    });
    onModulesChanged();
    if (!mountedRef.current || contextEpochRef.current !== startEpoch) {
      return;
    }
    contextEpochRef.current += 1;
    setEditingId(saved.id);
    projectTokenRef.current=repo.getProjectAssetSaveToken(saved.id);
    setFramework(nextFramework);
    setName(saved.name);
    setBundleName('');
    setDescription(saved.description);
    setSupportedType(validatedTypes[0]);
    setInstalled(false);
    setAutoRunLive(false);
    setLiveTestMode('window');
    setLiveTestWindowOpen(false);
    setLiveTestMinimized(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    applyProjectState(project, nextFramework);
    setPersistedDraft(createDraftSnapshotFromModule(saved));
    setHasStarterEdits(true);
    setSelectedTestSource('sample_' + validatedTypes[0]);
    setIdeStep('code');
    setTab('ide');
    setErrorMessage(null);
    setStatusMessage(
      'Imported ' +
        result.files.length +
        ' files into a new local project.' +
        (result.skipped ? ' Skipped ' + result.skipped + ' unsupported entries.' : '') +
        ' Preview is not started automatically.'
    );
  };

  const handlePullGithubFolder = async (result: FolderImport) => {
    if(draftTextures.length||textureReadRef.current||projectTokenRef.current?.assetRevision||saveBusyRef.current)throw Error('Remove and save texture changes before pulling source files.');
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
    const project = normalizeProjectFiles(framework, result.files, entryFile, '');
    if (
      !project.files.length ||
      !project.files.some((f) => f.path === project.entryFile && isEntryFile(f.path))
    ) {
      throw new Error(
        'The selected folder has no valid entry. Choose the game source folder.'
      );
    }
    // Preserve the local game's identity, metadata, framework, item type and saved snapshot.
    // Never execute pulled code automatically or alter the installed copy before Save.
    setAutoRunLive(false);
    setLiveTestMode('window');
    setLiveTestWindowOpen(false);
    setLiveTestMinimized(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setFiles(project.files);
    setExplicitFolders(collectAllFolderPaths(project.files));
    setEntryFile(project.entryFile);
    setOpenTabs([project.entryFile]);
    setActiveFilePath(project.entryFile);
    setHasStarterEdits(true);
    setCommittedPreview({ files: [], entryFile: '', framework });
    setConsoleEntries([]);
    setConsoleTab('problems');
    setErrorMessage(null);
    setStatusMessage(
      'Pulled ' +
        result.files.length +
        ' files into the current editor. Review Problems, then Run and Save when ready. The saved game is unchanged.'
    );
  };

  const handleToggleInstall = async (mod: GameModuleRecord) => {
    if(saveBusyRef.current||textureReadRef.current)return;
    const epoch=contextEpochRef.current;
    const original=repo.getProjectAssetSaveToken(mod.id);
    saveBusyRef.current=true;setSaveBusy(true);setErrorMessage(null);
    try {
      await repo.setGameModuleInstalled(mod.id,!mod.installed);
      if(mountedRef.current&&contextEpochRef.current===epoch){
        const current=projectTokenRef.current;
        if(editingId===mod.id&&current&&original&&current.sourceSignature===original.sourceSignature&&current.assetRevision===original.assetRevision){
          projectTokenRef.current=repo.getProjectAssetSaveToken(mod.id);
          setInstalled(!mod.installed);
          setPersistedDraft(prev=>prev?{...prev,installed:!mod.installed}:null);
        }
        setStatusMessage(mod.installed?'Module uninstalled. Saved project retained.':'Module installed into '+policy.installTargetLabel+'.');
      }
      onModulesChanged();
    } catch (err) {
      if(mountedRef.current)setErrorMessage(err instanceof Error?err.message:'Unable to update game installation status.');
    } finally {saveBusyRef.current=false;if(mountedRef.current)setSaveBusy(false);}
  };

  const handleSelectFramework = (fw: GameFrameworkId) => {
    if(saveBusyRef.current)return;
    if(fw!==framework&&(draftTextures.length||textureReadRef.current||projectTokenRef.current?.assetRevision)){setErrorMessage('Remove and save texture changes before changing framework.');return;}
    setFramework(fw);
    if (!editingId && !hasStarterEdits) {
      const starter = policy.buildStarterProject(fw, supportedType);
      applyProjectState({ entryFile: starter.entryFile, files: starter.files }, fw);
      setPersistedDraft({
        integrationType: policy.id,
        projectId: undefined,
        name,
        bundleName,
        description,
        framework: fw,
        supportedTypes: [supportedType],
        installed,
        entryFile: starter.entryFile,
        files: starter.files.map((f) => ({ path: f.path, content: f.content })),
      });
    }
  };

  const handleSelectSupportedType = (t: StudyItemType) => {
    setSupportedType(t);
    setSelectedTestSource(`sample_${t}`);
    if (!editingId && !hasStarterEdits) {
      const starter = policy.buildStarterProject(framework, t);
      applyProjectState({ entryFile: starter.entryFile, files: starter.files }, framework);
      setPersistedDraft({
        integrationType: policy.id,
        projectId: undefined,
        name,
        bundleName,
        description,
        framework,
        supportedTypes: [t],
        installed,
        entryFile: starter.entryFile,
        files: starter.files.map((f) => ({ path: f.path, content: f.content })),
      });
    }
  };

  const handleProceedToTypes = () => {
    setIdeStep('types');
  };

  const handleProceedToCode = () => {
    if (!hasStarterEdits && !editingId) {
      const starter = policy.buildStarterProject(framework, supportedType);
      applyProjectState(
        {
          entryFile: starter.entryFile,
          files: starter.files,
        },
        framework
      );
      setPersistedDraft({
        integrationType: policy.id,
        projectId: undefined,
        name,
        bundleName,
        description,
        framework,
        supportedTypes: [supportedType],
        installed,
        entryFile: starter.entryFile,
        files: starter.files.map((f) => ({ path: f.path, content: f.content })),
      });
    }
    setSelectedTestSource(`sample_${supportedType}`);
    setIdeStep('code');
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setLiveTestWindowOpen(true);
      setLiveTestMinimized(false);
    }
    setTestRunTick((t) => t + 1);
  };

  const handleRegenerateProject = () => {
    requestGuardedTransition({ type: 'reset_starter' });
  };

  const handleSelectFile = (path: string, line?: number) => {
    if (!files.some((f) => f.path === path)) return;
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActiveFilePath(path);
    if (line && line > 0) {
      setJumpToLineRequest({ filePath: path, line, tick: Date.now() });
    }
  };

  const handleCloseTab = (path: string) => {
    const idx = openTabs.indexOf(path);
    const nextTabs = openTabs.filter((p) => p !== path);
    setOpenTabs(nextTabs);
    if (activeFilePath === path) {
      const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0] ?? '';
      setActiveFilePath(fallback);
    }
  };

  const handleCloseOtherTabs = (keepPath: string) => {
    if (!files.some((f) => f.path === keepPath)) return;
    setOpenTabs([keepPath]);
    setActiveFilePath(keepPath);
  };

  const handleChangeFileContent = (path: string, nextContent: string) => {
    setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content: nextContent } : f)));
    setHasStarterEdits(true);
  };

  const handleCreateFile = (rawPath: string): { ok: boolean; error?: string } => {
    let norm = normalizeFilePath(rawPath);
    if (!norm) return { ok: false, error: 'Enter a valid file path.' };
    if (!norm.includes('.')) {
      norm = `${norm}.js`;
    }
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => norm.toLowerCase().endsWith(ext));
    if (!hasAllowedExt) {
      return { ok: false, error: 'Supported extensions: .js, .jsx, .css, .json' };
    }
    if (files.some((f) => f.path === norm)) {
      return { ok: false, error: `"${norm}" already exists.` };
    }
    const created: GameModuleFile = {
      path: norm,
      content: getNewFileBoilerplate(norm),
    };
    const nextFiles = [...files, created];
    setFiles(nextFiles);
    setExplicitFolders((prev) => collectAllFolderPaths(nextFiles, prev));
    setOpenTabs((prev) => [...prev, norm]);
    setActiveFilePath(norm);
    setHasStarterEdits(true);
    return { ok: true };
  };

  const handleDuplicateFile = (sourcePath: string): { ok: boolean; error?: string } => {
    const sourceFile = files.find((f) => f.path === sourcePath);
    if (!sourceFile) return { ok: false, error: 'Source file not found.' };
    const dotIdx = sourcePath.lastIndexOf('.');
    const base = dotIdx === -1 ? sourcePath : sourcePath.slice(0, dotIdx);
    const ext = dotIdx === -1 ? '.js' : sourcePath.slice(dotIdx);
    let candidate = `${base}.copy${ext}`;
    let counter = 2;
    while (files.some((f) => f.path === candidate)) {
      candidate = `${base}.copy${counter}${ext}`;
      counter++;
    }
    const nextFiles = [...files, { path: candidate, content: sourceFile.content }];
    setFiles(nextFiles);
    setOpenTabs((prev) => [...prev, candidate]);
    setActiveFilePath(candidate);
    setHasStarterEdits(true);
    return { ok: true };
  };

  const handleRenameFile = (oldPath: string, rawNewPath: string): { ok: boolean; error?: string } => {
    const norm = normalizeFilePath(rawNewPath);
    if (!norm) return { ok: false, error: 'File path cannot be empty.' };
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => norm.toLowerCase().endsWith(ext));
    if (!hasAllowedExt) {
      return { ok: false, error: 'Supported extensions: .js, .jsx, .css, .json' };
    }
    if (norm !== oldPath && files.some((f) => f.path === norm)) {
      return { ok: false, error: `"${norm}" already exists.` };
    }
    if (norm === oldPath) return { ok: true };

    const nextFiles = files.map((f) => (f.path === oldPath ? { ...f, path: norm } : f));
    setFiles(nextFiles);
    setExplicitFolders((prev) => collectAllFolderPaths(nextFiles, prev));
    setOpenTabs((prev) => prev.map((p) => (p === oldPath ? norm : p)));
    if (activeFilePath === oldPath) setActiveFilePath(norm);
    if (entryFile === oldPath) setEntryFile(norm);
    setHasStarterEdits(true);
    return { ok: true };
  };

  const handleDeleteFile = (targetPath: string) => {
    const nextFiles = files.filter((f) => f.path !== targetPath);
    setFiles(nextFiles);

    if (nextFiles.length === 0) {
      setOpenTabs([]);
      setActiveFilePath('');
      setEntryFile('');
      setHasStarterEdits(true);
      setErrorMessage(null);
      return;
    }

    const nextTabs = openTabs.filter((p) => p !== targetPath);
    const safeTabs = nextTabs.length > 0 ? nextTabs : [nextFiles[0].path];
    setOpenTabs(safeTabs);

    if (activeFilePath === targetPath) {
      setActiveFilePath(safeTabs[0] ?? '');
    }
    if (entryFile === targetPath) {
      const nextEntry = nextFiles.find((f) => isEntryFile(f.path))?.path ?? '';
      setEntryFile(nextEntry);
    }
    setHasStarterEdits(true);
  };

  const handleCreateFolder = (rawFolderPath: string): { ok: boolean; error?: string } => {
    const norm = normalizeFolderPath(rawFolderPath);
    if (!norm) return { ok: false, error: 'Enter a valid folder path.' };
    if (files.some((f) => f.path === norm)) {
      return { ok: false, error: `"${norm}" matches an existing file.` };
    }
    if (explicitFolders.includes(norm)) {
      return { ok: false, error: `Folder "${norm}" already exists.` };
    }
    setExplicitFolders((prev) => collectAllFolderPaths(files, [...prev, norm]));
    setHasStarterEdits(true);
    return { ok: true };
  };

  const handleRenameFolder = (
    oldFolderPath: string,
    newFolderPath: string
  ): { ok: boolean; error?: string } => {
    const savedMap: Record<string, string> = {};
    for (const f of persistedDraft?.files ?? []) savedMap[f.path] = f.content;

    const res = renameFolderInProject({
      files,
      explicitFolders,
      openTabs,
      activeFilePath,
      entryFile,
      savedSnapshots: savedMap,
      oldFolderPath,
      rawNewFolderPath: newFolderPath,
    });
    if (!res.ok) return { ok: false, error: res.error };

    setFiles(res.files);
    setExplicitFolders(collectAllFolderPaths(res.files, res.explicitFolders));
    setOpenTabs(res.openTabs);
    setActiveFilePath(res.activeFilePath);
    setEntryFile(res.entryFile);
    setHasStarterEdits(true);
    return { ok: true };
  };

  const handleDeleteFolder = (folderPath: string): { ok: boolean; error?: string } => {
    const savedMap: Record<string, string> = {};
    for (const f of persistedDraft?.files ?? []) savedMap[f.path] = f.content;

    const res = deleteFolderFromProject({
      files,
      explicitFolders,
      openTabs,
      activeFilePath,
      entryFile,
      savedSnapshots: savedMap,
      targetFolderPath: folderPath,
    });
    if (!res.ok) return { ok: false, error: res.error };

    setFiles(res.files);
    setExplicitFolders(res.explicitFolders);
    setOpenTabs(res.openTabs);
    setActiveFilePath(res.activeFilePath);
    setEntryFile(res.entryFile);
    setHasStarterEdits(true);
    setErrorMessage(null);
    if (res.files.length === 0) {
      setStatusMessage(
        `Deleted folder "${folderPath}". Project is now empty — drop a folder or create a script file to run.`
      );
    }
    return { ok: true };
  };

  const handleImportDroppedEntries = (entries: DroppedFolderEntryInput[]) => {
    setErrorMessage(null);
    const res = importDroppedEntriesIntoProject({
      files,
      explicitFolders,
      openTabs,
      activeFilePath,
      entryFile,
      entries,
    });

    if (res.importedFilesCount === 0 && res.importedFoldersCount === 0) {
      setErrorMessage(
        res.skippedPaths.length > 0
          ? `No supported IDE files (.js, .jsx, .css, .json) found in dropped folder. Skipped ${res.skippedPaths.length} unsupported file(s).`
          : 'Dropped folder contained no supported files or folders.'
      );
      return;
    }

    setFiles(res.files);
    setExplicitFolders(res.explicitFolders);
    setOpenTabs(res.openTabs);
    setActiveFilePath(res.activeFilePath);
    setEntryFile(res.entryFile);
    setHasStarterEdits(true);
    if(autoRunLive){setCommittedPreview({ files: res.files, entryFile: res.entryFile, framework,textures:draftTextures });setTestRunTick(t=>t+1);}
    const skippedNote =
      res.skippedPaths.length > 0
        ? ` (${res.skippedPaths.length} unsupported file(s) skipped)`
        : '';
    setStatusMessage(
      `Imported ${res.importedFilesCount} file(s) across ${res.importedFoldersCount} folder(s)${skippedNote}.`
    );
  };

  const handleSetEntryFile = (path: string) => {
    if (!isEntryFile(path)) return;
    setEntryFile(path);
    setHasStarterEdits(true);
    if(autoRunLive){setCommittedPreview({ files, entryFile: path, framework,textures:draftTextures });setTestRunTick(t=>t+1);}
    setStatusMessage(`Entry file set to "${path}".`);
  };

  const handleRunStageNow = () => {
    setCommittedPreview({ files, entryFile, framework,textures:draftTextures });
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

  const localEngine=useMemo(()=>localEngineForProject({framework,files,entryFile,sourceCode:entryContent}),[framework,files,entryFile,entryContent]);
  const diagnostics = useMemo(
    () => validateProjectFiles(framework, files, entryFile,true,true),
    [framework, files, entryFile]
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
    if(saveBusyRef.current||textureReadRef.current){setErrorMessage('Finish the current asset operation before saving.');return false;}
    if (!policyResult.ok) {
      setErrorMessage(policyResult.error);
      return false;
    }
    if (files.length === 0 || !files.some((f) => isEntryFile(f.path))) {
      setErrorMessage(
        'Project is empty or missing an entry file. Add a JavaScript, JSX or supported HTML entry before saving.'
      );
      return false;
    }
    const typeCheck = validateModuleAuthoringSupportedTypes(policy.id, [supportedType]);
    if (!typeCheck.ok) {
      setErrorMessage(typeCheck.error);
      return false;
    }
    const saveEpoch = contextEpochRef.current;
    const startSignature=draftSignatureRef.current;
    const expected=projectTokenRef.current?.moduleId===editingId?projectTokenRef.current:null;
    const coordinated=draftTextures.length>0||Boolean(expected?.assetRevision);
    saveBusyRef.current=true;setSaveBusy(true);
    try {
      const input:SaveCustomGameModuleInput={
        id: editingId,
        name,
        bundle_name: bundleName || null,
        description,
        game_type: policy.id,
        framework,
        supported_types: typeCheck.supportedTypes,
        installed:draftTextures.length||localEngine?false:installed,
        source_code: entryContent,
        files,
        entry_file: entryFile,
      };
      if(coordinated&&editingId&&!expected)throw Error('Reopen the saved project before changing its assets.');
      if(draftTextures.length)await prepareNativeWebGlPreviewAssets({id:editingId??'ide_preview',name,bundle_name:bundleName||null,description,game_type:policy.id,framework,supported_types:typeCheck.supportedTypes,installed:false,is_builtin:false,source_code:entryContent,files,entry_file:entryFile,created_at:'',updated_at:''},draftTextures,DRAFT_TEXTURE_LIMITS);
      if(!mountedRef.current||contextEpochRef.current!==saveEpoch||draftSignatureRef.current!==startSignature)throw Error('The editor changed during texture validation. Save the current draft again.');
      const result=coordinated?await repo.saveCustomGameModuleWithAssets(input,{expected,inputs:draftTextures.map(a=>({path:a.descriptor.path,bytes:a.bytes})),budget:DRAFT_TEXTURE_LIMITS.assets,backupLimits:LIBRARY_BACKUP_LIMITS}):{module:await repo.saveCustomGameModule(input),revision:null};
      const saved=result.module;
      if (!mountedRef.current || contextEpochRef.current !== saveEpoch) {
        onModulesChanged();
        return false;
      }
      const unchanged=draftSignatureRef.current===startSignature;
      projectTokenRef.current=repo.getProjectAssetSaveToken(saved.id);
      setEditingId(saved.id);
      setHasStarterEdits(true);
      const savedTextures=result.revision?.assets??EMPTY_DRAFT_TEXTURES;
      setPersistedDraft({...createDraftSnapshotFromModule(saved),assets:savedTextures.map(a=>a.descriptor)});
      if(unchanged){setDraftTextures(savedTextures);setInstalled(saved.installed);if(autoRunLive)setCommittedPreview({files:saved.files??files,entryFile,framework,textures:savedTextures});}
      onModulesChanged();
      if(autoRunLive)setTestRunTick(t=>t+1);
      setStatusMessage(
        `"${saved.name}" (${(saved.files ?? files).length} files · ${getFrameworkInfo(
          saved.framework
        ).name} · ${getItemTypeLabel(supportedType)}) saved${
          saved.installed ? ` and installed into ${policy.installTargetLabel}` : ''
        }.`
      );
      if(!unchanged)setStatusMessage('Earlier project snapshot saved; newer draft changes still need saving.');
      return unchanged;
    } catch (err) {
      if(mountedRef.current&&contextEpochRef.current===saveEpoch)setErrorMessage(err instanceof Error ? err.message : 'Unable to save game module.');
      return false;
    } finally {saveBusyRef.current=false;if(mountedRef.current)setSaveBusy(false);}
  }, [
    policyResult,
    policy,
    files,
    supportedType,
    repo,
    editingId,
    name,
    bundleName,
    description,
    framework,
    installed,
    entryContent,
    entryFile,
    onModulesChanged,
    draftTextures,
    autoRunLive,
    localEngine,
  ]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget||saveBusyRef.current) return;
    saveBusyRef.current=true;setSaveBusy(true);
    try{
      const token=deleteTokenRef.current;
      if(!token||token.moduleId!==deleteTarget.id)throw Error('Project changed before deletion. Reopen the library and confirm again.');
      if(retainRunnableOnDelete)await repo.retainRunnableAndDeleteSource(token);
      else if(token.assetRevision)await repo.deleteCustomGameModuleWithAssets(token);
      else await repo.deleteCustomGameModule(deleteTarget.id,token);
      if(!mountedRef.current)return;
      if(editingId===deleteTarget.id)commitStartNewGameWizard();
      setDeleteTarget(null);onModulesChanged();
      if(retainRunnableOnDelete){setTab('modules');setStatusMessage('Editable code deleted. Runnable application retained.');}
    }catch(error){if(mountedRef.current){setDeleteTarget(null);setErrorMessage(error instanceof Error?error.message:'Unable to delete project.');}}
    finally{saveBusyRef.current=false;if(mountedRef.current)setSaveBusy(false);}
  };

  const handleExportModuleJson = () => {
    setErrorMessage(null);
    if(draftTextures.length||textureReadRef.current||projectTokenRef.current?.assetRevision){setErrorMessage('Remove and save texture changes before exporting source. No incomplete project was exported.');return;}
    const payload = {
      name,
      bundle_name: bundleName || null,
      description,
      game_type: policy.id,
      framework,
      supported_types: [supportedType],
      entry_file: entryFile,
      files,
      source_code: entryContent,
    };
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'game-module';
    triggerJsonDownload(`${slug}.studyverse-module.json`, payload);
  };

  const compatibleLibraryItems = useMemo(() => {
    const items: Array<{ key: string; label: string; data: CanonicalStudyItem }> = [];
    for (const s of sets) {
      for (const it of s.items) {
        if (it.item_type !== supportedType) continue;
        items.push({
          key: it.id,
          label: `${s.title} · ${getItemSummaryText(it.data).slice(0, 48)}`,
          data: it.data,
        });
      }
    }
    return items;
  }, [sets, supportedType]);

  const activeTestItem: CanonicalStudyItem = useMemo(() => {
    if (selectedTestSource.startsWith('sample_')) {
      return policy.getSampleItem(supportedType);
    }
    return (
      compatibleLibraryItems.find((i) => i.key === selectedTestSource)?.data ??
      policy.getSampleItem(supportedType)
    );
  }, [selectedTestSource, compatibleLibraryItems, policy, supportedType]);

  const handleDownloadRunnableAppFromIde = async () => {
    setErrorMessage(null);
    if(textureReadRef.current||saveBusyRef.current)return;
    const blockingErrors = diagnostics.filter((d) => d.severity === 'error');
    if (blockingErrors.length > 0) {
      setErrorMessage(
        `Fix ${blockingErrors.length} error(s) in Problems before building the runnable application.`
      );
      setConsoleTab('problems');
      return;
    }

    const started=beginFileImport();
    const opts={name,bundle_name:bundleName||null,description,framework,supportedType,files,entryFile,sourceCode:entryContent};
    saveBusyRef.current=true;setSaveBusy(true);
    try{
      // Use canonical sample content rather than exporting a private Live Test item.
      const html=await buildPreparedRunnableApp(opts,draftTextures);
      if(!isFileImportCurrent(started))return;
      const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40)||'game-app';
      triggerHtmlDownload(slug+'.studyverse-app.html',html);
      setStatusMessage('Downloaded runnable application for '+name+'.');
    }catch(error){if(isFileImportCurrent(started))setErrorMessage(error instanceof Error?error.message:'Unable to build runnable application.');}
    finally{saveBusyRef.current=false;if(mountedRef.current)setSaveBusy(false);}
  };

  const handleDownloadRunnableAppFromCard = async (mod: GameModuleRecord) => {
    if(saveBusyRef.current||textureReadRef.current)return;
    setErrorMessage(null);
    const slug =
      mod.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'game-app';
    const filename = `${slug}.studyverse-app.html`;

    if (mod.portable_package) {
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

    const started=beginFileImport();
    saveBusyRef.current=true;setSaveBusy(true);
    try{
      let html:string;
      if(mod.is_compiled_app&&mod.compiled_html){
        await validateRunnableTextureApp(mod.compiled_html);
        html=mod.compiled_html;
      }else if(repo.listAssetBearingModuleIds().includes(mod.id)){
        const loaded=await repo.readSavedProjectAssets(mod.id,DRAFT_TEXTURE_LIMITS.assets);
        if(!loaded.revision||loaded.module.supported_types.length!==1)throw Error('Choose a compatible saved single-type PNG project.');
        const m=loaded.module;
        html=await buildPreparedRunnableApp({name:m.name,bundle_name:m.bundle_name,description:m.description,framework:m.framework??'vanilla',supportedType:m.supported_types[0],files:m.files,entryFile:m.entry_file,sourceCode:m.source_code},loaded.revision.assets);
        const latest=repo.getProjectAssetSaveToken(mod.id);
        if(latest?.sourceSignature!==loaded.token.sourceSignature||latest?.assetRevision!==loaded.token.assetRevision)throw Error('Saved project changed during export. Try again.');
      }else{
        const proj=buildInitialProject(policy,mod);
        html=await buildPreparedRunnableApp({name:mod.name,bundle_name:mod.bundle_name,description:mod.description,framework:proj.framework,supportedType:proj.supportedType,files:proj.files,entryFile:proj.entryFile,sourceCode:mod.source_code});
      }
      if(!isFileImportCurrent(started))return;
      triggerHtmlDownload(filename,html);
      setStatusMessage('Downloaded runnable application for '+mod.name+'.');
    }catch(error){if(isFileImportCurrent(started))setErrorMessage(error instanceof Error?error.message:'Unable to export runnable application.');}
    finally{saveBusyRef.current=false;if(mountedRef.current)setSaveBusy(false);}
  };

  const handleImportRunnableApp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const started = beginFileImport();
    setErrorMessage(null);
    setStatusMessage(null);
    e.target.value = '';

    if (file.name.toLowerCase().endsWith(PORTABLE_GAME_SUFFIX)) {
      try {
        if (file.size > MAX_PORTABLE_GAME_BYTES) throw new Error('This Game package is too large.');
        const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          await file.arrayBuffer()
        );
        if (!isFileImportCurrent(started)) { reportStaleFileImport(started); return; }
        const saved = await repo.installPortableGamePackage(raw);
        onModulesChanged();
        if (!isFileImportCurrent(started)) return;
        setTab('modules');
        setStatusMessage(
          `${saved.name} is installed for ${
            ITEM_TYPE_CATALOG.find((cat) => cat.type === saved.supported_types[0])?.label ??
            'its supported Study Item type'
          } in ${policy.installTargetLabel}.`
        );
      } catch (error) {
        if (isFileImportCurrent(started)) setErrorMessage(error instanceof Error ? error.message : 'Could not install this Game.');
      }
      return;
    }

    try{
      if(file.size<=0||file.size>MAX_RUNNABLE_APP_BYTES)throw Error('Runnable application must fit 10 MiB of UTF-8 HTML.');
      const bytes=await file.arrayBuffer();
      if(bytes.byteLength!==file.size)throw Error('File changed during read.');
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const parsed=parseRunnableAppHtml(raw);
      if(!parsed.ok)throw Error(parsed.error);
      await validateRunnableTextureApp(parsed.compiled_html);
      if(!isFileImportCurrent(started)){reportStaleFileImport(started);return;}
      const saved=await repo.installCompiledRunnableApp({name:parsed.manifest.name,bundle_name:parsed.manifest.bundle_name,description:parsed.manifest.description,game_type:policy.id,framework:parsed.manifest.framework,supported_types:parsed.manifest.supported_types,compiled_html:parsed.compiled_html,installed:true});
      onModulesChanged();
      if(!isFileImportCurrent(started))return;
      setTab('modules');
      setStatusMessage('Imported and installed runnable application '+saved.name+'. Ready to use in '+policy.installTargetLabel+'.');
    }catch(error){if(isFileImportCurrent(started))setErrorMessage(error instanceof Error?error.message:'Failed to install runnable application.');}
  };

  const handleImportModuleJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const started = beginFileImport();
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      if (!isFileImportCurrent(started)) { reportStaleFileImport(started); return; }
      if (typeof reader.result !== 'string') return;
      try {
        const parsed = JSON.parse(reader.result) as {
          name?: string;
          bundle_name?: string | null;
          description?: string;
          game_type?: unknown;
          framework?: GameFrameworkId;
          supported_types?: unknown;
          entry_file?: string;
          files?: GameModuleFile[];
          source_code?: string;
        };

        if (parsed.game_type !== undefined) {
          if (!isGameIntegrationType(parsed.game_type) || parsed.game_type !== policy.id) {
            setErrorMessage(
              `This module file targets "${String(
                parsed.game_type
              )}" and cannot be opened in ${policy.descriptor.label}.`
            );
            return;
          }
        }

        const fw: GameFrameworkId =
          parsed.framework === 'react' ||
          parsed.framework === 'canvas2d' ||
          parsed.framework === 'web_components'
            ? parsed.framework
            : 'vanilla';

        let importedType: StudyItemType = policy.defaultSupportedType;
        if (parsed.supported_types !== undefined) {
          const check = validateModuleAuthoringSupportedTypes(policy.id, parsed.supported_types);
          if (!check.ok) {
            setErrorMessage(check.error);
            return;
          }
          importedType = check.supportedTypes[0];
        }

        let importedProj: { entryFile: string; files: GameModuleFile[] };
        if (Array.isArray(parsed.files) && parsed.files.length > 0) {
          importedProj = normalizeProjectFiles(
            fw,
            parsed.files,
            parsed.entry_file,
            parsed.source_code ?? ''
          );
        } else if (typeof parsed.source_code === 'string' && parsed.source_code.trim().length > 0) {
          const defaultEntry = getDefaultEntryFilePath(fw);
          importedProj = {
            entryFile: defaultEntry,
            files: [{ path: defaultEntry, content: parsed.source_code }],
          };
        } else {
          importedProj = policy.buildStarterProject(fw, importedType);
        }

        requestGuardedTransition({
          type: 'import_module_json',
          parsed: {
            name: parsed.name || 'Imported Game Module',
            bundleName: parsed.bundle_name ?? '',
            description: parsed.description ?? '',
            framework: fw,
            supportedType: importedType,
            entryFile: importedProj.entryFile,
            files: importedProj.files,
          },
        });
      } catch {
        setErrorMessage('Invalid module JSON file.');
      }
    };
    reader.readAsText(file);
  };

  if (!policyResult.ok) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-4">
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

  const activeFrameworkInfo = getFrameworkInfo(framework);
  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0] ?? null;
  const previewTextures=autoRunLive?draftTextures:committedPreview.textures??EMPTY_DRAFT_TEXTURES;
  const previewFiles = autoRunLive ? files : committedPreview.files;
  const previewEntryFile = autoRunLive ? entryFile : committedPreview.entryFile;
  const previewFramework = autoRunLive ? framework : committedPreview.framework;
  const previewEntryContent =
    previewFiles.find((f) => f.path === previewEntryFile)?.content ??
    previewFiles[0]?.content ??
    '';

  const draftPreviewModule: GameModuleRecord = {
    id: editingId ?? 'ide_preview',
    name: name || 'IDE Preview',
    bundle_name: bundleName || null,
    description,
    game_type: policy.id,
    framework: previewFramework,
    supported_types: [supportedType],
    installed: true,
    is_builtin: false,
    source_code: previewEntryContent,
    files: previewFiles,
    entry_file: previewEntryFile,
    created_at: '',
    updated_at: '',
  };

  const handleImportTexture=async(path:string,file:File)=>{
    if(framework!=='vanilla'||policy.id!=='standard_study'||textureReadRef.current||saveBusyRef.current)return;
    const started=beginFileImport();textureReadRef.current=started;setTextureBusy(true);setErrorMessage(null);
    const source:GameModuleRecord={...draftPreviewModule,framework,files,entry_file:entryFile,source_code:entryContent};
    try{
      const next=await readDraftTexture(source,draftTextures,path,file);
      if(textureReadRef.current!==started||!isFileImportCurrent(started)){reportStaleFileImport(started);return;}
      setDraftTextures(next);setInstalled(false);setHasStarterEdits(true);setStatusMessage('Texture ready. Save Module, then install the saved project from the module library.');
      if(autoRunLive)setTestRunTick(t=>t+1);
    }catch(error){if(textureReadRef.current===started&&isFileImportCurrent(started))setErrorMessage(error instanceof Error?error.message:'Unable to validate PNG texture.');}
    finally{if(textureReadRef.current===started){textureReadRef.current=null;if(mountedRef.current)setTextureBusy(false);}}
  };
  const handleRemoveTexture=(path:string)=>{
    if(saveBusyRef.current)return;
    textureReadRef.current=null;fileImportRequestRef.current+=1;setTextureBusy(false);
    setDraftTextures(prev=>prev.filter(asset=>asset.descriptor.path!==path));setErrorMessage(null);setStatusMessage('Texture removed from draft. Save Module to keep the change.');
    if(autoRunLive)setTestRunTick(t=>t+1);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-5">
      <GameWorkspaceHeader
        policy={policy}
        tab={tab}
        ideStep={ideStep}
        installedCount={categoryModules.filter((m) => m.installed).length}
        totalCount={categoryModules.length}
        canConfigureStudy={sets.some((s) => s.items.length > 0)}
        canPushFiles={files.length > 0&&!draftTextures.length&&!textureBusy&&!saveBusy&&!projectTokenRef.current?.assetRevision}
        onChangeTab={setTab}
        onOpenGithubImport={handleOpenGithubModal}
        onOpenGithubPull={() => {
          if(draftTextures.length||textureReadRef.current||projectTokenRef.current?.assetRevision){setErrorMessage('Remove and save texture changes before pulling source.');return;}
          setGithubPullTarget({
            epoch: contextEpochRef.current,
            id: editingId,
            files,
            entryFile,
            framework,
          });
        }}
        onOpenGithubPush={() => {if(draftTextures.length||textureReadRef.current||projectTokenRef.current?.assetRevision){setErrorMessage('Remove and save texture changes before pushing source.');return;}setGithubPushFiles(files.map((f) => ({ ...f })));}}
        onOpenAiGuide={() => setAiGuideOpen(true)}
        onStartNewGame={handleStartNewGameWizard}
        onOpenStudyConfigurator={onOpenStudyConfigurator}
      />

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
          policy={policy}
          modules={categoryModules}
          customModulesCount={customModules.length}
          protectedAssetIds={protectedAssetIds}
          installationBusy={saveBusy||textureBusy}
          onOpenGithubImport={handleOpenGithubModal}
          onImportRunnableApp={(event) => void handleImportRunnableApp(event)}
          onToggleInstall={(mod) => void handleToggleInstall(mod)}
          onDownloadApp={handleDownloadRunnableAppFromCard}
          onEditInIde={requestLoadModule}
          onRequestDelete={mod=>{if(saveBusyRef.current)return;setRetainRunnableOnDelete(false);deleteTokenRef.current=repo.getProjectAssetSaveToken(mod.id);setDeleteTarget(mod);}}
          onRequestDeleteCode={mod=>{if(saveBusyRef.current||textureReadRef.current)return;const open=()=>{setRetainRunnableOnDelete(true);deleteTokenRef.current=repo.getProjectAssetSaveToken(mod.id);setDeleteTarget(mod);};if(editingId===mod.id&&isDraftDirty)requestGuardedTransition({type:'workspace_callback',callback:open});else open();}}
          onStartNewGame={handleStartNewGameWizard}
        />
      ) : (
        <div className="space-y-4">
          <GameSetupStepper
            ideStep={ideStep}
            framework={framework}
            supportedType={supportedType}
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
              supportedType={supportedType}
              editableSourceModules={editableSourceModules}
              onStartNewGame={handleStartNewGameWizard}
              onLoadModule={requestLoadModule}
              onImportModuleJson={handleImportModuleJson}
              onSelectFramework={handleSelectFramework}
              onSelectSupportedType={handleSelectSupportedType}
              onBackToFramework={() => setIdeStep('framework')}
              onProceedToTypes={handleProceedToTypes}
              onProceedToCode={handleProceedToCode}
            />
          ) : (
            /* Step 3: Full Multi-File IDE Workbench */
            <div className="space-y-3 min-w-0">
              {/* IDE Top Command Bar */}
              <div className="holo-card rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
                    <label htmlFor="ide-mod-name" className="sr-only">
                      Module Name
                    </label>
                    <input
                      id="ide-mod-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Module Name"
                      className="holo-input w-full sm:w-56 md:w-64 rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    />

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Layers
                          className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {activeFrameworkInfo.name}{localEngine?' · '+LOCAL_ENGINE_LABELS[localEngine]:''}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIdeStep('framework')}
                        className="text-indigo-600 dark:text-sky-400 font-semibold hover:underline whitespace-nowrap"
                      >
                        Change
                      </button>
                      {framework==='vanilla'&&!editingId&&!localEngine&&!draftTextures.length&&(['three','babylon'] as const).map(engine=><button key={engine} type="button" disabled={saveBusy||textureBusy} className="holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-semibold" onClick={()=>requestGuardedTransition({type:'workspace_callback',callback:()=>{const starter=createLocalEngineStarter(engine,supportedType);applyProjectState(starter,'vanilla');setHasStarterEdits(true);setTestRunTick(t=>t+1);setStatusMessage(LOCAL_ENGINE_LABELS[engine]+' starter added. Save and install the game when ready.');}})}>Use {LOCAL_ENGINE_LABELS[engine]} Starter</button>)}
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="whitespace-nowrap">
                        Study Type:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {getItemTypeLabel(supportedType)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIdeStep('types')}
                        className="text-indigo-600 dark:text-sky-400 font-semibold hover:underline whitespace-nowrap"
                      >
                        Change Type
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRunStageNow}
                      className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Run Stage</span>
                    </button>

                    <button
                      type="button"
                      disabled={saveBusy||textureBusy}
                      onClick={() => void handleSaveModule()}
                      className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save Module</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {/* Workspace Layout & Live Test Window Mode */}
                    <div
                      role="group"
                      aria-label="Workspace layout"
                      className="holo-card-subtle hidden lg:inline-flex items-center rounded-xl p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={workbenchLayout === 'explorer-code'}
                        onClick={() => setWorkbenchLayout('explorer-code')}
                        title="Show Explorer and Code Editor"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          workbenchLayout === 'explorer-code'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PanelLeft className="h-3 w-3" aria-hidden="true" />
                        <span>Explorer</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={workbenchLayout === 'focus-code'}
                        onClick={() => setWorkbenchLayout('focus-code')}
                        title="Focus Code Editor"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          workbenchLayout === 'focus-code'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Code2 className="h-3 w-3" aria-hidden="true" />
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
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          liveTestMode === 'docked'
                            ? 'holo-btn-primary'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PanelRight className="h-3 w-3" aria-hidden="true" />
                        <span>Dock</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setQuickOpen(true)}
                      title="Quick Open File (Ctrl/Cmd + P)"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Quick Open</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShortcutsOpen(true)}
                      aria-label="Keyboard Shortcuts"
                      title="Keyboard Shortcuts"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailsOpen((v) => !v)}
                      aria-expanded={detailsOpen}
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Details</span>
                      {detailsOpen ? (
                        <ChevronUp className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={handleExportModuleJson}
                      title="Export editable IDE source project JSON"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Export Source</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadRunnableAppFromIde}
                      title="Build and download standalone runnable application (.studyverse-app.html) without editable source code"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl border border-emerald-500/50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
                    >
                      <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download App</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenSecondWindow}
                      aria-pressed={liveTestMode === 'window' && liveTestWindowOpen && !liveTestMinimized}
                      title="Open Live Test in floating Second Window"
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        liveTestMode === 'window' && liveTestWindowOpen && !liveTestMinimized
                          ? 'holo-btn-secondary !border-sky-400/60 text-indigo-700 dark:text-sky-300'
                          : 'holo-btn-secondary text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <AppWindow className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Second Window</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenFullscreenStage}
                      title="Open Live Test Stage in Full Screen"
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={installed}
                          disabled={draftTextures.length>0||saveBusy||textureBusy}
                          onChange={(e) => setInstalled(e.target.checked)}
                          className="h-4 w-4 rounded accent-indigo-600"
                        />
                        <span>{draftTextures.length?'Install saved texture project from the module library':<>Install inside {policy.installTargetLabel}</>}</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Adaptive Multi-Pane IDE Workbench */}
              <div
                className={`grid grid-cols-1 gap-4 items-start min-w-0 ${
                  workbenchLayout === 'focus-code'
                    ? 'lg:grid-cols-1'
                    : liveTestMode === 'docked'
                    ? 'lg:grid-cols-[260px_minmax(0,1fr)_370px] xl:grid-cols-[270px_minmax(0,1fr)_400px]'
                    : 'lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]'
                }`}
              >
                {/* Pane 1: File Explorer & Search */}
                {workbenchLayout !== 'focus-code' && (
                  <FileExplorer
                    projectName={name}
                    assetPanel={framework==='vanilla'&&policy.id==='standard_study'?<DraftTexturePanel assets={draftTextures} busy={textureBusy||saveBusy} onImport={(path,file)=>void handleImportTexture(path,file)} onRemove={handleRemoveTexture}/>:undefined}
                    files={files}
                    explicitFolders={explicitFolders}
                    activeFilePath={activeFile?.path ?? ''}
                    entryFilePath={entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    customModules={editableSourceModules}
                    editingModuleId={editingId}
                    sidebarTab={sidebarTab}
                    searchFocusTick={searchFocusTick}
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
                  />
                )}

                {/* Pane 2: Code Editor + Bottom Problems/Console */}
                <div className="min-w-0 space-y-3">
                  <CodeEditorPane
                    openTabs={openTabs}
                    activeFile={activeFile}
                    totalFilesCount={files.length}
                    entryFilePath={entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    jumpToLineRequest={jumpToLineRequest}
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

                {/* Pane 3 (when Docked): Live Sandboxed Test Stage */}
                {liveTestMode === 'docked' && workbenchLayout !== 'focus-code' && (
                  <LiveTestWindow
                    mode="docked"
                    windowOpen={liveTestWindowOpen}
                    windowMinimized={liveTestMinimized}
                    entryFile={previewEntryFile}
                    supportedType={supportedType}
                    selectedTestSource={selectedTestSource}
                    compatibleLibraryItems={compatibleLibraryItems}
                    activeTestItem={activeTestItem}
                    itemKey={`ide_test_${previewFramework}_${selectedTestSource}_${previewEntryFile}_${testRunTick}`}
                    module={draftPreviewModule}
                    textures={previewTextures}
                    autoRunLive={autoRunLive}
                    stageViewport={stageViewport}
                    consoleEntries={consoleEntries}
                    onChangeMode={setLiveTestMode}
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
                    onClearConsole={() => setConsoleEntries([])}
                  />
                )}
              </div>

              {/* Second Window or Full Screen Live Test Stage */}
              {(liveTestMode === 'window' || liveTestMode === 'fullscreen') && (
                <LiveTestWindow
                  mode={liveTestMode}
                  windowOpen={liveTestWindowOpen}
                  windowMinimized={liveTestMinimized}
                  entryFile={previewEntryFile}
                  supportedType={supportedType}
                  selectedTestSource={selectedTestSource}
                  compatibleLibraryItems={compatibleLibraryItems}
                  activeTestItem={activeTestItem}
                  itemKey={`ide_test_${previewFramework}_${selectedTestSource}_${previewEntryFile}_${testRunTick}`}
                  module={draftPreviewModule}
                    textures={previewTextures}
                  autoRunLive={autoRunLive}
                  stageViewport={stageViewport}
                  consoleEntries={consoleEntries}
                  onChangeMode={setLiveTestMode}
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
                  onClearConsole={() => setConsoleEntries([])}
                />
              )}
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

      <IdeShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <AiPromptGuideModal
        open={aiGuideOpen}
        initialFramework={framework}
        initialSupportedType={supportedType}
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
          onClose={() => setGithubPullTarget(null)}
          onImport={handlePullGithubFolder}
        />
      )}
      {githubPushFiles && (
        <GithubPushModal
          files={githubPushFiles}
          onClose={() => setGithubPushFiles(null)}
        />
      )}

      {/* Guarded Transition Dialog (3 actions) */}
      <ConfirmDialog
        open={pendingTransition !== null}
        title="Unsaved game changes"
        description="Save your source and texture changes before opening another project or leaving the editor. Saving a texture project uninstalls that revision; install the saved project from the module library."
        cancelLabel="Cancel"
        discardLabel="Discard changes"
        confirmLabel={isSavingTransition ? 'Saving…' : 'Save and continue'}
        confirmDisabled={isSavingTransition||saveBusy||textureBusy}
        onCancel={() => {
          if (isSavingTransition) return;
          setPendingTransition(null);
        }}
        onDiscard={() => {
          if (isSavingTransition || saveBusyRef.current || !pendingTransition) return;
          const next = pendingTransition;
          setPendingTransition(null);
          executeTransition(next);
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

      {/* Explicit Legacy Multi-Type Editing Warning */}
      <ConfirmDialog
        open={legacyEditTarget !== null}
        title="Edit legacy multi-type game module?"
        description={legacyEditTarget?.warningMessage ?? ''}
        confirmLabel="Open in 1-type IDE"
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
        title={retainRunnableOnDelete?"Delete Editable Code?":"Delete Custom Game Module?"}
        description={
          deleteTarget
            ? retainRunnableOnDelete ? `Permanently remove editable code and separate saved assets for "${deleteTarget.name}"? A validated compiled runnable application will remain in your library with its current installation status. Test the saved project first and export a complete backup if you may need to edit it again. Compiled code remains inside the runnable HTML.` : `Permanently delete "${deleteTarget.name}" and its saved assets from your local library? Export a complete backup first if needed.`
            : ''
        }
        confirmLabel={retainRunnableOnDelete?"Delete Code & Keep App":"Delete Module"}
        confirmDisabled={saveBusy}
        destructive
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={()=>{if(!saveBusyRef.current)setDeleteTarget(null);}}
      />
    </div>
  );
}
