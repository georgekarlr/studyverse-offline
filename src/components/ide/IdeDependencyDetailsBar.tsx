import { useEffect, useMemo, useState } from 'react';
import { playCanvasTemplate, sceneTypes, type SceneType } from '../../engine/runtime/playCanvasTemplate';
import { inspectLocalProjectDependencies } from '../../engine/runtime/localEngineProject';
import { formatBytesCompact } from '../../persistence/projectContent/quotaManager';
import type { StorageQuotaReport } from '../../persistence/projectContent/migrationJournal';
import type { AssetFormat } from '../../engine/runtime/assets/assetLayout';
import type { StudyRepository } from '../../persistence/repository';
import type { GameFrameworkId, GameModuleFile } from '../../types/study';

interface IdeDependencyDetailsBarProps {
  repo?: StudyRepository | null;
  editingId?: string | null;
  framework: GameFrameworkId;
  files: GameModuleFile[];
  entryFile: string;
  draftAssets: readonly {descriptor: AssetFormat & {byteLength: number}}[];
}

function PlayCanvasStarter() {
  const [type,setType]=useState<SceneType>('sprites');
  const [status,setStatus]=useState('');
  const code=playCanvasTemplate(type);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('Copied');
    } catch {
      setStatus('Select the code to copy it manually.');
    }
  }
  return (
    <details className="basis-full">
      <summary className="cursor-pointer font-semibold text-sky-700 dark:text-sky-300">PlayCanvas starter</summary>
      <div className="my-2 flex items-center gap-3">
        <select className="rounded border p-1 dark:bg-slate-900" aria-label="Scene type" value={type}
          onChange={e=>{ setType(e.target.value as SceneType); setStatus(''); }}>
          {Object.entries(sceneTypes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" className="font-semibold underline" onClick={copy}>Copy code</button>
        <span role="status">{status}</span>
      </div>
      <pre className="max-h-52 overflow-auto rounded bg-slate-100 p-2 dark:bg-slate-900">{code}</pre>
    </details>
  );
}

export function IdeDependencyDetailsBar({
  repo,
  editingId,
  framework,
  files,
  entryFile,
  draftAssets,
}: IdeDependencyDetailsBarProps) {
  const [report, setReport] = useState<StorageQuotaReport | null>(null);
  const savedManifest = editingId && repo ? repo.getUniversalAssetManifest(editingId) : null;

  const entryContent = useMemo(
    () => files.find((f) => f.path === entryFile)?.content ?? files[0]?.content ?? '',
    [files, entryFile]
  );

  const draftAssetCount=draftAssets.length;
  const draftAssetBytes=draftAssets.reduce((sum,asset)=>sum+asset.descriptor.byteLength,0);
  const inspection = useMemo(() => {
    try {
      return inspectLocalProjectDependencies({
        framework,
        files,
        entryFile,
        sourceCode: entryContent,
        assetManifest: draftAssets.map(({descriptor})=>({
          path: descriptor.path, mimeType: descriptor.mimeType ?? descriptor.mediaType ?? '', byteLength: descriptor.byteLength,
        })),
      });
    } catch {
      return null;
    }
  }, [framework, files, entryFile, entryContent, draftAssets]);

  useEffect(() => {
    if (!repo) return;
    let active = true;
    void repo
      .getStorageQuotaReport()
      .then((next) => {
        if (active) setReport(next);
      })
      .catch(() => {
        // Quota inspection is optional inside the Details drawer.
      });
    return () => {
      active = false;
    };
  }, [repo, editingId, draftAssetCount, draftAssetBytes]);

  const packages = inspection?.lock.packages ?? [];

  return (
    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/70 text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>
        <span className="font-semibold text-slate-700 dark:text-slate-300">Dependencies:</span>{' '}
        {packages.length === 0
          ? 'Zero-config Vanilla JS (no external bundles)'
          : packages.map((pkg) => `${pkg.name}@${pkg.version}`).join(', ')}
        {inspection?.requiresWasm ? ' · WASM enabled' : ''}
      </span>
      {inspection && packages.length > 0 && (
        <span className="font-mono text-[10px]">
          lock {inspection.lock.lockHash.slice(0, 12)}
        </span>
      )}
      <span>
        <span className="font-semibold text-slate-700 dark:text-slate-300">Draft Resources:</span>{' '}
        {draftAssetCount} file(s) ({formatBytesCompact(draftAssetBytes)})
      </span>
      {framework==='vanilla' && !/\.html?$/i.test(entryFile) && <PlayCanvasStarter />}
      {savedManifest && (
        <span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">Saved Revision:</span>{' '}
          {savedManifest.entries.length} file(s) ({formatBytesCompact(savedManifest.totalBytes)}) ·{' '}
          {savedManifest.storageBackend.toUpperCase()}
        </span>
      )}
      {report && (
        <span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">Local Cache:</span>{' '}
          {report.trackedFileCount} tracked ({formatBytesCompact(report.trackedBytes)})
          {report.quota.supported && report.quota.effectiveAvailableBytes !== null
            ? ` · ${formatBytesCompact(report.quota.effectiveAvailableBytes)} available`
            : ''}
        </span>
      )}
    </div>
  );
}
