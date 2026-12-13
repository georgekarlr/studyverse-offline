import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { usePwaStatus } from '../../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  showInstalledBadge?: boolean;
  showInstallGuide?: boolean;
}

export function PWAInstallButton({
  variant = 'compact',
  showInstalledBadge = false,
  showInstallGuide = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, installing, install } = usePWAInstall();
  const { offlineReady, swSupported } = usePwaStatus();
  const [showGuide, setShowGuide] = useState(false);
  const [notice, setNotice] = useState('');
  const guideId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const canPrompt = offlineReady && isInstallable;
  const canGuide = showInstallGuide || (offlineReady && isIOS);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (showGuide && !isInstalled && !dialog.open) dialog.showModal();
    else if ((!showGuide || isInstalled) && dialog.open) dialog.close();
  }, [showGuide, isInstalled]);
  function closeGuide() {
    setShowGuide(false);
    if (variant === 'compact') { setNotice(''); triggerRef.current?.focus(); }
  }

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Installed on Device</span>
      </span>
    );
  }
  if (!canPrompt && !canGuide && !installing && !notice) return null;

  async function handleInstall() {
    if (installing) return;
    if (!canPrompt) {
      setShowGuide(value => !value);
      return;
    }
    setNotice('');
    setShowGuide(false);
    const result = await install();
    if (result === 'accepted') {
      setNotice('Installation accepted. Finish any remaining browser steps, then open StudyVerse from your device.');
      if (variant === 'compact') setShowGuide(true);
      try { void navigator.storage?.persist?.().catch(() => false); } catch { /* Optional storage capability. */ }
    } else {
      setNotice(result === 'dismissed' ? 'Installation cancelled. You can use your browser menu to try again.' : 'The automatic install prompt is unavailable. Try the browser menu instead.');
      setShowGuide(true);
    }
  }

  const guideContent = (
    <div className="space-y-2 text-sm text-slate-700 dark:text-slate-200 break-words">
          <h3 id={guideId + "-title"} className="font-semibold">Install from your browser</h3>
          {!offlineReady && (
            <p role="status">{swSupported
              ? 'First, stay connected until offline preparation reports ready. If needed, retry Offline Preparation below.'
              : 'Offline preparation is unavailable in this environment. You can still use the website when connected; try a supported browser for offline access.'}</p>
          )}
          {isIOS ? (
            <p>On iPhone or iPad, open StudyVerse in Safari, tap Share, then Add to Home Screen. Follow the device prompts.</p>
          ) : (
            <>
              <p>On Android or desktop Chrome/Edge, open the browser menu and look for Install app, Add to Home Screen, or the install icon in the address bar.</p>
              <p>On Mac Safari, choose File → Add to Dock if available.</p>
            </>
          )}
          <p>If no install option appears, your browser may not support installation, or the app may already be installed. Continue using StudyVerse in the browser. Installation alone does not guarantee offline access.</p>
        </div>
  );

  return (
    <div className={variant === 'card' ? 'min-w-0 w-full space-y-3' : 'min-w-0 space-y-2'}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => void handleInstall()}
        disabled={installing}
        aria-label="Install StudyVerse Offline app"
        aria-expanded={!canPrompt ? showGuide : undefined}
        aria-controls={!canPrompt && showGuide ? guideId : undefined}
        className={variant === 'card'
          ? 'holo-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold min-h-11 disabled:opacity-50'
          : 'app-header-install holo-btn-secondary inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50'}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className={variant === 'compact' ? 'app-header-install-label' : undefined}>{installing ? 'Installing…' : 'Install App'}</span>
      </button>
      {variant === 'card' && notice && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{notice}</p>}
      {variant === 'card' && showGuide && (
        <div id={guideId} className="rounded-xl border border-slate-300/50 dark:border-slate-600/50 p-3">{guideContent}</div>
      )}
      {variant === 'compact' && (
        <dialog ref={dialogRef} id={guideId} aria-labelledby={guideId + '-title'}
          onCancel={event => { event.preventDefault(); closeGuide(); }}
          onClick={event => { if (event.target === event.currentTarget) closeGuide(); }}
          onClose={() => triggerRef.current?.focus()}
          className="app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm">
          <div className="app-confirm-panel holo-modal w-full rounded-2xl p-5 space-y-3 text-left">
            {notice && <p role="status" className="text-sm text-slate-700 dark:text-slate-200">{notice}</p>}
            {guideContent}
            <button type="button" onClick={closeGuide} className="holo-btn-primary rounded-xl px-4 py-2 text-sm font-semibold">Got it</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
