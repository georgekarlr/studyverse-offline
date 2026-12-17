import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Fingerprint } from 'lucide-react';
import { addPasskey, passkeysAvailable } from '../../auth/passkeys';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface Props {
  owner: string;
  verified: boolean;
}

export function PasskeyCard({owner, verified}: Props) {
  const online = useOnlineStatus();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const supported = passkeysAvailable();

  useEffect(() => () => { active.current?.abort(); }, [owner]);

  async function enroll() {
    if (active.current || !verified || !online) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage('');
    try {
      await addPasskey(owner, controller.signal);
      if (!controller.signal.aborted) setMessage('Passkey added. Choose Sign in with passkey next time.');
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Could not add a passkey.');
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <section aria-label="Passkeys" className="holo-card space-y-3 rounded-2xl p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Fingerprint className="size-5 text-indigo-600 dark:text-sky-300" aria-hidden="true" />Passkeys
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {!supported ? 'Use a supported browser on StudyVerse Offline to add a passkey.' :
          !verified || !online ? 'Connect and verify your account to add a passkey.' :
          'Use your fingerprint, face, device PIN or security key to sign in. Save a passkey only on a device or password manager you control.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {supported && <button type="button" disabled={busy || !verified || !online} onClick={() => void enroll()}
          className="holo-btn-primary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? 'Follow the device prompt…' : 'Add passkey'}
        </button>}
        <a href="https://studyverse.ceintelly.com/profile" target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4">
          Manage passkeys in StudyVerse<ExternalLink size={14} aria-hidden="true"/>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      {message && <p className="text-sm" role="status">{message}</p>}
    </section>
  );
}
