import type { Database } from 'sql.js';
import { isReservedMarketplaceModuleId } from './moduleIdentity';

// Fixed internal column names only; case-sensitive prefix matches the
// JavaScript namespace and existing SQLite triggers.
type OrdinaryModuleColumn = 'game_modules.id' | 'game_saves.module_id' | 'activity_completion_receipts.module_id';
export function ordinaryModuleSql(column: OrdinaryModuleColumn): string {
  return `substr(${column},1,12)<>'marketplace_' AND NOT EXISTS(
    SELECT 1 FROM marketplace_module_generations m WHERE m.module_id=${column})`;
}

function hasRow(db: Database, sql: string): boolean {
  return Boolean(db.exec(sql)[0]?.values.length);
}

/** Fail closed on inconsistent protected records. Never implicitly repair,
 * delete or export them. Valid active managed projections and their saves
 * remain outside ordinary backups; study history retains existing semantics.
 */
export function assertOrdinaryBackupStorage(db: Database): void {
  const invalidProjection = hasRow(db, `
    SELECT 1 FROM game_modules g
    WHERE (substr(g.id,1,12)='marketplace_' OR EXISTS(
      SELECT 1 FROM marketplace_module_generations m WHERE m.module_id=g.id))
    AND NOT EXISTS(
      SELECT 1 FROM marketplace_module_generations m
      JOIN marketplace_installations i ON i.module_id=m.module_id AND i.generation=m.generation
        AND i.account_id=m.account_id AND i.publication_id=m.publication_id
      WHERE m.module_id=g.id AND m.state='active'
        AND g.id='marketplace_'||m.generation AND i.category=g.game_type
        AND g.installed=1 AND g.is_builtin=0 AND g.is_compiled_app=1
        AND g.compiled_html IS NULL AND g.portable_package IS NULL
        AND g.source_code='' AND g.files_json IS NULL AND g.entry_file IS NULL
    ) LIMIT 1`);
  const invalidSaveOrReceipt = hasRow(db, `
    SELECT 1 FROM (
      SELECT module_id FROM game_saves
      UNION ALL SELECT module_id FROM activity_completion_receipts
    ) r WHERE (substr(r.module_id,1,12)='marketplace_' OR EXISTS(
      SELECT 1 FROM marketplace_module_generations m WHERE m.module_id=r.module_id))
    AND NOT EXISTS(
      SELECT 1 FROM marketplace_module_generations m
      JOIN game_modules g ON g.id=m.module_id
      WHERE m.module_id=r.module_id AND m.state='active'
    ) LIMIT 1`);
  const unexpectedEditableAssets = hasRow(db, `
    SELECT 1 FROM (
      SELECT module_id FROM game_asset_refs
      UNION ALL SELECT module_id FROM project_asset_manifests
      UNION ALL SELECT module_id FROM asset_migration_journal
    ) a WHERE substr(a.module_id,1,12)='marketplace_' OR EXISTS(
      SELECT 1 FROM marketplace_module_generations m WHERE m.module_id=a.module_id
    ) LIMIT 1`);
  if (invalidProjection || invalidSaveOrReceipt || unexpectedEditableAssets) {
    throw new Error('Managed game storage needs recovery before a library backup or restore. Existing data was preserved.');
  }
}

/** Check incoming asset identities before staged replacement clears old refs. */
export function assertOrdinaryBackupAssetIdentity(db: Database, moduleId: string): void {
  if (isReservedMarketplaceModuleId(moduleId) || db.exec(
    'SELECT 1 FROM marketplace_module_generations WHERE module_id=?', [moduleId]
  )[0]?.values.length) {
    throw new Error('Managed game assets cannot be transferred through a library backup. Existing data was preserved.');
  }
}
