import type { GameFrameworkInfo } from '../frameworkCompiler';
import type { GameFrameworkId } from '../../types/study';

export const INDEPENDENT_FRAMEWORKS: readonly GameFrameworkInfo[] = Object.freeze([
  Object.freeze({
    id: 'vanilla' as const,
    name: 'Vanilla JS (HTML / DOM)',
    tagline: 'Pure game · DOM, CSS and optional local saves',
    description:
      'Mount a standalone game once with renderIndependent(ctx). Runs completely outside study queues and grading, with optional bounded save checkpoints when enabled.',
    entrySignature: 'export function renderIndependent(ctx) { /* ctx.requestSaveCheckpoint, ctx.requestExit */ }',
  }),
  Object.freeze({
    id: 'react' as const,
    name: 'React 19 (JSX + Hooks)',
    tagline: 'Pure React game · components and hooks',
    description:
      'Render the named IndependentGame component with host lifecycle state and optional save actions, with zero study dependencies.',
    entrySignature: 'export function IndependentGame({ state, actions }) { /* self-contained game */ }',
  }),
  Object.freeze({
    id: 'canvas2d' as const,
    name: 'HTML5 Canvas 2D',
    tagline: 'High-DPI 2D game canvas · simulation and arcade loops',
    description:
      'Render a crisp 2D arcade, puzzle, or simulation game on the runtime-owned high-DPI canvas with frame, pointer, keyboard, and optional checkpoint support.',
    entrySignature: 'export function renderIndependent(ctx) { /* ctx.canvas, ctx.g, ctx.onFrame */ }',
  }),
  Object.freeze({
    id: 'web_components' as const,
    name: 'Web Components (Shadow DOM)',
    tagline: 'Encapsulated custom element · scoped styles and lifecycle',
    description:
      'Mount one StudyIndependentElement for the whole game session. Subscribe via this.ctx with isolated styles and optional local saves.',
    entrySignature:
      'export class StudyIndependentElement extends HTMLElement { /* connectedCallback, disconnectedCallback */ }',
  }),
]);

export function isIndependentRuntimeCandidate(framework: unknown): framework is GameFrameworkId {
  return (
    framework === 'vanilla' ||
    framework === 'react' ||
    framework === 'canvas2d' ||
    framework === 'web_components'
  );
}

export function isIndependentFrameworkSupported(framework: unknown): framework is GameFrameworkId {
  return INDEPENDENT_FRAMEWORKS.some((f) => f.id === framework);
}

export function getIndependentFrameworkContract(framework: GameFrameworkId) {
  if (!isIndependentFrameworkSupported(framework)) {
    throw new Error('This framework does not have a verified independent game adapter.');
  }
  if (framework === 'react') {
    return {
      entryFile: 'src/IndependentGame.jsx',
      signature: 'export function IndependentGame({ state, actions })',
      runtimeNotes: [
        'Import React and hooks from the existing bundled react runtime. Export named IndependentGame; do not create a second React root.',
        'state contains { version, worldRevision, phase, allowSave, resumedFromSave, stateVersion, savedState, saveRevision, saveStatus, saveError } with zero study fields.',
        'actions provides { requestSaveCheckpoint(gameState), requestExit() }. Check state.allowSave before offering manual save controls.',
        'Keep game state clean and bounded (max 64 KiB JSON, depth 16) when requesting optional checkpoints.',
      ],
    };
  }
  if (framework === 'web_components') {
    return {
      entryFile: 'src/StudyIndependentElement.js',
      signature: 'export class StudyIndependentElement extends HTMLElement',
      runtimeNotes: [
        'Export the named class extending HTMLElement; StudyVerse registers the reserved study-independent-game tag once.',
        'The runtime assigns read-only this.ctx before connectedCallback. Subscribe with this.ctx.subscribe(listener) and clean up in disconnectedCallback.',
        'Persist optional progress via this.ctx.requestSaveCheckpoint(gameState) when this.ctx.getState()?.allowSave is true.',
      ],
    };
  }
  return {
    entryFile: 'src/main.js',
    signature: 'export function renderIndependent(ctx)',
    runtimeNotes: [
      'Mount the game inside ctx.container once and return a synchronous cleanup function.',
      'ctx.getState() and ctx.subscribe(listener) expose host lifecycle phase, optional savedState, and saveStatus with zero study dependencies.',
      'Persist optional bounded JSON (max 64 KiB, depth 16) using ctx.requestSaveCheckpoint(gameState) when state.allowSave is true.',
      ...(framework === 'canvas2d'
        ? [
            'The runtime owns ctx.canvas and ctx.g (CanvasRenderingContext2D); use ctx.getViewport(), ctx.onFrame, ctx.onPointer, ctx.onKey, and ctx.onResize.',
            'Pause simulation input cleanly when ctx.getState().phase !== "playing".',
          ]
        : []),
    ],
  };
}

export function isIndependentEntryPath(framework: GameFrameworkId, path: string): boolean {
  return (framework === 'react' ? /\.(js|jsx)$/i : /\.js$/i).test(path);
}

export function isIndependentSourcePath(framework: GameFrameworkId, path: string): boolean {
  return isIndependentEntryPath(framework, path) || /\.(css|json)$/i.test(path);
}
