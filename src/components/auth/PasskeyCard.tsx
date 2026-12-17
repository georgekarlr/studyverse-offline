import { Notice, PanelTitle, link, muted, secondary } from './AccountUi';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Fingerprint, LoaderCircle, Plus } from 'lucide-react';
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
  const [added, setAdded] = useState(false);
  const supported = passkeysAvailable();

  useEffect(() => () => { active.current?.abort(); }, [owner]);

  async function enroll() {
    if (active.current || !verified || !online) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setAdded(false);
    setMessage('');
    try {
      await addPasskey(owner, controller.signal);
      if (!controller.signal.aborted) {
        setAdded(true);
        setMessage('Passkey added. Choose Sign in with passkey next time.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Could not add a passkey.');
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <section aria-label="Passkeys" className="holo-card space-y-4 rounded-2xl p-5 sm:p-6">
      <PanelTitle icon={Fingerprint}>Passkeys</PanelTitle>
      <p className={muted}>
        {!supported ? 'Open StudyVerse Offline in a supported browser to add a passkey.' :
          !verified || !online ? 'Connect and verify your account to add a passkey.' :
          'Sign in with your fingerprint, face, device PIN or security key. Only save passkeys on devices you control.'}
      </p>
      {supported && <button type="button" disabled={busy || !verified || !online} onClick={() => void enroll()}
        className={secondary + ' w-full'}>
        {busy ? <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true"/> : <Plus size={17} aria-hidden="true"/>}
        {busy ? 'Follow the device prompt…' : 'Add passkey'}
      </button>}
      {message && <Notice tone={added ? 'success' : 'error'}>{message}</Notice>}
      <a href="https://studyverse.ceintelly.com/profile" target="_blank" rel="noopener noreferrer"
        className={link + ' flex min-h-9 items-center justify-center gap-1.5 text-center'}>
        Manage passkeys in StudyVerse<ExternalLink size={14} className="shrink-0" aria-hidden="true"/>
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </section>
  );
}
