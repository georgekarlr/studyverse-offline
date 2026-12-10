import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StudySetEditorView } from './components/editor/StudySetEditorView';
import { AdventureLaunchModal } from './components/player/AdventureLaunchModal';
import { AdventurePlayView } from './components/player/AdventurePlayView';
import { IndependentLaunchModal } from './components/player/IndependentLaunchModal';
import { IndependentPlayView } from './components/player/IndependentPlayView';
import { PracticePlayerView } from './components/player/PracticePlayerView';
import {
  PracticeSetupModal,
  type PracticeLaunchConfig,
} from './components/player/PracticeSetupModal';
import { AppShell } from './components/ui/AppShell';
import {
  trySelectGameIntegrationType,
  type AppRoute,
} from './components/ui/navigationState';
import { SiteFooter } from './components/ui/SiteFooter';
import { DashboardView } from './components/views/DashboardView';
import { GameModulesIdeView } from './components/views/GameModulesIdeView';
import { ImportStudySetModal } from './components/views/ImportStudySetModal';
import { LibraryView } from './components/views/LibraryView';
import { ManualView } from './components/views/ManualView';
import { SettingsView } from './components/views/SettingsView';
import { StudyRepository } from './persistence/repository';
import { OfflineSqliteDatabase } from './persistence/sqliteDatabase';
import { openAccountWorkspace } from './persistence/accountWorkspace';
import { AccessGate } from './auth/AccessGate';
import { AuthProvider } from './auth/AuthProvider';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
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

const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  sound_enabled: true,
  reduced_motion: false,
  default_timer_enabled: false,
  default_timer_seconds: 120,
};

export default function App(){
  return (
    <AuthProvider>
      <AccessGate workspace={(owner,openAccount)=><Workspace key={owner} owner={owner} openAccount={openAccount}/>}/>
      <OfflineIndicator />
    </AuthProvider>
  );
}

function Workspace({owner,openAccount}:{owner:string;openAccount:()=>void}) {
  const [repo, setRepo] = useState<StudyRepository | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedGameType, setSelectedGameType] =
    useState<GameIntegrationType>('standard_study');
  const [navigationNotice, setNavigationNotice] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [activeSetId, setActiveSetId] = useState<string>('');

  const [importOpen, setImportOpen] = useState(false);
  const [practiceModalSetIds, setPracticeModalSetIds] = useState<string[] | null>(null);
  const [activePracticeConfig, setActivePracticeConfig] = useState<PracticeLaunchConfig | null>(
    null
  );
  const [adventureLaunchTarget, setAdventureLaunchTarget] = useState<{
    mod: GameModuleRecord;
    saveSummary: GameSaveSummary | null;
  } | null>(null);
  const [activeAdventureConfig, setActiveAdventureConfig] = useState<{
    config: AdventureLaunchConfig;
    module: GameModuleRecord;
  } | null>(null);
  const [independentLaunchTarget, setIndependentLaunchTarget] = useState<{
    mod: GameModuleRecord;
    saveSummary: GameSaveSummary | null;
  } | null>(null);
  const [activeIndependentConfig, setActiveIndependentConfig] = useState<{
    config: IndependentLaunchConfig;
    module: GameModuleRecord;
  } | null>(null);

  const gamesGuardRef = useRef<((onProceed: () => void) => void) | null>(null);

  const registerGamesNavigationGuard = useCallback(
    (guard: ((onProceed: () => void) => void) | null) => {
      gamesGuardRef.current = guard;
    },
    []
  );

  const runWithGamesGuard = useCallback(
    (onProceed: () => void) => {
      if (route === 'games' && gamesGuardRef.current) {
        gamesGuardRef.current(onProceed);
        return;
      }
      onProceed();
    },
    [route]
  );

  // Initialize bundled local SQLite WASM + run migrations + register built-in modules (no mock study sets)
  useEffect(() => {
    let active = true;
    let database: OfflineSqliteDatabase | null = null;
    (async () => {
      try {
        const sqlite = await openAccountWorkspace(owner);
        if (!active) { sqlite.close(); return; }
        database = sqlite;
        const repository = new StudyRepository(sqlite);
        await repository.ensureBuiltinGameModules();
        void repository.initializeUniversalAssetStorage().catch(() => undefined);
        if (!active) return;

        const loadedPrefs = repository.getPreferences();
        const sets = repository.listStudySets();
        setPrefs(loadedPrefs);
        if (sets[0]) setActiveSetId(sets[0].id);
        setRepo(repository);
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
      // A departing workspace must no longer be used by the UI. Pending writes
      // already hold their exported bytes and remain account-scoped.
      database?.close();
    };
  }, [owner]);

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
      if (nextRoute === 'games') {
        setNavigationNotice(null);
        onAccepted?.();
        setRoute('games');
        return;
      }
      runWithGamesGuard(() => {
        setNavigationNotice(null);
        onAccepted?.();
        setRoute(nextRoute);
      });
    },
    [runWithGamesGuard]
  );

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
      if (route === 'games' && selectedGameType === enabledCategory) {
        setNavigationNotice(null);
        onAccepted?.();
        return;
      }
      if (route === 'games') {
        runWithGamesGuard(() => {
          setNavigationNotice(null);
          onAccepted?.();
          setSelectedGameType(enabledCategory);
        });
        return;
      }
      setNavigationNotice(null);
      onAccepted?.();
      setSelectedGameType(enabledCategory);
      setRoute('games');
    },
    [route, selectedGameType, runWithGamesGuard]
  );

  const handleCreateSet = useCallback(
    (onAccepted?: () => void) => {
      if (!repo) return;
      runWithGamesGuard(() => {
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
          setRoute('editor');
        })();
      });
    },
    [repo, runWithGamesGuard, triggerRefresh]
  );

  const handleOpenPracticeSetup = (setId?: string) => {
    if (!repo) return;
    if (setId) {
      setActiveSetId(setId);
      setPracticeModalSetIds([setId]);
      return;
    }
    const nonEmptyIds = repo
      .listStudySetsWithCounts()
      .filter((s) => s.itemCount > 0)
      .map((s) => s.id);
    if (nonEmptyIds.length === 0) return;
    setPracticeModalSetIds(nonEmptyIds);
  };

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

  if (!repo) {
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
  // Standard per-item assignments remain separate from the separate session-level choice.
  const standardModules = filterModulesByIntegrationType(allModules, 'standard_study');
  const installedModules = standardModules.filter((m) => m.installed);
  const installedSessionProjects=filterModulesByIntegrationType(allModules,'study_session').filter(m=>m.installed);

  const enabledEditorCategory = trySelectGameIntegrationType(selectedGameType);
  const editorModules = enabledEditorCategory
    ? filterModulesByIntegrationType(allModules, enabledEditorCategory)
    : [];

  const resolvedSetId =
    sets.some((s) => s.id === activeSetId) ? activeSetId : sets[0]?.id ?? '';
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
  const isFocusStudy =
    (route === 'practice' && activePracticeConfig !== null) ||
    (route === 'adventure_play' && activeAdventureConfig !== null && adventureEnabled) ||
    (route === 'independent_play' && activeIndependentConfig !== null && independentEnabled);

  return (
    <div className="holo-canvas app-viewport-min w-full min-w-0 max-w-full flex flex-col text-slate-900 dark:text-slate-100">
      <div className="holo-aura-layer" aria-hidden="true" />
      <AppShell
        currentRoute={route}
        selectedGameType={selectedGameType}
        onNavigate={handleNavigateRoute}
        onOpenGames={handleOpenGames}
        onCreateStudySet={handleCreateSet}
        onOpenAccount={openAccount}
        focusStudy={isFocusStudy}
      >
      <main key={route} className="relative z-10 flex-1 w-full min-w-0 max-w-full overflow-x-clip holo-view-enter">
        {!isFocusStudy && navigationNotice && (
          <div role="alert" className="mx-4 mt-4 rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 flex items-center justify-between gap-3">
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
          <div role="alert" className="mx-4 mt-4 rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            <p className="font-semibold">Some saved games could not be opened.</p>
            <p>Their data has not been changed. You can use compatible games and Study Sets, or open Settings to restore a compatible backup. A full library export may be unavailable until the incompatible data is resolved.</p>
            <details className="mt-2">
              <summary className="cursor-pointer">Compatibility details</summary>
              <ul className="mt-1 list-disc pl-5">
                {gameCatalogIssues.map((issue, index) => <li key={index}>{issue}</li>)}
              </ul>
            </details>
            <button type="button" onClick={() => handleNavigateRoute('settings')} className="mt-2 font-semibold underline focus-visible:outline-2">Open Settings</button>
          </div>
        )}
        {route === 'dashboard' && (
          <DashboardView
            sets={sets}
            progressMap={progressMap}
            recentActivity={recentActivity}
            onCreateSet={() => handleCreateSet()}
            onOpenLibrary={() => handleNavigateRoute('library')}
            onOpenGames={() => handleOpenGames('standard_study')}
            onOpenSettings={() => handleNavigateRoute('settings')}
            onOpenImport={() => setImportOpen(true)}
            onEditSet={(id) => {
              setActiveSetId(id);
              setRoute('editor');
            }}
            onStudySet={(id) => handleOpenPracticeSetup(id)}
            onConfigureMultiSetStudy={() => handleOpenPracticeSetup()}
          />
        )}

        {route === 'library' && (
          <LibraryView
            sets={sets}
            progressMap={progressMap}
            repo={repo}
            onCreateSet={() => handleCreateSet()}
            onOpenImport={() => setImportOpen(true)}
            onEditSet={(id) => {
              setActiveSetId(id);
              setRoute('editor');
            }}
            onStudySet={(id) => handleOpenPracticeSetup(id)}
            onConfigureMultiSetStudy={() => handleOpenPracticeSetup()}
            onRefresh={triggerRefresh}
          />
        )}

        {route === 'editor' && activeFullSet && (
          <StudySetEditorView
            key={activeFullSet.id}
            studySet={activeFullSet}
            repo={repo}
            onBack={() => {
              triggerRefresh();
              setRoute('library');
            }}
            onSaved={() => triggerRefresh()}
            onStartPractice={(id) => handleOpenPracticeSetup(id)}
          />
        )}

        {route === 'practice' && activePracticeConfig && (
          <PracticePlayerView
            config={activePracticeConfig}
            modules={standardModules}
            prefs={prefs}
            repo={repo}
            onExit={() => {
              triggerRefresh();
              setRoute('library');
            }}
            onSessionRecorded={triggerRefresh}
          />
        )}

        {route === 'adventure_play' && activeAdventureConfig && adventureEnabled && (
          <AdventurePlayView
            config={activeAdventureConfig.config}
            module={activeAdventureConfig.module}
            sets={allFullSets}
            repo={repo}
            onExit={() => {
              setActiveAdventureConfig(null);
              triggerRefresh();
              setRoute('games');
            }}
            onActivityRecorded={triggerRefresh}
          />
        )}

        {route === 'independent_play' && activeIndependentConfig && independentEnabled && (
          <IndependentPlayView
            config={activeIndependentConfig.config}
            module={activeIndependentConfig.module}
            repo={repo}
            onExit={() => {
              setActiveIndependentConfig(null);
              triggerRefresh();
              setRoute('games');
            }}
          />
        )}

        {route === 'games' && (
          <GameModulesIdeView
            integrationType={selectedGameType}
            modules={editorModules}
            sets={allFullSets}
            repo={repo}
            onModulesChanged={triggerRefresh}
            onOpenStudyConfigurator={() => handleOpenPracticeSetup()}
            registerNavigationGuard={registerGamesNavigationGuard}
            onReturnToSafeCategory={() => {
              setSelectedGameType('standard_study');
              setNavigationNotice(null);
            }}
            onPlayAdventure={
              adventureEnabled
                ? (mod) => {
                    runWithGamesGuard(() => {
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
                    runWithGamesGuard(() => {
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
        )}

        {route === 'manual' && <ManualView />}

        {route === 'settings' && (
          <SettingsView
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
          setActiveSetId(newSetId);
          triggerRefresh();
          setRoute('editor');
        }}
        onClose={() => setImportOpen(false)}
      />

      {practiceModalSetIds && (
        <PracticeSetupModal
          open={true}
          sets={allFullSets}
          initialSelectedSetIds={practiceModalSetIds}
          installedModules={installedModules}
          sessionProjects={installedSessionProjects}
          sessionAssetBearingIds={installedSessionProjects.length?repo.listAssetBearingModuleIds():[]}
          itemProgressBySet={itemProgressBySet}
          defaultTimerEnabled={prefs.default_timer_enabled}
          defaultTimerSeconds={prefs.default_timer_seconds}
          onLaunch={(cfg) => {
            runWithGamesGuard(() => {
              setActivePracticeConfig(cfg);
              setPracticeModalSetIds(null);
              setRoute('practice');
            });
          }}
          onClose={() => setPracticeModalSetIds(null)}
        />
      )}
      {adventureLaunchTarget && adventureEnabled && (
        <AdventureLaunchModal
          open={true}
          module={adventureLaunchTarget.mod}
          saveSummary={adventureLaunchTarget.saveSummary}
          sets={allFullSets}
          onLaunch={(cfg) => {
            const latestMod =
              repo
                .listGameModules({ integrationType: 'study_adventure' })
                .find((m) => m.id === cfg.moduleId) ?? adventureLaunchTarget.mod;
            setActiveAdventureConfig({ config: cfg, module: latestMod });
            setAdventureLaunchTarget(null);
            setRoute('adventure_play');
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
            const latestMod =
              repo
                .listGameModules({ integrationType: 'independent' })
                .find((m) => m.id === cfg.moduleId) ?? independentLaunchTarget.mod;
            setActiveIndependentConfig({ config: cfg, module: latestMod });
            setIndependentLaunchTarget(null);
            setRoute('independent_play');
          }}
          onClose={() => setIndependentLaunchTarget(null)}
        />
      )}
    </div>
  );
}
