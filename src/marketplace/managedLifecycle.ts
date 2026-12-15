import type { Database } from 'sql.js';
import type { LocalManagedInstallation } from './localStore';
import type { RunnableManifestMetadata } from './runtimeValidation';
import { serializeSessionRequirements } from '../engine/runtime/sessionCompatibility';

import {isReservedMarketplaceModuleId} from './moduleIdentity';
import {hasConsistentManagedProjection} from './ordinaryStorageBoundary';

// Preserve the existing public import for persistence and launch callers.
export {isReservedMarketplaceModuleId} from './moduleIdentity';
export function isManagedModuleGeneration(db:Database,id:string):boolean{
 return Boolean(db.exec('SELECT 1 FROM marketplace_module_generations WHERE module_id=?',[id])[0]?.values.length);
}
/** Both namespace and registry protect identities, including retired generations.
 * A null ordinary revision token does not authorize creating or modifying one. */
export function isProtectedMarketplaceModuleId(db:Database,id:string):boolean{
 return isReservedMarketplaceModuleId(id)||isManagedModuleGeneration(db,id)||
  Boolean(db.exec('SELECT 1 FROM marketplace_installations WHERE module_id=?',[id])[0]?.values.length);
}

export function assertOrdinaryModuleMutation(db:Database,id:string):void{
 if(isProtectedMarketplaceModuleId(db,id))
  throw new Error('Managed games must be changed through the marketplace library. Existing data was preserved.');
}

function retire(db:Database,old:LocalManagedInstallation):void{
 const row=db.exec("SELECT generation FROM marketplace_module_generations WHERE module_id=? AND account_id=? AND publication_id=? AND state='active'",
 [old.moduleId,old.accountId,old.publicationId])[0]?.values[0];
 if(row?.[0]!==old.generation)throw new Error('Managed installation generation changed.');
 if(!hasConsistentManagedProjection(db,old.moduleId,old.accountId))throw new Error('Managed game storage is inconsistent. Existing data was preserved.');
 if(db.exec('SELECT 1 FROM game_asset_refs WHERE module_id=? UNION SELECT 1 FROM project_asset_manifests WHERE module_id=? UNION SELECT 1 FROM asset_migration_journal WHERE module_id=?',[old.moduleId,old.moduleId,old.moduleId])[0]?.values.length)
  throw new Error('Unexpected editable assets on a managed installation.');
 // The study session/attempt ledger is intentionally retained.
 db.run('DELETE FROM activity_completion_receipts WHERE module_id=?',[old.moduleId]);
 db.run('DELETE FROM game_saves WHERE module_id=?',[old.moduleId]);
 db.run("UPDATE marketplace_module_generations SET state='retired',retired_at=? WHERE module_id=?",[new Date().toISOString(),old.moduleId]);
 db.run('DELETE FROM game_modules WHERE id=?',[old.moduleId]);
}

/** Metadata-only projection to reuse existing game save/receipt foreign keys.
 * Never expose this placeholder through the editable catalog or a player.
 * Runtime adapters must resolve the protected bytes and use the installed generation.
 */
export const managedGameLifecycle=Object.freeze({
 replace(db:Database,previous:LocalManagedInstallation|null,next:LocalManagedInstallation,manifest:RunnableManifestMetadata):void{
  if(next.moduleId!=='marketplace_'+next.generation||isManagedModuleGeneration(db,next.moduleId)
    ||db.exec('SELECT 1 FROM marketplace_installations WHERE module_id=?',[next.moduleId])[0]?.values.length
    ||db.exec('SELECT 1 FROM game_modules WHERE id=?',[next.moduleId])[0]?.values.length)
   throw new Error('Managed installation identity already exists.');
  if(previous)retire(db,previous);
  const stateVersion=manifest.state_version??1;
  if(!Number.isSafeInteger(stateVersion)||stateVersion<1)throw new Error('Invalid managed game save schema.');
  db.run("INSERT INTO marketplace_module_generations(module_id,account_id,publication_id,generation,state) VALUES(?,?,?,?,'creating')",
   [next.moduleId,next.accountId,next.publicationId,next.generation]);
  db.run(`INSERT INTO game_modules(id,name,bundle_name,description,game_type,framework,supported_types_json,
   installed,is_builtin,is_compiled_app,compiled_html,portable_package,source_code,files_json,entry_file,
   state_version,session_requirements_json,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,1,0,1,NULL,NULL,'',NULL,NULL,?,?,?,?)`,
   [next.moduleId,manifest.name,manifest.bundle_name,manifest.description,next.category,next.descriptor.framework,
    JSON.stringify(manifest.supported_types),stateVersion,serializeSessionRequirements(manifest.session_requirements),next.installedAt,next.installedAt]);
  db.run("UPDATE marketplace_module_generations SET state='active' WHERE module_id=?",[next.moduleId]);
 },
 uninstall(db:Database,previous:LocalManagedInstallation):void{retire(db,previous);},
});
