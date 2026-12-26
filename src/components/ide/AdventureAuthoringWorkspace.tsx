import {useGameUpdateFocus} from '../notifications/gameUpdateFocus';
import {EditorPublicationAction} from './EditorPublicationAction';
import { IdePaneSwitcher, type IdePane } from './IdePaneSwitcher';
import { readAdventureRunnableFile } from '../../engine/runtime/adventureRunnableImport';
import { buildSavedAdventureRunnableApp } from '../../engine/runtime/adventureRunnableBuilder';
import { buildOfflinePackageZipBlob, triggerBlobDownload } from '../../engine/runtime/offlinePackageArchive';
import { triggerHtmlDownload, triggerJsonDownload } from '../../services/studyService';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StudyItemSupportPicker } from './StudyItemSupportPicker';
import { AiPromptGuideModal } from './AiPromptGuideModal';
import { GithubPushModal, type GithubPushAsset } from './GithubPushModal';
import { GithubRepoImportModal } from './GithubRepoImportModal';
import { ADVENTURE_STUDY_IDE_POLICY, formatActiveSupportedTypesSummary } from '../../engine/gameIdePolicy';
import { GameModuleLibrary } from './GameModuleLibrary';
import { GameWorkspaceHeader } from './GameWorkspaceHeader';
import { GameSetupStepper, type IdeStep } from './GameSetupSteps';
import { isAdventureEntryPath } from '../../engine/runtime/adventureFrameworkPolicy';
import {
  mutateAdventureFileTree,
  type AdventureFileAction,
  type AdventureFileTree,
} from '../../engine/runtime/adventureProjectFiles';
import { normalizeSaveStateVersion } from '../../engine/runtime/gameSaveCodec';
import type { GameSaveSummary } from '../../engine/runtime/gameSaveTypes';
import { CodeEditorPane } from './CodeEditorPane';
import { DraftTexturePanel } from './DraftTexturePanel';
import { ModelConversionModal, type ApprovedModelConversion } from './ModelConversionModal';
import {
  convertAndMergeAuthoringModels,
  inspectBatchForUniversalAndModels,
  type PendingModelConversionCandidate,
  type PreparationStage,
} from '../../engine/runtime/assets/candidatePreparation';
import { FileExplorer } from './FileExplorer';
import { IdeConsolePanel } from './IdeConsolePanel';
import { IdeDependencyDetailsBar } from './IdeDependencyDetailsBar';
import { IdeQuickOpenModal } from './IdeQuickOpenModal';
import { IdeShortcutsModal } from './IdeShortcutsModal';
import type { IdeConsoleEntry } from '../games/GeneralModuleGames';
import { collectAllFolderPaths, type DroppedFolderEntryInput } from '../../engine/ideHelpers';
import {
  buildEditableModuleJsonPayload,
  prepareGithubFolderImport,
  prepareGithubFolderPull,
  prepareGithubImportedAssets,
  type ParsedEditableModuleJson,
} from '../../engine/sharedIdeTransfers';
import {
  encodeUniversalProjectTransfer,
  MAX_SESSION_PROJECT_TRANSFER_BYTES,
  parseSessionProjectTransfer,
} from '../../engine/runtime/sessionProjectTransfer';
import { inspectLocalProjectDependencies } from '../../engine/runtime/localEngineProject';
import type { PackageDependencyLock } from '../../engine/runtime/universal/moduleGraphResolver';
import type { FolderImport } from '../../services/githubFolderImport';
import { type UniversalDraftAsset } from '../../engine/runtime/assets/universalSessionDraft';
import { createUniversalDraftAssetByteSource } from '../../services/universalProjectAssetSource';
import { AdventureLiveTest } from './AdventureLiveTest';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { validateProjectFiles } from '../../engine/multiFileBundler';
import { evaluateProjectResourceDiagnostics } from '../../engine/runtime/universal/resourceBudget';
import {
  createDraftSnapshotFromModule,
  getDirtyFilePaths,
  isGameProjectDraftDirty,
  type GameProjectDraftSnapshot,
} from '../../engine/gameProjectDraft';
import type {
  GameFrameworkId,
  GameModuleFile,
  GameModuleRecord,
  StudyItemType,
} from '../../types/study';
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
  type GameIdeLiveTestConfig,
  type RecoveredIdeDraftBundle,
} from '../../services/ideDraftRecovery';
import { sameProjectSaveToken, type ProjectAssetSaveToken, type StudyRepository } from '../../persistence/repository';

const EMPTY_UNIVERSAL_ASSETS: readonly UniversalDraftAsset[] = Object.freeze([]);
const adventurePolicy = ADVENTURE_STUDY_IDE_POLICY;
const libraryPolicy = {
  installTargetLabel: 'Study Adventure',
  emptyStateDescription: 'Create a persistent RPG or adventure world with versioned saves in the Adventure IDE.',
  formatSupportedTypesSummary: formatActiveSupportedTypesSummary,
  inspectStoredModuleForEditing: (mod: Pick<GameModuleRecord, 'supported_types' | 'name'>) => ({
    compatible: true,
    primaryType: mod.supported_types[0] ?? ('multiple_choice' as const),
    supportedTypes: [...mod.supported_types],
    warningMessage: null,
  }),
};

interface Props {
  owner?: string;
  repo?: StudyRepository;
  routeGameId?: string;
  onSelectGameRoute?: (gameId: string | undefined) => void;
  onModulesChanged?: () => void;
  registerNavigationGuard?: (guard: ((proceed: () => void) => void) | null) => void;
  sharedWorkspace?: boolean;
  onPlayAdventure?: (mod: GameModuleRecord) => void;
  onPlayIndependent?: (mod: GameModuleRecord) => void;
}

const secondary = 'holo-btn-secondary rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50';
const primary = 'holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';

function listProjects(repo?: StudyRepository) {
  return repo ? [...repo.listAdventureSourceProjects(), ...repo.listAdventureRunnableProjects()] : [];
}

function listSaveSummariesMap(repo?: StudyRepository): Map<string, GameSaveSummary> {
  const map = new Map<string, GameSaveSummary>();
  if (!repo) return map;
  for (const summary of repo.listGameSaveSummaries('study_adventure')) {
    map.set(summary.moduleId, summary);
  }
  return map;
}

function newDraft(): GameProjectDraftSnapshot {
  const supportedTypes: StudyItemType[] = [...adventurePolicy.defaultSupportedTypes];
  return {
    integrationType: 'study_adventure',
    projectId: undefined,
    name: adventurePolicy.defaultModuleName,
    bundleName: '',
    description: '',
    framework: adventurePolicy.defaultFramework,
    supportedTypes,
    installed: false,
    ...adventurePolicy.buildStarterProject(supportedTypes),
    assets: [],
    stateVersion: adventurePolicy.defaultStateVersion,
  };
}

/** Shared Adventure / RPG authoring workspace & library. Remains behind registry gate until activation. */
export function AdventureAuthoringWorkspace({
  owner = 'local',
  repo,
  routeGameId,
  onSelectGameRoute,
  onModulesChanged,
  registerNavigationGuard,
  sharedWorkspace = false,
  onPlayAdventure,
  onPlayIndependent,
}: Props) {
  const [draft, setDraft] = useState(newDraft);
  const [baseline, setBaseline] = useState<GameProjectDraftSnapshot>(() => structuredClone(draft));
  const [active, setActive] = useState(draft.entryFile);
  const [tabs, setTabs] = useState(() => draft.files.map((f) => f.path));
  const [folders, setFolders] = useState<string[]>([]);
  const [mobilePane, setMobilePane] = useState<IdePane>('files');
  const [sidebar, setSidebar] = useState<'explorer' | 'search'>('explorer');
  const [jump, setJump] = useState<{ filePath: string; line: number; tick: number } | null>(null);
  const [searchFocus, setSearchFocus] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [panel, setPanel] = useState<'problems' | 'console'>('problems');
  const [consoleEntries, setConsoleEntries] = useState<IdeConsoleEntry[]>([]);
  const logSequence = useRef(0);
  const readVersion = useRef(0);
  const [step, setStep] = useState<IdeStep>('types');
  const [guideOpen, setGuideOpen] = useState(false);
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState(() => listProjects(repo));
  const [saveSummaries, setSaveSummaries] = useState(() => listSaveSummariesMap(repo));
  const [library, setLibrary] = useState(sharedWorkspace && !routeGameId);
  const updateFocus = useGameUpdateFocus();
  useEffect(() => {
    if (updateFocus) setLibrary(true);
  }, [updateFocus]);
  const [liveTestConfig, setLiveTestConfig] = useState<GameIdeLiveTestConfig>({});
  const [liveTestSyncTick, setLiveTestSyncTick] = useState(0);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [pendingDraftRecovery, setPendingDraftRecovery] =
    useState<RecoveredIdeDraftBundle | null>(null);
  const [draftConflictError, setDraftConflictError] = useState<string | null>(null);
  const checkpointRevisionRef = useRef<number | undefined>(undefined);
  const checkpointWriteRef = useRef<Promise<void>|null>(null);
  const checkpointDiscardingRef = useRef(false);
  const checkpointEpochRef = useRef(0);
  const baselineUpdatedAtRef = useRef<string | null>(null);
  const baselineSaveTokenRef = useRef<string | null>(null);
  const stagedRefCacheRef = useRef<Map<string, StagedDraftAssetRef>>(new Map());
  const checkpointTimerRef = useRef<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    mod: GameModuleRecord;
    expected: ProjectAssetSaveToken;
    retainRunnable:boolean;
  } | null>(null);
  const [resetSaveTarget, setResetSaveTarget] = useState<{mod:GameModuleRecord;revision:number;launchToken:string}|null>(null);
  const token = useRef<ProjectAssetSaveToken | null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const [universalAssets, setUniversalAssets] = useState<readonly UniversalDraftAsset[]>(EMPTY_UNIVERSAL_ASSETS);
  const [selectedAssetPath, setSelectedAssetPath] = useState<string | null>(null);
  const [assetBusy, setAssetBusy] = useState(false);
  const [preparationStage, setPreparationStage] = useState<PreparationStage | null>(null);
  const [pendingModelConversions, setPendingModelConversions] = useState<readonly PendingModelConversionCandidate[]>([]);
  const [modelConversionError, setModelConversionError] = useState<string | null>(null);
  const liveUniversalAssets = useRef(universalAssets);
  liveUniversalAssets.current = universalAssets;
  const selectedResourceAsset = useMemo(
    () => universalAssets.find((a) => a.descriptor.path === selectedAssetPath) ?? null,
    [universalAssets, selectedAssetPath]
  );
  const [pending, setPending] = useState<{
    title: string;
    description: string;
    action: () => void;
  } | null>(null);
  const [githubImportOpen, setGithubImportOpen] = useState(false);
  const [githubPullTarget, setGithubPullTarget] = useState<{
    projectId: string | undefined;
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

  const dirty = isGameProjectDraftDirty(draft, baseline);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const tree: AdventureFileTree = {
    framework: draft.framework,
    files: draft.files,
    folders,
    tabs,
    active,
    entryFile: draft.entryFile,
  };
  const liveTree = useRef(tree);
  liveTree.current = tree;
  const liveDraft = useRef(draft);
  liveDraft.current = draft;
  const liveExtrasRef = useRef({
    step,
    library,
    selectedAssetPath,
    liveTestConfig,
  });
  liveExtrasRef.current = { step, library, selectedAssetPath, liveTestConfig };

  const previewSource = useMemo(
    () => ({
      framework: draft.framework,
      sourceCode: '',
      files: draft.files,
      entryFile: draft.entryFile,
    }),
    [draft.framework, draft.files, draft.entryFile]
  );
  const assetSource = useMemo(
    () => (universalAssets.length ? createUniversalDraftAssetByteSource(universalAssets) : undefined),
    [universalAssets]
  );
  const assetSignature = useMemo(
    () => JSON.stringify(universalAssets.map((a) => [a.descriptor.path, a.descriptor.sha256])),
    [universalAssets]
  );
  const quotaAssetIds = useMemo(() => {
    const ids = new Set<string>();
    if (!repo) return ids;
    for (const mod of catalog) {
      if (repo.getProjectAssetSaveToken(mod.id)?.universalRevision) ids.add(mod.id);
    }
    return ids;
  }, [repo, catalog]);

  const diagnostics = useMemo(
    () => [
      ...validateProjectFiles(
        draft.framework,
        draft.files,
        draft.entryFile,
        true,
        true,
        true
      ),
      ...evaluateProjectResourceDiagnostics(
        draft.files,
        universalAssets.map((a) => ({
          path: a.descriptor.path,
          mimeType: a.descriptor.mimeType,
          byteLength: a.descriptor.byteLength,
          digest: a.descriptor.sha256,
          width: a.descriptor.width,
          height: a.descriptor.height,
        }))
      ),
    ],
    [draft.framework, draft.files, draft.entryFile, universalAssets]
  );
  const dirtyPaths = useMemo(
    () => getDirtyFilePaths(draft.files, baseline),
    [draft.files, baseline]
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  function applyRecoveredDraftBundle(bundle: RecoveredIdeDraftBundle) {
    if (!repo) return;
    const s = bundle.state;
    const savedMod = s.projectId
      ? repo.listAdventureSourceProjects().find((m) => m.id === s.projectId) ?? null
      : null;
    token.current = savedMod ? repo.getProjectAssetSaveToken(savedMod.id) : null;
    baselineUpdatedAtRef.current = savedMod?.updated_at ?? s.baselineUpdatedAt;
    baselineSaveTokenRef.current = savedMod
      ? captureModuleSaveTokenString(repo, savedMod.id)
      : s.baselineSaveToken;
    checkpointRevisionRef.current = bundle.checkpoint.revision;

    const restoredDraft: GameProjectDraftSnapshot = {
      integrationType: 'study_adventure',
      projectId: savedMod?.id,
      name: s.name,
      bundleName: s.bundleName,
      description: s.description,
      framework: s.framework,
      supportedTypes: [...s.supportedTypes],
      installed: s.installed,
      entryFile: s.entryFile,
      files: s.files.map((f) => ({ ...f })),
      assets: bundle.universalAssets.map((a) => a.descriptor),
      stateVersion: s.stateVersion ?? 1,
    };
    const nextBaseline = savedMod ? createDraftSnapshotFromModule(savedMod) : newDraft();
    setBaseline(structuredClone(nextBaseline));
    setDraft(restoredDraft);
    setUniversalAssets(bundle.universalAssets);
    liveUniversalAssets.current = bundle.universalAssets;
    setFolders(
      s.explicitFolders.length > 0 ? s.explicitFolders : collectAllFolderPaths(s.files)
    );
    setTabs(s.openTabs.length > 0 ? s.openTabs : s.files.map((f) => f.path));
    setActive(s.activeFilePath || s.entryFile || s.files[0]?.path || '');
    setSelectedAssetPath(s.selectedAssetPath ?? null);
    setStep(s.ideStep);
    setLibrary(false);
    setLiveTestConfig(s.liveTest ?? {});
    setLiveTestSyncTick((t) => t + 1);
    setRun((v) => v + 1);
    setPendingDraftRecovery(null);
    setDraftConflictError(null);
    if (savedMod) onSelectGameRoute?.(savedMod.id);
    setError(bundle.missingAssetsError ?? '');
    setStatus(
      bundle.baselineChanged || (s.projectId && !savedMod)
        ? `Recovered unsaved adventure draft "${s.name}". Note: the saved project in the library changed after this draft was written.`
        : `Recovered unsaved adventure draft "${s.name}". Save Adventure Module to commit changes.`
    );
  }

  async function flushAdventureDraftCheckpointNow(strict = false):Promise<void> {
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
      return flushAdventureDraftCheckpointNow(strict);
    }
    if (
      !repo ||
      !recoveryReady ||
      pendingDraftRecovery ||
      inFlight.current ||
      assetBusy
    ) {
      if (strict) throw new Error('Resolve pending game editor operations before restarting.');
      return;
    }
    if (!dirtyRef.current) return;
    const d = liveDraft.current;
    const t = liveTree.current;
    const ex = liveExtrasRef.current;
    const write=(async()=>{
    try {
      const expectedRevision = checkpointRevisionRef.current ?? 0;
      const baselineUpdatedAt=baselineUpdatedAtRef.current;
      const baselineSaveToken=baselineSaveTokenRef.current;
      const staged = await stageIdeDraftAssetsToCas({
        ownerId: owner,
        integrationType: 'study_adventure',
        projectId: d.projectId ?? null,
        repo,
        universalAssets: liveUniversalAssets.current,
        legacyTextures: [],
        cachedRefsBySha: stagedRefCacheRef.current,
      });
      if(epoch!==checkpointEpochRef.current){
        await releaseDraftAssetDigests(owner,staged.leaseKey);
        throw new Error('The editor changed before the draft was saved.');
      }
      const checkpointState: GameIdeDraftCheckpointState = {
        integrationType: 'study_adventure',
        projectId: d.projectId ?? null,
        name: d.name,
        bundleName: d.bundleName,
        description: d.description,
        framework: d.framework,
        supportedTypes: [...d.supportedTypes],
        installed: d.installed,
        stateVersion: d.stateVersion ?? 1,
        entryFile: d.entryFile,
        files: d.files.map((f) => ({ ...f })),
        explicitFolders: [...t.folders],
        openTabs: [...t.tabs],
        activeFilePath: t.active,
        ideStep: ex.step,
        tab: ex.library ? 'modules' : 'ide',
        selectedAssetPath: ex.selectedAssetPath,
        baselineUpdatedAt,
        baselineSaveToken,
        stagedAssets: staged.refs,
        assetLeaseKey: staged.leaseKey,
        liveTest: ex.liveTestConfig,
        savedAt: Date.now(),
      };
      const saved = await saveGameIdeDraftCheckpoint(
        owner,
        checkpointState,
        expectedRevision
      );
      if (epoch===checkpointEpochRef.current && liveDraft.current.projectId===d.projectId) checkpointRevisionRef.current = saved.revision;
      setDraftConflictError(null);
    } catch (err) {
      setDraftConflictError(err instanceof RecoveryConflictError ? err.message : 'Could not protect the current draft. Keep this editor open and retry.');
      if (strict) throw err;
    }
    })();
    checkpointWriteRef.current=write;
    try{await write;}finally{if(checkpointWriteRef.current===write)checkpointWriteRef.current=null;}
  }

  useEffect(() => {
    if (!repo) return;
    const key = buildGameIdeDraftActivityId('study_adventure', draft.projectId ?? null);
    return registerRecoveryFlushHandler(
      `adventure_ide_draft:${owner}:${key}`,
      strict => flushAdventureDraftCheckpointNow(strict)
    );
  }, [owner, repo, draft.projectId, recoveryReady, pendingDraftRecovery, assetBusy]);

  useEffect(() => {
    let activeLoad = true;
    if (!repo) {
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
          ? repo.listAdventureSourceProjects().find((m) => m.id === routeGameId) ?? null
          : null;
        const bundle = routeGameId
          ? await loadGameIdeDraftCheckpoint({
              ownerId: owner,
              repo,
              integrationType: 'study_adventure',
              projectId: routeGameId,
              currentModule: currentMod,
            })
          : await findLatestCategoryIdeDraft({
              ownerId: owner,
              repo,
              integrationType: 'study_adventure',
            });
        if (!activeLoad) return;
        if (bundle) {
          const savedMod = bundle.state.projectId
            ? repo.listAdventureSourceProjects().find((m) => m.id === bundle.state.projectId) ?? null
            : null;
          const savedBaseline = savedMod ? createDraftSnapshotFromModule(savedMod) : newDraft();
          const bundleSnap: GameProjectDraftSnapshot = {
            integrationType: 'study_adventure',
            projectId: bundle.state.projectId ?? undefined,
            name: bundle.state.name,
            bundleName: bundle.state.bundleName,
            description: bundle.state.description,
            framework: bundle.state.framework,
            supportedTypes: bundle.state.supportedTypes,
            installed: bundle.state.installed,
            entryFile: bundle.state.entryFile,
            files: bundle.state.files,
            assets: bundle.universalAssets.map((a) => a.descriptor),
            stateVersion: bundle.state.stateVersion ?? 1,
          };
          if (
            bundle.state.stagedAssets.length > 0 ||
            isGameProjectDraftDirty(bundleSnap, savedBaseline)
          ) {
            checkpointRevisionRef.current = bundle.checkpoint.revision;
            setPendingDraftRecovery(bundle);
            setRecoveryReady(true);
            return;
          }
        }
      } catch {
        if(activeLoad)setDraftConflictError('Saved draft recovery is unavailable. The stored draft has not been removed.');
      } finally {
        if (activeLoad) setRecoveryReady(true);
      }
    })();
    return () => {
      activeLoad = false;
    };
  }, [owner, repo, routeGameId]);

  useEffect(() => {
    if (!repo || !recoveryReady || pendingDraftRecovery) return;
    if (!dirty) {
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
      void flushAdventureDraftCheckpointNow();
    }, 450);
    return () => {
      if (checkpointTimerRef.current) {
        window.clearTimeout(checkpointTimerRef.current);
        checkpointTimerRef.current = null;
      }
    };
  }, [
    owner,
    repo,
    recoveryReady,
    pendingDraftRecovery,
    dirty,
    draft,
    universalAssets,
    folders,
    tabs,
    active,
    step,
    library,
    selectedAssetPath,
    liveTestConfig,
  ]);

  function guard(action: () => void, title = 'Discard unsaved adventure changes?') {
    if (inFlight.current || assetBusy || checkpointDiscardingRef.current) return;
    if(checkpointWriteRef.current){setError('A recovery save is in progress. Try again shortly.');return;}
    if (dirty) {
      setPending({
        title,
        description: 'Your unsaved adventure project changes will be discarded. Saved projects remain unchanged.',
        action,
      });
    } else {
      action();
    }
  }

  useEffect(() => {
    registerNavigationGuard?.((proceed) => guard(proceed));
    return () => registerNavigationGuard?.(null);
  }, [dirty, registerNavigationGuard]);

  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  function refreshCatalogState() {
    if (!repo || !alive.current) return;
    setCatalog(listProjects(repo));
    setSaveSummaries(listSaveSummariesMap(repo));
    onModulesChanged?.();
  }

  function changeWorkspaceTab(tab: 'modules' | 'ide') {
    if (inFlight.current || assetBusy) return;
    readVersion.current++;
    setLibrary(tab === 'modules');
    setCatalog(listProjects(repo));
    setSaveSummaries(listSaveSummariesMap(repo));
    setError('');
    if (tab === 'modules') {
      onSelectGameRoute?.(undefined);
    } else if (draft.projectId) {
      onSelectGameRoute?.(draft.projectId);
    }
  }

  function apply(
    next: GameProjectDraftSnapshot,
    asBaseline: boolean,
    nextAssets: readonly UniversalDraftAsset[] = EMPTY_UNIVERSAL_ASSETS
  ) {
    const synced: GameProjectDraftSnapshot = {
      ...next,
      assets: nextAssets.map((asset) => asset.descriptor),
    };
    setUniversalAssets(nextAssets);
    liveUniversalAssets.current = nextAssets;
    setSelectedAssetPath(null);
    setAssetBusy(false);
    setDraft(synced);
    if (asBaseline) setBaseline(structuredClone(synced));
    readVersion.current++;
    setFolders([]);
    setJump(null);
    setSidebar('explorer');
    setQuickOpen(false);
    setShortcuts(false);
    setConsoleEntries([]);
    setPanel('problems');
    setActive(synced.entryFile);
    setTabs(synced.files.map((f) => f.path));
    setRun((v) => v + 1);
    setError('');
  }

  function regenerate() {
    const action = () =>
      apply(
        {
          ...draft,
          ...adventurePolicy.buildStarterProject(draft.supportedTypes, draft.framework),
          installed: false,
        },
        false,
        liveUniversalAssets.current
      );
    if (dirty || draft.projectId) {
      setPending({
        title: 'Reset adventure starter?',
        description: 'Replace the editable source with a starter. Save to update the stored project.',
        action,
      });
    } else {
      action();
    }
  }

  function open(mod: GameModuleRecord) {
    guard(() => {
      if (!repo) return;
      const latest = repo.listAdventureSourceProjects().find((m) => m.id === mod.id);
      const expected = repo.getProjectAssetSaveToken(mod.id);
      if (!latest || !expected || expected.assetRevision) {
        setError('Saved adventure project is no longer available.');
        return;
      }
      if (expected.universalRevision) {
        const started = ++readVersion.current;
        inFlight.current = true;
        setBusy(true);
        setError('');
        void (async () => {
          try {
            const loaded = await repo.readSavedUniversalProjectAssets(latest.id);
            if (!alive.current || started !== readVersion.current) return;
            token.current = loaded.token;
            apply(createDraftSnapshotFromModule(loaded.module), true, loaded.assets);
            setStep('code');
            setLibrary(false);
            onSelectGameRoute?.(loaded.module.id);
            setStatus('Opened ' + loaded.module.name + '.');
          } catch (e) {
            if (alive.current) {
              setError(e instanceof Error ? e.message : 'Unable to open saved project assets.');
            }
          } finally {
            inFlight.current = false;
            if (alive.current) setBusy(false);
          }
        })();
        return;
      }
      token.current = expected;
      apply(createDraftSnapshotFromModule(latest), true, EMPTY_UNIVERSAL_ASSETS);
      setStep('code');
      setLibrary(false);
      onSelectGameRoute?.(latest.id);
      setStatus('Opened ' + mod.name + '.');
    });
  }

  useEffect(() => {
    if (!routeGameId || !repo) return;
    if (draft.projectId === routeGameId && !library) return;
    const match = repo.listAdventureSourceProjects().find((m) => m.id === routeGameId);
    if (match) open(match);
  }, [routeGameId, repo]);

  function create() {
    guard(() => {
      token.current = null;
      apply(newDraft(), true, EMPTY_UNIVERSAL_ASSETS);
      setStep('types');
      setLibrary(false);
      setStatus('');
    });
  }

  function toggle(type: StudyItemType) {
    setDraft((prev) => ({
      ...prev,
      supportedTypes: prev.supportedTypes.includes(type)
        ? prev.supportedTypes.length === 1
          ? prev.supportedTypes
          : prev.supportedTypes.filter((t) => t !== type)
        : adventurePolicy.validateSupportedTypes([...prev.supportedTypes, type]),
    }));
  }

  function updateStateVersion(raw: string) {
    const num = Math.max(1, Math.min(1000000, Math.floor(Number(raw) || 1)));
    setDraft((prev) => ({ ...prev, stateVersion: num }));
  }

  function change(path: string, content: string) {
    setDraft((p) => ({
      ...p,
      files: p.files.map((f) => (f.path === path ? { ...f, content } : f)),
    }));
  }

  function closeTab(path: string) {
    const next = tabs.filter((t) => t !== path);
    setTabs(next);
    if (active === path) setActive(next[0] ?? '');
  }

  function openFile(path: string, line?: number) {
    setMobilePane('editor');
    setSelectedAssetPath(null);
    setTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActive(path);
    if (line !== undefined) {
      setJump((prev) => ({ filePath: path, line, tick: (prev?.tick ?? 0) + 1 }));
    }
  }

  function mutate(action: AdventureFileAction) {
    if (inFlight.current || assetBusy) {
      return { ok: false, error: 'Wait for the current saved operation to finish.' };
    }
    const result = mutateAdventureFileTree(liveTree.current, action);
    if (!result.ok) {
      setError(result.error);
      return result;
    }
    const next = result.tree;
    readVersion.current++;
    setDraft((p) => ({ ...p, files: next.files, entryFile: next.entryFile }));
    setFolders(next.folders);
    setTabs(next.tabs);
    setActive(next.active);
    if (action.kind === 'create' || action.kind === 'duplicate') setMobilePane('editor');
    setError('');
    return { ok: true };
  }

  function beginFileImport() {
    const started = ++readVersion.current;
    const snapshot = liveDraft.current;
    const folderSnapshot = JSON.stringify(liveTree.current.folders);
    return (entries: DroppedFolderEntryInput[]) => {
      if (
        !alive.current ||
        inFlight.current ||
        assetBusy ||
        started !== readVersion.current ||
        snapshot !== liveDraft.current ||
        folderSnapshot !== JSON.stringify(liveTree.current.folders)
      ) {
        if (alive.current) setError('The draft changed during import. Select the files again.');
        return;
      }
      const result = mutate({ kind: 'import', entries });
      if (result.ok) setStatus('Imported source files into the draft. Save to retain changes.');
    };
  }

  async function importAssetBatch(items: ReadonlyArray<{ path: string; file: File }>) {
    if (inFlight.current || assetBusy || items.length === 0) return;
    const started = ++readVersion.current;
    const draftSnap = liveDraft.current;
    const existingAssets = liveUniversalAssets.current;
    setAssetBusy(true);
    setPreparationStage('checking_resources');
    setError('');
    setStatus('');
    setModelConversionError(null);
    try {
      const inspected = await inspectBatchForUniversalAndModels({
        sourcePaths: draftSnap.files.map((f) => f.path),
        existing: existingAssets,
        items,
        strictSessionGlb: false,
        onStageChange: (stage) => {
          if (alive.current && started === readVersion.current) setPreparationStage(stage);
        },
      });
      if (
        !alive.current ||
        inFlight.current ||
        started !== readVersion.current ||
        draftSnap !== liveDraft.current
      ) {
        return;
      }
      if (inspected.nextDirectAssets !== existingAssets) {
        setUniversalAssets(inspected.nextDirectAssets);
        liveUniversalAssets.current = inspected.nextDirectAssets;
        setDraft((p) => ({
          ...p,
          installed: false,
          assets: inspected.nextDirectAssets.map((asset) => asset.descriptor),
        }));
        setRun((v) => v + 1);
      }
      if (inspected.pendingReviews.length > 0) {
        setPendingModelConversions(inspected.pendingReviews);
        setStatus(
          inspected.pendingReviews.length === 1
            ? 'Review model conversion settings or Blender export instructions to finish importing.'
            : `Review ${inspected.pendingReviews.length} 3D model conversion items.`
        );
      } else {
        setStatus(
          items.length === 1
            ? `Attached ${items[0].path} to draft. Save to persist to offline storage.`
            : `Attached ${items.length} assets to draft. Save to persist to offline storage.`
        );
      }
    } catch (e) {
      if (alive.current) {
        setPreparationStage('needs_attention');
        setError(e instanceof Error ? e.message : 'Unable to attach project asset.');
      }
    } finally {
      if (alive.current) setAssetBusy(false);
    }
  }

  async function confirmPendingModelConversions(conversions: readonly ApprovedModelConversion[]) {
    if (inFlight.current || assetBusy || conversions.length === 0) return;
    const started = ++readVersion.current;
    const draftSnap = liveDraft.current;
    const existingAssets = liveUniversalAssets.current;
    setAssetBusy(true);
    setModelConversionError(null);
    setPreparationStage('converting');
    try {
      const res = await convertAndMergeAuthoringModels({
        sourcePaths: draftSnap.files.map((f) => f.path),
        existing: existingAssets,
        conversions,
        strictSessionGlb: false,
        onStageChange: (stage) => {
          if (alive.current && started === readVersion.current) setPreparationStage(stage);
        },
      });
      if (
        !alive.current ||
        inFlight.current ||
        started !== readVersion.current ||
        draftSnap !== liveDraft.current
      ) {
        return;
      }
      setUniversalAssets(res.assets);
      liveUniversalAssets.current = res.assets;
      setDraft((p) => ({
        ...p,
        installed: false,
        assets: res.assets.map((asset) => asset.descriptor),
      }));
      setPendingModelConversions([]);
      setRun((v) => v + 1);
      setStatus(
        res.convertedPaths.length === 1
          ? `Converted and attached ${res.convertedPaths[0]}. Save to persist to offline storage.`
          : `Converted and attached ${res.convertedPaths.length} GLB models. Save to persist to offline storage.`
      );
    } catch (e) {
      if (alive.current) {
        setPreparationStage('needs_attention');
        setModelConversionError(e instanceof Error ? e.message : 'Unable to convert model to GLB.');
      }
    } finally {
      if (alive.current) setAssetBusy(false);
    }
  }

  function removeAsset(path: string) {
    if (inFlight.current || assetBusy) return;
    readVersion.current++;
    setSelectedAssetPath((curr) => (curr === path ? null : curr));
    const next = Object.freeze(liveUniversalAssets.current.filter((a) => a.descriptor.path !== path));
    setUniversalAssets(next);
    liveUniversalAssets.current = next;
    setDraft((p) => ({
      ...p,
      installed: false,
      assets: next.map((asset) => asset.descriptor),
    }));
    setRun((v) => v + 1);
    setStatus(`Removed ${path} from draft. Save to commit change.`);
    setError('');
  }

  function refresh(
    mod: GameModuleRecord,
    nextAssets: readonly UniversalDraftAsset[] = liveUniversalAssets.current
  ) {
    if (!repo || !alive.current) return;
    token.current = repo.getProjectAssetSaveToken(mod.id);
    baselineUpdatedAtRef.current = mod.updated_at;
    baselineSaveTokenRef.current = captureModuleSaveTokenString(repo, mod.id);
    const next: GameProjectDraftSnapshot = {
      ...createDraftSnapshotFromModule(mod),
      assets: nextAssets.map((asset) => asset.descriptor),
    };
    readVersion.current++;
    setUniversalAssets(nextAssets);
    liveUniversalAssets.current = nextAssets;
    setDraft(next);
    setBaseline(structuredClone(next));
    refreshCatalogState();
  }

  async function save() {
    if (!repo || inFlight.current || assetBusy) return;
    let stateVersion: number;
    try {
      stateVersion = normalizeSaveStateVersion(draft.stateVersion ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid save schema version.');
      return;
    }
    if (!draft.name.trim() || diagnostics.some((d) => d.severity === 'error')) {
      setError('Enter a game name and fix project diagnostics before saving.');
      return;
    }
    const previousProjectId = draft.projectId ?? null;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await checkpointWriteRef.current;
      const snapshot = structuredClone(draft);
      const assetsSnapshot = liveUniversalAssets.current;
      const sourcePayload = {
        id: snapshot.projectId,
        name: snapshot.name,
        bundle_name: snapshot.bundleName,
        description: snapshot.description,
        game_type: 'study_adventure' as const,
        framework: snapshot.framework,
        supported_types: snapshot.supportedTypes,
        installed: false,
        source_code: snapshot.files.find((f) => f.path === snapshot.entryFile)?.content ?? '',
        files: snapshot.files,
        entry_file: snapshot.entryFile,
        state_version: stateVersion,
      };
      if (assetsSnapshot.length > 0 || token.current?.universalRevision) {
        const result = await repo.saveEditableProjectWithUniversalAssets(sourcePayload, {
          expected: token.current,
          inputs: assetsSnapshot.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
        });
        refresh(result.module, result.universalAssets);
        onSelectGameRoute?.(result.module.id);
        void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', previousProjectId, checkpointRevisionRef.current);
        if (previousProjectId !== result.module.id) {
          void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', result.module.id);
        }
        checkpointRevisionRef.current = undefined;
        setDraftConflictError(null);
        if (alive.current) {
          setStatus(result.module.name + ' saved. Install the saved revision when ready.');
        }
      } else {
        const mod = await repo.saveAdventureSourceProject(sourcePayload, token.current);
        refresh(mod, EMPTY_UNIVERSAL_ASSETS);
        onSelectGameRoute?.(mod.id);
        void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', previousProjectId, checkpointRevisionRef.current);
        if (previousProjectId !== mod.id) {
          void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', mod.id);
        }
        checkpointRevisionRef.current = undefined;
        setDraftConflictError(null);
        if (alive.current) setStatus(mod.name + ' saved. Install the saved revision when ready.');
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function exportDraftPackageZip() {
    if (inFlight.current || assetBusy) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const pkg = await buildOfflinePackageZipBlob({
        packageKind: 'source',
        name: draft.name,
        bundle_name: draft.bundleName,
        description: draft.description,
        game_type: 'study_adventure',
        framework: draft.framework,
        supported_types: draft.supportedTypes,
        state_version: draft.stateVersion ?? 1,
        entry_file: draft.entryFile,
        files: draft.files,
        source_code:
          draft.files.find((f) => f.path === draft.entryFile)?.content ??
          draft.files[0]?.content ??
          '',
        assets: liveUniversalAssets.current.map((a) => ({
          path: a.descriptor.path,
          bytes: a.bytes,
        })),
      });
      if (!alive.current) return;
      triggerBlobDownload(pkg.blob, pkg.filename);
      setStatus(`Exported offline package ${pkg.filename} (${pkg.manifest.assets.length} asset(s)).`);
    } catch (e) {
      if (alive.current) {
        setError(e instanceof Error ? e.message : 'Unable to export offline package.');
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function install() {
    if (!repo || !token.current || dirty || inFlight.current || assetBusy) return;
    const expected = token.current;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const mod = await repo.setAdventureProjectInstalled(expected, !draft.installed);
      refresh(mod, liveUniversalAssets.current);
      if (alive.current) {
        setStatus(mod.installed ? 'Adventure game installed.' : 'Adventure game uninstalled.');
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Installation failed.');
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function libraryAction(action: () => Promise<void>) {
    if (!repo || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await action();
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Adventure library action failed.');
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function savedRecord(mod: GameModuleRecord) {
    const latest = repo?.getSavedAdventureProject(mod.id);
    const expected = repo?.getProjectAssetSaveToken(mod.id);
    if (!latest || !expected || expected.assetRevision || JSON.stringify(latest) !== JSON.stringify(mod)) {
      throw Error('The saved adventure project changed. Reopen the library.');
    }
    return { latest, expected };
  }

  function toggleLibraryInstall(mod: GameModuleRecord) {
    if (mod.id === draft.projectId && dirty) {
      setError('Save or discard the current draft before changing its installation.');
      return;
    }
    void libraryAction(async () => {
      const { latest, expected } = savedRecord(mod);
      const updated = await repo!.setCatalogGameModuleInstalled(latest, !latest.installed, expected);
      if (updated.id === draft.projectId) refresh(updated);
      else refreshCatalogState();
      if (alive.current) {
        setStatus(updated.name + (updated.installed ? ' installed.' : ' uninstalled.'));
      }
    });
  }

  function importApp(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value='';if(!file||!repo)return;
    void libraryAction(async()=>{const raw=await readAdventureRunnableFile(file);if(!alive.current)return;const saved=await repo.saveAdventureRunnableProject(raw);refreshCatalogState();if(alive.current)setStatus(saved.name+' imported. Install the saved app when ready.');});
  }
  function importPackageZip(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !repo) return;
    void libraryAction(async () => {
      const imported = await repo.importProjectPackageZip(file, 'study_adventure');
      if (!alive.current) return;
      refreshCatalogState();
      setStatus(
        `Imported offline package "${imported.module.name}" (${imported.manifest.assets.length} asset(s)). Install when ready.`
      );
    });
  }
  function downloadPackage(mod: GameModuleRecord) {
    void libraryAction(async () => {
      const { latest, expected } = savedRecord(mod);
      const pkg = await repo!.exportProjectPackageZip(latest.id);
      if (!alive.current) return;
      if (!sameProjectSaveToken(repo!.getProjectAssetSaveToken(mod.id), expected)) {
        throw Error('Saved Adventure project changed during export.');
      }
      triggerBlobDownload(pkg.blob, pkg.filename);
      setStatus(`${latest.name} exported as ${pkg.filename} (${pkg.manifest.assets.length} asset(s)).`);
    });
  }
  function downloadApp(mod:GameModuleRecord){
    void libraryAction(async()=>{const {latest,expected}=savedRecord(mod);if(expected.universalRevision)throw Error('Standalone HTML export is unavailable for quota-backed assets. Use Download Package (.studyverse-package.zip) instead.');const html=await buildSavedAdventureRunnableApp(latest);if(!alive.current)return;if(!sameProjectSaveToken(repo!.getProjectAssetSaveToken(mod.id),expected))throw Error('Saved Adventure project changed during export.');const slug=latest.name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,80)||'adventure-game';triggerHtmlDownload(slug+'.studyverse-app.html',html);setStatus(latest.name+' exported as a disposable sample adventure.');});
  }
  function requestDelete(mod: GameModuleRecord,retainRunnable=false) {
    if (inFlight.current || assetBusy) return;
    if(retainRunnable&&mod.id===draft.projectId&&dirty){setError('Save or discard unsaved changes before deleting code.');return;}
    const action = () => {
      try {
        const { expected } = savedRecord(mod);
        if (retainRunnable && expected.universalRevision) {
          setError('Standalone export of quota-backed assets is not available yet. Save source and assets locally; retain original files.');
          return;
        }
        setDeleteTarget({ mod, expected,retainRunnable });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Project unavailable.');
      }
    };
    if (mod.id === draft.projectId && dirty) guard(action);
    else action();
  }

  function deleteProject() {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target || !repo) return;
    void libraryAction(async () => {
      if(target.retainRunnable)await repo.retainAdventureRunnableAndDeleteSource(target.expected);
      else await repo.deleteAdventureProject(target.expected);
      if (!alive.current) return;
      void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', target.mod.id);
      if (target.mod.id === draft.projectId) {
        token.current = null;
        baselineUpdatedAtRef.current = null;
        baselineSaveTokenRef.current = null;
        checkpointRevisionRef.current = undefined;
        apply(newDraft(), true, EMPTY_UNIVERSAL_ASSETS);
        setStep('types');
      }
      refreshCatalogState();
      setStatus(target.mod.name+(target.retainRunnable?' retained as a compiled app; saved world and receipts preserved.':' and its saved game state deleted.'));
    });
  }

  function resetSave() {
    const target = resetSaveTarget;
    setResetSaveTarget(null);
    if (!target || !repo) return;
    void libraryAction(async () => {
      const res = await repo.resetGameSave({
        scope: { moduleId: target.mod.id, integrationType: 'study_adventure' },
        expectedRevision:target.revision,
        expectedLaunchToken: target.launchToken,
      });
      if (!res.ok) throw new Error(res.error);
      refreshCatalogState();
      setStatus(`Saved world reset for ${target.mod.name}.`);
    });
  }

  const appendConsole = useCallback((level: IdeConsoleEntry['level'], text: string) => {
    if (!alive.current) return;
    const entry: IdeConsoleEntry = {
      id: String(++logSequence.current),
      level,
      text,
      timestamp: new Date().toLocaleTimeString(),
    };
    setConsoleEntries((prev) => [...prev.slice(-199), entry]);
    if (level === 'error') setPanel('console');
  }, []);

  const handleLiveRunStart = useCallback(() => {
    setConsoleEntries([]);
  }, []);

  async function importGithubFolder(result: FolderImport) {
    if (!repo || inFlight.current || assetBusy) return;
    const prepared = prepareGithubFolderImport(result, adventurePolicy);
    const diags = validateProjectFiles(prepared.framework, prepared.files, prepared.entryFile, true, true, true);
    const firstErr = diags.find((d) => d.severity === 'error');
    if (firstErr) {
      throw new Error(`Imported adventure project has a source problem: ${firstErr.message}`);
    }
    const preparedAssets = await prepareGithubImportedAssets(
      prepared.assets,
      prepared.files.map((f) => f.path),
      false
    );
    const stateVersion = normalizeSaveStateVersion(prepared.stateVersion ?? 1);
    const entryContent =
      prepared.files.find((f) => f.path === prepared.entryFile)?.content ??
      prepared.files[0]?.content ??
      '';
    const payload = {
      name: prepared.name,
      bundle_name: prepared.bundleName ?? '',
      description: prepared.description,
      game_type: 'study_adventure' as const,
      framework: prepared.framework,
      supported_types: prepared.supportedTypes,
      installed: false,
      source_code: entryContent,
      files: prepared.files,
      entry_file: prepared.entryFile,
      state_version: stateVersion,
    };
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      let savedMod: GameModuleRecord;
      let savedAssets: readonly UniversalDraftAsset[] = EMPTY_UNIVERSAL_ASSETS;
      if (preparedAssets.length > 0) {
        const res = await repo.saveEditableProjectWithUniversalAssets(payload, {
          expected: null,
          inputs: preparedAssets.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
        });
        savedMod = res.module;
        savedAssets = res.universalAssets;
      } else {
        savedMod = await repo.saveAdventureSourceProject(payload, null);
      }
      if (!alive.current) return;
      token.current = repo.getProjectAssetSaveToken(savedMod.id);
      apply(createDraftSnapshotFromModule(savedMod), true, savedAssets);
      refreshCatalogState();
      setStep('code');
      setLibrary(false);
      setStatus(
        `Imported ${prepared.files.length} source file(s)` +
          (savedAssets.length ? ` and ${savedAssets.length} asset(s)` : '') +
          ' into a new adventure project.'
      );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function pullGithubFolder(result: FolderImport) {
    if (inFlight.current || assetBusy) {
      throw new Error('Wait for the current operation to finish before pulling.');
    }
    const target = githubPullTarget;
    if (
      !target ||
      target.projectId !== draft.projectId ||
      target.files !== draft.files ||
      target.entryFile !== draft.entryFile ||
      target.framework !== draft.framework
    ) {
      throw new Error('The adventure editor changed while preparing this pull. Reopen Pull from GitHub.');
    }
    const pulled = prepareGithubFolderPull(
      result,
      { framework: draft.framework, entryFile: draft.entryFile },
      adventurePolicy
    );
    const nextAssets = await prepareGithubImportedAssets(
      pulled.assets,
      pulled.files.map((f) => f.path),
      false
    );
    readVersion.current++;
    setUniversalAssets(nextAssets);
    liveUniversalAssets.current = nextAssets;
    setSelectedAssetPath(null);
    setDraft((p) => ({
      ...p,
      installed: false,
      files: pulled.files,
      entryFile: pulled.entryFile,
      assets: nextAssets.map((a) => a.descriptor),
    }));
    setFolders(collectAllFolderPaths(pulled.files));
    setTabs([pulled.entryFile]);
    setActive(pulled.entryFile);
    setConsoleEntries([]);
    setPanel('problems');
    setError('');
    setStatus(
      `Pulled ${pulled.files.length} source file(s)` +
        (nextAssets.length ? ` and ${nextAssets.length} asset(s)` : '') +
        '. Review Problems and Save when ready.'
    );
  }

  async function exportModuleJson() {
    if (inFlight.current || assetBusy) return;
    const entryContent =
      draft.files.find((f) => f.path === draft.entryFile)?.content ??
      draft.files[0]?.content ??
      '';
    const payload = buildEditableModuleJsonPayload({
      policyId: 'study_adventure',
      name: draft.name,
      bundleName: draft.bundleName,
      description: draft.description,
      framework: draft.framework,
      supportedTypes: draft.supportedTypes,
      entryFile: draft.entryFile,
      files: draft.files,
      sourceCode: entryContent,
      stateVersion: draft.stateVersion ?? 1,
    });
    const slug =
      draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'adventure-game';
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const output =
        universalAssets.length > 0
          ? await encodeUniversalProjectTransfer(payload, universalAssets)
          : payload;
      triggerJsonDownload(slug + '.studyverse-module.json', output);
      setStatus(
        universalAssets.length > 0
          ? 'Editable adventure project, dependency lock, and assets exported as JSON.'
          : 'Editable adventure project and dependency lock exported as JSON.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to export adventure project JSON.');
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function importModuleJsonFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || inFlight.current || assetBusy) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    void (async () => {
      try {
        if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_SESSION_PROJECT_TRANSFER_BYTES) {
          throw new Error('Project JSON must fit 96 MiB.');
        }
        const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        const res = await parseSessionProjectTransfer(raw, adventurePolicy);
        if (!res.ok) throw new Error(res.error);
        const applyParsed = () => {
          token.current = null;
          const nextAssets = res.parsed.universalAssets ?? EMPTY_UNIVERSAL_ASSETS;
          apply(
            {
              integrationType: 'study_adventure',
              projectId: undefined,
              name: res.parsed.name,
              bundleName: res.parsed.bundleName,
              description: res.parsed.description,
              framework: res.parsed.framework,
              supportedTypes: res.parsed.supportedTypes,
              installed: false,
              entryFile: res.parsed.entryFile,
              files: res.parsed.files,
              assets: nextAssets.map((a) => a.descriptor),
              stateVersion: res.parsed.stateVersion ?? 1,
            },
            false,
            nextAssets
          );
          setStep('code');
          setLibrary(false);
          setStatus(`Imported "${res.parsed.name}" into IDE. Save to persist.`);
        };
        guard(applyParsed, 'Replace current adventure draft with imported project?');
      } catch (e) {
        if (alive.current) setError(e instanceof Error ? e.message : 'Unable to import module JSON.');
      } finally {
        inFlight.current = false;
        if (alive.current) setBusy(false);
      }
    })();
  }

  useEffect(() => {
    if (library || step !== 'code') return;
    function keyboard(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        inFlight.current ||
        pending ||
        deleteTarget ||
        resetSaveTarget ||
        guideOpen ||
        quickOpen ||
        shortcuts
      ) {
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (!event.shiftKey && key === 'p') {
        event.preventDefault();
        setQuickOpen(true);
      } else if (event.shiftKey && key === 'f') {
        event.preventDefault();
        setMobilePane('files');
        setSidebar('search');
        setSearchFocus((v) => v + 1);
      } else if (!event.shiftKey && key === 's' && repo) {
        event.preventDefault();
        if (!event.repeat) void save();
      } else if (!event.shiftKey && key === 'enter') {
        event.preventDefault();
        if (!event.repeat) setRun((v) => v + 1);
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [library, step, pending, deleteTarget, resetSaveTarget, guideOpen, quickOpen, shortcuts, repo, draft, diagnostics]);

  const openLibraryGithubImport = repo ? () => guard(() => setGithubImportOpen(true), 'Discard unsaved adventure changes?') : undefined;
  const current: GameModuleFile | null = draft.files.find((f) => f.path === active) ?? null;

  return (
    <section className="app-mobile-page min-w-0 space-y-4">
      {sharedWorkspace && (
        <GameWorkspaceHeader
          policy={adventurePolicy}
          busy={busy || assetBusy}
          tab={library ? 'modules' : 'ide'}
          ideStep={step}
          canPushFiles={draft.files.length > 0 && !busy && !assetBusy}
          onChangeTab={changeWorkspaceTab}
          onOpenGithubImport={openLibraryGithubImport}
          onOpenGithubPull={() =>
            setGithubPullTarget({
              projectId: draft.projectId,
              files: draft.files,
              entryFile: draft.entryFile,
              framework: draft.framework,
              assets: universalAssets.map((a) => ({
                path: a.descriptor.path,
                sha256: a.descriptor.sha256,
              })),
            })
          }
          onOpenGithubPush={() => {
            let dependencyLock: PackageDependencyLock | undefined;
            try {
              const entryContent =
                draft.files.find((f) => f.path === draft.entryFile)?.content ??
                draft.files[0]?.content ??
                '';
              dependencyLock = inspectLocalProjectDependencies({
                framework: draft.framework,
                files: draft.files,
                entryFile: draft.entryFile,
                sourceCode: entryContent,
              }).lock;
            } catch {
              dependencyLock = undefined;
            }
            setGithubPushFiles({
              files: draft.files.map((f) => ({ ...f })),
              assets: universalAssets.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
              dependencyLock,
            });
          }}
          onOpenAiGuide={() => setGuideOpen(true)}
          onStartNewGame={create}
        />
      )}

      {(!sharedWorkspace || !library) && (
        <header className="holo-card rounded-2xl p-4 space-y-3">
          {!sharedWorkspace && (
            <>
              <h1 className="text-lg font-bold">{adventurePolicy.descriptor.label}</h1>
              <p className="text-sm">{adventurePolicy.headerSubtitle}</p>
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setGuideOpen(true)}
              >
                AI Prompt Guide
              </button>
              {repo && (
                <button
                  type="button"
                  className={secondary}
                  disabled={busy}
                  onClick={() => {
                    setLibrary((v) => !v);
                    setCatalog(listProjects(repo));
                    setSaveSummaries(listSaveSummariesMap(repo));
                    setError('');
                  }}
                >
                  {library ? 'Back to Editor' : 'Adventure Game Library'}
                </button>
              )}
            </>
          )}

          {repo && !library && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={create}>
                New Adventure Game
              </button>
              {catalog
                .filter((mod) => !mod.is_compiled_app)
                .map((mod) => (
                  <button
                    key={mod.id}
                    type="button"
                    className={secondary}
                    disabled={busy}
                    onClick={() => open(mod)}
                  >
                    {mod.name} · v{mod.state_version ?? 1} · {mod.installed ? 'Installed' : 'Draft'}
                  </button>
                ))}
            </div>
          )}

          {!library && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs">
                  Game name
                  <input
                    className="holo-input w-full rounded-xl p-2"
                    value={draft.name}
                    disabled={busy}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  />
                </label>
                <label className="text-xs">
                  Bundle name
                  <input
                    className="holo-input w-full rounded-xl p-2"
                    value={draft.bundleName}
                    disabled={busy}
                    onChange={(e) => setDraft((d) => ({ ...d, bundleName: e.target.value }))}
                  />
                </label>
                <label className="text-xs sm:col-span-2">
                  Description
                  <textarea
                    className="holo-input w-full rounded-xl p-2"
                    value={draft.description}
                    disabled={busy}
                    onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {repo && (
                  <>
                    <button
                      type="button"
                      className={primary}
                      disabled={busy || !draft.name.trim()}
                      onClick={() => void save()}
                    >
                      Save Adventure Module
                    </button>
                    <EditorPublicationAction repo={repo} owner={owner} category="study_adventure"
                      projectId={draft.projectId??undefined} expected={token.current} disabled={busy||dirty||assetBusy}
                      onPublished={onModulesChanged}/>
                    <button
                      type="button"
                      className={secondary}
                      disabled={busy || dirty || !draft.projectId}
                      onClick={() => void install()}
                    >
                      {draft.installed ? 'Uninstall Adventure Module' : 'Install Adventure Module'}
                    </button>
                  </>
                )}
                <span className="text-xs self-center">
                  {dirty
                    ? 'Unsaved changes'
                    : draft.projectId
                    ? `Saved project (Schema v${draft.stateVersion ?? 1})`
                    : 'New project'}
                </span>
              </div>
              <IdeDependencyDetailsBar
                repo={repo}
                editingId={draft.projectId ?? null}
                framework={draft.framework}
                files={draft.files}
                entryFile={draft.entryFile}
                draftAssetCount={universalAssets.length}
                draftAssetBytes={universalAssets.reduce((sum, a) => sum + a.descriptor.byteLength, 0)}
              />
            </>
          )}
        </header>
      )}

      {pendingDraftRecovery && (
        <div
          role="region"
          aria-label="Recover unsaved adventure draft"
          className="rounded-xl border border-indigo-400/50 bg-indigo-50/90 dark:bg-indigo-950/40 px-4 py-3 text-sm text-indigo-950 dark:text-indigo-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">
              Unsaved Adventure IDE draft found for “{pendingDraftRecovery.state.name || 'Untitled'}”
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
                void deleteGameIdeDraftCheckpoint(owner, 'study_adventure', pendingDraftRecovery.state.projectId, pendingDraftRecovery.checkpoint.revision).then(ok=>{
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
                if (!repo) return;
                void loadGameIdeDraftCheckpoint({
                  ownerId: owner,
                  repo,
                  integrationType: 'study_adventure',
                  projectId: draft.projectId ?? null,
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
                  if(!repo)return;
                  const current=await loadGameIdeDraftCheckpoint({ownerId:owner,repo,integrationType:'study_adventure',projectId:draft.projectId ?? null});
                  checkpointRevisionRef.current=current?.checkpoint.revision??0;
                  await flushAdventureDraftCheckpointNow();
                })().catch(()=>setDraftConflictError('Unable to read the current saved draft. Keep your editor open.'));
              }}
              className="holo-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Keep My Draft
            </button>
          </div>
        </div>
      )}

      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}

      {library ? (
        <GameModuleLibrary
          onOpenGithubImport={openLibraryGithubImport}
          marketplaceContext={repo?{owner,repo,onChanged:onModulesChanged}:undefined}
          policy={libraryPolicy}
          adventureLibrary
          modules={catalog}
          saveSummariesByModuleId={saveSummaries}
          customModulesCount={catalog.length}
          protectedAssetIds={quotaAssetIds}
          quotaAssetIds={quotaAssetIds}
          installationBusy={busy || assetBusy}
          onToggleInstall={toggleLibraryInstall}
          onPlayAdventure={onPlayAdventure}
          onPlayIndependent={onPlayIndependent}
          onResetAdventureSave={(mod) => {const summary=saveSummaries.get(mod.id),launchToken=repo?.getAdventureLaunchToken(mod.id);if(summary&&launchToken)setResetSaveTarget({mod,revision:summary.revision,launchToken});}}
          onEditInIde={open}
          onRequestDelete={(mod) => requestDelete(mod)}
          onImportPackageZip={importPackageZip}
          onImportRunnableApp={importApp}
          onDownloadPackage={downloadPackage}
          onDownloadApp={downloadApp}
          onRequestDeleteCode={mod=>requestDelete(mod,true)}
          onStartNewGame={create}
        />
      ) : (
        <fieldset disabled={busy || assetBusy} className="min-w-0 space-y-4">
          {sharedWorkspace && (
            <GameSetupStepper
              ideStep={step}
              framework={draft.framework}
              frameworkLabel={adventurePolicy.frameworks.find((f) => f.id === draft.framework)?.name}
              supportedTypes={draft.supportedTypes}
              filesCount={draft.files.length}
              onSelectStep={setStep}
            />
          )}

          {step === 'types' ? (
            <div className="holo-card rounded-2xl p-4 space-y-4">
              <h2 className="font-semibold">Select Study Item Support &amp; Save Schema Version</h2>
              <p className="text-sm">{adventurePolicy.step2Subtitle}</p>
              <div className="holo-card-subtle rounded-xl p-3 max-w-md space-y-1.5">
                <label className="block text-xs font-semibold">
                  Save Schema Version (stateVersion)
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    step={1}
                    value={draft.stateVersion ?? 1}
                    onChange={(e) => updateStateVersion(e.target.value)}
                    className="holo-input mt-1 w-32 rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Increment this integer if breaking save format changes are introduced; older saves are protected rather than auto-migrated.
                </p>
              </div>
              <StudyItemSupportPicker selectedTypes={draft.supportedTypes} onSelectType={toggle} />
              <button type="button" className={primary} onClick={() => setStep('code')}>
                Next: Code &amp; Live Test
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2 flex-wrap">
                <button type="button" className={secondary} onClick={() => setStep('types')}>
                  Study Item Support ({draft.supportedTypes.length}) · v{draft.stateVersion ?? 1}
                </button>
                <button type="button" className={secondary} onClick={regenerate}>
                  Reset Adventure Starter
                </button>
                <button type="button" className={secondary} onClick={() => void exportModuleJson()}>
                  Export Source JSON
                </button>
                <button type="button" className={secondary} onClick={() => void exportDraftPackageZip()}>
                  Export Package (.zip)
                </button>
                <button type="button" className={secondary} onClick={() => setQuickOpen(true)}>
                  Quick Open
                </button>
                <button type="button" className={secondary} onClick={() => setShortcuts(true)}>
                  Keyboard Shortcuts
                </button>
              </div>

              <IdePaneSwitcher pane={mobilePane} onChange={setMobilePane} />
              <div className="ide-responsive-workbench" data-ide-pane={mobilePane}>
                <div className="ide-files-pane min-w-0"><FileExplorer
                  projectName={draft.name}
                  assetPanel={
                    <DraftTexturePanel
                      universal
                      universalAssets={universalAssets}
                      busy={busy || assetBusy}
                      preparationStage={preparationStage}
                      onImport={(path, file) => void importAssetBatch([{ path, file }])}
                      onImportBatch={(items) => void importAssetBatch(items)}
                      onRemove={removeAsset}
                    />
                  }
                  resourceAssets={universalAssets}
                  selectedAssetPath={selectedAssetPath}
                  onSelectAsset={(assetPath) => {setSelectedAssetPath(assetPath);setMobilePane('editor');}}
                  onRemoveAsset={removeAsset}
                  onImportResourceEntries={(items) => void importAssetBatch(items)}
                  files={draft.files}
                  explicitFolders={folders}
                  activeFilePath={selectedResourceAsset ? '' : active}
                  entryFilePath={draft.entryFile}
                  dirtyPaths={dirtyPaths}
                  diagnostics={diagnostics}
                  customModules={catalog.filter((m) => !m.is_compiled_app)}
                  editingModuleId={draft.projectId}
                  sidebarTab={sidebar}
                  searchFocusTick={searchFocus}
                  onChangeSidebarTab={setSidebar}
                  onSelectFile={openFile}
                  acceptsEntry={(path) => isAdventureEntryPath(draft.framework, path)}
                  fileExtensionsLabel=".js, .css, .json"
                  strictTextImport
                  beginFileImport={beginFileImport}
                  onImportDroppedEntries={(entries) => {
                    mutate({ kind: 'import', entries });
                  }}
                  onCreateFile={(path) => mutate({ kind: 'create', path })}
                  onDuplicateFile={(path) => mutate({ kind: 'duplicate', path })}
                  onRenameFile={(path, next) => mutate({ kind: 'rename', path, next })}
                  onDeleteFile={(path) => {
                    mutate({ kind: 'delete', path });
                  }}
                  onCreateFolder={(path) => mutate({ kind: 'createFolder', path })}
                  onRenameFolder={(path, next) => mutate({ kind: 'renameFolder', path, next })}
                  onDeleteFolder={(path) => mutate({ kind: 'deleteFolder', path })}
                  onSetEntryFile={(path) => {
                    mutate({ kind: 'entry', path });
                  }}
                  onLoadModule={open}
                  onStartNewModule={create}
                  onImportModuleJson={importModuleJsonFile}
                /></div>

                <div className="ide-editor-pane min-w-0 space-y-2">
                  <CodeEditorPane
                    jumpToLineRequest={jump}
                    openTabs={tabs}
                    activeFile={selectedResourceAsset ? null : current}
                    activeAsset={selectedResourceAsset}
                    onRemoveActiveAsset={removeAsset}
                    totalFilesCount={draft.files.length}
                    entryFilePath={draft.entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    onSelectTab={openFile}
                    onCloseTab={closeTab}
                    onCloseOtherTabs={(path) => {
                      setSelectedAssetPath(null);
                      setTabs([path]);
                      setActive(path);
                    }}
                    onChangeContent={change}
                    onSetEntryFile={(path) => {
                      mutate({ kind: 'entry', path });
                    }}
                    onResetProject={regenerate}
                    onSaveModule={() => {
                      if (repo) void save();
                    }}
                    onRunStage={() => {setMobilePane('preview');setRun((v) => v + 1);}}
                  />
                </div>

                <div className="ide-preview-pane ide-world-preview min-w-0"><AdventureLiveTest
                  runRequest={run}
                  initialConfig={liveTestConfig}
                  configSyncTick={liveTestSyncTick}
                  onConfigChange={setLiveTestConfig}
                  onRunStart={handleLiveRunStart}
                  onConsole={appendConsole}
                  source={previewSource}
                  assetSource={assetSource}
                  assetSignature={assetSignature}
                  supportedTypes={draft.supportedTypes}
                  moduleName={draft.name || 'Adventure preview'}
                  stateVersion={draft.stateVersion ?? 1}
                /></div>
              </div>

              <IdeConsolePanel
                activeTab={panel}
                diagnostics={diagnostics}
                consoleEntries={consoleEntries}
                onChangeTab={setPanel}
                onSelectProblemFile={(path, line) => {
                  if (draft.files.some((f) => f.path === path)) openFile(path, line);
                }}
                onClearConsole={() => setConsoleEntries([])}
              />
            </>
          )}
        </fieldset>
      )}

      <IdeQuickOpenModal
        open={!library && step === 'code' && quickOpen}
        files={draft.files}
        entryFilePath={draft.entryFile}
        dirtyPaths={dirtyPaths}
        onSelectFile={openFile}
        onClose={() => setQuickOpen(false)}
      />
      <IdeShortcutsModal
        open={!library && step === 'code' && shortcuts}
        onClose={() => setShortcuts(false)}
      />
      {guideOpen && (
        <AiPromptGuideModal
          open
          initialFramework={draft.framework}
          initialSupportedType={draft.supportedTypes[0]}
          initialSupportedTypes={draft.supportedTypes}
          integrationType="study_adventure"
          onClose={() => setGuideOpen(false)}
        />
      )}

      {githubImportOpen && (
        <GithubRepoImportModal
          open
          onClose={() => setGithubImportOpen(false)}
          onImport={importGithubFolder}
        />
      )}
      {githubPullTarget && (
        <GithubRepoImportModal
          open
          mode="pull"
          localFiles={githubPullTarget.files}
          localAssets={githubPullTarget.assets}
          onClose={() => setGithubPullTarget(null)}
          onImport={pullGithubFolder}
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

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.retainRunnable?"Delete Code & Keep App?":"Delete adventure game?"}
        description={deleteTarget?.retainRunnable?"Compile the saved source and permanently remove editable code. The same game ID, saved world, receipts and installation are retained. Test gameplay first and keep an editable backup.":"This permanently removes the saved adventure game, its saved world progress, and pending reward delivery receipts. Study history remains unchanged."}
        confirmLabel={deleteTarget?.retainRunnable?"Delete Code & Keep App":"Delete Game"}
        destructive
        onConfirm={deleteProject}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={resetSaveTarget !== null}
        title={`Reset saved world for "${resetSaveTarget?.mod.name ?? ''}"?`}
        description="This clears the saved adventure world state so your next launch starts a new game. Official study history is preserved; consider exporting a backup in Settings first if available."
        confirmLabel="Reset Saved World"
        destructive
        onConfirm={resetSave}
        onCancel={() => setResetSaveTarget(null)}
      />

      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ''}
        description={pending?.description ?? ''}
        confirmLabel="Discard and Continue"
        destructive
        onConfirm={() => {
          const action = pending?.action;
          if (checkpointTimerRef.current) {
            window.clearTimeout(checkpointTimerRef.current);
            checkpointTimerRef.current = null;
          }
          if(checkpointDiscardingRef.current)return;
          checkpointDiscardingRef.current=true;
          void (async()=>{
            try{
              await checkpointWriteRef.current?.catch(()=>undefined);
              const removed=await deleteGameIdeDraftCheckpoint(owner,'study_adventure',draft.projectId ?? null,checkpointRevisionRef.current??0);
              if(!removed){
                setDraftConflictError('The stored draft changed or could not be discarded. Load the newer draft before leaving.');
                return;
              }
              checkpointEpochRef.current++;
              checkpointRevisionRef.current=undefined;
              setDraftConflictError(null);
              setPending(null);
              action?.();
            }finally{checkpointDiscardingRef.current=false;}
          })();
        }}
        onCancel={() => setPending(null)}
      />
      <ModelConversionModal
        candidates={pendingModelConversions}
        busy={assetBusy}
        error={modelConversionError}
        onConfirm={(conversions) => void confirmPendingModelConversions(conversions)}
        onCancel={() => {
          if (assetBusy) return;
          setPendingModelConversions([]);
          setModelConversionError(null);
          setPreparationStage(null);
        }}
      />
    </section>
  );
}
