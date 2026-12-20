/** Both setup and the live game menu describe the same renderer presets. */
export const graphicsModes = [
  ['auto', 'Automatic', 'Adjust to device and frame time'],
  ['performance', 'Performance', '30 FPS target · lower resolution'],
  ['balanced', 'Balanced', '60 FPS target · medium resolution'],
  ['high', 'High', '60 FPS target · full resolution'],
  ['ultra', 'Ultra', '120 FPS target · display permitting'],
] as const;

export type GraphicsMode = typeof graphicsModes[number][0];
export interface StudyPlatformSettings {
  graphics: GraphicsMode;
  overlay: boolean;
  menuSide: 'left' | 'right';
  showProgress: boolean;
  feedbackSounds: boolean;
}

export function defaultStudyPlatform(feedbackSounds: boolean): StudyPlatformSettings {
  return {
    graphics: 'auto', overlay: false, menuSide: 'right',
    showProgress: true, feedbackSounds,
  };
}

export function validStudyPlatform(value: unknown): value is StudyPlatformSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Partial<StudyPlatformSettings>;
  return graphicsModes.some(([key]) => key === p.graphics)
    && typeof p.overlay === 'boolean' && typeof p.showProgress === 'boolean'
    && (p.menuSide === 'left' || p.menuSide === 'right')
    && typeof p.feedbackSounds === 'boolean';
}
