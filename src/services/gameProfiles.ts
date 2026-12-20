import { gamePreferences, validGamePreferences, type GamePreferences } from '../engine/studyPlatform';

// One entry per workspace and stable module ID. No titles, study data or
// device hints are saved. Separate keys avoid overwriting unrelated profiles.
function storedProfile(value: GamePreferences) {
  const profile = gamePreferences(value);
  delete profile.temporaryAdvanced;
  return profile;
}

function profileKey(owner: string, id: string) {
  return 'studyverse:game-profile:v1:' + JSON.stringify([owner, id]);
}

export function readGameProfile(owner: string, id: string): GamePreferences | null {
  if (!owner || !id) return null;
  try {
    const raw = window.localStorage.getItem(profileKey(owner, id));
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    return validGamePreferences(data) ? storedProfile(data) : null;
  } catch { return null; }
}

export function writeGameProfile(owner: string, id: string, value: GamePreferences | null): boolean {
  if (!owner || !id) return false;
  try {
    const key = profileKey(owner, id);
    if (value === null) window.localStorage.removeItem(key);
    else if (validGamePreferences(value)) window.localStorage.setItem(key, JSON.stringify(storedProfile(value)));
    else return false;
    return true;
  } catch { return false; }
}
