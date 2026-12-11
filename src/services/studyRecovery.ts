import type { StudyRepository } from '../persistence/repository';
import {
  deleteRecoveryCheckpoint,
  getRecoveryCheckpoint,
  putRecoveryCheckpoint,
  type RecoveryCheckpoint,
} from '../persistence/recoveryStore';
import type { EvaluatedSessionAttempt } from '../engine/studySessionHelpers';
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
 * Serialize snapshots within the live view so rapid transitions and review rounds
 * cannot race their own expected-revision updates. */
export interface RevisionedStudyCheckpointWriter<T> {
  write(state: T): Promise<void>;
}
export function createRevisionedStudyCheckpointWriter<T>(
  initialRevision: number,
  save: (state: T, expectedRevision: number) => Promise<RecoveryCheckpoint<T>>
): RevisionedStudyCheckpointWriter<T> {
  let revision = initialRevision;
  let tail: Promise<void> = Promise.resolve();
  return {
    write(state) {
      const snapshot = structuredClone(state);
      const next = tail.catch(() => undefined).then(async () => {
        const saved = await save(snapshot, revision);
        revision = saved.revision;
      });
      tail = next;
      return next;
    },
  };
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
    assetRevision: token?.assetRevision ?? token?.universalRevision ?? null,
  };
}

export function findChangedPinnedModules(
  repo: StudyRepository,
  pinnedModules: Record<string, PinnedModuleRevision>,
  queuedModuleIds: readonly string[]
): PinnedModuleRevision[] {
  const checked = new Set<string>();
  const changed: PinnedModuleRevision[] = [];
  const catalog = new Map(repo.getGameModuleCatalog().modules.map((m) => [m.id, m]));
  for (const modId of queuedModuleIds) {
    if (!modId || modId === 'standard' || checked.has(modId)) continue;
    checked.add(modId);
    const pinned = pinnedModules[modId];
    if (!pinned) continue;
    const currentMod = catalog.get(modId);
    const currentToken = repo.getProjectAssetSaveToken(modId);
    const currentUpdatedAt = currentMod?.updated_at;
    const currentAssetRev = currentToken?.assetRevision ?? currentToken?.universalRevision ?? null;
    if (
      !currentMod ||
      !currentMod.installed ||
      currentUpdatedAt !== pinned.updatedAt ||
      currentAssetRev !== pinned.assetRevision
    ) {
      changed.push(pinned);
    }
  }
  return changed;
}

export function isPinnedSessionModuleStillCompatible(
  repo: StudyRepository,
  pinned: PinnedModuleRevision
): boolean {
  const current = repo.getSavedSessionProject(pinned.moduleId);
  if (!current || !current.installed) return false;
  const token = repo.getProjectAssetSaveToken(pinned.moduleId);
  const updatedAt = current.updated_at;
  const assetRevision = token?.assetRevision ?? token?.universalRevision ?? null;
  return updatedAt === pinned.updatedAt && assetRevision === pinned.assetRevision;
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

export function isValidStandardStudyState(
  raw: unknown
): raw is StandardStudyCheckpointState {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<StandardStudyCheckpointState>;
  return (
    typeof s.sessionId === 'string' &&
    Boolean(s.sessionId) &&
    Number.isSafeInteger(s.round) &&
    (s.round as number) >= 1 &&
    Boolean(s.config && typeof s.config === 'object') &&
    Array.isArray(s.initialQueue) &&
    Array.isArray(s.queue) &&
    s.queue.length > 0 &&
    Number.isSafeInteger(s.currentIdx) &&
    Number.isSafeInteger(s.pageIdx) &&
    Boolean(s.savedAnswers && typeof s.savedAnswers === 'object') &&
    Boolean(s.checkedResults && typeof s.checkedResults === 'object') &&
    Boolean(s.retryCounts && typeof s.retryCounts === 'object') &&
    Array.isArray(s.reviewQueue) &&
    typeof s.startedAt === 'string' &&
    typeof s.completionId === 'string' &&
    typeof s.finished === 'boolean' &&
    typeof s.timedOut === 'boolean' &&
    typeof s.savedToLedger === 'boolean'
  );
}

export function isValidSessionStudyState(
  raw: unknown
): raw is SessionStudyCheckpointState {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<SessionStudyCheckpointState>;
  return (
    typeof s.sessionId === 'string' &&
    Boolean(s.sessionId) &&
    Number.isSafeInteger(s.round) &&
    (s.round as number) >= 1 &&
    Boolean(s.config && typeof s.config === 'object') &&
    typeof s.moduleId === 'string' &&
    Boolean(s.moduleId) &&
    typeof s.moduleName === 'string' &&
    Boolean(s.pinnedModule && typeof s.pinnedModule.moduleId === 'string') &&
    typeof s.startedAt === 'string' &&
    Boolean(
      s.controllerSnapshot &&
        s.controllerSnapshot.version === SESSION_CONTROLLER_SNAPSHOT_VERSION &&
        Array.isArray(s.controllerSnapshot.queue) &&
        s.controllerSnapshot.queue.length > 0
    ) &&
    typeof s.completionId === 'string' &&
    typeof s.savedToLedger === 'boolean'
  );
}

export function isValidAdventureRunState(
  raw: unknown
): raw is AdventureRunCheckpointState {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<AdventureRunCheckpointState>;
  return (
    typeof s.runId === 'string' &&
    Boolean(s.runId) &&
    typeof s.moduleId === 'string' &&
    Boolean(s.moduleId) &&
    typeof s.moduleName === 'string' &&
    typeof s.pinnedLaunchToken === 'string' &&
    Boolean(s.config && typeof s.config === 'object')
  );
}

export function isValidIndependentRunState(
  raw: unknown
): raw is IndependentRunCheckpointState {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<IndependentRunCheckpointState>;
  return (
    typeof s.runId === 'string' &&
    Boolean(s.runId) &&
    typeof s.moduleId === 'string' &&
    Boolean(s.moduleId) &&
    typeof s.moduleName === 'string' &&
    typeof s.pinnedLaunchToken === 'string' &&
    Boolean(s.config && typeof s.config === 'object')
  );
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
  expectedRevision?: number
): Promise<RecoveryCheckpoint<SessionStudyCheckpointState>> {
  return putRecoveryCheckpoint({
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
  state: AdventureRunCheckpointState
): Promise<RecoveryCheckpoint<AdventureRunCheckpointState>> {
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'adventure_run',
    activityId: state.runId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
  });
}

export async function saveIndependentRunCheckpoint(
  ownerId: string,
  state: IndependentRunCheckpointState
): Promise<RecoveryCheckpoint<IndependentRunCheckpointState>> {
  return putRecoveryCheckpoint({
    ownerId,
    activityType: 'independent_run',
    activityId: state.runId,
    schemaVersion: STUDY_RECOVERY_SCHEMA_VERSION,
    state,
  });
}

export async function loadAnyStudySessionCheckpoint(
  ownerId: string,
  sessionId: string
): Promise<{ status: 'found'; recovery: AnyStudyRunRecovery } | { status: 'missing' } | { status: 'corrupt' }> {
  const [standard, session] = await Promise.all([
    getRecoveryCheckpoint<unknown>(ownerId, 'standard_study', sessionId).catch(() => null),
    getRecoveryCheckpoint<unknown>(ownerId, 'session_study', sessionId).catch(() => null),
  ]);
  const validCandidates: AnyStudyRunRecovery[] = [];
  let sawCorrupt = false;
  if (session) {
    if (
      session.schemaVersion === STUDY_RECOVERY_SCHEMA_VERSION &&
      isValidSessionStudyState(session.state)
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
      isValidStandardStudyState(standard.state)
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
    if (!entry || typeof entry !== 'object') continue;
    const checked = CanonicalStudyItemSchema.safeParse(entry.data);
    if (!checked.success || !isActiveStudyItemType(checked.data.item_type)) continue;
    validItems.push({
      localKey:
        typeof entry.localKey === 'string' && entry.localKey.trim()
          ? entry.localKey
          : `rec_${i}_${Date.now().toString(36)}`,
      ...(typeof entry.id === 'string' && entry.id.trim() ? { id: entry.id } : {}),
      data: checked.data,
    });
  }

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
  if (cp.schemaVersion !== STUDY_RECOVERY_SCHEMA_VERSION) return null;
  const state = sanitizeStudySetDraftCheckpointState(cp.state, studySetId);
  if (!state) return null;
  return {
    checkpoint: cp as RecoveryCheckpoint<StudySetDraftCheckpointState>,
    state,
  };
}

export async function saveStudySetDraftCheckpoint(
  ownerId: string,
  state: StudySetDraftCheckpointState,
  expectedRevision?: number
): Promise<RecoveryCheckpoint<StudySetDraftCheckpointState>> {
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
  studySetId: string
): Promise<void> {
  await deleteRecoveryCheckpoint(ownerId, 'study_set_draft', studySetId);
}

