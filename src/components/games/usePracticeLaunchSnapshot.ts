import { useEffect, useState } from 'react';
import type { GameModuleRecord } from '../../types/study';
import type { StudyRepository } from '../../persistence/repository';
import type { AssetByteSource } from '../../engine/runtime/assets/scopedAssetBroker';
import { acquireLaunchAssetLease, releaseLaunchAssetLease } from '../../persistence/projectContent/casLeaseRegistry';
import { createRepositoryAssetByteSource } from '../../services/universalProjectAssetSource';

type PracticeLaunchSnapshot = {
  repo: StudyRepository;
  visitKey: string | null;
  module: GameModuleRecord | null;
  assetSource?: AssetByteSource;
  digests: readonly string[];
};

function capture(repo: StudyRepository, candidate: GameModuleRecord | null, visitKey: string | null): PracticeLaunchSnapshot {
  const module = visitKey && candidate && candidate.id !== 'standard' && !candidate.is_builtin
    ? structuredClone(candidate) : candidate;
  const snapshot: PracticeLaunchSnapshot = { repo, visitKey, module, digests: [] };
  if (!visitKey || !module || module.id === 'standard' || module.is_builtin ||
      module.is_compiled_app || module.portable_package !== undefined) return snapshot;
  // Legacy texture projects retain their separate, validated preparation path.
  // If the saved project cannot be read, the existing saved-assets hook handles it.
  try {
    const token = repo.getProjectAssetSaveToken(module.id);
    if (!token || token.assetRevision) return snapshot;
    const manifest = repo.getUniversalAssetManifest(module.id);
    if (manifest && manifest.entries.length && token.universalRevision === manifest.revision) {
      snapshot.assetSource = createRepositoryAssetByteSource(repo, module.id, manifest);
      snapshot.digests = manifest.entries.map(entry => entry.digest);
    }
  } catch {
    // Do not turn a transient repository failure into a new runtime document.
    // The normal saved-project / runtime error path remains available.
  }
  return snapshot;
}

/** A Standard Study question visit owns one source snapshot and asset lease.
 * Catalog objects may be recreated on parent renders; they are not launch keys.
 * A new item, round, explicit module change or repository boundary renews it.
 * Retry remounts the guest under the same pinned project revision.
 */
export function usePracticeLaunchSnapshot(
  repo: StudyRepository,
  candidate: GameModuleRecord | null,
  visitKey: string | null,
): PracticeLaunchSnapshot {
  const [stored, setStored] = useState(() => capture(repo, candidate, visitKey));
  let current = stored;
  if (stored.repo !== repo || stored.visitKey !== visitKey) {
    current = capture(repo, candidate, visitKey);
    setStored(current);
  }
  useEffect(() => {
    if (!current.assetSource || !current.module || !current.visitKey) return;
    const leaseId = `launch:practice:${current.module.id}:${crypto.randomUUID()}`;
    // Keep the pre-existing best-effort storage behavior; acquire only once
    // per question visit and release after acquisition settles on departure.
    const acquired = acquireLaunchAssetLease(leaseId, current.digests).catch(() => undefined);
    return () => {
      void acquired.then(() => releaseLaunchAssetLease(leaseId)).catch(() => undefined);
    };
  }, [current]);
  return current;
}
