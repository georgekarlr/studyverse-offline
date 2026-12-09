import type {GameFrameworkInfo} from '../frameworkCompiler';
import type {GameFrameworkId} from '../../types/study';

/** A category-specific contract, not an additional web framework. */
export const SESSION_FRAMEWORKS:readonly GameFrameworkInfo[]=Object.freeze([
  Object.freeze({
    id:'vanilla' as const,
    name:'Vanilla JS (HTML / DOM)',
    tagline:'Persistent session · DOM, CSS and local rendering',
    description:'Mount a game once with renderSession(ctx). Subscribe to current-item updates, submit revision-bound responses, and retain game state across the entire study session. StudyVerse owns grading, timing and records.',
    entrySignature:'export function renderSession(ctx) { /* ctx.subscribe, ctx.submit(answer, revision) */ }',
  }),
  Object.freeze({id:'react' as const,name:'React 19 (JSX + Hooks)',tagline:'Persistent React root · components and hooks',description:'Render the named SessionGame component with current public state and revision-bound actions. Component state remains mounted across questions; StudyVerse owns grading, timing and records.',entrySignature:'export function SessionGame({ state, submit }) { /* persistent JSX */ }'}),
  Object.freeze({id:'canvas2d' as const,name:'HTML5 Canvas 2D',tagline:'Persistent canvas · animation and scoped input',description:'Draw on the same bounded high-DPI canvas across questions. Use session animation, pointer, keyboard and resize callbacks with revision-bound responses. StudyVerse owns grading, timing and records.',entrySignature:'export function renderSession(ctx) { /* ctx.canvas, ctx.g, ctx.onFrame */ }'}),
  Object.freeze({id:'web_components' as const,name:'Web Components (Shadow DOM)',tagline:'Persistent custom element · scoped styles and lifecycle',description:'Mount one StudySessionElement for the entire queue. Subscribe to public session updates through this.ctx and retain local element state across questions. StudyVerse owns grading, timing and records.',entrySignature:'export class StudySessionElement extends HTMLElement { /* connectedCallback, disconnectedCallback */ }'}),
]);
/** Internal runtime candidates are tested before advertising authoring support. */
export function isSessionRuntimeCandidate(framework:unknown):framework is GameFrameworkId{
  return framework==='vanilla'||framework==='react'||framework==='canvas2d'||framework==='web_components';
}
export function isSessionFrameworkSupported(framework:unknown):framework is GameFrameworkId{
  return SESSION_FRAMEWORKS.some(f=>f.id===framework);
}
export function getSessionFrameworkContract(framework:GameFrameworkId){
  if(!isSessionFrameworkSupported(framework))throw Error('This framework does not have a verified session adapter.');
  if(framework==='react')return {entryFile:'src/SessionGame.jsx',signature:'export function SessionGame({ state, submit, next, previous, requestFinish, requestExit, requestDefeatReview })',runtimeNotes:[
    'Import React and hooks from the existing bundled react runtime. Return JSX from the named SessionGame component; do not create a second React root.',
    'state is the current public snapshot. Keep gameplay hooks mounted across questions and use state.revision to update question controls without resetting timer-only updates.',
    'Use submit(answer, state.revision), next(revision), previous(revision), requestFinish(revision), requestExit(revision). Continuous encounter games may use requestDefeatReview(revision) for terminal defeat; the host confirms early Finish & Review without claiming a game victory. Capture the rendered revision in callbacks.',
    'Clean up effects, animation and listeners on unmount. StudyVerse owns grading, timing and records; no private keys or future items.',
  ]};
  if(framework==='web_components')return {entryFile:'src/StudySessionElement.js',signature:'export class StudySessionElement extends HTMLElement',runtimeNotes:[
    'Export the named class; StudyVerse registers the reserved study-session-game tag and creates one element for the session. Do not register that tag yourself or export the legacy StudyGameElement entry.',
    'The runtime assigns a read-only this.ctx before connectedCallback, not during the constructor. Use connectedCallback to attach Shadow DOM and subscribe to public session state with this.ctx.subscribe(listener). The subscription immediately receives current state and returns an unsubscribe function.',
    'Use this.ctx.getState() for a cloned current snapshot; capture state.revision in response and navigation handlers. Call this.ctx.submit(answer, state.revision), this.ctx.next(revision), this.ctx.previous(revision), this.ctx.requestFinish(revision), this.ctx.requestExit(revision), or this.ctx.requestDefeatReview(revision) for terminal defeat in continuous modes.',
    'Keep the element and gameplay state mounted across questions; update item controls only on revision changes. Preserve input on timer-only updates. Remove subscriptions, timers and listeners in disconnectedCallback.',
    'Use a style element in the shadow root or import a local CSS file as a string and assign it to style.textContent. Shadow DOM scopes styles, not security. The opaque iframe remains the security boundary; no private grading data, future items or storage.',
  ]};
  return {entryFile:'src/main.js',signature:'export function renderSession(ctx)',runtimeNotes:[
    'Mount the persistent game in ctx.container once; return a synchronous cleanup function.',
    'ctx.getState() and ctx.subscribe(listener) expose current-item public session state. subscribe immediately calls the listener and returns an unsubscribe function.',
    'Submit only normalized learner responses with ctx.submit(answer, state.revision). Keep the revision captured by each input handler.',
    'ctx.previous(revision), ctx.next(revision), ctx.requestFinish(revision), ctx.requestExit(revision) and ctx.requestDefeatReview(revision) (continuous defeat review only) propose host actions. The host confirms completion and exit.',
    'StudyVerse owns the deadline, official grading and study records. No access to private grading keys, other queued items or storage.',
    ...(framework==='canvas2d'?[
      'The runtime owns ctx.canvas and ctx.g (CanvasRenderingContext2D); do not replace the canvas or start another animation loop.',
      'ctx.getViewport() returns {width,height,pixelWidth,pixelHeight,scaleX,scaleY}. Draw in CSS pixels; backing dimensions are bounded. ctx.onResize(viewport => ...) fires immediately and on changes.',
      'ctx.onFrame((dt,elapsed) => ...) uses seconds, with dt clamped to 0.05. Keep gameplay independent of grading; do not promise a fixed frame rate.',
      'ctx.onPointer((x,y,info) => ...) provides CSS-pixel coordinates and {type,pointerId,pointerType,buttons,primary}; types are pointerdown, pointermove, pointerup, pointercancel. ctx.onKey((key,info) => ...) provides {pressed,repeat} while canvas has focus.',
      'Canvas callback registrations return unsubscribe functions. Use accessible DOM controls alongside the canvas and clean up subscriptions when done.',
    ]:[]),
  ]};
}

export function isSessionEntryPath(framework:GameFrameworkId,path:string):boolean{return (framework==='react'?/\.(js|jsx)$/i:/\.js$/i).test(path);}
export function isSessionSourcePath(framework:GameFrameworkId,path:string):boolean{return isSessionEntryPath(framework,path)||/\.(css|json)$/i.test(path);}
