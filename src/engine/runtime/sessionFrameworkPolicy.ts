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
]);
/** Internal runtime candidates are tested before advertising authoring support. */
export function isSessionRuntimeCandidate(framework:unknown):framework is 'vanilla'|'react'{
  return framework==='vanilla'||framework==='react';
}
export function isSessionFrameworkSupported(framework:unknown):framework is GameFrameworkId{
  return SESSION_FRAMEWORKS.some(f=>f.id===framework);
}
export function getSessionFrameworkContract(framework:GameFrameworkId){
  if(!isSessionFrameworkSupported(framework))throw Error('This framework does not have a verified session adapter.');
  return {entryFile:'src/main.js',signature:'export function renderSession(ctx)',runtimeNotes:[
    'Mount the persistent game in ctx.container once; return a synchronous cleanup function.',
    'ctx.getState() and ctx.subscribe(listener) expose current-item public session state. subscribe immediately calls the listener and returns an unsubscribe function.',
    'Submit only normalized learner responses with ctx.submit(answer, state.revision). Keep the revision captured by each input handler.',
    'ctx.previous(revision), ctx.next(revision), ctx.requestFinish(revision), ctx.requestExit(revision) propose host actions. The host confirms completion and exit.',
    'StudyVerse owns the deadline, official grading and study records. No access to private grading keys, other queued items or storage.',
  ]};
}
