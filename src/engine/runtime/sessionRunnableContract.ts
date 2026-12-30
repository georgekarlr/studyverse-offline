import {SESSION_PROTOCOL_VERSION} from './sessionProtocol.js';
import type {GameFrameworkId,SessionRequirements,StudyItemType,StudyQueueItem} from '../../types/study';
import type {AssetBackupEntry} from './assetBackupEntries';
export const SESSION_RUNNABLE_FORMAT='studyverse-session-runnable-app' as const;
export const SESSION_RUNNABLE_VERSION=1 as const;
export const SESSION_RUNNABLE_V2_VERSION=2 as const;
export const SESSION_RUNNABLE_V3_VERSION=3 as const;
export const SESSION_MANIFEST_TAG='<script id="sv-session-manifest" type="application/json">';
export const SESSION_CONFIG_TAG='<script id="sv-session-config" type="application/json">';
export const SESSION_GUEST_TOKEN_SLOT='__STUDYVERSE_SESSION_TOKEN_SLOT__';
export interface SessionRunnableManifest{
  format:typeof SESSION_RUNNABLE_FORMAT;
  version:typeof SESSION_RUNNABLE_VERSION|typeof SESSION_RUNNABLE_V2_VERSION|typeof SESSION_RUNNABLE_V3_VERSION;
  game_type:'study_session';
  name:string;
  bundle_name:string|null;
  description:string;
  framework:GameFrameworkId;
  supported_types:StudyItemType[];
  session_requirements?:SessionRequirements;
  built_at:string;
}
export interface SessionStandaloneConfig{
  manifest:SessionRunnableManifest;
  guestDocument:string;
  // Canonical synthetic sample queue only; never copy a user's study library.
  queue:StudyQueueItem[];
  assets?:readonly AssetBackupEntry[];
}
/** Replace just the trusted bootstrap declaration, before any guest factories.
 * Fresh tokens and exact frame-source checks apply on each Play Again. */
export function instantiateSessionGuest(guestDocument:string,token:string):string{
  const marker='const token='+JSON.stringify(SESSION_GUEST_TOKEN_SLOT)+',version=';
  const index=guestDocument.indexOf(marker);
  if(index<0||guestDocument.indexOf(marker,index+marker.length)!==-1||!token||!/^[a-zA-Z0-9-]+$/.test(token))throw Error('Missing or invalid session guest token slot.');
  if(!guestDocument.startsWith(SESSION_PROTOCOL_VERSION+',',index+marker.length))throw Error('Rebuild the session game with the current SDK.');
  return guestDocument.slice(0,index)+'const token='+JSON.stringify(token)+',version='+guestDocument.slice(index+marker.length);
}
