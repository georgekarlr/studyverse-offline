import type { GameFrameworkInfo } from '../frameworkCompiler';
import type { GameFrameworkId } from '../../types/study';

export const ADVENTURE_FRAMEWORKS: readonly GameFrameworkInfo[] = Object.freeze([
  Object.freeze({
    id: 'vanilla' as const,
    name: 'Vanilla JS with PlayCanvas',
    tagline: 'Persistent world · PlayCanvas, accessible HTML and save/activity bridge',
    description:
      'Mount an adventure world once with renderAdventure(ctx). Persist bounded save checkpoints, propose optional StudyVerse study activities, and handle trusted reward receipts without private grading access.',
    entrySignature: 'export function renderAdventure(ctx) { /* ctx.requestSaveCheckpoint, ctx.requestActivity */ }',
  }),
]);

export function isAdventureRuntimeCandidate(framework: unknown): framework is GameFrameworkId {
  return framework === 'vanilla';
}

export function isAdventureFrameworkSupported(framework: unknown): framework is GameFrameworkId {
  return ADVENTURE_FRAMEWORKS.some((f) => f.id === framework);
}

export function getAdventureFrameworkContract(framework: GameFrameworkId) {
  if (!isAdventureFrameworkSupported(framework)) {
    throw new Error('Unsupported game framework. Only Vanilla JS is supported.');
  }
  return {
    entryFile: 'src/main.js',
    signature: 'export function renderAdventure(ctx)',
    runtimeNotes: [
      'Mount the persistent adventure world inside ctx.container once and return a synchronous cleanup function.',
      'ctx.getState() and ctx.subscribe(listener) expose host-approved world state, current activity projection, and pending reward receipts.',
      'Persist bounded world JSON (max 64 KiB, depth 16) using ctx.requestSaveCheckpoint(worldState). Request study encounters using ctx.requestActivity(options).',
      'Acknowledge delivered reward receipts using ctx.acknowledgeReceipt(receipt.activityId) after applying their presentation effects in world state.',
    ],
  };
}

export function isAdventureEntryPath(framework: GameFrameworkId, path: string): boolean {
  return isAdventureFrameworkSupported(framework) && /\.js$/i.test(path);
}

export function isAdventureSourcePath(framework: GameFrameworkId, path: string): boolean {
  return isAdventureEntryPath(framework, path) || /\.(css|json)$/i.test(path);
}
