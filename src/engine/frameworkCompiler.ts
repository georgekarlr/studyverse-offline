import type { GameFrameworkId } from '../types/study';

export interface GameFrameworkInfo {
  id: GameFrameworkId;
  name: string;
  tagline: string;
  description: string;
  entrySignature: string;
}

export const GAME_FRAMEWORKS: GameFrameworkInfo[] = [
  {
    id: 'vanilla',
    name: 'Vanilla JS with PlayCanvas',
    tagline: 'PlayCanvas scenes, accessible HTML and local packages',
    description:
      'Use renderGame(ctx) for PlayCanvas scenes and effects. Use HTML and CSS for controls, menus and study questions.',
    entrySignature: 'export function renderGame(ctx) { /* ctx.item, ctx.container, ctx.submit */ }',
  },
];

export function getFrameworkInfo(framework: GameFrameworkId): GameFrameworkInfo {
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  return GAME_FRAMEWORKS[0];
}
