import { names, sourceOf } from './workspace-switch';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, LogOut, Users } from 'lucide-react';
import { AccountLoading, Notice, StudyBrand, muted, primary, secondary } from '../components/auth/AccountUi';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuth } from './AuthProvider';
import { matchesStudyAccount } from './studyAccountHint';

type Props = { owner: string; hint: string; onContinue: () => void };

export function StudyAccountChoice({ owner, hint, onContinue }: Props) {
  const auth = useAuth();
  const online = useOnlineStatus();
  const [result, setResult] = useState<'checking' | 'different' | 'error'>('checking');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const handle = auth.record?.profile.handle;

  useEffect(() => {
    let current = true;
    matchesStudyAccount(hint, owner).then(same => {
      if (!current) return;
      if (same) onContinue();
      else setResult('different');
    }).catch(() => { if (current) setResult('error'); });
    return () => { current = false; };
  }, [owner, hint, onContinue]);

  useEffect(() => {
    if (result !== 'checking') heading.current?.focus();
  }, [result]);

  async function switchAccount() {
    if (busy || !online || auth.record?.owner !== owner) return;
    setBusy(true);
    try { await auth.signOut(); }
    finally { setBusy(false); }
  }

  if (result === 'checking') return <AccountLoading message="Checking your StudyVerse account…" />;
  return (
    <main className="holo-canvas grid min-h-dvh place-items-center p-5"
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onContinue(); }}>
      <div className="holo-aura-layer" aria-hidden="true" />
      <div className="relative w-full max-w-md space-y-6">
        <StudyBrand />
        <section aria-labelledby="account-choice-title"
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <Users aria-hidden="true" className="text-indigo-500" size={28} />
          <h1 ref={heading} id="account-choice-title" tabIndex={-1} className="text-2xl font-bold outline-none dark:text-white">
            {result === 'different' ? 'You’re using a different account' : 'We couldn’t compare accounts'}
          </h1>
          <p className={'break-words text-sm leading-6 ' + muted}>
            You’re signed in to StudyVerse Offline{handle ? ' as @' + handle.replace(/^@/, '') : ''}.
            {' '}Keep this account to continue with its library and progress, or sign out here and sign in with the account you use in {names[sourceOf(hint)]}.
          </p>
          <p className={'text-sm leading-6 ' + muted}>
            Save unfinished work in other Offline tabs before signing out. Your saved library stays on this device.
          </p>
          {!online && <Notice>Connect to the internet to switch accounts.</Notice>}
          <div className="space-y-3">
            <button type="button" className={primary + ' w-full py-3'} disabled={busy} onClick={onContinue}>
              Keep current account <ArrowRight size={18} aria-hidden="true" />
            </button>
            <button type="button" className={secondary + ' w-full py-3'} disabled={busy || !online}
              onClick={() => void switchAccount()}>
              <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out…' : 'Sign out and switch'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
