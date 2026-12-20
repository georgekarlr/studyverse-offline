import { WorkspaceLink } from './WorkspaceLink';
import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  UserRound, BookOpen, ChevronDown, ChevronRight, Gamepad2, LayoutDashboard, LibraryBig,
  Layers, Map, Joystick, Menu, Plus, Settings, Search, PanelLeftOpen, PanelLeftClose, ArrowLeftRight, X,
} from 'lucide-react';
import { StudyBrand } from './WorkspaceUi';
import { useAuth } from '../../auth/AuthProvider';
import {
  getEnabledGameIntegrationDescriptors, getGameIntegrationDescriptor,
  type GameIntegrationType,
} from '../../engine/gameIntegrationTypes';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { DeviceFullscreenToggleButton } from './DeviceFullscreenSetting';
import {
  isGamesSubmenuItemActive,
  isNavigationActive,
  parseSidebarPreference,
  SIDEBAR_PREFERENCE_KEY,
  toggleSidebarVisibility,
  type AppRoute,
} from './navigationState';

interface NavigationProps {
  currentRoute: AppRoute;
  selectedGameType: GameIntegrationType;
  onNavigate: (route: AppRoute, onAccepted?: () => void) => void;
  onOpenGames: (categoryId: GameIntegrationType, onAccepted?: () => void) => void;
  onCreateStudySet: (onAccepted?: () => void) => void;
}

interface AppShellProps extends NavigationProps {
  onOpenAccount: () => void;
  onSearchSets: (query: string) => void;
  focusStudy: boolean;
  pageLabel?: string;
  children: ReactNode;
}

const gameIcons = {
  standard_study: BookOpen,
  study_session: Layers,
  study_adventure: Map,
  independent: Joystick,
};

const routeLabels: Record<Exclude<AppRoute, 'games'>, string> = {
  dashboard: 'Dashboard',
  library: 'Library',
  editor: 'Study Set Editor',
  practice: 'Practice',
  adventure_play: 'Adventure',
  independent_play: 'Play',
  profile: 'My Profile',
  manual: 'Manual',
  settings: 'Settings',
};

const MAIN_LINKS = [
  { route: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { route: 'library', label: 'Library', Icon: LibraryBig },
] as const;
const SUPPORT_LINKS = [
  { route: 'profile', label: 'My Profile', Icon: UserRound },
  { route: 'manual', label: 'Manual', Icon: BookOpen },
  { route: 'settings', label: 'Settings', Icon: Settings },
] as const;

const iconButton = 'h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-sky-500';
const navButton = 'sv-nav-link flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-sky-500';
const activeStyle = 'sv-nav-link-active font-semibold';
const idleStyle = 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white';

function HeaderSearch({ onSearch }: { onSearch: (query: string) => void }) {
  return (
    <>
      <button type="button" aria-label="Search study sets" className={iconButton + ' inline-flex sm:hidden'}
        onClick={() => onSearch('')}>
        <Search size={20} aria-hidden="true" />
      </button>
      <form role="search" className="relative mx-auto hidden min-w-0 max-w-md flex-1 sm:block"
        onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          onSearch(String(new FormData(form).get('query') ?? '').trim());
          form.reset();
        }}>
        <button type="submit" aria-label="Search saved sets" className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-xl text-slate-500 dark:text-slate-400">
          <Search size={20} aria-hidden="true" />
        </button>
        <input type="search" name="query" aria-label="Search study sets" placeholder="Search study sets"
          className="holo-input h-[46px] w-full rounded-[.875rem] pr-3 pl-11 text-base" />
      </form>
    </>
  );
}

const mobileLinks = [
  ...MAIN_LINKS,
  { route: 'games', label: 'Games', Icon: Gamepad2 },
  ...SUPPORT_LINKS.filter(item => item.route !== 'profile'),
] as const;

function MobileNavigation({ currentRoute, selectedGameType, onNavigate, onOpenGames }: Omit<NavigationProps, 'onCreateStudySet'>) {
  return (
    <nav aria-label="Mobile navigation" className="holo-mobile-nav fixed inset-x-0 bottom-0 z-30 grid min-h-16 grid-cols-5 border-t backdrop-blur-xl md:hidden">
      {mobileLinks.map(({ route, label, Icon }) => {
        const active = isNavigationActive(currentRoute, route);
        return (
          <button key={route} type="button" aria-current={active ? 'page' : undefined}
            onClick={() => route === 'games' ? onOpenGames(selectedGameType) : onNavigate(route)}
            className={'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium ' +
              (active ? 'holo-mobile-active' : 'text-slate-600 dark:text-slate-300')}>
            <Icon size={20} aria-hidden="true" />
            <span>{route === 'dashboard' ? 'Home' : label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function NavigationContent({
  currentRoute,
  selectedGameType,
  onNavigate,
  onOpenGames,
  onCreateStudySet,
  gamesOpen,
  onToggleGames,
}: {
  currentRoute: AppRoute;
  selectedGameType: GameIntegrationType;
  onNavigate: (route: AppRoute) => void;
  onOpenGames: (categoryId: GameIntegrationType) => void;
  onCreateStudySet: () => void;
  gamesOpen: boolean;
  onToggleGames: () => void;
}) {
  const gameGroupId = useId();
  const enabledGameCategories = getEnabledGameIntegrationDescriptors();
  const renderLink = ({ route, label, Icon }: (typeof MAIN_LINKS)[number] | (typeof SUPPORT_LINKS)[number]) => {
    const active = isNavigationActive(currentRoute, route);
    return (
      <button key={route} type="button" onClick={() => onNavigate(route)}
        aria-label={label} aria-current={active ? 'page' : undefined}
        className={navButton + ' px-3 ' + (active ? activeStyle : idleStyle)}>
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{label}</span>
      </button>
    );
  };

  return (
    <nav aria-label="Primary navigation" className="app-shell-navigation flex min-w-0 flex-col gap-2">
      <div className="app-shell-main-links space-y-1">
        <h2 className="col-span-full px-3 pt-2 pb-1 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">Offline workspace</h2>
        {MAIN_LINKS.map(renderLink)}
        <button type="button" onClick={onToggleGames}
          aria-label="Games" aria-expanded={gamesOpen}
          aria-controls={gameGroupId}
          className={navButton + ' px-3 ' + (currentRoute === 'games' ? activeStyle : idleStyle)}>
          <Gamepad2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <>
            <span className="min-w-0 flex-1">Games</span>
            {gamesOpen ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </>
        </button>
        <div id={gameGroupId} hidden={!gamesOpen} className="app-shell-game-links ml-4 border-l border-slate-300/60 pl-2 dark:border-slate-700/70">
          {enabledGameCategories.map((category) => {
            const CategoryIcon = gameIcons[category.id];
            const categoryActive = isGamesSubmenuItemActive(currentRoute, selectedGameType, category.id);
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onOpenGames(category.id)}
                aria-current={categoryActive ? 'page' : undefined}
                className={navButton + ' px-3 ' + (categoryActive ? activeStyle : idleStyle)}
              >
                <CategoryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">{category.label}</span>
              </button>
            );
          })}
        </div>
        {[
          ['StudyVerse', 'https://studyverse.ceintelly.com/marketplace'],
          ['Creator', 'https://creator-studyverse.ceintelly.com/creator'],
        ].map(([label, href]) => (
          <WorkspaceLink key={href} href={href} target="_blank" rel="noopener noreferrer"
            className={navButton + ' col-span-full px-3 ' + idleStyle}>
            <ArrowLeftRight size={20} className="shrink-0" aria-hidden="true" />
            <span>{label}<span className="sr-only"> (opens in a new tab)</span></span>
          </WorkspaceLink>
        ))}
      </div>
      <div className="sidebar-create mt-3 space-y-2 rounded-2xl border border-slate-200 bg-white/50 p-4 dark:border-slate-800 dark:bg-slate-900/65">
        <BookOpen size={20} className="text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
        <p className="text-sm font-semibold">Learn something new</p>
        <p className="text-sm leading-5 text-slate-600 dark:text-slate-300">Build a set for offline practice.</p>
        <button type="button" onClick={onCreateStudySet}
          className="holo-btn-primary flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold">
          <Plus size={17} aria-hidden="true" />Create Study Set
        </button>
      </div>
      <div className="app-shell-support-links mt-2 space-y-1 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
        {SUPPORT_LINKS.map(renderLink)}
      </div>
    </nav>
  );
}

function readPreference() {
  try {
    return parseSidebarPreference(window.localStorage.getItem(SIDEBAR_PREFERENCE_KEY));
  } catch {
    return parseSidebarPreference(null);
  }
}

export function AppShell({
  currentRoute,
  selectedGameType,
  onNavigate,
  onOpenGames,
  onCreateStudySet,
  onOpenAccount,
  onSearchSets,
  focusStudy,
  pageLabel,
  children,
}: AppShellProps) {
  const auth = useAuth();
  const pageName = pageLabel ?? (currentRoute === 'games'
    ? getGameIntegrationDescriptor(selectedGameType).label
    : routeLabels[currentRoute]);
  const account = auth.record?.profile?.handle?.replace(/^@/, '') || auth.record?.profile?.display_name?.trim() || 'Account';
  const [preference, setPreference] = useState(readPreference);
  const [gamesOpen, setGamesOpen] = useState(currentRoute === 'games');
  useEffect(() => {
    if (currentRoute === 'games') setGamesOpen(true);
  }, [currentRoute]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const desktopSidebarId = useId();
  const mobileDrawerId = useId();
  const drawerTitleId = useId();
  const hidden = preference.mode === 'hidden';

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_PREFERENCE_KEY, JSON.stringify(preference));
    } catch {
      // Navigation remains usable when local storage is unavailable.
    }
  }, [preference]);

  useEffect(() => {
    if (focusStudy) setMobileOpen(false);
  }, [focusStudy]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px) and (min-height: 600px)');
    const closeOnDesktop = () => { if (media.matches) setMobileOpen(false); };
    closeOnDesktop();
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    // React state owns this dialog; all close requests (including Escape)
    // update that state first. A native close event is queued and may arrive
    // after a quick reopen, so it must not reset the newer open state.
    if (mobileOpen && !focusStudy && !drawer.open) drawer.showModal();
    if ((!mobileOpen || focusStudy) && drawer.open) drawer.close();
  }, [mobileOpen, focusStudy]);

  const closeMobileDrawer = () => setMobileOpen(false);

  const navigateFromDrawer = (route: AppRoute) => {
    onNavigate(route, closeMobileDrawer);
  };
  const openGamesFromDrawer = (categoryId: GameIntegrationType) => {
    onOpenGames(categoryId, closeMobileDrawer);
  };
  const createSetFromDrawer = () => {
    onCreateStudySet(closeMobileDrawer);
  };

  return (
    <>
      {!focusStudy && (
        <header className="app-shell-header holo-header sticky top-0 z-30 flex shrink-0 items-center gap-1 sm:gap-3">
          <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:z-40 focus:rounded-xl focus:bg-indigo-700 focus:p-3 focus:text-white"
            onClick={() => document.getElementById('workspace-content')?.focus()}>
            Skip to content
          </button>
          <button type="button" className={iconButton + ' app-shell-mobile-toggle'} aria-label="Open navigation"
            aria-expanded={mobileOpen} aria-controls={mobileDrawerId}
            onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" className={iconButton + ' app-shell-desktop-toggle border border-slate-400/25'}
            aria-label={hidden ? 'Show sidebar' : 'Hide sidebar'}
            aria-expanded={!hidden} aria-controls={desktopSidebarId}
            title={hidden ? 'Show sidebar' : 'Hide sidebar'}
            onClick={() => setPreference(toggleSidebarVisibility)}>
            {hidden ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => onNavigate('dashboard', closeMobileDrawer)} aria-label="StudyVerse Offline dashboard"
            className="mr-auto flex min-w-0 shrink-0 items-center rounded-lg text-left focus-visible:outline-2 focus-visible:outline-sky-500 sm:mr-0">
            <StudyBrand compact />
          </button>
          <span aria-live="polite" className="sr-only">{pageName}</span>
          <HeaderSearch onSearch={onSearchSets} />
          <DeviceFullscreenToggleButton />
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={
              auth.verificationStatus === 'checking'
                ? 'Account and membership (verifying in background)'
                : auth.verificationStatus === 'network_unavailable' || auth.mode === 'offline'
                  ? 'Account and membership (offline mode)'
                  : 'Account and membership'
            }
            title={
              auth.verificationStatus === 'checking'
                ? 'Verifying account… · membership'
                : auth.mode === 'online'
                  ? 'Verified online · membership'
                  : auth.mode === 'offline'
                    ? 'Offline access · membership'
                    : 'Verification needed · membership'
            }
            className="app-header-account flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-2 hover:bg-indigo-500/10 md:border md:border-slate-400/30 md:px-3 focus-visible:outline-2 focus-visible:outline-sky-500"
          >
            <span className="relative grid size-8 place-items-center rounded-full bg-indigo-900 text-sm font-bold text-indigo-100" aria-hidden="true">
              {Array.from(account)[0]?.toUpperCase()}
              <span className={'absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-slate-900 ' +
                (auth.mode === 'online' ? 'bg-emerald-300' : 'bg-slate-400')} />
            </span>
            <span className="hidden max-w-24 truncate text-sm font-semibold lg:inline">{account}</span>
          </button>
        </header>
      )}

      <div className="flex min-w-0 flex-1 items-start">
        {!focusStudy && (
          <aside id={desktopSidebarId}
            hidden={hidden}
            className="app-shell-sidebar sticky z-20 w-64 shrink-0 overflow-y-auto border-r border-slate-200/70 bg-slate-50/90 p-3 dark:border-slate-800/80 dark:bg-slate-950/75">
            <NavigationContent
              currentRoute={currentRoute}
              selectedGameType={selectedGameType}
              onNavigate={(route) => onNavigate(route)}
              onOpenGames={(categoryId) => onOpenGames(categoryId)}
              onCreateStudySet={() => onCreateStudySet()}
              gamesOpen={gamesOpen}
              onToggleGames={() => setGamesOpen((open) => !open)}
            />
          </aside>
        )}
        {/* The workspace stays mounted when only navigation visibility changes. */}
        <div className={'flex min-w-0 max-w-full flex-1 flex-col self-stretch' + (focusStudy ? '' : ' workspace-with-nav')}>
          {children}
        </div>
      </div>

      {!focusStudy && <MobileNavigation currentRoute={currentRoute} selectedGameType={selectedGameType}
        onNavigate={onNavigate} onOpenGames={onOpenGames} />}
      {!focusStudy && (
        <dialog ref={drawerRef} id={mobileDrawerId} aria-labelledby={drawerTitleId}
          className="app-shell-drawer fixed inset-y-0 left-0 right-auto m-0 overflow-y-auto overscroll-contain border-r border-slate-200 bg-slate-50 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
          onCancel={(event) => { event.preventDefault(); setMobileOpen(false); }}
          onClick={(event) => { if (event.target === event.currentTarget) setMobileOpen(false); }}>
          <div className="app-shell-drawer-content min-h-full p-3">
            <div className="app-shell-drawer-heading mb-3 flex items-center justify-between gap-2">
              <h2 id={drawerTitleId} className="font-display text-base font-bold">Navigation</h2>
              <button type="button" className={iconButton + ' inline-flex'} aria-label="Close navigation" onClick={() => setMobileOpen(false)}>
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <NavigationContent
              currentRoute={currentRoute}
              selectedGameType={selectedGameType}
              onNavigate={navigateFromDrawer}
              onOpenGames={openGamesFromDrawer}
              onCreateStudySet={createSetFromDrawer}
              gamesOpen={gamesOpen}
              onToggleGames={() => setGamesOpen((open) => !open)}
            />
          </div>
        </dialog>
      )}
    </>
  );
}
