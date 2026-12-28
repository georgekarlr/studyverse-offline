import type { GameFrameworkInfo } from '../frameworkCompiler';
import type { GameFrameworkId } from '../../types/study';

export const INDEPENDENT_FRAMEWORKS: readonly GameFrameworkInfo[] = Object.freeze([
  Object.freeze({
    id: 'vanilla' as const,
    name: 'Vanilla JS with PlayCanvas',
    tagline: 'Pure game · PlayCanvas, accessible HTML and optional local saves',
    description:
      'Mount a standalone game once with renderIndependent(ctx). Runs completely outside study queues and grading, with optional bounded save checkpoints when enabled.',
    entrySignature: 'export function renderIndependent(ctx) { /* ctx.requestSaveCheckpoint, ctx.requestExit */ }',
  }),
]);

export function isIndependentRuntimeCandidate(framework: unknown): framework is GameFrameworkId {
  return framework === 'vanilla';
}

export function isIndependentFrameworkSupported(framework: unknown): framework is GameFrameworkId {
  return INDEPENDENT_FRAMEWORKS.some((f) => f.id === framework);
}

export function getIndependentFrameworkContract(framework: GameFrameworkId) {
  if (!isIndependentFrameworkSupported(framework)) {
    throw new Error('Unsupported game framework. Only Vanilla JS is supported.');
  }
  return {
    entryFile: 'src/main.js',
    signature: 'export function renderIndependent(ctx)',
    runtimeNotes: [
      'Mount the game inside ctx.container once and return a synchronous cleanup function.',
      'ctx.getState() and ctx.subscribe(listener) expose host lifecycle phase, optional savedState, and saveStatus with zero study dependencies.',
      'Persist optional bounded JSON (max 64 KiB, depth 16) using ctx.requestSaveCheckpoint(gameState) when state.allowSave is true.',
    ],
  };
}

export function isIndependentEntryPath(framework: GameFrameworkId, path: string): boolean {
  return isIndependentFrameworkSupported(framework) && /\.js$/i.test(path);
}

export function isIndependentSourcePath(framework: GameFrameworkId, path: string): boolean {
  return isIndependentEntryPath(framework, path) || /\.(css|json)$/i.test(path);
}
