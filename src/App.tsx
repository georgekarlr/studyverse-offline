import {UpdateBell, type UpdateDestination} from './components/notifications/UpdateBell';
import {GameUpdateContext, type GameUpdateFocus} from './components/notifications/gameUpdateFocus';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StudySetEditorView } from './components/editor/StudySetEditorView';
import { AdventureLaunchModal } from './components/player/AdventureLaunchModal';
import { isReservedMarketplaceModuleId } from './marketplace/managedLifecycle';
import {marketplaceUiEnabled} from './marketplace/releasePolicy';
import { ManagedAdventurePlayView as AdventurePlayView } from './marketplace/ManagedPlayerBoundary';
import { IndependentLaunchModal } from './components/player/IndependentLaunchModal';
import { ManagedIndependentPlayView as IndependentPlayView } from './marketplace/ManagedPlayerBoundary';
import { ManagedPracticePlayerView as PracticePlayerView } from './marketplace/ManagedPlayerBoundary';
import {
  PracticeSetupModal,
  type PracticeLaunchConfig,
} from './components/player/PracticeSetupModal';
import { CircleAlert } from 'lucide-react';
import { PageHeading, primary, secondary } from './components/ui/WorkspaceUi';
import { AppShell } from './components/ui/AppShell';
import { SignOutDialog } from './components/auth/SignOutDialog';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import {
  trySelectGameIntegrationType,
  type AppRoute,
} from './components/ui/navigationState';
import { SiteFooter } from './components/ui/SiteFooter';
import { DashboardView } from './components/views/DashboardView';
import { GameModulesIdeView } from './components/views/GameModulesIdeView';
import { ImportStudySetModal } from './components/views/ImportStudySetModal';
import { LibraryView } from './components/views/LibraryView';
import { ProfileView } from './components/views/ProfileView';
import { ManualView } from './components/views/ManualView';
import { SettingsView } from './components/views/SettingsView';
import { StudyRepository } from './persistence/repository';
import { OfflineSqliteDatabase } from './persistence/sqliteDatabase';
import { openAccountWorkspace } from './persistence/accountWorkspace';
import { AccessGate } from './auth/AccessGate';
import { AuthProvider } from './auth/AuthProvider';
import {
  filterModulesByIntegrationType,
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from './engine/gameIntegrationTypes';
import type { GameSaveSummary } from './engine/runtime/gameSaveTypes';
import type {
  AdventureLaunchConfig,
  GameModuleRecord,
  IndependentLaunchConfig,
  ItemProgressSummary,
  StudySetWithItems,
  UserPreferences,
} from './types/study';
import {
  createSessionRunId,
  createRouteHistoryState,
  readNavigationEntry,
  resolveStartupLocation,
  type NavigationEntry,
  formatAppPath,
  locationToNavRoute,
  parseAppPath,
  readLastRoute,
  saveLastRoute,
  type AppLocation,
} from './routing/appRouter';
import {
  flushAllRecoveryWrites,
  getRecoveryCheckpoint,
  type RecoveryCheckpoint,
} from './persistence/recoveryStore';
import {
  isValidAdventureRunState,
  isValidIndependentRunState,
  loadAnyStudySessionCheckpoint,
  STUDY_RECOVERY_SCHEMA_VERSION,
  type AdventureRunCheckpointState,
  type AnyStudyRunRecovery,
  type IndependentRunCheckpointState,
} from './services/studyRecovery';
import { getPwaRegistrationState, getUpdateRestartBlockedReason, registerUpdateRestartBlocker } from './pwa/pwaRegistration';

const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  sound_enabled: true,
  reduced_motion: false,
  default_timer_enabled: false,
  default_timer_seconds: 120,
};

const PublishedStudy=React.lazy(()=>import('./components/published/PublishedStudy'));

export default function App() {
  const [publication]=useState(()=>/^\/study\/published\/([a-f0-9-]{36})\/?$/i.exec(window.location.pathname)?.[1]?.toLowerCase());
  // Capture the browser entry before async auth and local database startup.
  const [bootEntry]=useState(readNavigationEntry);
  return (
    <AuthProvider>
      <AccessGate
        workspace={(owner, openAccount) => publication ? (
          <React.Suspense fallback={<p role="status" className="p-6">Opening Study Set…</p>}>
            <PublishedStudy key={owner+':'+publication} owner={owner} id={publication} />
          </React.Suspense>
        ) : (
          <Workspace key={owner} owner={owner} openAccount={openAccount} bootEntry={bootEntry} />
        )}
      />
    </AuthProvider>
  );
}

function Workspace({ owner, openAccount, bootEntry }: { owner: string; openAccount: () => void; bootEntry:NavigationEntry }) {
  const [startup]=useState(()=>resolveStartupLocation(owner,bootEntry));
  const [repo, setRepo] = useState<StudyRepository | null>(null);
  const [routeReady, setRouteReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [location, setLocation] = useState<AppLocation>(()=>startup.location);
  const [selectedGameType, setSelectedGameType] = useState<GameIntegrationType>(() =>
    startup.location.kind === 'games' ? startup.location.category : 'standard_study'
  );
  const [navigationNotice, setNavigationNotice] = useState<string | null>(
    startup.notice
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const [gameFocus,setGameFocus] = useState<{route: AppLocation; request: GameUpdateFocus} | null>(null);
  const [settingsFocus,setSettingsFocus] = useState<{section: string} | null>(null);
  useEffect(() => {
    if (gameFocus && gameFocus.route !== location) setGameFocus(null);
    if (!settingsFocus || location.kind !== 'settings') return;
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById(settingsFocus.section) ?? document.getElementById('settings-offline');
      section?.focus({preventScroll:true});
      section?.scrollIntoView({block:'start'});
      setSettingsFocus(null);
    });
    return () => cancelAnimationFrame(frame);
  },[location,settingsFocus,gameFocus]);

  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [activeSetId, setActiveSetId] = useState<string>(() =>
    startup.location.kind === 'editor' ? startup.location.setId : ''
  );

  const [importOpen, setImportOpen] = useState(false);
  const [practiceModalSetIds, setPracticeModalSetIds] = useState<string[] | null>(null);
  const [activePracticeRun, setActivePracticeRun] = useState<{
    sessionId: string;
    config: PracticeLaunchConfig;
  } | null>(null);
  const [adventureLaunchTarget, setAdventureLaunchTarget] = useState<{
    mod: GameModuleRecord;
    saveSummary: GameSaveSummary | null;
  } | null>(null);
  const [activeAdventureRun, setActiveAdventureRun] = useState<{
    runId: string;
    config: AdventureLaunchConfig;
    module: GameModuleRecord;
  } | null>(null);
  const [independentLaunchTarget, setIndependentLaunchTarget] = useState<{
    mod: GameModuleRecord;
    saveSummary: GameSaveSummary | null;
  } | null>(null);
  const [activeIndependentRun, setActiveIndependentRun] = useState<{
    runId: string;
    config: IndependentLaunchConfig;
    module: GameModuleRecord;
  } | null>(null);
  const [recoveredStudyLookup, setRecoveredStudyLookup] = useState<{
    sessionId: string;
    status: 'loading' | 'ready' | 'missing' | 'corrupt';
    recovery?: AnyStudyRunRecovery;
  } | null>(null);
  const [recoveredAdventureLookup, setRecoveredAdventureLookup] = useState<{
    runId: string;
    status: 'loading' | 'ready' | 'missing' | 'corrupt';
    checkpoint?: RecoveryCheckpoint<AdventureRunCheckpointState>;
    module?: GameModuleRecord;
  } | null>(null);
  const [recoveredIndependentLookup, setRecoveredIndependentLookup] = useState<{
    runId: string;
    status: 'loading' | 'ready' | 'missing' | 'corrupt';
    checkpoint?: RecoveryCheckpoint<IndependentRunCheckpointState>;
    module?: GameModuleRecord;
  } | null>(null);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [pendingLeaveConfirm, setPendingLeaveConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onLeave: () => void;
  } | null>(null);

  const route: AppRoute = locationToNavRoute(location);
  const [searchRequest, setSearchRequest] = useState<{ query: string } | null>(null);
  useEffect(() => {
    if (route !== 'library') setSearchRequest(null);
  }, [route]);
  const gamesGuardRef = useRef<((onProceed: () => void) => void) | null>(null);
  const editorGuardRef = useRef<((onProceed: () => void) => void) | null>(null);

  const historyIdxRef = useRef<number>(
    typeof window !== 'undefined' && typeof window.history.state?.svIdx === 'number'
      ? window.history.state.svIdx
      : 0
  );
  const pendingHistoryRef = useRef<{
    restoreIndex: number; restorePath: string; targetIndex: number;
    targetPath: string; approve: () => void; restored: boolean;
  } | null>(null);
  const approvedHistoryRef = useRef<{index:number;path:string}|null>(null);
  const currentLocationRef = useRef(location);
  currentLocationRef.current = location;
  const historyPathRef = useRef(typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') || '/' : '/');

  useEffect(() => {
    return registerUpdateRestartBlocker('workspace-active-run', () => {
      const curr = currentLocationRef.current;
      if (
        curr.kind === 'study' ||
        curr.kind === 'adventure_play' ||
        curr.kind === 'independent_play'
      ) {
        return 'Finish or exit your active study or game session before restarting for an update.';
      }
      return null;
    });
  }, []);

  const registerGamesNavigationGuard = useCallback(
    (guard: ((onProceed: () => void) => void) | null) => {
      gamesGuardRef.current = guard;
    },
    []
  );

  const registerEditorNavigationGuard = useCallback(
    (guard: ((onProceed: () => void) => void) | null) => {
      editorGuardRef.current = guard;
    },
    []
  );

  const runWithNavigationGuard = useCallback(
    (
      onProceed: () => void,
      options?: { skipStudyPrompt?: boolean; nextLocation?: AppLocation }
    ) => {
      const curr = currentLocationRef.current;
      if (curr.kind === 'games' && gamesGuardRef.current) {
        const next = options?.nextLocation;
        const sameCategoryOnly =
          next &&
          next.kind === 'games' &&
          next.category === curr.category &&
          next.gameId === curr.gameId;
        if (!sameCategoryOnly) {
          gamesGuardRef.current(onProceed);
          return;
        }
      }
      if ((curr.kind === 'editor' || curr.kind === 'profile') && editorGuardRef.current) {
        editorGuardRef.current(onProceed);
        return;
      }
      if (
        !options?.skipStudyPrompt &&
        (curr.kind === 'study' ||
          curr.kind === 'adventure_play' ||
          curr.kind === 'independent_play')
      ) {
        setPendingLeaveConfirm({
          title: 'Leave active session?',
          description:
            'Leaving stops the live game. StudyVerse will protect available recovery progress first. Exact game state may require a separate in-game save.',
          confirmLabel: 'Leave Session',
          onLeave: () => {
            void flushAllRecoveryWrites(true).then(onProceed).catch(()=>{
              window.alert('Current work could not be protected. Keep this session open and try again.');
            });
          },
        });
        return;
      }
      onProceed();
    },
    []
  );

  function requestSignOut() {
    const { applyingUpdate, repairing } = getPwaRegistrationState();
    if (applyingUpdate || repairing || (currentLocationRef.current.kind === 'settings' && getUpdateRestartBlockedReason())) {
      setNavigationNotice('Wait for the current app or storage operation to finish before signing out.');
      return;
    }
    setSignOutOpen(true);
  }

  const clearUnrelatedRuns = useCallback((next:AppLocation)=>{
    const sessionId=next.kind==='study'||next.kind==='study_results'?next.sessionId:null;
    const adventureId=next.kind==='adventure_play'?next.runId:null;
    const independentId=next.kind==='independent_play'?next.runId:null;
    setActivePracticeRun(prev=>prev?.sessionId===sessionId?prev:null);
    setRecoveredStudyLookup(prev=>prev?.sessionId===sessionId?prev:null);
    setActiveAdventureRun(prev=>prev?.runId===adventureId?prev:null);
    setRecoveredAdventureLookup(prev=>prev?.runId===adventureId?prev:null);
    setActiveIndependentRun(prev=>prev?.runId===independentId?prev:null);
    setRecoveredIndependentLookup(prev=>prev?.runId===independentId?prev:null);
  },[]);

  const commitLocation = useCallback(
    (
      nextLocation: AppLocation,
      opts?: { replace?: boolean; clearActiveRun?: boolean }
    ) => {
      if (nextLocation.kind === 'editor') {
        setActiveSetId(nextLocation.setId);
      }
      if (nextLocation.kind === 'games') {
        setSelectedGameType(nextLocation.category);
      }
      clearUnrelatedRuns(nextLocation);
      if (nextLocation.kind !== 'study_setup') {
        setPracticeModalSetIds(null);
      }
      const nextPath = formatAppPath(nextLocation);
      if (typeof window !== 'undefined') {
        const curPath = window.location.pathname.replace(/\/+$/, '') || '/';
        if (curPath !== '/account') {
          if (opts?.replace || curPath===nextPath) {
            window.history.replaceState(createRouteHistoryState(owner,historyIdxRef.current,nextPath),'',nextPath);
          } else {
            historyIdxRef.current += 1;
            window.history.pushState(createRouteHistoryState(owner,historyIdxRef.current,nextPath),'',nextPath);
          }
        }
      }
      historyPathRef.current = window.location.pathname.replace(/\/+$/, '') || '/';
      setLocation(nextLocation);
      saveLastRoute(owner, nextLocation);
    },
    [owner,clearUnrelatedRuns]
  );

  const navigateTo = useCallback(
    (
      nextLocation: AppLocation,
      options?: {
        replace?: boolean;
        onAccepted?: () => void;
        skipGuard?: boolean;
        clearNotice?: boolean;
      }
    ) => {
      const proceed = () => {
        if (options?.clearNotice !== false) setNavigationNotice(null);
        options?.onAccepted?.();
        commitLocation(nextLocation, {
          replace: options?.replace,
          clearActiveRun: options?.skipGuard,
        });
      };
      if (options?.skipGuard) {
        proceed();
        return;
      }
      runWithNavigationGuard(proceed, {
        nextLocation,
        skipStudyPrompt: false,
      });
    },
    [commitLocation, runWithNavigationGuard]
  );

  const validateAndApplyLocation = useCallback(
    (
      repository: StudyRepository,
      candidate: AppLocation,
      replaceHistory: boolean,
      persistLocation=true
    ) => {
      let resolved: AppLocation = candidate;
      let notice: string | null = null;

      if (resolved.kind === 'editor') {
        const exists = repository.getStudySetWithItems(resolved.setId);
        if (!exists) {
          resolved = { kind: 'library' };
          notice = 'The requested study set could not be found in this account.';
        } else {
          setActiveSetId(exists.id);
        }
      } else if (resolved.kind === 'study_setup') {
        const nonEmptyIds = repository
          .listStudySetsWithCounts()
          .filter((s) => s.itemCount > 0)
          .map((s) => s.id);
        if (nonEmptyIds.length === 0) {
          resolved = { kind: 'library' };
          notice = 'Add at least one study item before configuring a study session.';
        } else {
          setPracticeModalSetIds(nonEmptyIds);
        }
      } else if (resolved.kind === 'games') {
        const validCat = trySelectGameIntegrationType(resolved.category);
        if (!validCat) {
          resolved = { kind: 'games', category: 'standard_study' };
          notice = 'The requested game category is not enabled.';
        } else if (resolved.gameId) {
          const requestedGameId = resolved.gameId;
          const modulesInCat = filterModulesByIntegrationType(
            repository.getGameModuleCatalog().modules,
            validCat
          );
          if (!modulesInCat.some((m) => m.id === requestedGameId && !m.is_builtin)) {
            resolved = { kind: 'games', category: validCat };
            notice = 'The requested game project could not be found.';
          }
        }
        setSelectedGameType(resolved.category);
      }

      if (notice) setNavigationNotice(notice);
      if (replaceHistory && typeof window !== 'undefined') {
        const curPath = window.location.pathname.replace(/\/+$/, '') || '/';
        const nextPath = formatAppPath(resolved);
        if (curPath !== '/account') {
          window.history.replaceState(
            createRouteHistoryState(owner,historyIdxRef.current,nextPath),
            '',
            nextPath
          );
        }
      }
      historyPathRef.current = window.location.pathname.replace(/\/+$/, '') || '/';
      clearUnrelatedRuns(resolved);
      if(resolved.kind!=='study_setup')setPracticeModalSetIds(null);
      setLocation(resolved);
      if(persistLocation)saveLastRoute(owner, resolved);
    },
    [owner,clearUnrelatedRuns]
  );

  // Initialize bundled local SQLite WASM + run migrations + register built-in modules + resolve initial route
  useEffect(() => {
    let active = true;
    let database: OfflineSqliteDatabase | null = null;
    (async () => {
      try {
        const sqlite = await openAccountWorkspace(owner);
        if (!active) {
          sqlite.close();
          return;
        }
        database = sqlite;
        const repository = new StudyRepository(sqlite);
        await repository.ensureBuiltinGameModules();
        void repository.initializeUniversalAssetStorage().catch(() => undefined);
        if (!active) return;

        const loadedPrefs = repository.getPreferences();
        const sets = repository.listStudySets();
        setPrefs(loadedPrefs);
        if (sets[0]) setActiveSetId((prev) => prev || sets[0].id);

        const target=resolveStartupLocation(owner,bootEntry);
        setNavigationNotice(target.notice);
        validateAndApplyLocation(repository,target.location,true,target.persist);
        setRepo(repository);
        setRouteReady(true);
      } catch (err) {
        if (!active) return;
        setInitError(
          err instanceof Error
            ? err.message
            : 'Unable to initialize offline SQLite database.'
        );
      }
    })();

    return () => {
      active = false;
      database?.close();
    };
  }, [owner, bootEntry, validateAndApplyLocation]);

  // Restore the current history entry before asking a navigation guard to proceed.
  // Only the specific approved target can bypass that guard.
  useEffect(() => {
    if (!repo || !routeReady) return;
    const onPopState = (event: PopStateEvent) => {
      const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
      const knownIndex = Number.isSafeInteger(event.state?.svIdx);
      const targetIdx: number = knownIndex ? event.state.svIdx : historyIdxRef.current;
      const pending = pendingHistoryRef.current;
      if (pending && !pending.restored && targetIdx === pending.restoreIndex &&
          normalized === pending.restorePath) {
        pending.restored = true;
        historyIdxRef.current = targetIdx;
        historyPathRef.current = normalized;
        pending.approve();
        return;
      }
      // A subsequent navigation invalidates any stale dialog callback.
      pendingHistoryRef.current = null;
      const approved = approvedHistoryRef.current;
      approvedHistoryRef.current = null;
      if (normalized === '/account') {
        historyIdxRef.current = targetIdx;
        historyPathRef.current = normalized;
        return;
      }
      const parsed = parseAppPath(normalized);
      let nextLoc: AppLocation = parsed.isRoot
        ? readLastRoute(owner) ?? {kind:'dashboard'}
        : parsed.location;
      const currentLoc = currentLocationRef.current;
      const currentPath = formatAppPath(currentLoc);
      const targetPath = formatAppPath(nextLoc);
      const apply = () => {
        historyIdxRef.current = targetIdx;
        setNavigationNotice(parsed.invalidReason ?? null);
        validateAndApplyLocation(repo, nextLoc, true);
      };
      if (approved && approved.index === targetIdx && approved.path === normalized) {
        apply();
        return;
      }
      // Closing an account overlay must not discard or remount its live run.
      if (targetPath === currentPath) {
        historyIdxRef.current = targetIdx;
        window.history.replaceState(createRouteHistoryState(owner,targetIdx,currentPath),'',currentPath);
        historyPathRef.current = currentPath;
        return;
      }
      const needsGuard =
        (currentLoc.kind === 'games' && gamesGuardRef.current) ||
        ((currentLoc.kind === 'editor' || currentLoc.kind === 'profile') && editorGuardRef.current) ||
        currentLoc.kind === 'study' || currentLoc.kind === 'adventure_play' ||
        currentLoc.kind === 'independent_play';
      if (!needsGuard) {
        apply();
        return;
      }

      const restoreIndex = historyIdxRef.current;
      const restorePath = historyPathRef.current === '/account' ? '/account' : currentPath;
      const delta = restoreIndex - targetIdx;
      // An unindexed legacy history entry cannot safely be traversed by offset.
      // Restore this entry in place and replace it only after confirmation.
      if (!knownIndex || delta === 0 || restorePath === '/account') {
        window.history.replaceState(createRouteHistoryState(owner,targetIdx,currentPath),'',currentPath);
        historyIdxRef.current = targetIdx;
        historyPathRef.current = currentPath;
        window.dispatchEvent(new Event('studyverse-route-changed'));
        const attempt = {
          restoreIndex:targetIdx,restorePath:currentPath,targetIndex:targetIdx,targetPath:normalized,
          restored:true,approve:()=>undefined,
        };
        pendingHistoryRef.current = attempt;
        runWithNavigationGuard(()=>{
          if(pendingHistoryRef.current!==attempt)return;
          pendingHistoryRef.current=null;
          apply();
        },{nextLocation:nextLoc,skipStudyPrompt:false});
        return;
      }
      const attempt = {
        restoreIndex,restorePath:currentPath,targetIndex:targetIdx,targetPath:normalized,
        restored:false,
        approve:()=>{
          runWithNavigationGuard(()=>{
            if(pendingHistoryRef.current!==attempt)return;
            pendingHistoryRef.current=null;
            approvedHistoryRef.current={index:targetIdx,path:normalized};
            window.history.go(-delta);
          },{nextLocation:nextLoc,skipStudyPrompt:false});
        },
      };
      pendingHistoryRef.current=attempt;
      window.history.go(delta);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [owner, repo, routeReady, runWithNavigationGuard, validateAndApplyLocation]);

  // Recover durable study / adventure / independent checkpoints when landing directly on run URLs
  useEffect(() => {
    if (!repo || !routeReady) return;
    if (location.kind === 'study' || location.kind === 'study_results') {
      if (activePracticeRun && activePracticeRun.sessionId === location.sessionId) return;
      let cancelled = false;
      const sid = location.sessionId;
      setRecoveredStudyLookup({ sessionId: sid, status: 'loading' });
      void loadAnyStudySessionCheckpoint(owner, sid).then((res) => {
        if (cancelled) return;
        if (res.status === 'found') {
          setRecoveredStudyLookup({ sessionId: sid, status: 'ready', recovery: res.recovery });
        } else {
          setRecoveredStudyLookup({ sessionId: sid, status: res.status });
        }
      });
      return () => {
        cancelled = true;
      };
    }
    if (location.kind === 'adventure_play') {
      if (activeAdventureRun && activeAdventureRun.runId === location.runId) return;
      let cancelled = false;
      const rid = location.runId;
      setRecoveredAdventureLookup({ runId: rid, status: 'loading' });
      void getRecoveryCheckpoint<unknown>(owner, 'adventure_run', rid)
        .then((cp) => {
          if (cancelled) return;
          if (!cp) {
            setRecoveredAdventureLookup({ runId: rid, status: 'missing' });
            return;
          }
          if (
            cp.schemaVersion !== STUDY_RECOVERY_SCHEMA_VERSION ||
            !isValidAdventureRunState(cp.state) || cp.state.runId !== rid
          ) {
            setRecoveredAdventureLookup({ runId: rid, status: 'corrupt' });
            return;
          }
          const typedCp = cp as RecoveryCheckpoint<AdventureRunCheckpointState>;
          const mod = isReservedMarketplaceModuleId(typedCp.state.moduleId)
            ? repo.getManagedLaunchProjection(owner,typedCp.state.moduleId)
            : repo.getSavedAdventureProject(typedCp.state.moduleId);
          if (!mod||mod.game_type!=='study_adventure') {
            setRecoveredAdventureLookup({ runId: rid, status: 'missing' });
            return;
          }
          setRecoveredAdventureLookup({
            runId: rid,
            status: 'ready',
            checkpoint: typedCp,
            module: mod,
          });
        })
        .catch(() => {
          if (!cancelled) setRecoveredAdventureLookup({ runId: rid, status: 'corrupt' });
        });
      return () => {
        cancelled = true;
      };
    }
    if (location.kind === 'independent_play') {
      if (activeIndependentRun && activeIndependentRun.runId === location.runId) return;
      let cancelled = false;
      const rid = location.runId;
      setRecoveredIndependentLookup({ runId: rid, status: 'loading' });
      void getRecoveryCheckpoint<unknown>(owner, 'independent_run', rid)
        .then((cp) => {
          if (cancelled) return;
          if (!cp) {
            setRecoveredIndependentLookup({ runId: rid, status: 'missing' });
            return;
          }
          if (
            cp.schemaVersion !== STUDY_RECOVERY_SCHEMA_VERSION ||
            !isValidIndependentRunState(cp.state) || cp.state.runId !== rid
          ) {
            setRecoveredIndependentLookup({ runId: rid, status: 'corrupt' });
            return;
          }
          const typedCp = cp as RecoveryCheckpoint<IndependentRunCheckpointState>;
          const mod = isReservedMarketplaceModuleId(typedCp.state.moduleId)
            ? repo.getManagedLaunchProjection(owner,typedCp.state.moduleId)
            : repo.getSavedIndependentProject(typedCp.state.moduleId);
          if (!mod||mod.game_type!=='independent') {
            setRecoveredIndependentLookup({ runId: rid, status: 'missing' });
            return;
          }
          setRecoveredIndependentLookup({
            runId: rid,
            status: 'ready',
            checkpoint: typedCp,
            module: mod,
          });
        })
        .catch(() => {
          if (!cancelled) setRecoveredIndependentLookup({ runId: rid, status: 'corrupt' });
        });
      return () => {
        cancelled = true;
      };
    }
  }, [
    repo,
    routeReady,
    owner,
    location,
    activePracticeRun,
    activeAdventureRun,
    activeIndependentRun,
  ]);

  // Apply theme & reduced-motion classes onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (prefs.reduced_motion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
  }, [prefs.theme, prefs.reduced_motion]);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const handleSavePrefs = async (next: UserPreferences) => {
    setPrefs(next);
    if (!repo) return;
    const saved = await repo.savePreferences(next);
    setPrefs(saved);
  };

  const handleNavigateRoute = useCallback(
    (nextRoute: AppRoute, onAccepted?: () => void) => {
      let nextLoc: AppLocation;
      switch (nextRoute) {
        case 'dashboard':
          nextLoc = { kind: 'dashboard' };
          break;
        case 'library':
          nextLoc = { kind: 'library' };
          break;
        case 'editor':
          nextLoc = activeSetId
            ? { kind: 'editor', setId: activeSetId }
            : { kind: 'library' };
          break;
        case 'games':
          nextLoc = { kind: 'games', category: selectedGameType };
          break;
        case 'profile':
          nextLoc = { kind: 'profile' };
          break;
        case 'manual':
          nextLoc = { kind: 'manual' };
          break;
        case 'settings':
          nextLoc = { kind: 'settings' };
          break;
        default:
          nextLoc = { kind: 'dashboard' };
          break;
      }
      navigateTo(nextLoc, { onAccepted });
    },
    [activeSetId, navigateTo, selectedGameType]
  );

  function reviewUpdate(destination: UpdateDestination) {
    if (typeof destination === 'string') {
      handleNavigateRoute('settings', () => setSettingsFocus({
        section: destination === 'packages' ? 'settings-game-packages' : 'settings-offline',
      }));
      return;
    }
    const next: AppLocation = {kind:'games', category:destination.category};
    // Even a same-category jump can leave an unsaved new project.
    runWithNavigationGuard(() => {
      setGameFocus({route:next, request:{
        publicationId:destination.publicationId,
        complete:()=>setGameFocus(current => current?.route === next ? null : current),
      }});
      commitLocation(next);
      setNavigationNotice(null);
    });
  }

  const handleOpenGames = useCallback(
    (categoryId: GameIntegrationType, onAccepted?: () => void) => {
      const enabledCategory = trySelectGameIntegrationType(categoryId);
      if (!enabledCategory) {
        onAccepted?.();
        setNavigationNotice(
          `The "${String(categoryId)}" game category is not enabled in this version of StudyVerse.`
        );
        return;
      }
      if (location.kind === 'games' && selectedGameType === enabledCategory && !location.gameId) {
        setNavigationNotice(null);
        onAccepted?.();
        return;
      }
      navigateTo({ kind: 'games', category: enabledCategory }, { onAccepted });
    },
    [location, selectedGameType, navigateTo]
  );

  const handleCreateSet = useCallback(
    (onAccepted?: () => void) => {
      if (!repo) return;
      runWithNavigationGuard(() => {
        void (async () => {
          const created = await repo.createStudySet({
            title: 'Untitled Study Set',
            description: '',
            subject: 'General',
            tags: [],
            items: [],
          });
          setNavigationNotice(null);
          onAccepted?.();
          setActiveSetId(created.id);
          triggerRefresh();
          commitLocation({ kind: 'editor', setId: created.id });
        })();
      });
    },
    [repo, runWithNavigationGuard, triggerRefresh, commitLocation]
  );

  const handleOpenPracticeSetup = useCallback(
    (setId?: string) => {
      if (!repo) return;
      if (setId) {
        setActiveSetId(setId);
        setPracticeModalSetIds([setId]);
        navigateTo({ kind: 'study_setup' }, { replace: location.kind === 'study_setup' });
        return;
      }
      const nonEmptyIds = repositoryNonEmptyIds(repo);
      if (nonEmptyIds.length === 0) {
        setNavigationNotice('Add at least one study item before configuring a study session.');
        return;
      }
      setPracticeModalSetIds(nonEmptyIds);
      navigateTo({ kind: 'study_setup' }, { replace: location.kind === 'study_setup' });
    },
    [repo, navigateTo, location.kind]
  );

  const handleSelectGameRoute = useCallback(
    (gameId: string | undefined) => {
      if (currentLocationRef.current.kind !== 'games') return;
      const cat = currentLocationRef.current.category;
      if (currentLocationRef.current.gameId === gameId) return;
      commitLocation({ kind: 'games', category: cat, ...(gameId ? { gameId } : {}) });
    },
    [commitLocation]
  );

  if (initError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-rose-950/30 p-6 text-rose-100 space-y-2">
          <h1 className="text-lg font-bold">Offline Storage Error</h1>
          <p className="text-sm">{initError}</p>
        </div>
      </div>
    );
  }

  if (!repo || !routeReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-sm text-slate-400">
        Initializing offline SQLite library…
      </div>
    );
  }

  // Derived synchronous SQLite queries
  void refreshTick;
  const sets = repo.listStudySetsWithCounts();
  const progressMap = repo.getSetProgressSummaries();
  const recentActivity = repo.listRecentActivity(8);
  const { modules: allModules, issues: gameCatalogIssues } = repo.getGameModuleCatalog();
  const standardModules = filterModulesByIntegrationType(allModules, 'standard_study');
  const managedSelections=marketplaceUiEnabled()?repo.listAuthorizedManagedSelections(owner,'studySetup'):[];
  const installedModules = [...standardModules.filter((m) => m.installed),...filterModulesByIntegrationType(managedSelections,'standard_study')];
  const installedSessionProjects = filterModulesByIntegrationType(
    [...allModules,...managedSelections],
    'study_session'
  ).filter((m) => m.installed);

  const enabledEditorCategory = trySelectGameIntegrationType(selectedGameType);
  const editorModules = enabledEditorCategory
    ? filterModulesByIntegrationType(allModules, enabledEditorCategory)
    : [];

  const resolvedSetId =
    location.kind === 'editor'
      ? location.setId
      : sets.some((s) => s.id === activeSetId)
        ? activeSetId
        : sets[0]?.id ?? '';
  const activeFullSet = resolvedSetId ? repo.getStudySetWithItems(resolvedSetId) : null;

  const allFullSets: StudySetWithItems[] = sets
    .map((s) => repo.getStudySetWithItems(s.id))
    .filter((s): s is StudySetWithItems => s !== null);

  const itemProgressBySet = new Map<string, Map<string, ItemProgressSummary>>();
  if (practiceModalSetIds) {
    for (const s of allFullSets) {
      itemProgressBySet.set(s.id, repo.getItemProgressForSet(s.id));
    }
  }

  const adventureEnabled = isIntegrationTypeEnabled('study_adventure');
  const independentEnabled = isIntegrationTypeEnabled('independent');
  const currentPracticeMatches =
    (location.kind === 'study' || location.kind === 'study_results') &&
    activePracticeRun !== null &&
    activePracticeRun.sessionId === location.sessionId;
  const recoveredPracticeMatches =
    (location.kind === 'study' || location.kind === 'study_results') &&
    recoveredStudyLookup !== null &&
    recoveredStudyLookup.sessionId === location.sessionId &&
    recoveredStudyLookup.status === 'ready' &&
    recoveredStudyLookup.recovery !== undefined;
  const currentAdventureMatches =
    location.kind === 'adventure_play' &&
    activeAdventureRun !== null &&
    activeAdventureRun.runId === location.runId &&
    adventureEnabled;
  const recoveredAdventureMatches =
    location.kind === 'adventure_play' &&
    recoveredAdventureLookup !== null &&
    recoveredAdventureLookup.runId === location.runId &&
    recoveredAdventureLookup.status === 'ready' &&
    recoveredAdventureLookup.checkpoint !== undefined &&
    recoveredAdventureLookup.module !== undefined &&
    adventureEnabled;
  const currentIndependentMatches =
    location.kind === 'independent_play' &&
    activeIndependentRun !== null &&
    activeIndependentRun.runId === location.runId &&
    independentEnabled;
  const recoveredIndependentMatches =
    location.kind === 'independent_play' &&
    recoveredIndependentLookup !== null &&
    recoveredIndependentLookup.runId === location.runId &&
    recoveredIndependentLookup.status === 'ready' &&
    recoveredIndependentLookup.checkpoint !== undefined &&
    recoveredIndependentLookup.module !== undefined &&
    independentEnabled;

  const isFocusStudy =
    (location.kind === 'study' && (currentPracticeMatches || recoveredPracticeMatches)) ||
    currentAdventureMatches ||
    recoveredAdventureMatches ||
    currentIndependentMatches ||
    recoveredIndependentMatches;

  return (
    <div className="holo-canvas app-viewport-min w-full min-w-0 max-w-full flex flex-col text-slate-900 dark:text-slate-100">
      <div className="holo-aura-layer" aria-hidden="true" />
      <AppShell
        currentRoute={route}
        pageLabel={location.kind === 'study_setup' ? 'Study setup' : location.kind === 'study_results' ? 'Session results' : undefined}
        selectedGameType={selectedGameType}
        onNavigate={handleNavigateRoute}
        onOpenGames={handleOpenGames}
        onCreateStudySet={handleCreateSet}
        onOpenAccount={openAccount}
        onRequestSignOut={requestSignOut}
        onSearchSets={query => handleNavigateRoute('library', () => setSearchRequest({ query }))}
        notifications={<UpdateBell repo={repo} owner={owner} onReview={reviewUpdate}/>}
        focusStudy={isFocusStudy}
      >
        <main id="workspace-content" tabIndex={-1} className="outline-none relative z-10 flex-1 w-full min-w-0 max-w-full overflow-x-clip holo-view-enter">
          {!isFocusStudy && navigationNotice && (
            <div
              role="alert"
              className="mx-4 mt-4 rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 flex items-center justify-between gap-3"
            >
              <span>{navigationNotice}</span>
              <button
                type="button"
                onClick={() => setNavigationNotice(null)}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {!isFocusStudy && gameCatalogIssues.length > 0 && (
            <div
              role="alert"
              className="mx-4 mt-4 rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <p className="font-semibold">Some saved games could not be opened.</p>
              <p>
                Their data has not been changed. You can use compatible games and Study Sets, or
                open Settings to restore a compatible backup. A full library export may be
                unavailable until the incompatible data is resolved.
              </p>
              <details className="mt-2">
                <summary className="cursor-pointer">Compatibility details</summary>
                <ul className="mt-1 list-disc pl-5">
                  {gameCatalogIssues.map((issue, index) => (
                    <li key={index}>{issue}</li>
                  ))}
                </ul>
              </details>
              <button
                type="button"
                onClick={() => handleNavigateRoute('settings')}
                className="mt-2 font-semibold underline focus-visible:outline-2"
              >
                Open Settings
              </button>
            </div>
          )}
          {location.kind === 'dashboard' && (
            <DashboardView
              sets={sets}
              progressMap={progressMap}
              recentActivity={recentActivity}
              onCreateSet={() => handleCreateSet()}
              onOpenLibrary={() => handleNavigateRoute('library')}
              onOpenGames={() => handleOpenGames('standard_study')}
              onOpenSettings={() => handleNavigateRoute('settings')}
              onOpenImport={() => setImportOpen(true)}
              onEditSet={(id) => navigateTo({ kind: 'editor', setId: id })}
              onStudySet={(id) => handleOpenPracticeSetup(id)}
              onConfigureMultiSetStudy={() => handleOpenPracticeSetup()}
            />
          )}

          {(location.kind === 'library' || location.kind === 'study_setup') && (
            <LibraryView
              searchRequest={searchRequest}
              owner={owner}
              sets={sets}
              progressMap={progressMap}
              repo={repo}
              onCreateSet={() => handleCreateSet()}
              onOpenImport={() => setImportOpen(true)}
              onEditSet={(id) => navigateTo({ kind: 'editor', setId: id })}
              onStudySet={(id) => handleOpenPracticeSetup(id)}
              onConfigureMultiSetStudy={() => handleOpenPracticeSetup()}
              onRefresh={triggerRefresh}
            />
          )}

          {location.kind === 'editor' && activeFullSet && (
            <StudySetEditorView
              key={activeFullSet.id}
              owner={owner}
              studySet={activeFullSet}
              repo={repo}
              registerNavigationGuard={registerEditorNavigationGuard}
              onBack={() => {
                triggerRefresh();
                navigateTo({ kind: 'library' }, { skipGuard: true });
              }}
              onSaved={() => triggerRefresh()}
              onStartPractice={(id) => handleOpenPracticeSetup(id)}
            />
          )}

          {(location.kind === 'study' || location.kind === 'study_results') &&
            (currentPracticeMatches && activePracticeRun ? (
              <PracticePlayerView
                key={activePracticeRun.sessionId}
                owner={owner}
                sessionId={activePracticeRun.sessionId}
                config={activePracticeRun.config}
                modules={[...standardModules,...[...new Set(activePracticeRun.config.queue.map(q=>q.moduleId))].filter(isReservedMarketplaceModuleId).flatMap(id=>{const mod=repo.getManagedLaunchProjection(owner,id);return mod?.game_type==='standard_study'?[mod]:[];})]}
                prefs={prefs}
                repo={repo}
                onActiveStudyRoute={(sid) =>
                  commitLocation({ kind: 'study', sessionId: sid }, { replace: true })
                }
                onResultsRoute={(sid) =>
                  commitLocation({ kind: 'study_results', sessionId: sid }, { replace: true })
                }
                onExit={() => {
                  triggerRefresh();
                  navigateTo({ kind: 'library' }, { skipGuard: true });
                }}
                onSessionRecorded={triggerRefresh}
              />
            ) : recoveredPracticeMatches && recoveredStudyLookup?.recovery ? (
              <PracticePlayerView
                key={`rec:${recoveredStudyLookup.recovery.checkpoint.checkpointId}`}
                owner={owner}
                sessionId={location.sessionId}
                config={recoveredStudyLookup.recovery.checkpoint.state.config}
                modules={[...standardModules,...[...new Set(recoveredStudyLookup.recovery.checkpoint.state.config.queue.map(q=>q.moduleId))].filter(isReservedMarketplaceModuleId).flatMap(id=>{const mod=repo.getManagedLaunchProjection(owner,id);return mod?.game_type==='standard_study'?[mod]:[];})]}
                prefs={prefs}
                repo={repo}
                initialStandardCheckpoint={
                  recoveredStudyLookup.recovery.kind === 'standard_study'
                    ? recoveredStudyLookup.recovery.checkpoint
                    : null
                }
                initialSessionCheckpoint={
                  recoveredStudyLookup.recovery.kind === 'session_study'
                    ? recoveredStudyLookup.recovery.checkpoint
                    : null
                }
                onActiveStudyRoute={(sid) =>
                  commitLocation({ kind: 'study', sessionId: sid }, { replace: true })
                }
                onResultsRoute={(sid) =>
                  commitLocation({ kind: 'study_results', sessionId: sid }, { replace: true })
                }
                onExit={() => {
                  setRecoveredStudyLookup(null);
                  triggerRefresh();
                  navigateTo({ kind: 'library' }, { skipGuard: true });
                }}
                onSessionRecorded={triggerRefresh}
              />
            ) : !recoveredStudyLookup ||
              (recoveredStudyLookup.sessionId === location.sessionId &&
                recoveredStudyLookup.status === 'loading') ? (
              <div className="mx-auto max-w-xl px-4 py-12 text-center text-sm text-slate-400">
                Checking saved study checkpoint…
              </div>
            ) : (
              <UnavailableRunCard
                title={
                  recoveredStudyLookup.status === 'corrupt'
                    ? 'Saved study checkpoint cannot be restored'
                    : location.kind === 'study_results'
                      ? 'Study results unavailable'
                      : 'Study session unavailable'
                }
                description={
                  recoveredStudyLookup.status === 'corrupt'
                    ? 'The saved checkpoint for this session is incompatible or incomplete. It will be retained. Start a new session from Study Setup or return to your Library.'
                    : 'This study session does not have a recoverable checkpoint in this account. Configure a new session from Study Setup or return to your Library.'
                }
                primaryLabel="Open Study Setup"
                onPrimary={() => {
                  navigateTo({kind:'study_setup'},{skipGuard:true});
                  setPracticeModalSetIds(repositoryNonEmptyIds(repo));
                }}
                secondaryLabel="Back to Library"
                onSecondary={() => {
                  navigateTo({ kind: 'library' }, { skipGuard: true });
                }}
              />
            ))}

          {location.kind === 'adventure_play' &&
            (currentAdventureMatches && activeAdventureRun ? (
              <AdventurePlayView
                key={activeAdventureRun.runId}
                owner={owner}
                runId={activeAdventureRun.runId}
                config={activeAdventureRun.config}
                module={activeAdventureRun.module}
                sets={allFullSets}
                repo={repo}
                onExit={() => {
                  triggerRefresh();
                  navigateTo(
                    { kind: 'games', category: 'study_adventure' },
                    { skipGuard: true }
                  );
                }}
                onActivityRecorded={triggerRefresh}
              />
            ) : recoveredAdventureMatches &&
              recoveredAdventureLookup?.checkpoint &&
              recoveredAdventureLookup.module ? (
              <AdventurePlayView
                key={`rec:${recoveredAdventureLookup.runId}`}
                owner={owner}
                runId={recoveredAdventureLookup.runId}
                config={recoveredAdventureLookup.checkpoint.state.config}
                module={recoveredAdventureLookup.module}
                sets={allFullSets}
                repo={repo}
                initialCheckpoint={recoveredAdventureLookup.checkpoint}
                onExit={() => {
                  setRecoveredAdventureLookup(null);
                  triggerRefresh();
                  navigateTo(
                    { kind: 'games', category: 'study_adventure' },
                    { skipGuard: true }
                  );
                }}
                onActivityRecorded={triggerRefresh}
              />
            ) : adventureEnabled &&
              (!recoveredAdventureLookup ||
                (recoveredAdventureLookup.runId === location.runId &&
                  recoveredAdventureLookup.status === 'loading')) ? (
              <div className="mx-auto max-w-xl px-4 py-12 text-center text-sm text-slate-400">
                Checking saved adventure run…
              </div>
            ) : (
              <UnavailableRunCard
                title={
                  recoveredAdventureLookup?.status === 'corrupt'
                    ? 'Saved adventure checkpoint unavailable'
                    : 'Adventure run unavailable'
                }
                description={
                  recoveredAdventureLookup?.status === 'corrupt'
                    ? 'The saved adventure launch checkpoint is invalid. Return to Study Adventure Games to relaunch using your saved slot.'
                    : 'No recoverable adventure run is loaded at this address. Return to Study Adventure Games to launch or resume from your saved game slot.'
                }
                primaryLabel="Study Adventure Games"
                onPrimary={() => {
                  navigateTo({ kind: 'games', category: 'study_adventure' }, { skipGuard: true });
                }}
                secondaryLabel="Dashboard"
                onSecondary={() => {
                  navigateTo({ kind: 'dashboard' }, { skipGuard: true });
                }}
              />
            ))}

          {location.kind === 'independent_play' &&
            (currentIndependentMatches && activeIndependentRun ? (
              <IndependentPlayView
                key={activeIndependentRun.runId}
                owner={owner}
                runId={activeIndependentRun.runId}
                config={activeIndependentRun.config}
                module={activeIndependentRun.module}
                repo={repo}
                onExit={() => {
                  triggerRefresh();
                  navigateTo({ kind: 'games', category: 'independent' }, { skipGuard: true });
                }}
              />
            ) : recoveredIndependentMatches &&
              recoveredIndependentLookup?.checkpoint &&
              recoveredIndependentLookup.module ? (
              <IndependentPlayView
                key={`rec:${recoveredIndependentLookup.runId}`}
                owner={owner}
                runId={recoveredIndependentLookup.runId}
                config={recoveredIndependentLookup.checkpoint.state.config}
                module={recoveredIndependentLookup.module}
                repo={repo}
                initialCheckpoint={recoveredIndependentLookup.checkpoint}
                onExit={() => {
                  setRecoveredIndependentLookup(null);
                  triggerRefresh();
                  navigateTo({ kind: 'games', category: 'independent' }, { skipGuard: true });
                }}
              />
            ) : independentEnabled &&
              (!recoveredIndependentLookup ||
                (recoveredIndependentLookup.runId === location.runId &&
                  recoveredIndependentLookup.status === 'loading')) ? (
              <div className="mx-auto max-w-xl px-4 py-12 text-center text-sm text-slate-400">
                Checking saved game run…
              </div>
            ) : (
              <UnavailableRunCard
                title={
                  recoveredIndependentLookup?.status === 'corrupt'
                    ? 'Saved game checkpoint unavailable'
                    : 'Game run unavailable'
                }
                description={
                  recoveredIndependentLookup?.status === 'corrupt'
                    ? 'The saved game launch checkpoint is invalid. Return to Independent Games to relaunch cleanly.'
                    : 'No recoverable game run is loaded at this address. Return to Independent Games to start or resume a saved game.'
                }
                primaryLabel="Independent Games"
                onPrimary={() => {
                  navigateTo({ kind: 'games', category: 'independent' }, { skipGuard: true });
                }}
                secondaryLabel="Dashboard"
                onSecondary={() => {
                  navigateTo({ kind: 'dashboard' }, { skipGuard: true });
                }}
              />
            ))}

          {location.kind === 'games' && (
            <GameUpdateContext.Provider value={gameFocus?.route === location ? gameFocus.request : null}>
              <GameModulesIdeView
                owner={owner}
                integrationType={selectedGameType}
                modules={editorModules}
                sets={allFullSets}
                repo={repo}
                routeGameId={location.gameId}
                onSelectGameRoute={handleSelectGameRoute}
                onModulesChanged={triggerRefresh}
                registerNavigationGuard={registerGamesNavigationGuard}
                onReturnToSafeCategory={() => {
                  setNavigationNotice(null);
                  navigateTo({ kind: 'games', category: 'standard_study' }, { skipGuard: true });
                }}
                onPlayAdventure={
                  adventureEnabled
                    ? (mod) => {
                        runWithNavigationGuard(() => {
                          const summary =
                            repo
                              .listGameSaveSummaries('study_adventure')
                              .find((s) => s.moduleId === mod.id) ?? null;
                          setAdventureLaunchTarget({ mod, saveSummary: summary });
                        });
                      }
                    : undefined
                }
                onPlayIndependent={
                  independentEnabled
                    ? (mod) => {
                        runWithNavigationGuard(() => {
                          const summary =
                            repo
                              .listGameSaveSummaries('independent')
                              .find((s) => s.moduleId === mod.id) ?? null;
                          setIndependentLaunchTarget({ mod, saveSummary: summary });
                        });
                      }
                    : undefined
                }
              />
            </GameUpdateContext.Provider>
          )}

          {location.kind === 'profile' && (
            <ProfileView owner={owner} openAccount={openAccount} registerGuard={registerEditorNavigationGuard} />
          )}
          {location.kind === 'manual' && <ManualView />}

          {location.kind === 'settings' && (
            <SettingsView
              onRequestSignOut={requestSignOut}
              prefs={prefs}
              repo={repo}
              onSavePrefs={handleSavePrefs}
              onLibraryChanged={() => {
                setPrefs(repo.getPreferences());
                triggerRefresh();
              }}
            />
          )}
        </main>
        {!isFocusStudy && <SiteFooter />}
      </AppShell>

      <ImportStudySetModal
        open={importOpen}
        repo={repo}
        onImported={(newSetId) => {
          setImportOpen(false);
          triggerRefresh();
          navigateTo({ kind: 'editor', setId: newSetId }, { skipGuard: true });
        }}
        onClose={() => setImportOpen(false)}
      />

      {practiceModalSetIds && (
        <PracticeSetupModal
          owner={owner}
          open={true}
          sets={allFullSets}
          initialSelectedSetIds={practiceModalSetIds}
          installedModules={installedModules}
          sessionProjects={installedSessionProjects}
          sessionAssetBearingIds={
            installedSessionProjects.length ? repo.listAssetBearingModuleIds() : []
          }
          itemProgressBySet={itemProgressBySet}
          defaultFeedbackSounds={prefs.sound_enabled}
          defaultTimerEnabled={prefs.default_timer_enabled}
          defaultTimerSeconds={prefs.default_timer_seconds}
          onLaunch={(cfg) => {
            runWithNavigationGuard(() => {
              const ids=[...cfg.queue.map(q=>q.moduleId),...(cfg.sessionModuleId?[cfg.sessionModuleId]:[])];
              const authorized=new Set((marketplaceUiEnabled()?repo.listAuthorizedManagedSelections(owner):[]).map(m=>m.id));
              if(ids.some(id=>isReservedMarketplaceModuleId(id)&&!authorized.has(id))){
                setNavigationNotice('A managed game changed or is no longer authorized. Reopen Practice Setup.');return;
              }
              const sessionId = createSessionRunId('sess');
              setActivePracticeRun({ sessionId, config: cfg });
              setPracticeModalSetIds(null);
              commitLocation({ kind: 'study', sessionId });
            });
          }}
          onClose={() => {
            setPracticeModalSetIds(null);
            if (location.kind === 'study_setup') {
              navigateTo({ kind: 'library' }, { replace: true, skipGuard: true });
            }
          }}
        />
      )}
      {adventureLaunchTarget && adventureEnabled && (
        <AdventureLaunchModal
          open={true}
          module={adventureLaunchTarget.mod}
          saveSummary={adventureLaunchTarget.saveSummary}
          sets={allFullSets}
          onLaunch={(cfg) => {
            const managed=isReservedMarketplaceModuleId(cfg.moduleId);
            const latestMod=managed?repo.listAuthorizedManagedSelections(owner).find(m=>m.id===cfg.moduleId&&m.game_type==='study_adventure'):
              repo.listGameModules({ integrationType: 'study_adventure' }).find(m=>m.id===cfg.moduleId)??adventureLaunchTarget.mod;
            if(!latestMod||managed&&!marketplaceUiEnabled()){
              setNavigationNotice('This managed game changed or is no longer authorized.');return;
            }
            const runId = createSessionRunId('adv');
            setActiveAdventureRun({ runId, config: cfg, module: latestMod });
            setAdventureLaunchTarget(null);
            commitLocation({ kind: 'adventure_play', runId });
          }}
          onClose={() => setAdventureLaunchTarget(null)}
        />
      )}
      {independentLaunchTarget && independentEnabled && (
        <IndependentLaunchModal
          open={true}
          module={independentLaunchTarget.mod}
          saveSummary={independentLaunchTarget.saveSummary}
          onLaunch={(cfg) => {
            const managed=isReservedMarketplaceModuleId(cfg.moduleId);
            const latestMod=managed?repo.listAuthorizedManagedSelections(owner).find(m=>m.id===cfg.moduleId&&m.game_type==='independent'):
              repo.listGameModules({ integrationType: 'independent' }).find(m=>m.id===cfg.moduleId)??independentLaunchTarget.mod;
            if(!latestMod||managed&&!marketplaceUiEnabled()){
              setNavigationNotice('This managed game changed or is no longer authorized.');return;
            }
            const runId = createSessionRunId('ind');
            setActiveIndependentRun({ runId, config: cfg, module: latestMod });
            setIndependentLaunchTarget(null);
            commitLocation({ kind: 'independent_play', runId });
          }}
          onClose={() => setIndependentLaunchTarget(null)}
        />
      )}
      <SignOutDialog open={signOutOpen} onClose={() => setSignOutOpen(false)} beforeSignOut={runWithNavigationGuard} />
      <ConfirmDialog
        open={pendingLeaveConfirm !== null}
        title={pendingLeaveConfirm?.title ?? ''}
        description={pendingLeaveConfirm?.description ?? ''}
        confirmLabel={pendingLeaveConfirm?.confirmLabel ?? 'Continue'}
        destructive
        onConfirm={() => {
          const action = pendingLeaveConfirm?.onLeave;
          setPendingLeaveConfirm(null);
          action?.();
        }}
        onCancel={() => setPendingLeaveConfirm(null)}
      />
    </div>
  );
}

function repositoryNonEmptyIds(repo: StudyRepository): string[] {
  return repo
    .listStudySetsWithCounts()
    .filter((s) => s.itemCount > 0)
    .map((s) => s.id);
}

function UnavailableRunCard({
  title,
  description,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: {
  title: string;
  description: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="holo-hero space-y-5 rounded-3xl p-5 sm:p-7">
        <PageHeading icon={CircleAlert} title={title} description={description} />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onPrimary}
            className={primary}
          >
            {primaryLabel}
          </button>
          <button
            type="button"
            onClick={onSecondary}
            className={secondary}
          >
            {secondaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
