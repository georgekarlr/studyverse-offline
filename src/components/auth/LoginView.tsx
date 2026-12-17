import { useId, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Fingerprint, KeyRound, LoaderCircle, LockKeyhole, Mail } from 'lucide-react';
import { passkeysAvailable } from '../../auth/passkeys';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAuth } from '../../auth/AuthProvider';
import { SiteFooter } from '../ui/SiteFooter';
import { BookOrbit, StudyBrand, Notice, focus, link, muted, primary, secondary, sky } from './AccountUi';

type Method = 'passkey' | 'password';
const field = 'holo-input min-h-12 w-full rounded-xl py-3 pl-11 pr-3 text-base placeholder:text-slate-500 dark:placeholder:text-slate-400';
const fieldIcon = 'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400';

function WelcomePanel() {
  return (
    <div className={sky + ' flex flex-col justify-between p-5 sm:p-7 md:p-9'}>
      <div className="relative z-10"><StudyBrand/></div>
      <BookOrbit className="absolute -right-1 top-1/2 w-28 -translate-y-1/2 max-[360px]:hidden md:static md:my-4 md:w-full md:translate-y-0"/>
      <div className="hidden md:block">
        <h2 className="text-3xl font-bold tracking-tight">Study anywhere.</h2>
        <p className="mt-3 text-base leading-relaxed text-indigo-100">Sign in online to verify your membership. Your saved study sets and games are then ready to use offline.</p>
      </div>
    </div>
  );
}

export function LoginView() {
  const auth = useAuth();
  const online = useOnlineStatus();
  const supported = passkeysAvailable();
  const passwordId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [pending, setPending] = useState<Method | null>(null);
  const [error, setError] = useState('');
  const busy = !!pending || !!auth.signingIn;
  const [dismissed, setDismissed] = useState(false);
  const message = error || (!dismissed && auth.verificationStatus === 'failed' ? auth.message : '');
  function editing() {
    setError('');
    setDismissed(true);
  }
  async function submit(method: Method) {
    if (busy || !online) return;
    setError('');
    setPending(method);
    setShow(false);
    setCaps(false);
    setPassword('');
    setDismissed(false);
    try {
      if (method === 'passkey') await auth.signInWithPasskey();
      else await auth.signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
    } finally {
      setPending(null);
    }
  }
  function submitPassword(event: FormEvent) {
    event.preventDefault();
    void submit('password');
  }
  return (
    <main className="holo-canvas flex min-h-dvh flex-col items-center justify-center px-4 py-6 sm:px-7 sm:py-10">
      <div className="holo-aura-layer" aria-hidden="true"/>
      <div className="relative w-full max-w-md space-y-6 md:max-w-[950px]">
        <div className="holo-card grid overflow-hidden rounded-3xl md:grid-cols-[0.92fr_1.08fr]">
          <WelcomePanel/>
          <form className="min-w-0 space-y-5 bg-white/75 p-5 dark:bg-[#101a30]/95 sm:p-8 lg:p-11"
            onSubmit={submitPassword} aria-busy={busy}>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Welcome back</h1>
              <p className={'mt-1.5 ' + muted}>Sign in with your StudyVerse account.</p>
            </div>
            {!online ? <Notice>Connect to the internet to sign in. Your saved sets stay on this device.</Notice> :
              busy ? <Notice>{pending === 'passkey' ? 'Choose your passkey, then follow the prompt on your device.' : 'Signing you in…'}</Notice> :
              message && <Notice tone="error">{message}</Notice>}
            {supported && <>
              <button type="button" disabled={busy || !online} onClick={() => void submit('passkey')}
                className={primary + ' w-full py-3.5'}>
                {pending === 'passkey' ? <LoaderCircle className="motion-safe:animate-spin" size={20} aria-hidden="true"/> :
                  <Fingerprint size={21} aria-hidden="true"/>}
                Sign in with passkey
              </button>
              <div className="flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className="h-px flex-1 bg-slate-400/30"/>or use your password<span className="h-px flex-1 bg-slate-400/30"/>
              </div>
            </>}
            <label className="block text-sm font-semibold">Email address
              <span className="relative mt-2 block font-normal">
                <Mail size={17} className={fieldIcon} aria-hidden="true"/>
                <input required type="email" name="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
                  value={email} placeholder="you@example.com" className={field} disabled={busy}
                  onChange={e => {editing(); setEmail(e.target.value);}}/>
              </span>
            </label>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label htmlFor={passwordId} className="text-sm font-semibold">Password</label>
                <a className={link} href="https://studyverse.ceintelly.com/forgot-password" target="_blank" rel="noopener noreferrer">
                  Forgot password?<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
              <div className="relative mt-2">
                <KeyRound size={17} aria-hidden="true" className={fieldIcon}/>
                <input id={passwordId} name="password" type={show ? 'text' : 'password'} required autoComplete="current-password"
                  autoCapitalize="none" spellCheck={false} value={password} disabled={busy} placeholder="Enter your password"
                  onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} onBlur={() => setCaps(false)}
                  onChange={e => {editing(); setPassword(e.target.value);}} className={field + ' pr-12'}/>
                <button type="button" aria-controls={passwordId} aria-label={show ? 'Hide password' : 'Show password'}
                  disabled={busy} onClick={() => setShow(v => !v)}
                  className={'absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-slate-500 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-sky-300 ' + focus}>
                  {show ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
                </button>
              </div>
              {caps && <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-200">Caps Lock is on.</p>}
            </div>
            <button type="submit" disabled={busy || !online} className={(supported ? secondary : primary) + ' w-full py-3'}>
              {pending === 'password' ? <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true"/> :
                <ArrowRight size={18} aria-hidden="true"/>}
              {supported ? 'Sign in with password' : 'Sign in'}
            </button>
            <p className={'text-center ' + muted}>New to StudyVerse?{' '}
              <a className={link} href="https://studyverse.ceintelly.com/register" target="_blank" rel="noopener noreferrer">
                Create an account<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <LockKeyhole size={13} aria-hidden="true"/>Your session is encrypted on this device.
            </p>
          </form>
        </div>
        <SiteFooter compact/>
      </div>
    </main>
  );
}
