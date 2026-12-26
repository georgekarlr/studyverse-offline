import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, ChevronDown, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useOnlineStatus, usePwaStatus } from '../../hooks/useOnlineStatus';
import type { AppRoute } from './navigationState';

const destinations = [
  { route: 'profile', label: 'My Profile', Icon: UserRound },
  { route: 'account', label: 'Account & security', Icon: ShieldCheck },
  { route: 'manual', label: 'Manual', Icon: BookOpen },
  { route: 'settings', label: 'Settings', Icon: Settings },
] as const;

interface AccountMenuProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenAccount: () => void;
  onRequestSignOut: () => void;
}

function OfflineCacheNotice() {
  const isOnline = useOnlineStatus();
  const { offlineReady } = usePwaStatus();
  if (isOnline || offlineReady) return null;

  return (
    <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
      Offline files haven’t been verified. Reconnect and check Settings before closing the app.
    </p>
  );
}

export function AccountMenu({ currentRoute, onNavigate, onOpenAccount, onRequestSignOut }: AccountMenuProps) {
  const auth = useAuth();
  const profile = auth.record?.profile;
  const handle = profile?.handle?.replace(/^@/, '');
  const name = handle || profile?.display_name?.trim() || 'Account';
  const status = auth.verificationStatus === 'checking' ? 'Verifying account…'
    : auth.mode === 'offline' || auth.verificationStatus === 'network_unavailable' ? 'Offline access'
    : auth.verificationStatus === 'verified' ? 'Verified online' : 'Verification needed';
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!(event.target instanceof Node) || !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('popstate', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('popstate', dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    const index = items.current.findIndex(button => button === event.target);
    const count = items.current.length;
    let next: number;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      case 'ArrowDown': next = (index + 1) % count; break;
      case 'ArrowUp': next = index <= 0 ? count - 1 : index - 1; break;
      default: return;
    }
    event.preventDefault();
    items.current[next]?.focus();
  }

  return (
    <div className="relative shrink-0" ref={container} onKeyDown={handleKey}>
      <button type="button" ref={trigger} aria-expanded={open} aria-controls={menuId}
        aria-label={'Account menu for ' + name + ', ' + status} title="Account menu"
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(value => !value);
        }}
        className="app-header-account flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-2 hover:bg-indigo-500/10 aria-expanded:bg-indigo-500/15 md:border md:border-slate-400/30 md:px-3">
        <span className="relative grid size-8 place-items-center rounded-full bg-indigo-900 text-sm font-bold text-indigo-100" aria-hidden="true">
          {Array.from(name)[0]?.toUpperCase()}
          <span className={'absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-slate-900 ' +
            (auth.mode === 'online' && auth.verificationStatus === 'verified' ? 'bg-emerald-300' : 'bg-slate-400')} />
        </span>
        <span className="hidden max-w-24 truncate text-sm font-semibold lg:inline">{name}</span>
        <ChevronDown size={16} aria-hidden="true" className={'hidden md:block ' + (open ? 'rotate-180' : '')}/>
      </button>
      <nav id={menuId} hidden={!open} aria-label="Account menu"
        className="app-account-menu absolute right-0 top-full mt-2 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
        <div className="mb-1 border-b border-slate-400/25 px-3 pt-2 pb-3">
          <p className="truncate text-sm font-bold">{handle ? '@' + handle : name}</p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{status}</p>
          {open && <OfflineCacheNotice />}
        </div>
        {destinations.map(({ route, label, Icon }, index) => (
          <button key={route} type="button" ref={button => { items.current[index] = button; }}
            aria-current={currentRoute === route ? 'page' : undefined}
            onClick={() => {
              close();
              if (route === 'account') onOpenAccount();
              else if (currentRoute !== route) onNavigate(route);
            }}
            className={'sv-nav-link flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium ' +
              (currentRoute === route ? 'sv-nav-link-active' : 'hover:bg-indigo-500/10')}>
            <Icon size={18} className="shrink-0" aria-hidden="true" />
            <span>{label}
              {route === 'account' && <span className="block text-xs font-normal opacity-75">Membership, payments &amp; passkeys</span>}
            </span>
          </button>
        ))}
        <div className="mt-1 border-t border-slate-400/25 pt-1">
          <button type="button" ref={button => { items.current[destinations.length] = button; }}
            aria-haspopup="dialog" onClick={() => { close(); onRequestSignOut(); }}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-700 hover:bg-rose-500/10 dark:text-rose-300">
            <LogOut size={18} className="shrink-0" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </nav>
    </div>
  );
}
