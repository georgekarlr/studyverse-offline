import { useState } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, CircleAlert, CloudOff, Download, LoaderCircle, LogOut, RefreshCw, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { expiry } from '../../services/billingService';
import { HoloOrb } from '../ui/HoloOrb';
import { StudyBrand, focus, muted, secondary, sky } from '../auth/AccountUi';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export function AccountHeader({onBack}: {onBack?: () => void}) {
  const {signOut} = useAuth();
  const [confirming, setConfirming] = useState(false);
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <StudyBrand/>
      <div className="flex flex-wrap items-center gap-2">
        {onBack && <button type="button" className={secondary} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true"/>Back to workspace
        </button>}
        <button type="button" className={'inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 ' + focus}
          onClick={() => setConfirming(true)}>
          <LogOut size={16} aria-hidden="true"/>Sign out
        </button>
      </div>
      <ConfirmDialog open={confirming} title="Sign out of StudyVerse?" confirmLabel="Sign out" centered
        description="Save any unfinished work first. Your saved library stays on this device. You’ll need an internet connection to sign back in."
        onCancel={() => setConfirming(false)} onConfirm={() => {setConfirming(false); void signOut();}}/>
    </header>
  );
}

export function AccountOverview() {
  const auth = useAuth();
  const connected = useOnlineStatus();
  const profile = auth.record?.profile;
  const expires = auth.record ? expiry(auth.record.membership) : null;
  const last = auth.lastVerifiedAt ?? auth.record?.verifiedAt;
  const expired = expires && Date.parse(expires) <= Date.now();
  const verifying = auth.verificationStatus === 'checking';
  const offline = !connected || auth.mode === 'offline';
  const state = auth.eligible ? 'Membership active' : auth.mode === 'blocked' ? 'Verification needed' :
    expired ? 'Membership expired' : 'Membership required';
  const StatusIcon = auth.eligible ? CheckCircle2 : CircleAlert;
  const identity = profile?.display_name?.trim() || profile?.handle || 'My account';
  const initials = identity.split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return (
    <section aria-label="Membership overview" className="holo-card overflow-hidden rounded-3xl">
      <div className={sky + ' px-5 py-6 sm:px-8 sm:py-8'}>
        <div className="absolute right-3 top-1/2 hidden w-52 -translate-y-1/2 sm:block lg:right-8 lg:w-64">
          <HoloOrb />
        </div>
        <div className="relative min-w-0 space-y-6 sm:mr-52 lg:mr-72">
          <div className="flex items-center gap-4">
            <div className="grid size-14 shrink-0 place-items-center rounded-full bg-white/15 text-xl font-semibold ring-1 ring-white/30" aria-hidden="true">
              {profile ? initials : <UserRound size={25}/>}
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{identity}</h1>
              <p className="mt-1 text-sm text-indigo-100">{profile?.handle ? '@' + profile.handle.replace(/^@/,'') : 'Account and membership'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className={'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold ' +
              (auth.eligible ? 'bg-emerald-300/15 text-emerald-100' : 'bg-amber-300/15 text-amber-100')}>
              <StatusIcon size={16} aria-hidden="true"/>{state}
            </span>
            {expires && Number.isFinite(Date.parse(expires)) && <span className="inline-flex items-center gap-2 text-indigo-50">
              <CalendarDays size={16} aria-hidden="true"/>
              <time dateTime={expires} title={new Date(expires).toLocaleString()}>
                {expired ? 'Expired ' : 'Valid until '}{new Date(expires).toLocaleDateString(undefined, {dateStyle:'long'})}
              </time>
            </span>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold" role="status">
            {offline ? <CloudOff size={17} aria-hidden="true"/> : verifying ? <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true"/> :
              auth.verificationStatus === 'verified' ? <ShieldCheck size={17} className="text-emerald-600 dark:text-emerald-300" aria-hidden="true"/> :
              <CircleAlert size={17} aria-hidden="true"/>}
            {offline ? 'Offline' : verifying ? 'Checking membership…' :
              auth.verificationStatus === 'verified' ? 'Account verified' : 'Check your account access'}
          </div>
          <p className={'mt-1 ' + muted}>
            {offline ? 'Reconnect to verify your membership and see billing details.' :
              last ? 'Last verified ' + new Date(last).toLocaleString(undefined, {dateStyle:'medium',timeStyle:'short'}) :
              'Verify your membership to open your workspace.'}
          </p>
        </div>
        <button type="button" className={secondary} disabled={!connected || verifying} onClick={() => void auth.refresh()}>
          <RefreshCw size={16} aria-hidden="true" className={verifying ? 'motion-safe:animate-spin' : ''}/>
          {verifying ? 'Verifying…' : 'Verify membership'}
        </button>
      </div>
    </section>
  );
}

export function AccountTools({backup, openManual}: {backup?: () => Promise<void>; openManual: () => void}) {
  const [exporting,setExporting] = useState(false);
  const row = 'flex w-full min-w-0 items-center gap-3 rounded-xl p-3 text-left hover:bg-indigo-500/5 disabled:opacity-60 ' + focus;
  return (
    <section aria-label="Library and help" className="holo-card rounded-2xl p-2">
      {backup && <button className={row} type="button" disabled={exporting} onClick={async () => {
        setExporting(true);
        try {await backup();} finally {setExporting(false);}
      }}>
        <Download size={19} className="shrink-0 text-indigo-600 dark:text-sky-300" aria-hidden="true"/>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{exporting ? 'Preparing backup…' : 'Export local backup'}</span>
          <span className={muted}>Save a copy of this device’s library.</span>
        </span>
      </button>}
      <button className={row} type="button" onClick={openManual}>
        <BookOpen size={19} className="shrink-0 text-indigo-600 dark:text-sky-300" aria-hidden="true"/>
        <span className="text-sm font-semibold">User manual</span>
      </button>
    </section>
  );
}
