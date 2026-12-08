import {getSessionRecordRequirements} from './sessionProjectRequirements';
import type {GameModuleRecord,StudyLayoutMode,StudyQueueItem,StudyItemType} from '../../types/study';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';
import {assertSessionRunnableRecord} from './sessionSourceValidation';

export type SessionEligibility={ok:true}|{ok:false;reason:string;missingTypes?:StudyItemType[]};
/** Shared setup and launch policy; public readiness is checked by the caller. */
export function sessionGameEligibility(module:GameModuleRecord|undefined,queue:readonly StudyQueueItem[],layout:StudyLayoutMode,assetBearingIds:readonly string[]=[]):SessionEligibility{
  if(!module||module.id==='standard'||module.game_type!=='study_session'||module.is_builtin||!module.installed||!isSessionFrameworkSupported(module.framework)||module.portable_package!==undefined||assetBearingIds.includes(module.id))return {ok:false,reason:'Choose an installed, compatible session game.'};
  try{getSessionRecordRequirements(module);}catch{return {ok:false,reason:'This game has invalid session requirements.'};}
  if(module.is_compiled_app){
    try{assertSessionRunnableRecord(module);}catch{return {ok:false,reason:'The compiled session game is invalid or its metadata does not match.'};}
  }else if(module.compiled_html!==undefined||!module.source_code.trim())return {ok:false,reason:'Choose an installed, compatible session game.'};
  if(layout!=='one_at_a_time')return {ok:false,reason:'Session games require one item at a time. Paper Mode uses Study Standard.'};
  const entries=queue.filter(q=>q.included);
  if(!entries.length)return {ok:false,reason:'Include at least one study item.'};
  if(entries.some(q=>q.item.item_type!==q.item.data.item_type)||new Set(entries.map(q=>q.queueKey)).size!==entries.length)return {ok:false,reason:'The included study queue is invalid.'};
  let supported:StudyItemType[];
  try{supported=validateSessionSupportedTypes(module.supported_types);}catch{return {ok:false,reason:'This game has invalid supported study item types.'};}
  const missingTypes=[...new Set(entries.map(q=>q.item.item_type).filter(t=>!supported.includes(t)))];
  return missingTypes.length?{ok:false,reason:'The game does not support every included item type.',missingTypes}:{ok:true};
}
