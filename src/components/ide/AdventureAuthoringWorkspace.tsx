import {readAdventureRunnableFile} from '../../engine/runtime/adventureRunnableImport';
import {buildSavedAdventureRunnableApp} from '../../engine/runtime/adventureRunnableBuilder';
import {triggerHtmlDownload} from '../../services/studyService';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudyItemSupportPicker } from './StudyItemSupportPicker';
import { GameFrameworkPicker } from './GameFrameworkPicker';
import { AiPromptGuideModal } from './AiPromptGuideModal';
import { ADVENTURE_STUDY_IDE_POLICY, formatActiveSupportedTypesSummary } from '../../engine/gameIdePolicy';
import { GameModuleLibrary } from './GameModuleLibrary';
import { GameWorkspaceHeader } from './GameWorkspaceHeader';
import { GameSetupStepper } from './GameSetupSteps';
import {
  isAdventureEntryPath,
  isAdventureFrameworkSupported,
} from '../../engine/runtime/adventureFrameworkPolicy';
import {
  mutateAdventureFileTree,
  type AdventureFileAction,
  type AdventureFileTree,
} from '../../engine/runtime/adventureProjectFiles';
import { normalizeSaveStateVersion } from '../../engine/runtime/gameSaveCodec';
import type { GameSaveSummary } from '../../engine/runtime/gameSaveTypes';
import { CodeEditorPane } from './CodeEditorPane';
import { FileExplorer } from './FileExplorer';
import { IdeConsolePanel } from './IdeConsolePanel';
import { IdeQuickOpenModal } from './IdeQuickOpenModal';
import { IdeShortcutsModal } from './IdeShortcutsModal';
import type { IdeConsoleEntry } from '../games/GeneralModuleGames';
import type { DroppedFolderEntryInput } from '../../engine/ideHelpers';
import { AdventureLiveTest } from './AdventureLiveTest';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { validateProjectFiles } from '../../engine/multiFileBundler';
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
import { sameProjectSaveToken, type ProjectAssetSaveToken, type StudyRepository } from '../../persistence/repository';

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
  repo?: StudyRepository;
  onModulesChanged?: () => void;
  registerNavigationGuard?: (guard: ((proceed: () => void) => void) | null) => void;
  sharedWorkspace?: boolean;
  onPlayAdventure?: (mod: GameModuleRecord) => void;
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
    stateVersion: adventurePolicy.defaultStateVersion,
  };
}

/** Shared Adventure / RPG authoring workspace & library. Remains behind registry gate until activation. */
export function AdventureAuthoringWorkspace({
  repo,
  onModulesChanged,
  registerNavigationGuard,
  sharedWorkspace = false,
  onPlayAdventure,
}: Props) {
  const [draft, setDraft] = useState(newDraft);
  const [baseline, setBaseline] = useState<GameProjectDraftSnapshot>(() => structuredClone(draft));
  const [active, setActive] = useState(draft.entryFile);
  const [tabs, setTabs] = useState(() => draft.files.map((f) => f.path));
  const [folders, setFolders] = useState<string[]>([]);
  const [sidebar, setSidebar] = useState<'explorer' | 'search'>('explorer');
  const [jump, setJump] = useState<{ filePath: string; line: number; tick: number } | null>(null);
  const [searchFocus, setSearchFocus] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [panel, setPanel] = useState<'problems' | 'console'>('problems');
  const [consoleEntries, setConsoleEntries] = useState<IdeConsoleEntry[]>([]);
  const logSequence = useRef(0);
  const readVersion = useRef(0);
  const [step, setStep] = useState<'framework' | 'types' | 'code'>('framework');
  const [guideOpen, setGuideOpen] = useState(false);
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState(() => listProjects(repo));
  const [saveSummaries, setSaveSummaries] = useState(() => listSaveSummariesMap(repo));
  const [library, setLibrary] = useState(sharedWorkspace);
  const [deleteTarget, setDeleteTarget] = useState<{
    mod: GameModuleRecord;
    expected: ProjectAssetSaveToken;
    retainRunnable:boolean;
  } | null>(null);
  const [resetSaveTarget, setResetSaveTarget] = useState<{mod:GameModuleRecord;revision:number;launchToken:string}|null>(null);
  const token = useRef<ProjectAssetSaveToken | null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const [pending, setPending] = useState<{
    title: string;
    description: string;
    action: () => void;
  } | null>(null);

  const dirty = isGameProjectDraftDirty(draft, baseline);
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

  const diagnostics = useMemo(
    () =>
      validateProjectFiles(
        draft.framework,
        draft.files,
        draft.entryFile,
        false,
        false
      ),
    [draft.framework, draft.files, draft.entryFile]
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

  function guard(action: () => void, title = 'Discard unsaved adventure changes?') {
    if (inFlight.current) return;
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
    if (inFlight.current) return;
    readVersion.current++;
    setLibrary(tab === 'modules');
    setCatalog(listProjects(repo));
    setSaveSummaries(listSaveSummariesMap(repo));
    setError('');
  }

  function apply(next: GameProjectDraftSnapshot, asBaseline: boolean) {
    setDraft(next);
    if (asBaseline) setBaseline(structuredClone(next));
    readVersion.current++;
    setFolders([]);
    setJump(null);
    setSidebar('explorer');
    setQuickOpen(false);
    setShortcuts(false);
    setConsoleEntries([]);
    setPanel('problems');
    setActive(next.entryFile);
    setTabs(next.files.map((f) => f.path));
    setRun((v) => v + 1);
    setError('');
  }

  function selectFramework(framework: GameFrameworkId) {
    if (framework === draft.framework || !isAdventureFrameworkSupported(framework) || inFlight.current) return;
    const action = () =>
      apply(
        {
          ...draft,
          framework,
          installed: false,
          ...adventurePolicy.buildStarterProject(draft.supportedTypes, framework),
        },
        false
      );
    if (dirty || draft.projectId) {
      setPending({
        title: 'Change adventure framework?',
        description:
          'Replace the current editable source with the selected framework starter. Saved source remains unchanged until you save.',
        action,
      });
    } else {
      action();
    }
  }

  function regenerate() {
    const action = () =>
      apply(
        {
          ...draft,
          ...adventurePolicy.buildStarterProject(draft.supportedTypes, draft.framework),
          installed: false,
        },
        false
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
      if (!latest || !expected) {
        setError('Saved adventure project is no longer available.');
        return;
      }
      token.current = expected;
      apply(createDraftSnapshotFromModule(latest), true);
      setStep('code');
      setLibrary(false);
      setStatus('Opened ' + mod.name + '.');
    });
  }

  function create() {
    guard(() => {
      token.current = null;
      apply(newDraft(), true);
      setStep('framework');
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
    setTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActive(path);
    if (line !== undefined) {
      setJump((prev) => ({ filePath: path, line, tick: (prev?.tick ?? 0) + 1 }));
    }
  }

  function mutate(action: AdventureFileAction) {
    if (inFlight.current) {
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

  function refresh(mod: GameModuleRecord) {
    if (!repo || !alive.current) return;
    token.current = repo.getProjectAssetSaveToken(mod.id);
    const next = createDraftSnapshotFromModule(mod);
    readVersion.current++;
    setDraft(next);
    setBaseline(structuredClone(next));
    refreshCatalogState();
  }

  async function save() {
    if (!repo || inFlight.current) return;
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
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const snapshot = structuredClone(draft);
      const mod = await repo.saveAdventureSourceProject(
        {
          id: snapshot.projectId,
          name: snapshot.name,
          bundle_name: snapshot.bundleName,
          description: snapshot.description,
          game_type: 'study_adventure',
          framework: snapshot.framework,
          supported_types: snapshot.supportedTypes,
          installed: false,
          source_code: snapshot.files.find((f) => f.path === snapshot.entryFile)?.content ?? '',
          files: snapshot.files,
          entry_file: snapshot.entryFile,
          state_version: stateVersion,
        },
        token.current
      );
      refresh(mod);
      if (alive.current) setStatus(mod.name + ' saved. Install the saved revision when ready.');
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function install() {
    if (!repo || !token.current || dirty || inFlight.current) return;
    const expected = token.current;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const mod = await repo.setAdventureProjectInstalled(expected, !draft.installed);
      refresh(mod);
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
  function downloadApp(mod:GameModuleRecord){
    void libraryAction(async()=>{const {latest,expected}=savedRecord(mod);const html=await buildSavedAdventureRunnableApp(latest);if(!alive.current)return;if(!sameProjectSaveToken(repo!.getProjectAssetSaveToken(mod.id),expected))throw Error('Saved Adventure project changed during export.');const slug=latest.name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,80)||'adventure-game';triggerHtmlDownload(slug+'.studyverse-app.html',html);setStatus(latest.name+' exported as a disposable sample adventure.');});
  }
  function requestDelete(mod: GameModuleRecord,retainRunnable=false) {
    if (inFlight.current) return;
    if(retainRunnable&&mod.id===draft.projectId&&dirty){setError('Save or discard unsaved changes before deleting code.');return;}
    const action = () => {
      try {
        const { expected } = savedRecord(mod);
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
      if (target.mod.id === draft.projectId) {
        token.current = null;
        apply(newDraft(), true);
        setStep('framework');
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

  function appendConsole(level: IdeConsoleEntry['level'], text: string) {
    if (!alive.current) return;
    const entry: IdeConsoleEntry = {
      id: String(++logSequence.current),
      level,
      text,
      timestamp: new Date().toLocaleTimeString(),
    };
    setConsoleEntries((prev) => [...prev.slice(-199), entry]);
    if (level === 'error') setPanel('console');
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

  const current: GameModuleFile | null = draft.files.find((f) => f.path === active) ?? null;

  return (
    <section className="space-y-4">
      {sharedWorkspace && (
        <GameWorkspaceHeader
          policy={adventurePolicy}
          busy={busy}
          tab={library ? 'modules' : 'ide'}
          ideStep={step}
          installedCount={catalog.filter((m) => m.installed).length}
          totalCount={catalog.length}
          canConfigureStudy={false}
          canPushFiles={false}
          onChangeTab={changeWorkspaceTab}
          onOpenAiGuide={() => setGuideOpen(true)}
          onStartNewGame={create}
          onOpenStudyConfigurator={() => {}}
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
            </>
          )}
        </header>
      )}

      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}

      {library ? (
        <GameModuleLibrary
          policy={libraryPolicy}
          adventureLibrary
          modules={catalog}
          saveSummariesByModuleId={saveSummaries}
          customModulesCount={catalog.length}
          installationBusy={busy}
          onToggleInstall={toggleLibraryInstall}
          onPlayAdventure={onPlayAdventure}
          onResetAdventureSave={(mod) => {const summary=saveSummaries.get(mod.id),launchToken=repo?.getAdventureLaunchToken(mod.id);if(summary&&launchToken)setResetSaveTarget({mod,revision:summary.revision,launchToken});}}
          onEditInIde={open}
          onRequestDelete={(mod) => requestDelete(mod)}
          onImportRunnableApp={importApp}
          onDownloadApp={downloadApp}
          onRequestDeleteCode={mod=>requestDelete(mod,true)}
          onStartNewGame={create}
        />
      ) : (
        <fieldset disabled={busy} className="min-w-0 space-y-4">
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

          {step === 'framework' ? (
            <div className="holo-card rounded-2xl p-4 space-y-4">
              <h2 className="font-semibold">Select Web Framework</h2>
              <p className="text-sm">
                Choose a verified persistent adventure runtime. Each framework keeps world state mounted across host-controlled study activities.
              </p>
              <GameFrameworkPicker
                frameworks={adventurePolicy.frameworks}
                framework={draft.framework}
                onSelectFramework={selectFramework}
              />
              <button type="button" className={primary} onClick={() => setStep('types')}>
                Next: Select Study Item Support &amp; Save Schema
              </button>
            </div>
          ) : step === 'types' ? (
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
              <button type="button" className={secondary} onClick={() => setStep('framework')}>
                Back to Framework
              </button>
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
                <button type="button" className={secondary} onClick={() => setQuickOpen(true)}>
                  Quick Open
                </button>
                <button type="button" className={secondary} onClick={() => setShortcuts(true)}>
                  Keyboard Shortcuts
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)] xl:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)_minmax(0,2fr)] gap-4">
                <FileExplorer
                  projectName={draft.name}
                  files={draft.files}
                  explicitFolders={folders}
                  activeFilePath={active}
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
                  fileExtensionsLabel={
                    draft.framework === 'react' ? '.js, .jsx, .css, .json' : '.js, .css, .json'
                  }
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
                />

                <div className="min-w-0 space-y-2">
                  <CodeEditorPane
                    jumpToLineRequest={jump}
                    openTabs={tabs}
                    activeFile={current}
                    totalFilesCount={draft.files.length}
                    entryFilePath={draft.entryFile}
                    dirtyPaths={dirtyPaths}
                    diagnostics={diagnostics}
                    onSelectTab={openFile}
                    onCloseTab={closeTab}
                    onCloseOtherTabs={(path) => {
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
                    onRunStage={() => setRun((v) => v + 1)}
                  />
                </div>

                <AdventureLiveTest
                  runRequest={run}
                  onRunStart={() => setConsoleEntries([])}
                  onConsole={appendConsole}
                  source={{
                    framework: draft.framework,
                    sourceCode: '',
                    files: draft.files,
                    entryFile: draft.entryFile,
                  }}
                  supportedTypes={draft.supportedTypes}
                  moduleName={draft.name || 'Adventure preview'}
                  stateVersion={draft.stateVersion ?? 1}
                />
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
          setPending(null);
          action?.();
        }}
        onCancel={() => setPending(null)}
      />
    </section>
  );
}
