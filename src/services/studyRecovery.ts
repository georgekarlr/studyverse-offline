import { validStudyPlatform } from '../engine/studyPlatform';
import {immutableSessionQueue} from '../engine/runtime/immutableSessionQueue';
import type { ProjectAssetSaveToken, StudyRepository } from '../persistence/repository';
import { isReservedMarketplaceModuleId } from '../marketplace/managedLifecycle';
import {
  deleteRecoveryCheckpoint,
  getRecoveryCheckpoint,
  putRecoveryCheckpoint,
  putOwnedRecoveryCheckpoint,
  type RecoveryCheckpoint,
} from '../persistence/recoveryStore';
import { getDefaultUnansweredResult, type EvaluatedSessionAttempt } from '../engine/studySessionHelpers';
import { evaluateStudyItem } from '../engine/evaluator';
import {
  SESSION_CONTROLLER_SNAPSHOT_VERSION,
  type SessionCompletion,
  type SessionControllerSnapshot,
} from '../engine/runtime/sessionController';
import {
  isActiveStudyItemType,
  type AdventureLaunchConfig,
  type CanonicalStudyItem,
  type EvaluationResult,
  type GameModuleRecord,
  type IndependentLaunchConfig,
  type LearnerAnswer,
  type PracticeLaunchConfig,
  type StudyQueueItem,
} from '../types/study';
import { CanonicalStudyItemSchema } from '../engine/schemas';

export const STUDY_RECOVERY_SCHEMA_VERSION = 1 as const;

export interface PinnedModuleRevision {
  moduleId: string;
  name: string;
  updatedAt: string;
  sourceRevision: string | null;
  assetRevision: string | null;
}

export interface StandardStudyCheckpointState {
  sessionId: string;
  round: number;
  config: PracticeLaunchConfig;
  initialQueue: StudyQueueItem[];
  queue: StudyQueueItem[];
  currentIdx: number;
  pageIdx: number;
  savedAnswers: Record<string, LearnerAnswer>;
  checkedResults: Record<string, EvaluationResult>;
  retryCounts: Record<string, number>;
  reviewQueue: StudyQueueItem[];
  startedAt: string;
  timerDeadlineMs: number | null;
  lastClockWallMs: number;
  pinnedModules: Record<string, PinnedModuleRevision>;
  finished: boolean;
  timedOut: boolean;
  finalAttempts?: EvaluatedSessionAttempt[];
  completionId: string;
  savedToLedger: boolean;
}

export interface SessionStudyCheckpointState {
  sessionId: string;
  round: number;
  config: PracticeLaunchConfig;
  moduleId: string;
  moduleName: string;
  pinnedModule: PinnedModuleRevision;
  startedAt: string;
  controllerSnapshot: SessionControllerSnapshot;
  pendingCompletion: SessionCompletion | null;
  completionId: string;
  savedToLedger: boolean;
}

export interface AdventureRunCheckpointState {
  runId: string;
  config: AdventureLaunchConfig;
  moduleId: string;
  moduleName: string;
  pinnedLaunchToken: string;
  startedAt: string;
}

export interface IndependentRunCheckpointState {
  runId: string;
  config: IndependentLaunchConfig;
  moduleId: string;
  moduleName: string;
  pinnedLaunchToken: string;
  startedAt: string;
}

export type AnyStudyRunRecovery =
  | {
      kind: 'standard_study';
      checkpoint: RecoveryCheckpoint<StandardStudyCheckpointState>;
    }
  | {
      kind: 'session_study';
      checkpoint: RecoveryCheckpoint<SessionStudyCheckpointState>;
    };

/** A view owns its revision; never adopt a newer revision implicitly on conflict.
 * The save callback receives an owned detached snapshot, never the caller's state.
 * Serialize snapshots within the live view so rapid transitions and review rounds
 * cannot race their own expected-revision updates. */
export interface RevisionedStudyCheckpointWriter<T> {
  write(state: T): Promise<void>;
  discard(): Promise<void>;
}
export function createRevisionedStudyCheckpointWriter<T>(
  initialRevision: number,
  save: (state: T, expectedRevision: number) => Promise<RecoveryCheckpoint<T>>,
  remove: (expectedRevision:number)=>Promise<void>,
  capture:(state:T)=>T=structuredClone
): RevisionedStudyCheckpointWriter<T> {
  let revision = initialRevision;
  let tail: Promise<void> = Promise.resolve();
  let closing:Promise<void>|null=null;
  let discarded=false;
  return {
    write(state) {
      if(discarded)return Promise.resolve();
      if(closing)return closing;
      const snapshot = capture(state);
      const next = tail.catch(() => undefined).then(async () => {
        if (typeof indexedDB === 'undefined') throw new Error('Durable recovery storage is unavailable.');
        const saved = await save(snapshot, revision);
        revision = saved.revision;
      });
      tail = next;
      return next;
    },
    discard(){
      if(discarded)return Promise.resolve();
      if(closing)return closing;
      // Drain already accepted writes and fence all later callbacks immediately.
      // A stale view cannot delete a newer window's revision.
      closing=tail.catch(()=>undefined).then(async()=>{
        await remove(revision);
        discarded=true;
      }).finally(()=>{closing=null;});
      return closing;
    },
  };
}

/** Round-owned immutable queues can be shared; all mutable answers and config
 * fields are still synchronously detached at the accepted write boundary. */
export function captureSessionStudyCheckpoint(state:SessionStudyCheckpointState):SessionStudyCheckpointState{
  const configQueue=immutableSessionQueue(state.config.queue),controllerQueue=immutableSessionQueue(state.controllerSnapshot.queue);
  const snapshot=structuredClone({...state,config:{...state.config,queue:[]},controllerSnapshot:{...state.controllerSnapshot,queue:[]}});
  return {...snapshot,config:{...snapshot.config,queue:configQueue},controllerSnapshot:{...snapshot.controllerSnapshot,queue:controllerQueue}};
}

export function makeStudyCompletionId(sessionId: string, round: number): string {
  return `${sessionId}:r${Math.max(1, Math.floor(round))}`;
}

export function capturePinnedModuleRevision(
  repo: StudyRepository,
  mod: Pick<GameModuleRecord, 'id' | 'name' | 'updated_at'>
): PinnedModuleRevision {
  const token = repo.getProjectAssetSaveToken(mod.id);
  return {
    moduleId: mod.id,
    name: mod.name,
    updatedAt: mod.updated_at,
    sourceRevision: token?.sourceSignature ?? null,
    assetRevision: token?.assetRevision ?? token?.universalRevision ?? null,
  };
}

export function matchesPinnedRevision(pinned: PinnedModuleRevision, token: ProjectAssetSaveToken | null): boolean {
  // Managed modules are pinned by generation in their module ID, outside ordinary project storage.
  if (!token) return isReservedMarketplaceModuleId(pinned.moduleId) &&
    pinned.sourceRevision === null && pinned.assetRevision === null;
  return token.moduleId === pinned.moduleId && token.sourceSignature === pinned.sourceRevision &&
    (token.assetRevision ?? token.universalRevision ?? null) === pinned.assetRevision;
}

export function findChangedPinnedModules(
  repo: StudyRepository,
  pinnedModules: Record<string, PinnedModuleRevision>,
  queuedModuleIds: readonly string[],
  owner?:string
): PinnedModuleRevision[] {
  const checked = new Set<string>();
  const changed: PinnedModuleRevision[] = [];
  const catalog = new Map(repo.getGameModuleCatalog().modules.map((m) => [m.id, m]));
  for (const modId of queuedModuleIds) {
    if (!modId || modId === 'standard' || checked.has(modId)) continue;
    checked.add(modId);
    const pinned = pinnedModules[modId];
    if (!pinned) continue;
    const currentMod = owner&&isReservedMarketplaceModuleId(modId)?repo.getManagedLaunchProjection(owner,modId):catalog.get(modId);
    const currentToken = repo.getProjectAssetSaveToken(modId);
    const currentUpdatedAt = currentMod?.updated_at;
    if (
      !currentMod ||
      !currentMod.installed ||
      currentUpdatedAt !== pinned.updatedAt ||
      !matchesPinnedRevision(pinned, currentToken)
    ) {
      changed.push(pinned);
    }
  }
  return changed;
}

export function isPinnedSessionModuleStillCompatible(
  repo: StudyRepository,
  pinned: PinnedModuleRevision,
  owner?:string
): boolean {
  const current = owner && isReservedMarketplaceModuleId(pinned.moduleId)
    ? repo.getManagedLaunchProjection(owner, pinned.moduleId)
    : repo.getInstalledSessionMetadata(pinned.moduleId);
  return !!current?.installed && current.updated_at === pinned.updatedAt &&
    matchesPinnedRevision(pinned, repo.getProjectAssetSaveToken(pinned.moduleId));
}

/**
 * Computes remaining countdown seconds conservatively against wall clock shifts.
 * Suspension counts toward elapsed time; backward system clock changes grant 0 extra time.
 */
export function computeRemainingAndAdjustDeadline(params: {
  nowMs: number;
  lastWallMs: number;
  deadlineMs: number;
}): { remainingSeconds: number; deadlineMs: number; lastWallMs: number } {
  const { nowMs, lastWallMs } = params;
  let { deadlineMs } = params;
  if (nowMs < lastWallMs) {
    deadlineMs -= lastWallMs - nowMs;
  }
  const remainingSeconds = Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
  return {
    remainingSeconds,
    deadlineMs,
    lastWallMs: nowMs,
  };
}

// Recovery is untrusted local input. Validate before a player uses any nested
// field, while allowing incomplete answers saved by the Standard editor.
function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function textId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function validDate(value: unknown): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
function intAtLeast(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}
function finiteNonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(v => typeof v === 'string');
}
function optionalBool(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}
function validQueue(value: unknown, allowEmpty = false): value is StudyQueueItem[] {
  if (!Array.isArray(value) || (!allowEmpty && !value.length)) return false;
  const keys = new Set<string>();
  for (const entry of value) {
    if (!plainRecord(entry) || !textId(entry.queueKey) || keys.has(entry.queueKey) ||
        !textId(entry.studySetId) || typeof entry.studySetTitle !== 'string' ||
        typeof entry.included !== 'boolean' || !textId(entry.moduleId) ||
        !plainRecord(entry.item)) return false;
    const item = entry.item;
    if (!textId(item.id) || item.study_set_id !== entry.studySetId ||
        !intAtLeast(item.position, 0) || !validDate(item.created_at) ||
        !validDate(item.updated_at)) return false;
    const checked = CanonicalStudyItemSchema.safeParse(item.data);
    if (!checked.success || item.item_type !== checked.data.item_type ||
        !isActiveStudyItemType(checked.data.item_type)) return false;
    keys.add(entry.queueKey);
  }
  return true;
}
function validCheckMode(value: unknown): boolean {
  return value === 'after_answering' || value === 'review_at_end';
}
function validPracticeConfig(value: unknown): value is PracticeLaunchConfig {
  if (!plainRecord(value)) return false;
  return ['flashcard_review','standard_practice','mixed_practice','review_incorrect','by_item_type','custom'].some(m => m === value.mode) &&
    (value.platform === undefined || validStudyPlatform(value.platform)) &&
    validQueue(value.queue) && typeof value.shuffle === 'boolean' &&
    (value.layout === 'one_at_a_time' || value.layout === 'paper_mode') &&
    intAtLeast(value.itemsPerPage, 1) && validCheckMode(value.checkMode) &&
    typeof value.timerEnabled === 'boolean' && intAtLeast(value.timerSeconds, value.timerEnabled ? 1 : 0) &&
    value.timerSeconds <= Number.MAX_SAFE_INTEGER / 1000 &&
    optionalBool(value.showCorrectAnswer) && optionalBool(value.repeatIncorrect) &&
    (value.sessionModuleId === undefined || textId(value.sessionModuleId)) &&
    (value.encounterMode === undefined || value.encounterMode === 'completion' || value.encounterMode === 'mastery');
}
function validAnswer(value: unknown): value is LearnerAnswer {
  if (!plainRecord(value)) return false;
  switch (value.kind) {
    case 'flashcard': return typeof value.reviewed === 'boolean';
    case 'single_choice': return typeof value.choiceId === 'string';
    case 'multiple_select': return stringArray(value.choiceIds);
    case 'exact_text': return stringArray(value.answers);
    case 'matching_pairs': return Array.isArray(value.pairs) &&
      value.pairs.every(pair => plainRecord(pair) && typeof pair.left === 'string' && typeof pair.right === 'string');
    case 'sequence_order': return stringArray(value.order);
    default: return false;
  }
}
function validResult(value: unknown): value is EvaluationResult {
  if (!plainRecord(value) || typeof value.valid !== 'boolean' ||
      typeof value.isCorrect !== 'boolean' || typeof value.isCompletionOnly !== 'boolean' ||
      !finiteNonnegative(value.score) || value.score > 1 ||
      typeof value.feedback !== 'string' || typeof value.correctAnswerDisplay !== 'string' ||
      (value.explanation !== undefined && typeof value.explanation !== 'string')) return false;
  if (value.details !== undefined) {
    if (!plainRecord(value.details)) return false;
    const d = value.details;
    if ((d.correctCount !== undefined && !intAtLeast(d.correctCount, 0)) ||
        (d.totalCount !== undefined && !intAtLeast(d.totalCount, 0)) ||
        (d.missedIds !== undefined && !stringArray(d.missedIds)) ||
        (d.incorrectIds !== undefined && !stringArray(d.incorrectIds))) return false;
  }
  return true;
}
function validKeyedMap(value: unknown, keys: Set<string>, validate: (v: unknown) => boolean): boolean {
  return plainRecord(value) && Object.entries(value).every(([key, item]) => keys.has(key) && validate(item));
}
function validPinned(value: unknown): value is PinnedModuleRevision {
  return plainRecord(value) && textId(value.moduleId) && typeof value.name === 'string' &&
    typeof value.updatedAt === 'string' && (value.sourceRevision === null || textId(value.sourceRevision)) &&
    (value.assetRevision === null || textId(value.assetRevision));
}
// Use the pinned question, not a question embedded in a completion record,
// to validate recovered progress. Partial Standard answers remain supported.
function sameQuestion(a:StudyQueueItem,b:StudyQueueItem):boolean {
  return a.queueKey===b.queueKey && a.studySetId===b.studySetId &&
    a.item.id===b.item.id && JSON.stringify(a.item.data)===JSON.stringify(b.item.data);
}
function queueSubset(queue:StudyQueueItem[],base:StudyQueueItem[]):boolean {
  const byKey=new Map(base.map(q=>[q.queueKey,q]));
  return queue.every(q=>{
    const source=byKey.get(q.queueKey);
    return !!source && q.included && source.included && sameQuestion(q,source);
  });
}
function validAnswerForItem(item:CanonicalStudyItem,raw:unknown):raw is LearnerAnswer {
  if(!validAnswer(raw))return false;
  const unique=(ids:string[])=>new Set(ids).size===ids.length;
  switch(item.item_type){
    case 'flashcard':return raw.kind==='flashcard';
    case 'multiple_choice':return raw.kind==='single_choice' &&
      (raw.choiceId==='' || item.content.options.some(o=>o.id===raw.choiceId));
    case 'multiple_select':return raw.kind==='multiple_select' && unique(raw.choiceIds) &&
      raw.choiceIds.every(id=>item.content.options.some(o=>o.id===id));
    case 'short_answer':return raw.kind==='exact_text' && raw.answers.length<=1;
    case 'fill_blank':return raw.kind==='exact_text' && raw.answers.length<=item.content.blanks.length;
    case 'matching':return raw.kind==='matching_pairs' &&
      unique(raw.pairs.map(p=>p.left)) && unique(raw.pairs.map(p=>p.right)) &&
      raw.pairs.every(p=>item.content.left.some(x=>x.id===p.left) && item.content.right.some(x=>x.id===p.right));
    case 'ordering':return raw.kind==='sequence_order' && unique(raw.order) &&
      raw.order.every(id=>item.content.choices.some(x=>x.id===id));
    default:return false;
  }
}
function sameGrade(a:EvaluationResult,b:EvaluationResult):boolean {
  return a.valid===b.valid && a.isCorrect===b.isCorrect &&
    a.isCompletionOnly===b.isCompletionOnly && Math.abs(a.score-b.score)<1e-9;
}
function resultMatchesAnswer(item:CanonicalStudyItem,result:EvaluationResult,answer:LearnerAnswer|null):boolean {
  try {
    if(answer===null)return sameGrade(result,getDefaultUnansweredResult(item));
    if(!validAnswerForItem(item,answer))return false;
    const expected=evaluateStudyItem(item,answer);
    return sameGrade(result,expected.valid?expected:{...expected,isCorrect:false,score:0});
  }catch{return false;}
}
function validResponseMaps(queue:StudyQueueItem[],answers:unknown,results:unknown):boolean {
  if(!plainRecord(answers)||!plainRecord(results))return false;
  const byKey=new Map(queue.map(q=>[q.queueKey,q]));
  for(const [key,answer] of Object.entries(answers)){
    const q=byKey.get(key);
    if(!q||!validAnswerForItem(q.item.data,answer))return false;
  }
  for(const [key,result] of Object.entries(results)){
    const q=byKey.get(key),answer=answers[key];
    if(!q||!validResult(result)||!result.valid||!validAnswerForItem(q.item.data,answer)||
       !resultMatchesAnswer(q.item.data,result,answer))return false;
  }
  return true;
}
function validAttempts(value: unknown, queue:StudyQueueItem[], answers:unknown, requireAll=false): boolean {
  if (!Array.isArray(value)||!plainRecord(answers)||(requireAll&&value.length!==queue.length)) return false;
  const byKey=new Map(queue.map(q=>[q.queueKey,q]));
  const seen = new Set<string>();
  for (const a of value) {
    if (!plainRecord(a) || !validQueue([a.entry]) || typeof a.usedModuleName !== 'string' ||
        !validResult(a.result) || (a.answer !== null && !validAnswer(a.answer))) return false;
    const entry = a.entry as StudyQueueItem, source=byKey.get(entry.queueKey);
    if (!source || seen.has(entry.queueKey) || !sameQuestion(entry,source)) return false;
    if(JSON.stringify(a.answer)!==JSON.stringify(answers[entry.queueKey]??null) ||
       !resultMatchesAnswer(source.item.data,a.result,a.answer as LearnerAnswer|null))return false;
    seen.add(entry.queueKey);
  }
  return true;
}
function validCompletionId(value: unknown, sessionId: string): boolean {
  return textId(value) && value.startsWith(sessionId + ':') && value.length <= 256;
}

export function isValidStandardStudyState(raw: unknown): raw is StandardStudyCheckpointState {
  if (!plainRecord(raw)) return false;
  const s = raw;
  if (!textId(s.sessionId) || !intAtLeast(s.round, 1) || !validPracticeConfig(s.config) ||
      !validQueue(s.initialQueue) || !validQueue(s.queue) || !validQueue(s.reviewQueue, true) ||
      !intAtLeast(s.currentIdx, 0) || s.currentIdx >= s.queue.length ||
      !intAtLeast(s.pageIdx, 0) || s.pageIdx >= Math.ceil(s.queue.length / s.config.itemsPerPage) ||
      !validDate(s.startedAt) || !validCompletionId(s.completionId, s.sessionId) ||
      typeof s.finished !== 'boolean' || typeof s.timedOut !== 'boolean' ||
      typeof s.savedToLedger !== 'boolean' || !finiteNonnegative(s.lastClockWallMs) ||
      (s.config.timerEnabled ? !finiteNonnegative(s.timerDeadlineMs) : s.timerDeadlineMs !== null) ||
      !plainRecord(s.pinnedModules) ||
      !Object.entries(s.pinnedModules).every(([id, value]) => validPinned(value) && value.moduleId === id)) return false;
  const keys = new Set(s.queue.map(q => q.queueKey));
  if(!queueSubset(s.initialQueue,s.config.queue)||!queueSubset(s.queue,s.initialQueue)||
     !queueSubset(s.reviewQueue,s.queue)||
     !validResponseMaps(s.queue,s.savedAnswers,s.checkedResults)||
     !validKeyedMap(s.retryCounts,keys,v=>intAtLeast(v,0)) ||
     (s.savedToLedger&&!s.finished) || (s.timedOut&&!s.finished))return false;
  if(s.config.checkMode==='review_at_end' && Object.keys(s.checkedResults as object).length)return false;
  return s.finished
    ? validAttempts(s.finalAttempts,s.queue,s.savedAnswers,true)
    : s.finalAttempts===undefined || (Array.isArray(s.finalAttempts)&&s.finalAttempts.length===0);
}

export function isValidSessionStudyState(raw: unknown): raw is SessionStudyCheckpointState {
  if (!plainRecord(raw)) return false;
  const s = raw;
  if (!textId(s.sessionId) || !intAtLeast(s.round, 1) || !validPracticeConfig(s.config) ||
      !textId(s.moduleId) || typeof s.moduleName !== 'string' ||
      !validPinned(s.pinnedModule) || s.pinnedModule.moduleId !== s.moduleId ||
      s.config.sessionModuleId !== s.moduleId || !validDate(s.startedAt) ||
      !validCompletionId(s.completionId, s.sessionId) || typeof s.savedToLedger !== 'boolean' ||
      !plainRecord(s.controllerSnapshot)) return false;
  const c = s.controllerSnapshot;
  if (c.version !== SESSION_CONTROLLER_SNAPSHOT_VERSION || !validQueue(c.queue) ||
      !Array.isArray(c.supportedTypes) || !c.supportedTypes.length ||
      !c.supportedTypes.every(v => typeof v === 'string' && isActiveStudyItemType(v)) ||
      !textId(c.moduleName) || !validCheckMode(c.checkMode) ||
      c.checkMode !== s.config.checkMode || !optionalBool(c.showCorrectAnswer) ||
      !optionalBool(c.repeatIncorrect) ||
      (c.encounterMode !== undefined && c.encounterMode !== 'completion' && c.encounterMode !== 'mastery') ||
      !intAtLeast(c.index, 0) || c.index >= c.queue.length || !intAtLeast(c.revision, 0) ||
      (c.phase !== 'active' && c.phase !== 'finished') ||
      !intAtLeast(c.pass, 1) || !intAtLeast(c.attemptCount, 0) ||
      !Array.isArray(c.passQueue) || !c.passQueue.length ||
      !c.passQueue.every(i => intAtLeast(i, 0) && i < (c.queue as StudyQueueItem[]).length) ||
      !intAtLeast(c.passPosition, 0) || c.passPosition >= c.passQueue.length ||
      typeof c.currentAccepted !== 'boolean' || typeof c.paused !== 'boolean' ||
      typeof c.defeatPending !== 'boolean' || !finiteNonnegative(c.savedAtWallMs) ||
      (c.remainingMs !== null && !finiteNonnegative(c.remainingMs)) ||
      (c.timerSeconds !== undefined && !intAtLeast(c.timerSeconds, 1))) return false;
  const keys = new Set(c.queue.map(q => q.queueKey));
  if (!queueSubset(c.queue,s.config.queue) ||
      !c.queue.every(q=>(c.supportedTypes as unknown[]).includes(q.item.item_type)) ||
      !validResponseMaps(c.queue,c.answers,c.results) ||
      !validKeyedMap(c.firstResults, keys, v=>validResult(v)&&v.valid) || !stringArray(c.reopened) ||
      !c.reopened.every(key => keys.has(key) && Object.hasOwn(c.answers as object,key)) ||
      new Set(c.passQueue).size!==c.passQueue.length ||
      (c.encounterMode!==undefined && c.passQueue[c.passPosition]!==c.index) ||
      (c.timerSeconds===undefined ? c.remainingMs!==null :
        typeof c.remainingMs!=='number'||c.remainingMs>(c.timerSeconds as number)*1000)) return false;
  // New snapshots retain the actual first accepted answer. Older snapshots may
  // lack evidence for earlier passes; do not fabricate it from a later answer.
  if(c.firstAnswers!==undefined){
    if(!plainRecord(c.firstAnswers)||!plainRecord(c.firstResults))return false;
    const byKey=new Map(c.queue.map(q=>[q.queueKey,q]));
    for(const [key,answer] of Object.entries(c.firstAnswers)){
      const entry=byKey.get(key),result=c.firstResults[key];
      if(!entry||!validAnswerForItem(entry.item.data,answer)||!validResult(result)||
         !result.valid||!resultMatchesAnswer(entry.item.data,result,answer))return false;
    }
  }
  if(c.checkMode==='review_at_end'&&Object.keys(c.results as object).length)return false;
  if(c.checkMode==='after_answering'&&Object.keys(c.answers as object).length!==Object.keys(c.results as object).length)return false;
  if(s.savedToLedger&&s.pendingCompletion===null)return false;
  if (s.pendingCompletion !== null) {
    const p = s.pendingCompletion;
    if (!plainRecord(p) || !['completed','timeout','defeat'].some(reason => reason === p.reason) ||
        !validAttempts(p.attempts,c.queue,c.answers,true) || !validAttempts(p.recordable,c.queue,c.answers)) return false;
    const answered=Object.keys(c.answers as object).length;
    if((p.recordable as unknown[]).length !== (c.checkMode==='review_at_end'?c.queue.length:answered))return false;
    if(c.checkMode==='after_answering' && (p.recordable as Array<{answer:unknown}>).some(a=>a.answer===null))return false;
    if (p.encounter !== undefined && (!plainRecord(p.encounter) ||
        (p.encounter.mode !== 'completion' && p.encounter.mode !== 'mastery') ||
        typeof p.encounter.eligible !== 'boolean' || typeof p.encounter.perfect !== 'boolean' ||
        !intAtLeast(p.encounter.pass, 1) || !intAtLeast(p.encounter.attemptCount, 0))) return false;
  }
  return true;
}

function validRunBase(raw: unknown): raw is Record<string, unknown> {
  return plainRecord(raw) && textId(raw.runId) && textId(raw.moduleId) &&
    typeof raw.moduleName === 'string' && textId(raw.pinnedLaunchToken) &&
    validDate(raw.startedAt) && plainRecord(raw.config) && raw.config.moduleId === raw.moduleId &&
    typeof raw.config.resumeFromSave === 'boolean' && typeof raw.config.resetExistingSave === 'boolean' &&
    (raw.config.expectedSaveRevision === undefined || raw.config.expectedSaveRevision === null ||
      intAtLeast(raw.config.expectedSaveRevision, 0));
}
export function isValidAdventureRunState(raw: unknown): raw is AdventureRunCheckpointState {
  return validRunBase(raw) && plainRecord(raw.config) && stringArray(raw.config.selectedSetIds) &&
    validCheckMode(raw.config.checkMode);
}
export function isValidIndependentRunState(raw: unknown): raw is IndependentRunCheckpointState {
  return validRunBase(raw) && plainRecord(raw.config) && raw.config.integrationType === 'independent' &&
    typeof raw.config.allowSave === 'boolean';
}

export async function saveStandardStudyCheckpoint(
  ownerId: string,
  state: StandardStudyCheckpointState,
  expectedRevision?: number
): Promise<RecoveryCheckpoint<StandardStudyCheckpointState>> {
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'standard_study',
    activityId: state.sessionId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
    expectedRevision,
  });
}

export async function saveSessionStudyCheckpoint(
  ownerId: string,
  state: SessionStudyCheckpointState,
  expectedRevision?: number,
  ownership: 'copy'|'writer-owned' = 'copy'
): Promise<RecoveryCheckpoint<SessionStudyCheckpointState>> {
  const put = ownership === 'writer-owned' ? putOwnedRecoveryCheckpoint : putRecoveryCheckpoint;
  return put({
    ownerId,
    activityType: 'session_study',
    activityId: state.sessionId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
    expectedRevision,
  });
}

export async function saveAdventureRunCheckpoint(
  ownerId: string,
  state: AdventureRunCheckpointState,
  expectedRevision = 0
): Promise<RecoveryCheckpoint<AdventureRunCheckpointState>> {
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'adventure_run',
    activityId: state.runId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
    expectedRevision,
  });
}

export async function saveIndependentRunCheckpoint(
  ownerId: string,
  state: IndependentRunCheckpointState,
  expectedRevision = 0
): Promise<RecoveryCheckpoint<IndependentRunCheckpointState>> {
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'independent_run',
    activityId: state.runId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
    expectedRevision,
  });
}

export async function loadAnyStudySessionCheckpoint(
  ownerId: string,
  sessionId: string
): Promise<{ status: 'found'; recovery: AnyStudyRunRecovery } | { status: 'missing' } | { status: 'corrupt' }> {
  const [standardRead, sessionRead] = await Promise.allSettled([
    getRecoveryCheckpoint<unknown>(ownerId, 'standard_study', sessionId),
    getRecoveryCheckpoint<unknown>(ownerId, 'session_study', sessionId),
  ]);
  if (standardRead.status === 'rejected' || sessionRead.status === 'rejected') {
    return { status: 'corrupt' };
  }
  const standard = standardRead.value, session = sessionRead.value;
  const validCandidates: AnyStudyRunRecovery[] = [];
  let sawCorrupt = false;
  if (session) {
    if (
      session.schemaVersion === STUDY_RECOVERY_SCHEMA_VERSION &&
      isValidSessionStudyState(session.state) && session.state.sessionId === sessionId
    ) {
      validCandidates.push({
        kind: 'session_study',
        checkpoint: session as RecoveryCheckpoint<SessionStudyCheckpointState>,
      });
    } else {
      sawCorrupt = true;
    }
  }
  if (standard) {
    if (
      standard.schemaVersion === STUDY_RECOVERY_SCHEMA_VERSION &&
      isValidStandardStudyState(standard.state) && standard.state.sessionId === sessionId
    ) {
      validCandidates.push({
        kind: 'standard_study',
        checkpoint: standard as RecoveryCheckpoint<StandardStudyCheckpointState>,
      });
    } else {
      sawCorrupt = true;
    }
  }
  if (validCandidates.length > 0) {
    validCandidates.sort((a, b) => b.checkpoint.updatedAt - a.checkpoint.updatedAt);
    return { status: 'found', recovery: validCandidates[0] };
  }
  return sawCorrupt ? { status: 'corrupt' } : { status: 'missing' };
}

export async function discardStudySessionCheckpoints(
  ownerId: string,
  sessionId: string
): Promise<void> {
  await Promise.allSettled([
    deleteRecoveryCheckpoint(ownerId, 'standard_study', sessionId),
    deleteRecoveryCheckpoint(ownerId, 'session_study', sessionId),
  ]);
}

export interface StudySetDraftCheckpointState {
  studySetId: string;
  baselineUpdatedAt: string;
  snapshot: {
    title: string;
    description: string;
    subject: string;
    tagsInput: string;
    items: Array<{ localKey: string; id?: string; data: CanonicalStudyItem }>;
  };
  selectedIndex: number;
  editorMode: 'visual' | 'json';
  jsonText: string;
  jsonError: string | null;
  mobileTab: 'items' | 'edit' | 'preview';
  scrollTop?: number;
  savedAt: string;
}

export function sanitizeStudySetDraftCheckpointState(
  raw: unknown,
  expectedSetId: string
): StudySetDraftCheckpointState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<StudySetDraftCheckpointState>;
  if (
    s.studySetId !== expectedSetId ||
    typeof s.baselineUpdatedAt !== 'string' ||
    !s.snapshot ||
    typeof s.snapshot.title !== 'string' ||
    typeof s.snapshot.description !== 'string' ||
    typeof s.snapshot.subject !== 'string' ||
    typeof s.snapshot.tagsInput !== 'string' ||
    !Array.isArray(s.snapshot.items) ||
    typeof s.savedAt !== 'string'
  ) {
    return null;
  }

  const validItems: Array<{ localKey: string; id?: string; data: CanonicalStudyItem }> = [];
  for (let i = 0; i < s.snapshot.items.length; i++) {
    const entry = s.snapshot.items[i];
    if (!entry || typeof entry !== 'object') return null;
    const checked = CanonicalStudyItemSchema.safeParse(entry.data);
    if (!checked.success || !isActiveStudyItemType(checked.data.item_type) ||
        !textId(entry.localKey) || (entry.id !== undefined && !textId(entry.id))) return null;
    validItems.push({
      localKey:
        typeof entry.localKey === 'string' && entry.localKey.trim()
          ? entry.localKey
          : `rec_${i}_${Date.now().toString(36)}`,
      ...(typeof entry.id === 'string' && entry.id.trim() ? { id: entry.id } : {}),
      data: checked.data,
    });
  }

  if (new Set(validItems.map(item=>item.localKey)).size !== validItems.length ||
      new Set(validItems.filter(item=>item.id).map(item=>item.id)).size !== validItems.filter(item=>item.id).length) return null;
  const editorMode = s.editorMode === 'json' ? 'json' : 'visual';
  const mobileTab =
    s.mobileTab === 'items' || s.mobileTab === 'preview' ? s.mobileTab : 'edit';
  const clampedIdx =
    validItems.length === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            validItems.length - 1,
            Number.isSafeInteger(s.selectedIndex) ? (s.selectedIndex as number) : 0
          )
        );

  return {
    studySetId: expectedSetId,
    baselineUpdatedAt: s.baselineUpdatedAt,
    snapshot: {
      title: s.snapshot.title,
      description: s.snapshot.description,
      subject: s.snapshot.subject,
      tagsInput: s.snapshot.tagsInput,
      items: validItems,
    },
    selectedIndex: clampedIdx,
    editorMode,
    jsonText: typeof s.jsonText === 'string' ? s.jsonText : '',
    jsonError: typeof s.jsonError === 'string' ? s.jsonError : null,
    mobileTab,
    ...(typeof s.scrollTop === 'number' && Number.isFinite(s.scrollTop) && s.scrollTop >= 0
      ? { scrollTop: s.scrollTop }
      : {}),
    savedAt: s.savedAt,
  };
}

export async function loadStudySetDraftCheckpoint(
  ownerId: string,
  studySetId: string
): Promise<{
  checkpoint: RecoveryCheckpoint<StudySetDraftCheckpointState>;
  state: StudySetDraftCheckpointState;
} | null> {
  const cp = await getRecoveryCheckpoint<unknown>(ownerId, 'study_set_draft', studySetId);
  if (!cp) return null;
  if (cp.schemaVersion !== STUDY_RECOVERY_SCHEMA_VERSION) throw new Error('Saved study draft has an unsupported version.');
  const state = sanitizeStudySetDraftCheckpointState(cp.state, studySetId);
  if (!state) throw new Error('Saved study draft is invalid. The original draft has been retained.');
  return {
    checkpoint: cp as RecoveryCheckpoint<StudySetDraftCheckpointState>,
    state,
  };
}

export async function saveStudySetDraftCheckpoint(
  ownerId: string,
  state: StudySetDraftCheckpointState,
  expectedRevision = 0
): Promise<RecoveryCheckpoint<StudySetDraftCheckpointState>> {
  if(typeof indexedDB === 'undefined') throw new Error('Durable recovery storage is unavailable.');
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'study_set_draft',
    activityId: state.studySetId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
    expectedRevision,
  });
}

export async function deleteStudySetDraftCheckpoint(
  ownerId: string,
  studySetId: string,
  expectedRevision = 0
): Promise<void> {
  await deleteRecoveryCheckpoint(ownerId, 'study_set_draft', studySetId, expectedRevision);
}

