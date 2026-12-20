import { validOverrides, type GraphicsOverrides } from './advancedGraphics';

/** Both setup and the live game menu describe the same renderer presets. */
export const graphicsModes = [
  ['auto', 'Automatic', 'Adjust to device and frame time'],
  ['battery', 'Battery Saver', '30 FPS target · 60% render scale where supported'],
  ['performance', 'Performance', '30 FPS target · lower resolution'],
  ['balanced', 'Balanced', '60 FPS target · medium resolution'],
  ['high', 'High', '60 FPS target · full resolution'],
  ['ultra', 'Ultra', '120 FPS target · display permitting'],
] as const;

export type GraphicsMode = typeof graphicsModes[number][0];
export interface GamePreferences {
  graphics: GraphicsMode;
  advanced?: GraphicsOverrides;
  /** Run-scoped preference. Never included in a saved game profile. */
  temporaryAdvanced?: boolean;
  overlay: boolean;
  menuSide: 'left' | 'right';
  showProgress: boolean;
}

export interface StudyPlatformSettings extends GamePreferences {
  feedbackSounds: boolean;
  /** Old checkpoints only have the session-wide fields. */
  games?: { id: string; preferences: GamePreferences }[];
}

export const defaultGamePreferences: GamePreferences = {
  graphics: 'auto', overlay: false, menuSide: 'right', showProgress: true,
};

export function defaultStudyPlatform(feedbackSounds: boolean): StudyPlatformSettings {
  return { ...defaultGamePreferences, feedbackSounds };
}

export function gamePreferences({graphics, overlay, menuSide, showProgress, advanced, temporaryAdvanced}: GamePreferences): GamePreferences {
  return {
    graphics, overlay, menuSide, showProgress,
    ...(advanced && Object.keys(advanced).length ? {advanced: {...advanced}} : {}),
    ...(temporaryAdvanced ? {temporaryAdvanced} : {}),
  };
}

export function validGamePreferences(value: unknown): value is GamePreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Partial<GamePreferences>;
  return graphicsModes.some(([key]) => key === p.graphics)
    && (p.advanced === undefined || validOverrides(p.advanced))
    && (p.temporaryAdvanced === undefined || typeof p.temporaryAdvanced === 'boolean')
    && typeof p.overlay === 'boolean' && typeof p.showProgress === 'boolean'
    && (p.menuSide === 'left' || p.menuSide === 'right');
}

export function validStudyPlatform(value: unknown): value is StudyPlatformSettings {
  if (!validGamePreferences(value)) return false;
  const { feedbackSounds, games } = value as StudyPlatformSettings;
  if (typeof feedbackSounds !== 'boolean') return false;
  if (games === undefined) return true;
  const ids = new Set<string>();
  return Array.isArray(games) && games.every(game => {
    if (!game || typeof game.id !== 'string' || !game.id || ids.has(game.id)) return false;
    ids.add(game.id);
    return validGamePreferences(game.preferences);
  });
}

// Browser hints are optional. They guide an initial scale, never a hard limit.
export function deviceGraphicsAdvice() {
  const device = typeof navigator === 'undefined' ? undefined : navigator as Navigator & { deviceMemory?: number };
  const memory = device?.deviceMemory ?? 0;
  const cores = device?.hardwareConcurrency ?? 0;
  if ((memory > 0 && memory <= 2) || (cores > 0 && cores <= 2))
    return {mode: 'performance', scale: 0.8, reason: 'Limited memory or processor capacity reported.'} as const;
  if ((memory > 0 && memory <= 4) || (cores > 0 && cores <= 4))
    return {mode: 'balanced', scale: 0.9, reason: 'Moderate device capacity reported.'} as const;
  return {mode: 'auto', scale: 1, reason: 'Adjusts resolution as frame times change.'} as const;
}
