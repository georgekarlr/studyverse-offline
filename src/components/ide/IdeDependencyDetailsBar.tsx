import { useEffect, useMemo, useState } from 'react';
import { inspectLocalProjectDependencies } from '../../engine/runtime/localEngineProject';
import { formatBytesCompact } from '../../persistence/projectContent/quotaManager';
import type { StorageQuotaReport } from '../../persistence/projectContent/migrationJournal';
import type { StudyRepository } from '../../persistence/repository';
import type { GameFrameworkId, GameModuleFile } from '../../types/study';

interface IdeDependencyDetailsBarProps {
  repo?: StudyRepository | null;
  editingId?: string | null;
  framework: GameFrameworkId;
  files: GameModuleFile[];
  entryFile: string;
  draftAssetCount: number;
  draftAssetBytes: number;
}

export function IdeDependencyDetailsBar({
  repo,
  editingId,
  framework,
  files,
  entryFile,
  draftAssetCount,
  draftAssetBytes,
}: IdeDependencyDetailsBarProps) {
  const [report, setReport] = useState<StorageQuotaReport | null>(null);
  const savedManifest = editingId && repo ? repo.getUniversalAssetManifest(editingId) : null;

  const entryContent = useMemo(
    () => files.find((f) => f.path === entryFile)?.content ?? files[0]?.content ?? '',
    [files, entryFile]
  );

  const inspection = useMemo(() => {
    try {
      return inspectLocalProjectDependencies({
        framework,
        files,
        entryFile,
        sourceCode: entryContent,
      });
    } catch {
      return null;
    }
  }, [framework, files, entryFile, entryContent]);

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
