import { allowed, readAccess, accessGeneration } from '../auth/offlineAccess';
import type { StudyRepository } from '../persistence/repository';
import type { GameModuleRecord, GameIntegrationType } from '../types/study';
import { isReservedMarketplaceModuleId } from './managedLifecycle';
import type {OpenedRunnablePackage} from './runnablePackage';
import { inspectInstallableRuntime } from './runtimeValidation';
import {assertLaunchActive,guardManagedAssetSource} from './managedAssetGuard';

export interface ResolvedManagedLaunch {
 readonly module:GameModuleRecord;
 readonly preparedPackage?:OpenedRunnablePackage;
 readonly generation:string;
 /** Synchronous generation and entitlement fence for use immediately before mounting. */
 assertCurrent():void;
 /** Recheck the existing account-access lifecycle as well as local generation. */
 recheck():Promise<void>;
}
export async function assertExistingAccountAccess(owner:string,expectedGeneration?:string):Promise<string>{
 const before=await accessGeneration();
 const record=await readAccess();
 const after=await accessGeneration();
 if(before!==after||(expectedGeneration!==undefined&&after!==expectedGeneration)
    ||record?.owner!==owner||!allowed(record))
  throw new Error('Your StudyVerse account access has changed. Sign in or refresh account access.');
 return after;
}

/** Only the launch boundary receives compiled bytes; never add this result to
 * an editable catalog, backup, clipboard or export flow. Existing category
 * parsers and imported-runtime sandboxes remain the authority for execution.
 */
export async function resolveManagedLaunch(repo:StudyRepository,owner:string,selected:GameModuleRecord,
 category:GameIntegrationType,signal?:AbortSignal):Promise<ResolvedManagedLaunch>{
 assertLaunchActive(signal);
 if(!isReservedMarketplaceModuleId(selected.id)||selected.game_type!==category)
  throw new Error('Invalid managed game selection.');
 const access=await assertExistingAccountAccess(owner);
 assertLaunchActive(signal);
 await repo.assertManagedWorkspaceDurable(owner);
 assertLaunchActive(signal);
 const store=await repo.openMarketplaceLocalStore(owner);
 assertLaunchActive(signal);
 const installed=store.getInstallationForModule(selected.id);
 const projection=repo.getManagedLaunchProjection(owner,selected.id);
 if(!installed||!projection||installed.category!==category||projection.game_type!==category||
    JSON.stringify({...selected,compiled_html:undefined})!==JSON.stringify(projection))
  throw new Error('The managed game changed. Select the current installation.');
 const assertCurrent=()=>{
  assertLaunchActive(signal);
  store.assertInstalledEntitlement(installed.publicationId,installed.generation);
  const current=repo.getManagedLaunchProjection(owner,selected.id);
  if(!current||JSON.stringify(current)!==JSON.stringify(projection))
   throw new Error('The managed game changed. Reopen the current installation.');
 };
 const recheck=async()=>{
  assertLaunchActive(signal);
  await assertExistingAccountAccess(owner,access);
  assertLaunchActive(signal);
  await repo.assertManagedWorkspaceDurable(owner);
  assertCurrent();
 };
 assertCurrent();
 const bytes=await store.readInstalledRuntime(installed.publicationId,installed.generation,assertCurrent);
 assertCurrent();
 const parsed=await inspectInstallableRuntime(bytes,installed.descriptor,installed.runtime,signal);
 await recheck();
 return {...(parsed.kind==='package'?{module:projection,preparedPackage:{...parsed.package,assetSource:guardManagedAssetSource(parsed.package.assetSource,assertCurrent,signal)}}:{module:{...projection,compiled_html:parsed.html}}),generation:installed.generation,assertCurrent,recheck};
}
