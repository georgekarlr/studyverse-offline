import type {GameFrameworkInfo} from '../frameworkCompiler';
import type {GameFrameworkId} from '../../types/study';

/** A category-specific contract, not an additional web framework. */
export const SESSION_FRAMEWORKS:readonly GameFrameworkInfo[]=Object.freeze([
  Object.freeze({
    id:'vanilla' as const,
    name:'Vanilla JS with PlayCanvas',
    tagline:'Persistent session · PlayCanvas, accessible HTML and local packages',
    description:'Mount a game once with renderSession(ctx). Subscribe to current-item updates, submit revision-bound responses, and retain game state across the entire study session. StudyVerse owns grading, timing and records.',
    entrySignature:'export function renderSession(ctx) { /* ctx.subscribe, ctx.submit(answer, revision) */ }',
  }),
]);
/** Internal runtime candidates are tested before advertising authoring support. */
export function isSessionRuntimeCandidate(framework:unknown):framework is GameFrameworkId{
  return framework==='vanilla';
}
export function isSessionFrameworkSupported(framework:unknown):framework is GameFrameworkId{
  return SESSION_FRAMEWORKS.some(f=>f.id===framework);
}
export function getSessionFrameworkContract(framework:GameFrameworkId){
  if(!isSessionFrameworkSupported(framework))throw Error('Unsupported game framework. Only Vanilla JS is supported.');
  return {entryFile:'src/main.js',signature:'export function renderSession(ctx)',runtimeNotes:[
    'Mount the persistent game in ctx.container once; return a synchronous cleanup function.',
    'ctx.getState() and ctx.subscribe(listener) expose current-item public session state. subscribe immediately calls the listener and returns an unsubscribe function.',
    'Use ctx.subscribeClock(listener) for a countdown. It sends the current seconds or null immediately, then only changes. Timer ticks skip ctx.subscribe. Both subscriptions return cleanup functions.',
    'Submit only normalized learner responses with ctx.submit(answer, state.revision). Keep the revision captured by each input handler.',
    'ctx.previous(revision), ctx.next(revision), ctx.requestFinish(revision), ctx.requestExit(revision) and ctx.requestDefeatReview(revision) (continuous defeat review only) propose host actions. The host confirms completion and exit.',
    'StudyVerse owns the deadline, official grading and study records. No access to private grading keys, other queued items or storage.',
  ]};
}

export function isSessionEntryPath(framework:GameFrameworkId,path:string):boolean{return isSessionFrameworkSupported(framework)&&/\.js$/i.test(path);}
export function isSessionSourcePath(framework:GameFrameworkId,path:string):boolean{return isSessionEntryPath(framework,path)||/\.(css|json)$/i.test(path);}
