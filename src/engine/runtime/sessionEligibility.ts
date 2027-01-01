import type { RunnableLaunch } from './runnableLaunch';
import type {AnswerCheckMode,GameModuleRecord,SessionEncounterOption,StudyLayoutMode,StudyQueueItem,StudyItemType} from '../../types/study';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';
import {assertSessionRunnableRecord} from './sessionSourceValidation';
import {isManagedSelectionProjection} from '../../marketplace/selection';
import {parseSessionRequirements,validateSessionLaunchConfiguration} from './sessionCompatibility';

export type SessionEligibility={ok:true}|{ok:false;reason:string;missingTypes?:StudyItemType[]};
/** Shared setup and launch policy; public readiness is checked by the caller. */
export function sessionGameEligibility(
  module:GameModuleRecord|undefined,
  queue:readonly StudyQueueItem[],
  layout:StudyLayoutMode,
  assetBearingIds:readonly string[]=[],
  launchOptions?:{checkMode?:AnswerCheckMode;encounterMode?:SessionEncounterOption;metadataOnlySelection?:boolean;launch?:RunnableLaunch}
):SessionEligibility{
  const hasAssets=assetBearingIds.includes(module?.id??'');
  if(!module||module.id==='standard'||module.game_type!=='study_session'||module.is_builtin||!module.installed||!isSessionFrameworkSupported(module.framework)||module.portable_package!==undefined)return {ok:false,reason:'Choose an installed, compatible session game.'};
  if(hasAssets&&(module.is_compiled_app||module.framework!=='vanilla'))return {ok:false,reason:'Choose an installed, compatible session game.'};
  try{parseSessionRequirements(module.session_requirements);}catch{return {ok:false,reason:'The session game has invalid progression requirements metadata.'};}
  if(module.is_compiled_app){
    try{if(!(launchOptions?.metadataOnlySelection&&isManagedSelectionProjection(module)))assertSessionRunnableRecord(module, launchOptions?.launch);}catch{return {ok:false,reason:'The compiled session game is invalid or its metadata does not match.'};}
  }else if(module.compiled_html!==undefined||!module.source_code.trim())return {ok:false,reason:'Choose an installed, compatible session game.'};
  if(layout!=='one_at_a_time')return {ok:false,reason:'Session games require one item at a time. Paper Mode uses Study Standard.'};
  if(launchOptions){
    const configCheck=validateSessionLaunchConfiguration({
      module,
      layout,
      checkMode:launchOptions.checkMode??'after_answering',
      encounterMode:launchOptions.encounterMode??'standard',
    });
    if(!configCheck.ok)return {ok:false,reason:configCheck.reason};
  }
  const entries=queue.filter(q=>q.included);
  if(!entries.length)return {ok:false,reason:'Include at least one study item.'};
  if(entries.some(q=>q.item.item_type!==q.item.data.item_type)||new Set(entries.map(q=>q.queueKey)).size!==entries.length)return {ok:false,reason:'The included study queue is invalid.'};
  let supported:StudyItemType[];
  try{supported=validateSessionSupportedTypes(module.supported_types);}catch{return {ok:false,reason:'This game has invalid supported study item types.'};}
  const missingTypes=[...new Set(entries.map(q=>q.item.item_type).filter(t=>!supported.includes(t)))];
  return missingTypes.length?{ok:false,reason:'The game does not support every included item type.',missingTypes}:{ok:true};
}
