import type {GameFrameworkId,StudyItemType,StudyQueueItem} from '../../types/study';
export const ADVENTURE_RUNNABLE_FORMAT='studyverse-adventure-runnable-app' as const;
export const ADVENTURE_RUNNABLE_VERSION=1 as const;
export const ADVENTURE_MANIFEST_TAG='<script id="sv-adventure-manifest" type="application/json">';
export const ADVENTURE_CONFIG_TAG='<script id="sv-adventure-config" type="application/json">';
export const ADVENTURE_TOKEN_SLOT='__STUDYVERSE_ADVENTURE_TOKEN_SLOT__';
export interface AdventureRunnableManifest{
  format:typeof ADVENTURE_RUNNABLE_FORMAT;version:typeof ADVENTURE_RUNNABLE_VERSION;game_type:'study_adventure';
  name:string;bundle_name:string|null;description:string;framework:GameFrameworkId;supported_types:StudyItemType[];state_version:number;built_at:string;
}
export interface AdventureStandaloneConfig{manifest:AdventureRunnableManifest;guestDocument:string;queue:StudyQueueItem[]}
export function instantiateAdventureGuest(guest:string,token:string):string{
  const marker='const token = '+JSON.stringify(ADVENTURE_TOKEN_SLOT)+', version = ';
  const index=guest.indexOf(marker);
  if(index<0||guest.indexOf(marker,index+marker.length)!==-1||!token||!/^[a-zA-Z0-9-]+$/.test(token))throw Error('Missing or invalid Adventure guest token slot.');
  return guest.slice(0,index)+'const token = '+JSON.stringify(token)+', version = '+guest.slice(index+marker.length);
}
