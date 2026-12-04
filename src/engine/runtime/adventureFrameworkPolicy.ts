import type { GameFrameworkInfo } from '../frameworkCompiler';
import type { GameFrameworkId } from '../../types/study';

export const ADVENTURE_FRAMEWORKS: readonly GameFrameworkInfo[] = Object.freeze([
  Object.freeze({
    id: 'vanilla' as const,
    name: 'Vanilla JS (HTML / DOM)',
    tagline: 'Persistent world · DOM, CSS and save/activity bridge',
    description:
      'Mount an adventure world once with renderAdventure(ctx). Persist bounded save checkpoints, propose optional StudyVerse study activities, and handle trusted reward receipts without private grading access.',
    entrySignature: 'export function renderAdventure(ctx) { /* ctx.requestSaveCheckpoint, ctx.requestActivity */ }',
  }),
  Object.freeze({
    id: 'react' as const,
    name: 'React 19 (JSX + Hooks)',
    tagline: 'Persistent React world · components and hooks',
    description:
      'Render the named AdventureGame component with world state, activity requests, and checkpoint callbacks. World state persists across study activities and restarts.',
    entrySignature: 'export function AdventureGame({ state, actions }) { /* persistent RPG world */ }',
  }),
  Object.freeze({
    id: 'canvas2d' as const,
    name: 'HTML5 Canvas 2D',
    tagline: 'Persistent 2D world canvas · exploration and HUD',
    description:
      'Render a 2D overworld or dungeon on the runtime-owned high-DPI canvas. Trigger study activities cleanly without resetting exploration state.',
    entrySignature: 'export function renderAdventure(ctx) { /* ctx.canvas, ctx.g, ctx.onFrame */ }',
  }),
  Object.freeze({
    id: 'web_components' as const,
    name: 'Web Components (Shadow DOM)',
    tagline: 'Persistent custom element · scoped styles and lifecycle',
    description:
      'Mount one StudyAdventureElement for the whole adventure session. Subscribe via this.ctx and keep world progress cleanly separated from study grading.',
    entrySignature:
      'export class StudyAdventureElement extends HTMLElement { /* connectedCallback, disconnectedCallback */ }',
  }),
]);

export function isAdventureRuntimeCandidate(framework: unknown): framework is GameFrameworkId {
  return (
    framework === 'vanilla' ||
    framework === 'react' ||
    framework === 'canvas2d' ||
    framework === 'web_components'
  );
}

export function isAdventureFrameworkSupported(framework: unknown): framework is GameFrameworkId {
  return ADVENTURE_FRAMEWORKS.some((f) => f.id === framework);
}

export function getAdventureFrameworkContract(framework: GameFrameworkId) {
  if (!isAdventureFrameworkSupported(framework)) {
    throw new Error('This framework does not have a verified adventure adapter.');
  }
  if (framework === 'react') {
    return {
      entryFile: 'src/AdventureGame.jsx',
      signature: 'export function AdventureGame({ state, actions })',
      runtimeNotes: [
        'Import React and hooks from the existing bundled react runtime. Export named AdventureGame; do not create a second React root.',
        'state contains { version, worldRevision, phase, resumedFromSave, stateVersion, savedState, saveStatus, activity, pendingReceipts }. Use state.activity only when phase is an activity/review phase.',
        'actions provides { requestSaveCheckpoint(worldState, requestId?), requestActivity(options?, requestId?), submitAnswer(activityId, itemRevision, answer), requestFinishActivity(activityId), requestCancelActivity(activityId), acknowledgeReceipt(receiptId, requestId?), requestExit(requestId?) }.',
        'Keep world exploration mounted across study activities and resize. Never embed answer keys, expected answers, or mint rewards locally.',
      ],
    };
  }
  if (framework === 'web_components') {
    return {
      entryFile: 'src/StudyAdventureElement.js',
      signature: 'export class StudyAdventureElement extends HTMLElement',
      runtimeNotes: [
        'Export the named class extending HTMLElement; StudyVerse registers the reserved study-adventure-game tag once.',
        'The runtime assigns read-only this.ctx before connectedCallback. Subscribe with this.ctx.subscribe(listener) and clean up in disconnectedCallback.',
        'Persist world progress via this.ctx.requestSaveCheckpoint(worldState) and request study encounters via this.ctx.requestActivity().',
      ],
    };
  }
  return {
    entryFile: 'src/main.js',
    signature: 'export function renderAdventure(ctx)',
    runtimeNotes: [
      'Mount the persistent adventure world inside ctx.container once and return a synchronous cleanup function.',
      'ctx.getState() and ctx.subscribe(listener) expose host-approved world state, current activity projection, and pending reward receipts.',
      'Persist bounded world JSON (max 64 KiB, depth 16) using ctx.requestSaveCheckpoint(worldState). Request study encounters using ctx.requestActivity(options).',
      'Acknowledge delivered reward receipts using ctx.acknowledgeReceipt(receipt.activityId) after applying their presentation effects in world state.',
      ...(framework === 'canvas2d'
        ? [
            'The runtime owns ctx.canvas and ctx.g (CanvasRenderingContext2D); use ctx.getViewport(), ctx.onFrame, ctx.onPointer, ctx.onKey, and ctx.onResize.',
            'Pause movement input cleanly when ctx.getState().phase !== "world".',
          ]
        : []),
    ],
  };
}

export function isAdventureEntryPath(framework: GameFrameworkId, path: string): boolean {
  return (framework === 'react' ? /\.(js|jsx)$/i : /\.js$/i).test(path);
}

export function isAdventureSourcePath(framework: GameFrameworkId, path: string): boolean {
  return isAdventureEntryPath(framework, path) || /\.(css|json)$/i.test(path);
}
