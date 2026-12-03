import React, { useState } from 'react';
import { CheckCircle2, Download, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { usePwaStatus } from '../../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  showInstalledBadge?: boolean;
}

export function PWAInstallButton({
  variant = 'compact',
  showInstalledBadge = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const {offlineReady} = usePwaStatus();

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Installed on Device</span>
      </span>
    );
  }

  // Installation is not proof of offline availability. Wait for verified cache.
  if (!offlineReady) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {void navigator.storage?.persist?.().catch(() => false); void install();}}
        aria-label="Install StudyVerse Offline app"
        className={
          variant === 'compact'
            ? 'holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0'
            : 'holo-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install StudyVerse Offline on iOS"
          className={
            variant === 'compact'
              ? 'holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0'
              : 'holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0'
          }
        >
          <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          >
            <div className="holo-card-modal w-full max-w-sm rounded-2xl p-6 space-y-4 shadow-xl">
              <h3
                id="ios-install-title"
                className="text-lg font-semibold text-slate-900 dark:text-white"
              >
                Install on iPhone / iPad
              </h3>
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-4">
                <li>
                  Tap the <strong>Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>Open StudyVerse anytime from your Home Screen, even without internet.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="holo-btn-primary w-full rounded-xl py-2 text-sm font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
