import type {AnswerCheckMode} from '../../types/study';

/** Host-owned configuration constraints, not guest grading or completion authority. */
export type SessionProgression='standard'|'completion'|'mastery';
export interface SessionRequirements{
  readonly version:1;
  readonly progression:'continuous_only';
  readonly defaultMode:'completion'|'mastery';
}
export interface SessionSelection{
  readonly checkMode:AnswerCheckMode;
  readonly progression:SessionProgression;
}
export const BOSS_ARENA_REQUIREMENTS:Readonly<SessionRequirements>=Object.freeze({
  version:1,progression:'continuous_only',defaultMode:'completion',
});

/** Absence preserves the normal legacy session policy. Reject unknown keys/versions. */
export function validateSessionRequirements(value:unknown):SessionRequirements|undefined{
  if(value===undefined)return undefined;
  if(value===null||typeof value!=='object'||Array.isArray(value)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error('Invalid session requirements.');
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==3||!['version','progression','defaultMode'].every(k=>Object.hasOwn(r,k))||
    r.version!==1||r.progression!=='continuous_only'||(r.defaultMode!=='completion'&&r.defaultMode!=='mastery'))
    throw Error('Invalid session requirements.');
  return Object.freeze({version:1,progression:'continuous_only',defaultMode:r.defaultMode});
}

/** Resolve UI preferences before a run is mounted. Keep checking preference separate. */
export function resolveSessionSelection(requirements:SessionRequirements|undefined,preferred:SessionSelection):SessionSelection{
  const required=validateSessionRequirements(requirements);
  const progression=required&&preferred.progression==='standard'?required.defaultMode:preferred.progression;
  const resolved:SessionSelection={progression,checkMode:progression==='standard'?preferred.checkMode:'after_answering'};
  assertSessionSelection(required,resolved);
  return resolved;
}

/** Final launch validation never silently repairs an explicit incompatible request. */
export function assertSessionSelection(requirements:SessionRequirements|undefined,selection:SessionSelection):void{
  const required=validateSessionRequirements(requirements);
  if(selection.checkMode!=='after_answering'&&selection.checkMode!=='review_at_end')throw Error('Invalid session configuration.');
  if(selection.progression!=='standard'&&selection.progression!=='completion'&&selection.progression!=='mastery')throw Error('Invalid session progression.');
  if(required&&selection.progression==='standard')throw Error('This game requires Continuous Completion or Mastery. Reopen Configure Study Session.');
  if(selection.progression!=='standard'&&selection.checkMode!=='after_answering')throw Error('Continuous encounters require immediate checking.');
}

/** Host boundary: the absence of encounterMode represents normal; an explicit
 * unknown, null or 'standard' encounterMode is malformed, not an alias. */
export function assertSessionLaunchSelection(requirements:SessionRequirements|undefined,config:{checkMode:AnswerCheckMode;encounterMode?:'completion'|'mastery'}):void{
  const mode=config.encounterMode;
  if(mode!==undefined&&mode!=='completion'&&mode!=='mastery')throw Error('Invalid session progression.');
  assertSessionSelection(requirements,{checkMode:config.checkMode,progression:mode===undefined?'standard':mode});
}
