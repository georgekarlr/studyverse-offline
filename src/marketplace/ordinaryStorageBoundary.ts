import type { Database } from 'sql.js';
import { isReservedMarketplaceModuleId } from './moduleIdentity';

// Fixed internal column names only; case-sensitive prefix matches the
// JavaScript namespace and existing SQLite triggers.
type OrdinaryModuleColumn = 'game_modules.id' | 'game_saves.module_id' | 'activity_completion_receipts.module_id' | 'g.id' | 'r.module_id' | 'a.module_id' | 'asset_migration_journal.module_id';
export function ordinaryModuleSql(column: OrdinaryModuleColumn): string {
  return `substr(${column},1,12)<>'marketplace_' AND NOT EXISTS(
    SELECT 1 FROM marketplace_module_generations m WHERE m.module_id=${column})
    AND NOT EXISTS(SELECT 1 FROM marketplace_installations i WHERE i.module_id=${column})`;
}

function hasRow(db: Database, sql: string, params: string[]=[]): boolean {
  return Boolean(db.exec(sql,params)[0]?.values.length);
}

/** Protect identities independently of projection shape, even when only an
 * installation row or a retired registry entry survives. */
export function isProtectedMarketplaceStorageId(db:Database,moduleId:string):boolean {
  return isReservedMarketplaceModuleId(moduleId)||hasRow(db,
    'SELECT 1 FROM marketplace_module_generations WHERE module_id=? UNION ALL SELECT 1 FROM marketplace_installations WHERE module_id=?',
    [moduleId,moduleId]);
}

/** Ordinary CAS collection must not discard evidence attached to a protected
 * identity. Keep raw manifest/lease inventory separate from editable reads. */
export function hasUnexpectedManagedAssetRecords(db:Database):boolean {
  return hasRow(db,`SELECT 1 FROM (
      SELECT module_id FROM game_asset_refs
      UNION ALL SELECT module_id FROM project_asset_manifests
      UNION ALL SELECT module_id FROM asset_migration_journal
    ) a WHERE NOT (${ordinaryModuleSql('a.module_id')}) LIMIT 1`);
}

/** An installation, active generation, metadata-only projection and
 * uncleaned installed journal must describe the same local identity.
 * Fixed SQL fragments, shared by launch, retirement and backup checks.
 * Journal JSON/fingerprint and actual sealed bytes are checked separately.
 */
export const managedProjectionFromSql = `FROM game_modules g
  JOIN marketplace_module_generations m ON m.module_id=g.id
  JOIN marketplace_installations i ON i.module_id=g.id AND i.generation=m.generation
    AND i.account_id=m.account_id AND i.publication_id=m.publication_id
  JOIN marketplace_local_transfers t ON t.session_id=i.session_id
    AND t.account_id=i.account_id AND t.publication_id=i.publication_id`;
export const managedProjectionIntegritySql = `m.state='active' AND m.retired_at IS NULL
  AND g.id='marketplace_'||m.generation AND i.category=g.game_type
  AND g.installed=1 AND g.is_builtin=0 AND g.is_compiled_app=1
  AND g.compiled_html IS NULL AND g.portable_package IS NULL
  AND g.source_code='' AND g.files_json IS NULL AND g.entry_file IS NULL
  AND t.state='installed' AND t.cleaned_at IS NULL`;

export function hasConsistentManagedProjection(db: Database,moduleId:string,owner?:string):boolean {
  return hasRow(db,`SELECT 1 ${managedProjectionFromSql}
    WHERE g.id=? AND ${managedProjectionIntegritySql}${owner===undefined?'':' AND m.account_id=?'}`,
    owner===undefined?[moduleId]:[moduleId,owner]);
}

/** Fail closed on inconsistent protected records. Never implicitly repair,
 * delete or export them. Valid active managed projections and their saves
 * remain outside ordinary backups; study history retains existing semantics.
 */
export function assertOrdinaryBackupStorage(db: Database): void {
  const inconsistentLifecycle = hasRow(db,`
    WITH valid AS (
      SELECT g.id AS module_id,i.session_id ${managedProjectionFromSql}
      WHERE ${managedProjectionIntegritySql}
    )
    SELECT 1 FROM game_modules g
    WHERE NOT (${ordinaryModuleSql('g.id')})
      AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=g.id)
    UNION ALL SELECT 1 FROM marketplace_module_generations m
    WHERE m.state<>'retired' AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=m.module_id)
    UNION ALL SELECT 1 FROM marketplace_installations i
    WHERE NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=i.module_id AND v.session_id=i.session_id)
    UNION ALL SELECT 1 FROM marketplace_local_transfers t
    WHERE t.state='installed' AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.session_id=t.session_id)
    LIMIT 1`);
  const invalidSaveOrReceipt = hasRow(db, `
    SELECT 1 FROM (
      SELECT module_id FROM game_saves
      UNION ALL SELECT module_id FROM activity_completion_receipts
    ) r WHERE NOT (${ordinaryModuleSql('r.module_id')})
    AND NOT EXISTS(
      SELECT 1 ${managedProjectionFromSql}
      WHERE g.id=r.module_id AND ${managedProjectionIntegritySql}
    ) LIMIT 1`);
  const unexpectedEditableAssets = hasUnexpectedManagedAssetRecords(db);
  if (inconsistentLifecycle || invalidSaveOrReceipt || unexpectedEditableAssets) {
    throw new Error('Managed game storage needs recovery before a library backup or restore. Existing data was preserved.');
  }
}

/** Check incoming asset identities before staged replacement clears old refs. */
export function assertOrdinaryBackupAssetIdentity(db: Database, moduleId: string): void {
  if (isProtectedMarketplaceStorageId(db,moduleId)) {
    throw new Error('Managed game assets cannot be transferred through a library backup. Existing data was preserved.');
  }
}
