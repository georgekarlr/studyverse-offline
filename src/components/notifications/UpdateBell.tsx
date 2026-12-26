import {useEffect, useId, useRef, useState} from 'react';
import {Bell, ChevronRight, Gamepad2, Package, RefreshCw, X, type LucideIcon} from 'lucide-react';
import {getGameIntegrationDescriptor} from '../../engine/gameIntegrationTypes';
import type {GameUpdate} from '../../marketplace/gameUpdates';
import type {StudyRepository} from '../../persistence/repository';
import {offlinePackages} from '../../pwa/offlineGamePackages';
import {checkForAppUpdatesNow} from '../../pwa/pwaRegistration';
import {useUpdateFeed} from './useUpdateFeed';

export type UpdateDestination = 'app' | 'packages' | GameUpdate;
interface Props {
  repo: StudyRepository;
  owner: string;
  onReview: (destination: UpdateDestination) => void;
}

function Notice({icon: Icon, title, detail, action, active, onClick}: {
  icon: LucideIcon; title: string; detail: string; action: string; active: boolean; onClick: () => void;
}) {
  return <button type="button" onClick={onClick}
    className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-indigo-500/10 focus-visible:outline-2 focus-visible:outline-indigo-500">
    <span className={'grid size-9 shrink-0 place-items-center rounded-xl ' + (active
      ? 'bg-indigo-600 text-white' : 'bg-slate-500/10 text-slate-600 dark:text-slate-300')}>
      <Icon size={18} aria-hidden="true"/>
    </span>
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block text-sm font-semibold">{title}</span>
      <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-300">{detail}</span>
      <span className="block text-xs font-semibold text-indigo-700 dark:text-indigo-300">{action}</span>
    </span>
    <ChevronRight size={16} className="shrink-0" aria-hidden="true"/>
  </button>;
}

export function UpdateBell({repo,owner,onReview}: Props) {
  const [open,setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const {games,packages,pwa,online,verified,checking,failed,checkNow} = useUpdateFeed(repo,owner,open);
  const ready = pwa.needRefresh && pwa.updateStatus === 'ready';
  const preparing = pwa.updateStatus === 'downloading' || pwa.updateStatus === 'verifying';
  const restore = packages?.verified ? packages.restore.length : 0;
  const count = games.length + Number(ready) + restore;
  const busy = checking || pwa.updateStatus === 'checking' || preparing || pwa.applyingUpdate;
  const appStatus = ready ? pwa.restartBlockedReason || 'Restart when convenient to use the new version.'
    : preparing ? 'Preparing the new version…'
    : pwa.updateStatus === 'checking' ? 'Checking for updates…'
    : pwa.updateStatus === 'failed' ? 'Could not verify the latest version.'
    : !online ? 'Reconnect to check for updates.'
    : pwa.updateStatus === 'up_to_date' ? 'Up to date' : 'Review your app version and offline status.';
  const packageStatus = !packages?.verified ? 'Check offline support in Settings.'
    : restore ? offlinePackages.filter(p => packages.restore.includes(p.id)).map(p => p.label).join(', ') + ' · Prepare again'
    : packages.cached.length + ' of ' + offlinePackages.length + ' ready offline';

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    window.addEventListener('popstate',outside);
    return () => {
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside);
      window.removeEventListener('popstate',outside);
    };
  },[open]);
  function close() {
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function review(next: UpdateDestination) { close(); onReview(next); }

  return <div ref={root} className="shrink-0" onKeyDown={e=>{
    if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }}>
    <button type="button" ref={trigger} aria-expanded={open} aria-controls={panelId}
      className="relative grid size-11 place-items-center rounded-xl hover:bg-indigo-500/10 aria-expanded:bg-indigo-500/15"
      aria-label={'Notifications, ' + count + (count === 1 ? ' update' : ' updates')} title="Notifications"
      onClick={e=>{e.currentTarget.focus({preventScroll:true});setOpen(!open);}}>
      <Bell size={21} aria-hidden="true"/>
      {count > 0 && <span aria-hidden="true" className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white dark:ring-slate-950">
        {count > 99 ? '99+' : count}
      </span>}
    </button>
    <section id={panelId} hidden={!open} aria-label="Notifications"
      className="app-update-panel absolute top-full mt-2 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-400/20 pl-3">
        <h2 className="text-base font-bold">Notifications</h2>
        <button className="grid size-11 place-items-center rounded-xl hover:bg-indigo-500/10" type="button" aria-label="Close notifications" onClick={close}><X size={18}/></button>
      </div>
      <Notice icon={RefreshCw} title={ready?'StudyVerse update ready':'StudyVerse Offline'}
        detail={appStatus} action={ready?'Review update':'App updates'} active={ready} onClick={()=>review('app')}/>
      <Notice icon={Package} title="Offline game packages" detail={packageStatus}
        action="Manage packages" active={restore>0} onClick={()=>review('packages')}/>
      <h3 className="border-t border-slate-400/20 px-3 pt-3 text-xs font-bold uppercase tracking-wide">
        Game updates {games.length>0 && <span className="ml-1 rounded-full bg-indigo-500/15 px-2 py-0.5">{games.length}</span>}
      </h3>
      {games.map(game=><Notice key={game.publicationId} icon={Gamepad2} active title={game.title}
        detail={getGameIntegrationDescriptor(game.category).label+' · '+game.version}
        action={game.kind==='pending'?'Review pending update':game.kind==='cloud'?'Review cloud version':'Review device update'}
        onClick={()=>review(game)}/>)}
      <p role="status" className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        {!online?'Offline · Reconnect for the latest versions.':!verified?'Verify your account to check game updates.'
          :failed?'Could not refresh games. Showing the last available information.':checking?'Checking games…'
          :games.length?'Review changes before updating.':'No pending game updates.'}
      </p>
      <button type="button" className="holo-btn-secondary min-h-11 w-full rounded-xl text-sm font-semibold disabled:opacity-50"
        disabled={!online || busy} onClick={()=>{checkNow();void checkForAppUpdatesNow();}}>
        {busy?'Checking…':'Check for updates'}
      </button>
    </section>
  </div>;
}
