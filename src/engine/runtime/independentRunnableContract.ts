import type { GameFrameworkId, StudyItemType } from '../../types/study';

export const INDEPENDENT_RUNNABLE_FORMAT = 'studyverse-independent-runnable-app' as const;
export const INDEPENDENT_RUNNABLE_VERSION = 1 as const;
export const INDEPENDENT_MANIFEST_TAG = '<script id="sv-independent-manifest" type="application/json">';
export const INDEPENDENT_CONFIG_TAG = '<script id="sv-independent-config" type="application/json">';
export const INDEPENDENT_TOKEN_SLOT = '__STUDYVERSE_INDEPENDENT_TOKEN_SLOT__';

export interface IndependentRunnableManifest {
  format: typeof INDEPENDENT_RUNNABLE_FORMAT;
  version: typeof INDEPENDENT_RUNNABLE_VERSION;
  game_type: 'independent';
  name: string;
  bundle_name: string | null;
  description: string;
  framework: GameFrameworkId;
  supported_types: StudyItemType[];
  state_version: number;
  built_at: string;
}

export interface IndependentStandaloneConfig {
  manifest: IndependentRunnableManifest;
  guestDocument: string;
}

export function instantiateIndependentGuest(guest: string, token: string): string {
  const marker = 'const token = ' + JSON.stringify(INDEPENDENT_TOKEN_SLOT) + ', version = ';
  const index = guest.indexOf(marker);
  if (
    index < 0 ||
    guest.indexOf(marker, index + marker.length) !== -1 ||
    !token ||
    !/^[a-zA-Z0-9-]+$/.test(token)
  ) {
    throw Error('Missing or invalid Independent game guest token slot.');
  }
  return guest.slice(0, index) + 'const token = ' + JSON.stringify(token) + ', version = ' + guest.slice(index + marker.length);
}
