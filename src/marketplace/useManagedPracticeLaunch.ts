import {useEffect,useState} from 'react';
import type {StudyRepository} from '../persistence/repository';
import type {GameModuleRecord} from '../types/study';
import {isReservedMarketplaceModuleId} from './managedLifecycle';
import type {OpenedRunnablePackage} from './runnablePackage';
import {resolveManagedLaunch,type ResolvedManagedLaunch} from './launch';

type Result={kind:'plain'}|{kind:'loading'}|{kind:'error';message:string}|{kind:'ready';module:GameModuleRecord;preparedPackage?:OpenedRunnablePackage};
type Entry={repo:StudyRepository;owner:string;key:string;result:{launch:ResolvedManagedLaunch}|{error:string}};

/** One resolved runtime per pinned question visit, never per rendering frame.
 * No bytes are returned for an obsolete selection or workspace.
 */
export function useManagedPracticeLaunch(repo:StudyRepository,owner:string,module:GameModuleRecord|null,visit:string|null):Result{
 const [entry,setEntry]=useState<Entry|null>(null);
 const key=visit&&module&&isReservedMarketplaceModuleId(module.id)?JSON.stringify([visit,module.id,module.updated_at]):null;
 useEffect(()=>{
  if(!key||!module){setEntry(null);return;}
  let active=true;
  const controller=new AbortController();
  void resolveManagedLaunch(repo,owner,module,'standard_study',controller.signal).then(
   launch=>{if(active)setEntry({repo,owner,key,result:{launch}});},
   error=>{if(active)setEntry({repo,owner,key,result:{error:error instanceof Error?error.message:'Unable to prepare installed game.'}});}
  );
  return()=>{active=false;controller.abort();};
 },[repo,owner,key,module]);
 if(!key)return {kind:'plain'};
 if(entry?.repo!==repo||entry.owner!==owner||entry.key!==key)return {kind:'loading'};
 if('error'in entry.result)return {kind:'error',message:entry.result.error};
 try{entry.result.launch.assertCurrent();return {kind:'ready',module:entry.result.launch.module,preparedPackage:entry.result.launch.preparedPackage};}
 catch(error){return {kind:'error',message:error instanceof Error?error.message:'Managed game changed.'};}
}
