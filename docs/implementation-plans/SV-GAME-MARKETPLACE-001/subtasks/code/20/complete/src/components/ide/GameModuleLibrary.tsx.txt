import React from 'react';
import type {StudyRepository} from '../../persistence/repository';
import {marketplaceUiEnabled} from '../../marketplace/releasePolicy';
import {useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';
const MarketplaceLibraryPanel=React.lazy(()=>import('./MarketplaceLibraryPanel').then(m=>({default:m.MarketplaceLibraryPanel})));
const PublicationDialog=React.lazy(()=>import('./PublicationDialog').then(m=>({default:m.PublicationDialog})));
import { Code2, Download, FolderGit2, Gamepad2, PackageCheck, Plus, Trash2, Upload } from 'lucide-react';
import {localEngineForModule,LOCAL_ENGINE_LABELS} from '../../engine/runtime/localEngineProject';
import { OFFLINE_PACKAGE_EXTENSION } from '../../engine/runtime/offlinePackageArchive';
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import type { GameIdePolicy } from '../../engine/gameIdePolicy';
import { PORTABLE_GAME_SUFFIX } from '../../engine/portableGamePackage';
import type { GameModuleRecord } from '../../types/study';
import type { GameSaveSummary } from '../../engine/runtime/gameSaveTypes';
import { adventureGameLaunchEligibility } from '../../engine/runtime/adventureEligibility';
import { independentGameLaunchEligibility } from '../../engine/runtime/independentEligibility';
import { getItemTypeLabel } from '../ui/ItemTypeIcon';

interface GameModuleLibraryProps {
  marketplaceContext?:{owner:string;repo:StudyRepository;onChanged?:()=>void};
  policy: Pick<GameIdePolicy,'formatSupportedTypesSummary'|'inspectStoredModuleForEditing'|'emptyStateDescription'|'installTargetLabel'>;
  sessionLibrary?:boolean;
  adventureLibrary?: boolean;
  independentLibrary?: boolean;
  modules: GameModuleRecord[];
  saveSummariesByModuleId?: ReadonlyMap<string, GameSaveSummary>;
  customModulesCount: number;
  protectedAssetIds?: ReadonlySet<string>;
  quotaAssetIds?: ReadonlySet<string>;
  installationBusy?:boolean;
  onOpenGithubImport?: () => void;
  onImportPackageZip?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onImportRunnableApp?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleInstall: (mod: GameModuleRecord) => void;
  onPlayAdventure?: (mod: GameModuleRecord) => void;
  onResetAdventureSave?: (mod: GameModuleRecord) => void;
  onPlayIndependent?: (mod: GameModuleRecord) => void;
  onResetIndependentSave?: (mod: GameModuleRecord) => void;
  onDownloadPackage?: (mod: GameModuleRecord) => void;
  onDownloadApp?: (mod: GameModuleRecord) => void;
  onEditInIde: (mod: GameModuleRecord) => void;
  onRequestDelete: (mod: GameModuleRecord) => void;
  onRequestDeleteCode?: (mod: GameModuleRecord) => void;
  onStartNewGame: () => void;
}

export function GameModuleLibrary({
  marketplaceContext,
  policy,
  sessionLibrary=false,
  adventureLibrary=false,
  independentLibrary=false,
  modules,
  saveSummariesByModuleId,
  customModulesCount,
  protectedAssetIds,
  quotaAssetIds,
  installationBusy,
  onOpenGithubImport,
  onImportPackageZip,
  onImportRunnableApp,
  onToggleInstall,
  onPlayAdventure,
  onResetAdventureSave,
  onPlayIndependent,
  onResetIndependentSave,
  onDownloadPackage,
  onDownloadApp,
  onEditInIde,
  onRequestDelete,
  onRequestDeleteCode,
  onStartNewGame,
}: GameModuleLibraryProps) {
  const [publicationTarget,setPublicationTarget]=React.useState<{module:GameModuleRecord;repo:StudyRepository;owner:string;category:string;epoch:number}|null>(null);
  const viewId=React.useId();
  const [marketplaceTab,setMarketplaceTab]=React.useState<'installed'|'owned'|'publications'>('installed');
  const category=independentLibrary?'independent':adventureLibrary?'study_adventure':sessionLibrary?'study_session':'standard_study';
  const marketplace=marketplaceUiEnabled()&&marketplaceContext;
  const workspaceEpoch=useMarketplaceWorkspaceKey(marketplaceContext?.repo,marketplaceContext?.owner,category);
  return (
    <div className="space-y-4">
      {marketplace&&<div role="group" aria-label="Game library views" className="holo-card rounded-2xl p-2 flex flex-wrap gap-2">
        {([{id:'installed',label:'Installed Modules'},{id:'owned',label:'Owned Games'},{id:'publications',label:'My Publications'}] as const).map(item=><button key={item.id} type="button" aria-controls={viewId} aria-pressed={marketplaceTab===item.id} className={(marketplaceTab===item.id?'holo-btn-primary':'holo-btn-secondary')+' rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'} onClick={()=>setMarketplaceTab(item.id)}>{item.label}</button>)}
      </div>}
      <div id={viewId} className="min-w-0 space-y-3" role="region" aria-label="Game library content">
      {marketplace&&<React.Suspense fallback={<p role="status" className="text-sm">Opening game library…</p>}>
        <MarketplaceLibraryPanel key={marketplace.owner+':'+category} {...marketplace} category={category} tab={marketplaceTab} sourceModules={modules} installationBusy={installationBusy} onPlayAdventure={onPlayAdventure} onPlayIndependent={onPlayIndependent}/>
      </React.Suspense>}
      {(!marketplace||marketplaceTab==='installed')&&<>
      <div className="holo-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          {independentLibrary
            ? 'Install an independent game to play standalone outside Study Sets, with optional versioned local saves.'
            : adventureLibrary
            ? 'Install an adventure game to launch a persistent world with versioned local saves and optional Study Sets.'
            : sessionLibrary
            ? 'Import a downloaded session game, then install it for Practice. Standalone exports use sample items only.'
            : 'Import a GitHub folder or install a downloaded Game.'}
        </div>
        {(onOpenGithubImport || onImportPackageZip || onImportRunnableApp) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenGithubImport&&<button
              type="button"
              onClick={onOpenGithubImport}
              className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-sky-300 whitespace-nowrap shrink-0"
            >
              <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import from GitHub</span>
            </button>}
            {onImportPackageZip && (
              <label className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-sky-300 cursor-pointer whitespace-nowrap shrink-0">
                <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Package (.zip)</span>
                <input
                  type="file"
                  accept={`.zip,${OFFLINE_PACKAGE_EXTENSION},application/zip`}
                  disabled={installationBusy}
                  onChange={onImportPackageZip}
                  className="sr-only"
                />
              </label>
            )}
            {onImportRunnableApp && (
              <label className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-sky-300 cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Runnable App</span>
                <input
                  type="file"
                  accept={sessionLibrary||adventureLibrary||independentLibrary?'.html,.htm,text/html':`.html,.htm,text/html,${PORTABLE_GAME_SUFFIX},application/json`}
                  disabled={installationBusy}
                  onChange={onImportRunnableApp}
                  className="sr-only"
                />
              </label>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {modules.map((mod) => {
          const protectedAsset=protectedAssetIds?.has(mod.id)??false;
          const quotaAsset=quotaAssetIds?.has(mod.id)??false;
          const fileCount = mod.files?.length ?? 1;
          const compatibility = !mod.is_builtin && !mod.is_compiled_app
            ? policy.inspectStoredModuleForEditing(mod)
            : null;
          const saveSummary =
            adventureLibrary || independentLibrary
              ? saveSummariesByModuleId?.get(mod.id) ?? null
              : null;
          const adventureEligibility = adventureLibrary
            ? adventureGameLaunchEligibility(mod, saveSummary)
            : null;
          const independentEligibility = independentLibrary
            ? independentGameLaunchEligibility(mod, saveSummary)
            : null;
          const activeSaveEligibility = adventureEligibility ?? independentEligibility;
          return (
            <article
              key={mod.id}
              className="holo-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate tabular-nums">
                    {mod.is_builtin ? 'Built-in' : getFrameworkInfo(mod.framework).name}{localEngineForModule(mod)?' · '+LOCAL_ENGINE_LABELS[localEngineForModule(mod)!]:''}
                    {!mod.is_builtin &&
                      (mod.is_compiled_app
                        ? mod.portable_package
                          ? ' · Online Game package'
                          : ' · Compiled App (Runnable)'
                        : ` · ${fileCount} ${fileCount === 1 ? 'file' : 'files'}`)}
                    {mod.bundle_name ? ` · ${mod.bundle_name}` : ''}
                  </span>
                  <span
                    className={`font-semibold shrink-0 ${
                      mod.installed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {mod.installed ? 'Installed' : 'Not Installed'}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="holo-emblem flex h-7 w-7 items-center justify-center rounded-lg text-white shrink-0">
                    <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {mod.name}
                  </h2>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {mod.description}
                </p>

                <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Supports:{' '}
                    </span>
                    {policy.formatSupportedTypesSummary(mod.supported_types, getItemTypeLabel)}
                  </div>
                  {(adventureLibrary || independentLibrary) && activeSaveEligibility && (
                    <div className="pt-1 space-y-0.5">
                      <div className="tabular-nums">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Save:{' '}
                        </span>
                        {saveSummary
                          ? activeSaveEligibility.saveCompatibility === 'compatible'
                            ? `Saved · rev ${saveSummary.revision} · v${saveSummary.stateVersion}`
                            : `Incompatible save v${saveSummary.stateVersion} (game expects v${mod.state_version ?? 1})`
                          : `New · Schema v${mod.state_version ?? 1}`}
                      </div>
                      {activeSaveEligibility.saveCompatibility === 'incompatible' && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {independentLibrary
                            ? 'Reset saved state before starting a new game, or restore a matching game version.'
                            : 'Reset saved world before starting a new game, or restore a matching game version.'}
                        </p>
                      )}
                    </div>
                  )}
                  {protectedAsset&&<p className="text-xs text-amber-700 dark:text-amber-300">{quotaAsset?'Quota-backed assets. Edit, preview and install the saved revision. Use Download Package (.studyverse-package.zip) for offline package transfer, Export Source in the IDE for JSON, or Settings for a full .studyverse-backup.zip archive.':sessionLibrary?'Saved binary assets. Editable Vanilla Session PNG/GLB projects can be edited, previewed and installed into Practice after validation. Saving a new revision requires reinstalling. Download Package or Download App includes local PNG/GLB assets; use Settings for a full library backup.':'Saved binary assets. Compatible PNG projects can be edited, previewed and installed into Practice after validation. Saving a new revision requires reinstalling. Download Package or Download App includes compatible local assets; use Settings for a full library backup.'}</p>}
                  {!protectedAsset && compatibility && !compatibility.compatible && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Legacy multi-type metadata stored intact; single-type IDE editing will prompt before changing.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                {mod.id === 'standard' ? (
                  <span className="text-xs font-medium text-indigo-600 dark:text-sky-400">
                    Core {policy.installTargetLabel} (Default)
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {adventureLibrary && onPlayAdventure && (
                      <button
                        type="button"
                        disabled={installationBusy || !adventureEligibility?.ok}
                        onClick={() => onPlayAdventure(mod)}
                        className="holo-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                      >
                        {adventureEligibility?.canContinue ? 'Continue' : 'Play'}
                      </button>
                    )}
                    {independentLibrary && onPlayIndependent && (
                      <button
                        type="button"
                        disabled={installationBusy || !independentEligibility?.ok}
                        onClick={() => onPlayIndependent(mod)}
                        className="holo-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                      >
                        {independentEligibility?.canContinue ? 'Continue' : 'Play'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={installationBusy}
                      onClick={() => onToggleInstall(mod)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        mod.installed || adventureLibrary || independentLibrary
                          ? 'holo-btn-secondary text-slate-700 dark:text-slate-200'
                          : 'holo-btn-primary'
                      }`}
                    >
                      {mod.installed ? 'Uninstall Module' : `Install into ${policy.installTargetLabel}`}
                    </button>
                  </div>
                )}

                {!mod.is_builtin && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {marketplaceUiEnabled()&&marketplaceContext&&!mod.is_compiled_app&&!mod.portable_package&&mod.framework==='vanilla'&&(
                      <button type="button" disabled={installationBusy} onClick={()=>setPublicationTarget({module:mod,repo:marketplaceContext.repo,owner:marketplaceContext.owner,category,epoch:workspaceEpoch})}
                        className="holo-btn-primary rounded-xl px-2.5 py-1.5 text-xs font-semibold">
                        Submit to Marketplace
                      </button>
                    )}
                    {onDownloadPackage && !mod.is_compiled_app && !mod.portable_package && (
                      <button
                        type="button"
                        disabled={installationBusy}
                        onClick={() => onDownloadPackage(mod)}
                        title={`Download verifiable offline package (${OFFLINE_PACKAGE_EXTENSION})`}
                        className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download Package</span>
                      </button>
                    )}
                    {onDownloadApp && !quotaAsset && (
                      <button
                        type="button"
                        disabled={installationBusy}
                        onClick={() => onDownloadApp(mod)}
                        title={
                          mod.portable_package
                            ? 'Download Game package'
                            : 'Download compiled runnable application (.studyverse-app.html)'
                        }
                        className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download App</span>
                      </button>
                    )}
                    {adventureLibrary && saveSummary && onResetAdventureSave && (
                      <button
                        type="button"
                        disabled={installationBusy}
                        onClick={() => onResetAdventureSave(mod)}
                        className="holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                      >
                        Reset Game
                      </button>
                    )}
                    {independentLibrary && saveSummary && onResetIndependentSave && (
                      <button
                        type="button"
                        disabled={installationBusy}
                        onClick={() => onResetIndependentSave(mod)}
                        className="holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                      >
                        Reset Game
                      </button>
                    )}
                    {!mod.is_compiled_app && (
                      <button
                        type="button"
                        disabled={installationBusy}
                        onClick={() => onEditInIde(mod)}
                        className="holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Edit in IDE
                      </button>
                    )}
                    {onRequestDeleteCode && !quotaAsset && !mod.is_compiled_app && (sessionLibrary||adventureLibrary||independentLibrary||mod.supported_types.length===1) && (
                      <button type="button" disabled={installationBusy} onClick={()=>onRequestDeleteCode(mod)} className="holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300" title="Remove editable project and retain compiled runnable application">Delete Code</button>
                    )}
                    <button
                      type="button"
                      disabled={installationBusy}
                      aria-label={`Delete ${mod.name}`}
                      onClick={() => onRequestDelete(mod)}
                      className="rounded-xl p-1.5 text-rose-500 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {customModulesCount === 0 && (
          <article className="holo-card-subtle rounded-2xl border border-dashed border-slate-300/80 dark:border-slate-700/80 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="holo-emblem flex h-7 w-7 items-center justify-center rounded-lg text-white shrink-0">
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Build Your Own Game Module
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {policy.emptyStateDescription}
              </p>
            </div>
            <div>
              <button
                type="button"
                disabled={installationBusy}
                onClick={onStartNewGame}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Game in IDE</span>
              </button>
            </div>
          </article>
        )}
      </div>
      </>}
      </div>
      {marketplaceUiEnabled()&&marketplaceContext&&publicationTarget&&publicationTarget.repo===marketplaceContext.repo&&publicationTarget.owner===marketplaceContext.owner&&publicationTarget.category===category&&publicationTarget.epoch===workspaceEpoch&&(
        <React.Suspense fallback={<p role="status" className="text-sm">Opening publication workspace…</p>}>
          <PublicationDialog key={marketplaceContext.owner+':'+publicationTarget.module.id} {...marketplaceContext}
            module={publicationTarget.module} onClose={()=>setPublicationTarget(null)} onPublished={marketplaceContext.onChanged}/>
        </React.Suspense>
      )}
    </div>
  );
}
