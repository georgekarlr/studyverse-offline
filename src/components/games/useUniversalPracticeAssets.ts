import { useEffect, useMemo } from 'react';
import type { GameModuleRecord } from '../../types/study';
import type { StudyRepository } from '../../persistence/repository';
import { acquireLaunchAssetLease, releaseLaunchAssetLease } from '../../persistence/projectContent/casLeaseRegistry';
import { createRepositoryAssetByteSource } from '../../services/universalProjectAssetSource';

/** One immutable asset snapshot per repository, module ID and saved revision.
 * Catalog refreshes produce new module/manifest objects even for unchanged games.
 * Never let those references regenerate the sandbox or rotate its active lease.
 */
export function useUniversalPracticeAssets(
  repo: StudyRepository, module: GameModuleRecord | null, enabled: boolean
) {
  const moduleId = enabled && module && module.id !== 'standard' &&
    !module.is_builtin && !module.is_compiled_app && module.portable_package === undefined
    ? module.id : null;
  // The repository query is synchronous. Read the committed revision each render
  // so real asset changes still invalidate the launch; no binary reads here.
  const current = moduleId ? repo.getUniversalAssetManifest(moduleId) : null;
  const revision = current?.entries.length ? current.revision : null;
  const manifest = useMemo(() => {
    if (!moduleId || !revision) return null;
    const saved = repo.getUniversalAssetManifest(moduleId);
    return saved?.revision === revision && saved.entries.length ? saved : null;
  }, [repo, moduleId, revision]);

  const source = useMemo(() => {
    if (!moduleId || !manifest) return undefined;
    return createRepositoryAssetByteSource(repo, moduleId, manifest);
  }, [repo, moduleId, manifest]);

  useEffect(() => {
    if (!moduleId || !manifest) return;
    const leaseId = `launch:practice:${moduleId}:${crypto.randomUUID()}`;
    const acquired = acquireLaunchAssetLease(
      leaseId, manifest.entries.map(entry => entry.digest)
    ).catch(() => undefined);
    return () => { void acquired.finally(() => releaseLaunchAssetLease(leaseId)); };
  }, [repo, moduleId, manifest]);

  return source;
}
