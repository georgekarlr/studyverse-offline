import {useState,type FormEvent} from 'react';
import {BookOpen,Fingerprint,Lock} from 'lucide-react';
import {passkeysAvailable} from '../../auth/passkeys';
import {useOnlineStatus} from '../../hooks/useOnlineStatus';
import {useAuth} from '../../auth/AuthProvider';
import {SiteFooter} from '../ui/SiteFooter';
export function LoginView(){
  const auth=useAuth();
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const online = useOnlineStatus();
  const supported = passkeysAvailable();
  async function submit(method: 'password' | 'passkey') {
    if (busy || !online) return;
    setBusy(true);
    setError('');
    try {
      if (method === 'passkey') await auth.signInWithPasskey();
      else await auth.signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setPassword('');
      setBusy(false);
    }
  }
  const submitPassword = (event:FormEvent) => {event.preventDefault(); void submit('password');};
  return <div className="holo-canvas min-h-screen grid place-items-center p-5"><form onSubmit={submitPassword} className="holo-hero rounded-2xl p-7 max-w-md w-full space-y-5">
    <BookOpen className="w-9 h-9 text-indigo-500"/><h1 className="font-display text-2xl font-bold">Sign in to StudyVerse</h1>
    <p className="text-sm text-slate-500 dark:text-slate-400">Use your existing StudyVerse account. Connect once to verify your membership and prepare offline access.</p>
    {(error||auth.message)&&<p role="status" className="text-sm text-amber-600 dark:text-amber-300">{error||auth.message}</p>}
    {supported && <>
      <button type="button" disabled={busy || !online} onClick={() => void submit('passkey')}
        className="holo-btn-secondary inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold disabled:opacity-50">
        <Fingerprint size={20} aria-hidden="true" />Sign in with passkey
      </button>
      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex-1 border-t border-slate-400/30" />or use your password<span className="flex-1 border-t border-slate-400/30" />
      </div>
    </>}
    <label className="block text-sm">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-500/30 bg-transparent p-3"/></label>
    <label className="block text-sm">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-500/30 bg-transparent p-3"/></label>
    <button type="submit" disabled={busy||!online} className="holo-btn-primary w-full rounded-xl p-3 font-semibold disabled:opacity-50">{busy?'Signing in…':'Sign in'}</button>
    <p className="text-sm"><a className="underline" href="https://studyverse.ceintelly.com/register" target="_blank" rel="noopener noreferrer">Create an account on StudyVerse</a> · <a className="underline" href="https://studyverse.ceintelly.com/login" target="_blank" rel="noopener noreferrer">Account recovery</a></p>
    <p className="flex gap-2 text-xs text-slate-500 dark:text-slate-400"><Lock className="w-4 h-4 shrink-0"/>Session information is encrypted on this device. Your password is not saved.</p>
    <SiteFooter compact />
  </form></div>;
}
