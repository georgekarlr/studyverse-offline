import {GameModeSetting} from '../games/GameModeSetting';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StorageManager } from './StorageManager';
import { PageHeading, PanelTitle } from '../ui/WorkspaceUi';
import { LogOut, Monitor, Palette, HardDrive, Settings, Download, Moon, RefreshCw, RotateCcw, Sun, Trash2, Upload, Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePwaStatus } from '../../hooks/useOnlineStatus';
import { resolveOfflineReadinessText } from '../../pwa/offlineState';
import { OfflineGamePackages } from '../pwa/OfflineGamePackages';
import { OfflinePreparationProgressBar } from '../pwa/OfflinePreparationProgressBar';
import {
  applyUpdateAndRestart,
  checkForAppUpdatesNow,
  registerUpdateRestartBlocker,
  repairOfflineApplication,
  retryOfflinePreparation,
  type PwaUpdateStatus,
} from '../../pwa/pwaRegistration';
import type { StudyRepository } from '../../persistence/repository';
import { formatBytesCompact, requestPersistentStorage } from '../../persistence/projectContent/quotaManager';
import type { StorageQuotaReport } from '../../persistence/projectContent/migrationJournal';
import {
  downloadLibraryBackupArchive,
  downloadLibraryBackupJson,
  exportLibraryBackupArchive,
  exportLibraryBackupJson,
  readLibraryBackupFile,
  restoreReviewedLibraryBackup,
  type PreparedLibraryBackup,
} from '../../services/libraryBackupService';
import { BACKUP_ZIP_EXTENSION } from '../../engine/runtime/offlinePackageArchive';
import type { UserPreferences } from '../../types/study';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DeviceFullscreenSetting } from '../ui/DeviceFullscreenSetting';

interface SettingsViewProps {
  prefs: UserPreferences;
  repo: StudyRepository;
  onSavePrefs: (next: UserPreferences) => Promise<void>;
  onLibraryChanged: () => void;
  onRequestSignOut: () => void;
}

const destinations = [
  { id: 'display', label: 'Display', Icon: Monitor },
  { id: 'appearance', label: 'Appearance', Icon: Palette },
  { id: 'offline', label: 'App updates', Icon: RefreshCw },
  { id: 'storage', label: 'Storage & Backups', Icon: HardDrive },
  { id: 'progress', label: 'Progress', Icon: RotateCcw },
];

export function SettingsView({
  prefs,
  repo,
  onSavePrefs,
  onLibraryChanged,
  onRequestSignOut,
}: SettingsViewProps) {
  const [managingStorage, setManagingStorage] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const isOnline = useOnlineStatus();
  const pwa = usePwaStatus();
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmRepairOpen,setConfirmRepairOpen]=useState(false);

  const [backupBusy,setBackupBusy]=useState(false);
  const [gcBusy,setGcBusy]=useState(false);
  const [requestingStorage,setRequestingStorage]=useState(false);
  const [quotaReport,setQuotaReport]=useState<StorageQuotaReport|null>(null);
  const [pendingBackup,setPendingBackup]=useState<PreparedLibraryBackup|null>(null);
  const busyRef=useRef(false);
  const mounted=useRef(false);
  const refreshQuotaReport=useCallback(async()=>{
    try{
      const report=await repo.getStorageQuotaReport();
      if(mounted.current)setQuotaReport(report);
    }catch{
      // Keep UI responsive if quota inspection fails in a restricted context
    }
  },[repo]);
  useEffect(()=>{
    mounted.current=true;
    void refreshQuotaReport();
    return()=>{mounted.current=false;};
  },[refreshQuotaReport]);
  const beginBackup=()=>{
    if(busyRef.current)return false;
    busyRef.current=true;setBackupBusy(true);setStatusMessage(null);return true;
  };
  const finishBackup=()=>{busyRef.current=false;if(mounted.current)setBackupBusy(false);};
  const reportError=(error:unknown)=>{if(mounted.current)setStatusMessage({kind:'err',text:error instanceof Error?error.message:'Backup operation failed.'});};
  const protectOfflineStorage=async()=>{
    if (controlsLocked) return;
    setRequestingStorage(true);
    setCacheMessage(null);
    try {
      const result=await requestPersistentStorage();
      if (!mounted.current) return;
      await refreshQuotaReport();
      if (mounted.current) setCacheMessage(result.persisted
        ? {kind:'ok',text:'Persistent storage granted. Keep a backup before clearing browser data.'}
        : {kind:'err',text:'The browser did not grant persistent storage. Back up your local games and saves.'});
    } finally {
      if (mounted.current) setRequestingStorage(false);
    }
  };
  const handleRunAssetCacheGc=async()=>{
    if(gcBusy||controlsLocked)return;
    setGcBusy(true);
    setStatusMessage(null);
    setCacheMessage(null);
    try{
      const result=await repo.runAssetCacheGarbageCollection();
      if(!mounted.current)return;
      await refreshQuotaReport();
      setCacheMessage({
        kind: 'ok',
        text: result.cleanupDeferred
          ? 'Couldn’t confirm which assets are in use. Nothing was removed. Try again later.'
          : result.deletedObjects > 0 || result.purgedTempFiles > 0
          ? `Cleaned up ${result.deletedObjects} unused cached asset(s) (${formatBytesCompact(result.reclaimedBytes)})${
              result.purgedTempFiles > 0 ? ` and ${result.purgedTempFiles} stale staging file(s)` : ''
            }. Preserved ${result.preservedObjects} active object(s).`
          : `No unused cached assets found (${result.preservedObjects} referenced object(s) preserved).`,
      });
    }catch{
      if(mounted.current)setCacheMessage({kind:'err',text:'Couldn’t finish cleaning the asset cache. Try again later.'});
    }finally{
      if(mounted.current)setGcBusy(false);
    }
  };

  const handleExportBackupArchive=async()=>{
    if(pendingBackup||!beginBackup())return;
    try{
      const blob=await exportLibraryBackupArchive(repo);
      if(!mounted.current)return;
      const stamp=new Date().toISOString().slice(0,10);
      downloadLibraryBackupArchive(blob,'studyverse-offline-backup-'+stamp+BACKUP_ZIP_EXTENSION);
      setStatusMessage({kind:'ok',text:'Full deduplicated backup archive (.studyverse-backup.zip) exported successfully.'});
    }catch(error){reportError(error);}finally{finishBackup();}
  };
  const handleExportBackup=async()=>{
    if(pendingBackup||!beginBackup())return;
    try{
      const raw=await exportLibraryBackupJson(repo);
      if(!mounted.current)return;
      const stamp=new Date().toISOString().slice(0,10);
      downloadLibraryBackupJson(raw,'studyverse-offline-backup-'+stamp+'.json');
      setStatusMessage({kind:'ok',text:'Full library backup JSON exported successfully.'});
    }catch(error){reportError(error);}finally{finishBackup();}
  };
  const handleRestoreFile=async(e:React.ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file||pendingBackup||!beginBackup())return;
    try{
      const prepared=await readLibraryBackupFile(file);
      if(!mounted.current)return;
      if(repo.listAssetBearingModuleIds().length&&prepared.review.version===1&&prepared.review.gameModules===null)throw Error('This older backup does not contain game modules. It cannot replace a library with binary assets.');
      setPendingBackup(prepared);
    }catch(error){reportError(error);}finally{finishBackup();}
  };
  const handleConfirmRestore=async()=>{
    if(!pendingBackup||!beginBackup())return;
    const selected=pendingBackup;
    try{
      const review=await restoreReviewedLibraryBackup(repo,selected);
      if(!mounted.current)return;
      setPendingBackup(null);await refreshQuotaReport();onLibraryChanged();
      setStatusMessage({kind:'ok',text:'Restored '+review.studySets+' Study Set(s), preferences and backup records'+(review.assetProjects?' including '+review.assetProjects+' protected asset project(s)'+(review.casObjects?' ('+review.casObjects+' deduplicated CAS object(s)).':'.'):'.')});
    }catch(error){reportError(error);if(mounted.current)setPendingBackup(null);}finally{finishBackup();}
  };
  const review=pendingBackup?.review;
  const assetCount=repo.listAssetBearingModuleIds().length;
  const restoreDescription=review
    ? 'Replace this account’s library with version '+review.version+(review.format==='zip'?' ZIP archive':'')+' backup: '+review.studySets+' Study Set(s), '+(review.gameModules===null?'existing game modules retained':review.gameModules+' game module(s)')+', '+review.assetFiles+' binary asset(s)'+(review.casObjects!==undefined?' ('+review.casObjects+' deduplicated CAS object(s))':'')+'. '+(assetCount&&review.gameModules!==null?'Current asset projects will be replaced. ':'')+(review.assetProjects?'Restored asset projects require local reinstallation; editable Universal projects can be opened cleanly in the IDE. ':'')+((review.version===3||review.version===4||review.version===5)?'Restore '+(review.gameSaves??0)+' world save(s) and '+(review.activityReceipts??0)+' reward receipt(s); current game saves and receipts will be replaced. ':'')+'Export a current backup first if needed. This cannot be undone without a backup.'
    :'';
  const controlsLocked=requestingStorage||backupBusy||gcBusy||managingStorage||pendingBackup!==null;

  useEffect(()=>{
    if(!controlsLocked)return;
    return registerUpdateRestartBlocker('settings-busy',()=>
      'Finish managing local storage before restarting for an update.'
    );
  },[controlsLocked]);

  const handleResetProgress = async () => {
    if(controlsLocked)return;
    await repo.resetProgress();
    setConfirmResetOpen(false);
    onLibraryChanged();
    setStatusMessage({
      kind: 'ok',
      text: 'All learning progress and game scores have been reset. Study Sets were preserved.',
    });
  };

  return (
    <div className="app-mobile-page mx-auto max-w-4xl px-3 py-4 sm:px-6 sm:py-8 lg:px-8 space-y-4 sm:space-y-6">
      <PageHeading banner="support" icon={Settings} title="Settings" description="Adjust your study space, check for updates and protect your library.">
        <button type="button" aria-haspopup="dialog" onClick={onRequestSignOut}
          disabled={controlsLocked || pwa.applyingUpdate || pwa.repairing}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-50">
          <LogOut size={17} aria-hidden="true" />Sign out
        </button>
      </PageHeading>
      <nav aria-label="Jump to a setting" className="flex flex-wrap gap-2">
        {destinations.map(({ id, label, Icon }) => (
          <button type="button" key={id} className="holo-btn-secondary inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold"
            onClick={() => {
              const section = document.getElementById('settings-' + id);
              section?.focus({ preventScroll: true });
              section?.scrollIntoView({ block: 'start' });
            }}>
            <Icon size={16} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      {statusMessage && (
        <div
          role="status"
          className={`holo-card rounded-2xl px-4 py-3 text-sm ${
            statusMessage.kind === 'ok'
              ? 'border-emerald-400/50 text-emerald-900 dark:text-emerald-100'
              : 'border-rose-400/50 text-rose-900 dark:text-rose-100'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Device fullscreen is a presentation action, not an account preference. */}
      <section id="settings-display" tabIndex={-1} className="settings-section holo-card min-w-0 rounded-2xl p-4 sm:p-6 space-y-4">
        <PanelTitle icon={Monitor}>Display</PanelTitle>
        <DeviceFullscreenSetting />
        <GameModeSetting />
      </section>

      {/* Appearance & Accessibility */}
      <section id="settings-appearance" tabIndex={-1} className="settings-section holo-card min-w-0 rounded-2xl p-4 sm:p-6 space-y-5">
        <PanelTitle icon={Palette}>Appearance & Accessibility</PanelTitle>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Theme</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Choose a light or dark background.
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/70 p-1 border border-slate-300/60 dark:border-slate-700/60">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={prefs.theme === t}
                disabled={controlsLocked}
                onClick={() => void onSavePrefs({ ...prefs, theme: t })}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold capitalize transition-colors ${
                  prefs.theme === t
                    ? 'holo-btn-primary text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{t}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200/70 dark:border-slate-700/50 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Sound Feedback
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Play a sound for correct answers and card flips.
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.sound_enabled}
            disabled={controlsLocked}
            onChange={(e) => void onSavePrefs({ ...prefs, sound_enabled: e.target.checked })}
            className="size-5 shrink-0 rounded accent-indigo-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200/70 dark:border-slate-700/50 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Reduced Motion
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Minimize transitions and animations throughout study and game screens.
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.reduced_motion}
            disabled={controlsLocked}
            onChange={(e) => void onSavePrefs({ ...prefs, reduced_motion: e.target.checked })}
            className="size-5 shrink-0 rounded accent-indigo-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200/70 dark:border-slate-700/50 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Enable Optional Game Timers by Default
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Start games with a timer when one is available.
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.default_timer_enabled}
            disabled={controlsLocked}
            onChange={(e) =>
              void onSavePrefs({ ...prefs, default_timer_enabled: e.target.checked })
            }
            className="size-5 shrink-0 rounded accent-indigo-600"
          />
        </label>
      </section>

      {/* Offline App & Device Installation */}
      <section id="settings-offline" tabIndex={-1} className="settings-section holo-card min-w-0 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <PanelTitle icon={RefreshCw}>Offline App & Device Installation</PanelTitle>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {resolveOfflineReadinessText({
                isOnline,
                swReady: pwa.offlineReady,
                needRefresh: pwa.needRefresh,
              })}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              isOnline
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/30'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
          </span>
        </div>

        <OfflinePreparationProgressBar state={pwa} isOnline={isOnline} />

        {pwa.offlineReady && pwa.candidateProgress && pwa.updateStatus !== 'up_to_date' && (
          <div className="rounded-xl border border-sky-400/30 bg-sky-500/5 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span>
                {pwa.candidateProgress.phase === 'verifying'
                  ? 'Verifying staged update cache…'
                  : pwa.candidateProgress.phase === 'failed'
                    ? 'Background update preparation needs attention'
                    : 'Downloading update in background…'}
              </span>
              <span className="tabular-nums">
                {pwa.candidateProgress.cached} of {pwa.candidateProgress.total} required assets cached
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200/70 dark:border-slate-700/50 bg-slate-100/50 dark:bg-slate-900/40 px-4 py-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Running build</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 break-all">
              {pwa.runningBuildId ?? 'Development'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Offline controller build</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 break-all">
              {pwa.activeWorkerBuildId ?? 'Not identified'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Latest build</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 break-all">
              {pwa.latestBuildId ?? (isOnline ? 'Unknown' : 'Offline')}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Update status</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {formatPwaUpdateStatus(pwa.updateStatus, pwa.swSupported)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">StudyVerse worker registrations</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {pwa.registrationCount ?? 'Checking'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Last checked</div>
            <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {pwa.lastCheckedAt ? new Date(pwa.lastCheckedAt).toLocaleString() : 'Not checked yet'}
            </div>
          </div>
        </div>

        {pwa.swSupported && pwa.runningBuildId && pwa.activeWorkerBuildId &&
          pwa.runningBuildId !== pwa.activeWorkerBuildId && (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
              The offline controller differs from the running app. A normal refresh can load the older version until the verified update is applied. Save your work and close other StudyVerse windows before updating.
            </p>
          )}
        {(pwa.registrationCount??0)>1 && (
          <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
            Multiple StudyVerse registrations were detected. Save your work, close other app windows, and repair the offline application to retire obsolete registrations.
          </p>
        )}
        {pwa.registrationError && (
          <p className="text-xs text-rose-500">{pwa.registrationError}</p>
        )}
        {pwa.updateError && (
          <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
            {pwa.updateError}
          </p>
        )}
        {pwa.restartBlockedReason && (pwa.needRefresh || pwa.repairing) && (
          <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
            {pwa.restartBlockedReason}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <PWAInstallButton variant="card" showInstalledBadge showInstallGuide />
          {pwa.swSupported && isOnline && !pwa.offlineReady && (
            <button type="button" disabled={pwa.retrying} onClick={() => void retryOfflinePreparation()} className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{pwa.retrying ? 'Retrying…' : 'Retry Offline Preparation'}</button>
          )}
          {pwa.swSupported && (
            <button
              type="button"
              disabled={
                !isOnline ||
                pwa.applyingUpdate ||
                pwa.updateStatus === 'checking' ||
                pwa.updateStatus === 'downloading' ||
                pwa.updateStatus === 'verifying'
              }
              onClick={() => void checkForAppUpdatesNow()}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${pwa.updateStatus === 'checking' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {pwa.updateStatus === 'checking' ? 'Checking for Updates…' : 'Check for Updates'}
              </span>
            </button>
          )}
          {pwa.swSupported && (
            <button type="button"
              disabled={!isOnline || pwa.applyingUpdate || pwa.retrying || controlsLocked || Boolean(pwa.restartBlockedReason)}
              onClick={()=>setConfirmRepairOpen(true)}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
              <RotateCcw className="h-4 w-4" aria-hidden="true"/>
              {pwa.repairing?'Repairing offline application…':'Repair Offline Application'}
            </button>
          )}
          {pwa.needRefresh && pwa.updateStatus === 'ready' && (
            <button
              type="button"
              disabled={pwa.applyingUpdate || Boolean(pwa.restartBlockedReason)}
              onClick={() => void applyUpdateAndRestart()}
              className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{pwa.applyingUpdate ? 'Restarting…' : 'Update & Restart'}</span>
            </button>
          )}
        </div>
        {pwa.offlineReady && pwa.runningBuildId && pwa.runningBuildId === pwa.activeWorkerBuildId && (
          <OfflineGamePackages key={pwa.activeWorkerBuildId} online={isOnline}
            locked={controlsLocked || pwa.applyingUpdate || pwa.repairing || pwa.retrying} />
        )}
      </section>

      {/* Local Storage & Backups */}
      <section id="settings-storage" tabIndex={-1} className="settings-section holo-card min-w-0 rounded-2xl p-4 sm:p-6 space-y-5">
        <PanelTitle icon={HardDrive}>Storage & Backups</PanelTitle>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Save a backup before switching devices or clearing browser data. Save your drafts first.
          After a restore, reinstall games that use packaged assets.
        </p>
        <details className="text-sm text-slate-600 dark:text-slate-300">
          <summary className="cursor-pointer font-semibold text-indigo-700 dark:text-sky-300">Backup formats and limits</summary>
          <p className="mt-2 leading-relaxed">
            A version 5 ZIP archive includes sets, local games, saved progress, receipts and saved assets.
            The limit is 2 GiB per archive and 256 MiB per asset, depending on available storage and memory.
            Versions 1–4 use JSON with up to 64 MiB of binary data and 96 MiB of JSON.
            Account game installations and unsaved draft assets are excluded.
          </p>
        </details>
        {backupBusy&&<p role="status" className="text-xs">Checking or saving library backup…</p>}

        <StorageManager
          repo={repo}
          disabled={controlsLocked || pwa.applyingUpdate}
          onOpenChange={open => {
            setManagingStorage(open);
            if (open) {
              setStatusMessage(null);
              setCacheMessage(null);
            }
          }}
          onChanged={() => {
            if (!mounted.current) return;
            onLibraryChanged();
            void refreshQuotaReport();
          }}
        />

        <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/50 bg-slate-100/60 dark:bg-slate-900/40 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div className="w-full space-y-1">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Asset Cache & Browser Quota</h3>
            <p>Clean up unused assets and temporary files. Your saved records and assets still in use stay on this device.</p>
          </div>
          {quotaReport && <div>
            {quotaReport.quota.supported && quotaReport.quota.usageBytes !== null && quotaReport.quota.quotaBytes !== null ? (
              <span>
                {formatBytesCompact(quotaReport.quota.usageBytes)} used of {formatBytesCompact(quotaReport.quota.quotaBytes)}
                {quotaReport.quota.effectiveAvailableBytes !== null
                  ? ` (${formatBytesCompact(quotaReport.quota.effectiveAvailableBytes)} available after headroom)`
                  : ''}
              </span>
            ) : (
              <span>
                Browser quota estimate unavailable (conservative {formatBytesCompact(quotaReport.quota.maxRecommendedImportBytes)} import safety cap active)
              </span>
            )}
            {' · '}
            <span>
              {quotaReport.trackedFileCount} tracked asset(s) ({formatBytesCompact(quotaReport.trackedBytes)}) in {quotaReport.storageBackend.toUpperCase()}
            </span>
            {quotaReport.quota.persisted !== null && (
              <span>{quotaReport.quota.persisted ? ' · Persistent storage granted' : ' · Storage eviction possible until persisted'}</span>
            )}
          </div>}
          {quotaReport?.quota.persisted === false && typeof navigator !== 'undefined' && typeof navigator.storage?.persist === 'function' && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <button type="button" disabled={controlsLocked} onClick={() => void protectOfflineStorage()}
                className="holo-btn-secondary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">
                {requestingStorage ? 'Requesting…' : 'Request persistent storage'}
              </button>
              <span>Ask the browser to keep offline games and saves when device space runs low. Storage limits still apply.</span>
            </div>
          )}
          <button
            type="button"
            disabled={controlsLocked}
            onClick={() => void handleRunAssetCacheGc()}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{gcBusy ? 'Cleaning…' : 'Clean Up Unused Asset Cache'}</span>
          </button>
          {cacheMessage && (
            <p role={cacheMessage.kind === 'err' ? 'alert' : 'status'} className="w-full text-sm">{cacheMessage.text}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={controlsLocked}
            onClick={()=>void handleExportBackupArchive()}
            className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Backup Archive (ZIP)</span>
          </button>

          <button
            type="button"
            disabled={controlsLocked}
            onClick={()=>void handleExportBackup()}
            className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Backup JSON</span>
          </button>

          <label className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Restore from Backup (ZIP or JSON)</span>
            <input
              type="file"
              accept=".zip,.studyverse-backup.zip,.json,application/zip,application/json"
              aria-label="Restore from Backup"
              disabled={controlsLocked}
              onChange={e=>void handleRestoreFile(e)}
              className="sr-only"
            />
          </label>
        </div>
      </section>

      {/* Reset Progress */}
      <section id="settings-progress" tabIndex={-1} className="settings-section holo-card rounded-2xl border-rose-300/60 dark:border-rose-500/30 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <PanelTitle icon={RotateCcw}>Reset Learning Progress</PanelTitle>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Clears study session history, missed-item flags, and game high scores. Study Sets and
            items are never deleted.
          </p>
        </div>
        <button
          type="button"
          disabled={controlsLocked}
          onClick={() => setConfirmResetOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/60 dark:border-rose-500/50 px-4 py-2 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Reset Progress</span>
        </button>
      </section>

      <ConfirmDialog
        open={pendingBackup!==null}
        title="Replace local library?"
        description={restoreDescription}
        confirmLabel={backupBusy?'Restoring…':'Restore library'}
        confirmDisabled={backupBusy}
        destructive
        onConfirm={()=>void handleConfirmRestore()}
        onCancel={()=>{if(!busyRef.current)setPendingBackup(null);}}
      />
      <ConfirmDialog
        open={confirmRepairOpen}
        title="Repair Offline Application?"
        description="Verify the latest application and repair its offline cache. Your Study Sets, games, saves and account storage are not reset. Save your work and close other StudyVerse windows first. The current page restarts only after verification."
        confirmLabel="Repair & Restart"
        confirmDisabled={pwa.applyingUpdate || controlsLocked || !isOnline}
        onConfirm={()=>{
          setConfirmRepairOpen(false);
          void repairOfflineApplication().then(result=>{
            if(!result.restarted && mounted.current)setStatusMessage({kind:'err',text:result.reason??'Offline repair could not finish.'});
          });
        }}
        onCancel={()=>setConfirmRepairOpen(false)}
      />
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset All Learning Progress?"
        description="This deletes all study session history, review flags, and game high scores from local SQLite. Your Study Sets and items will remain intact."
        confirmLabel="Reset Progress"
        destructive
        onConfirm={() => void handleResetProgress()}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}

function formatPwaUpdateStatus(status: PwaUpdateStatus, swSupported: boolean): string {
  if (!swSupported) return 'Unavailable in this environment';
  switch (status) {
    case 'checking':
      return 'Checking';
    case 'downloading':
      return 'Downloading';
    case 'verifying':
      return 'Verifying';
    case 'ready':
      return 'Ready to update';
    case 'up_to_date':
      return 'Up to date';
    case 'offline':
      return 'Offline';
    case 'failed':
      return 'Check or preparation failed';
    default:
      return 'Idle';
  }
}

