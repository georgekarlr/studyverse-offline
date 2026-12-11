import { isActiveStudyItemType, type ActivityCompletionReceipt, type AnswerCheckMode, type EvaluationResult, type LearnerAnswer, type StudyItemType } from '../../types/study';
import type { GameSaveFailureReason } from './gameSaveTypes';
import type { projectPublicGameItem } from '../localHtmlModuleSdk';
import {
  validateGuestDiagnosticPayload,
  type GuestGraphicsDiagnosticPayload,
} from './graphicsDiagnostics';

export const ADVENTURE_PROTOCOL_VERSION = 1 as const;
export const MAX_ADVENTURE_MESSAGE_BYTES = 96 * 1024;
export const MAX_ADVENTURE_TOPIC_LABEL_LENGTH = 120;

export type AdventurePhase =
  | 'loading'
  | 'world'
  | 'activity_requested'
  | 'activity_active'
  | 'review_pending'
  | 'completion_saving'
  | 'exit_confirm'
  | 'saving'
  | 'disposed';

export type AdventureSaveStatus = 'new' | 'idle' | 'saving' | 'saved' | 'error';

export interface PublicAdventureActivityItem {
  readonly revision: number;
  readonly index: number;
  readonly total: number;
  readonly answeredCount: number;
  readonly item: ReturnType<typeof projectPublicGameItem>;
  readonly answer: LearnerAnswer | null;
  readonly editing: boolean;
  readonly feedback: Pick<
    EvaluationResult,
    'isCorrect' | 'isCompletionOnly' | 'score' | 'feedback' | 'correctAnswerDisplay' | 'explanation'
  > | null;
}

export interface PublicAdventureActivityState {
  readonly activityId: string;
  readonly phase: 'activity_active' | 'review_pending' | 'completion_saving';
  readonly checkMode: AnswerCheckMode;
  readonly total: number;
  readonly answeredCount: number;
  readonly currentIndex: number;
  readonly itemRevision: number;
  readonly item: ReturnType<typeof projectPublicGameItem>;
  readonly answer: LearnerAnswer | null;
  readonly editing: boolean;
  readonly feedback: PublicAdventureActivityItem['feedback'];
}

export interface PublicAdventureState {
  readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
  readonly worldRevision: number;
  readonly phase: AdventurePhase;
  readonly resumedFromSave: boolean;
  readonly stateVersion: number;
  readonly savedState: unknown | null;
  readonly saveRevision: number | null;
  readonly saveStatus: AdventureSaveStatus;
  readonly saveError: string | null;
  readonly activity: PublicAdventureActivityState | null;
  readonly pendingReceipts: readonly ActivityCompletionReceipt[];
}

export type AdventureGuestMessage =
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_READY';
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_STARTED';
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_DISPOSED';
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_ERROR';
      readonly message: string;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_CONSOLE';
      readonly level: 'log' | 'info' | 'warn' | 'error';
      readonly text: string;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_DIAGNOSTIC';
      readonly payload: GuestGraphicsDiagnosticPayload;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT';
      readonly requestId: number;
      readonly state: unknown;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY';
      readonly requestId: number;
      readonly preferredTypes?: readonly StudyItemType[];
      readonly topicLabel?: string;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_SUBMIT_ANSWER';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
      readonly answer: unknown;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_NEXT_ITEM';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_PREVIOUS_ITEM';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_REOPEN_ANSWER';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_FINISH_ACTIVITY';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_CANCEL_ACTIVITY';
      readonly requestId: number;
      readonly activityId: string;
      readonly itemRevision: number;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_ACK_RECEIPT';
      readonly requestId: number;
      readonly activityId: string;
    }
  | {
      readonly version: typeof ADVENTURE_PROTOCOL_VERSION;
      readonly token: string;
      readonly type: 'STUDYVERSE_ADVENTURE_REQUEST_EXIT';
      readonly requestId: number;
    };

export type AdventureValidationRejectionReason =
  | 'invalid_source'
  | 'invalid_origin'
  | 'invalid_envelope'
  | 'invalid_token'
  | 'oversized_payload'
  | 'stale_request_id'
  | 'unknown_type';

export type ValidateAdventureMessageResult =
  | { readonly ok: true; readonly message: AdventureGuestMessage }
  | { readonly ok: false; readonly reason: AdventureValidationRejectionReason };

const textEncoder = new TextEncoder();

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasAllowedKeys(
  record: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean {
  const allowed = new Set([...required, ...optional]);
  for (const req of required) {
    if (!Object.hasOwn(record, req)) return false;
  }
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

function isValidPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isNonEmptyBoundedString(value: unknown, maxLen: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

export function validateAdventureGuestMessage(input: {
  readonly source: unknown;
  readonly expectedSource: unknown;
  readonly origin?: string;
  readonly expectedToken: string;
  readonly data: unknown;
  readonly lastRequestId: number;
}): ValidateAdventureMessageResult {
  if (!input.expectedSource || input.source !== input.expectedSource) {
    return { ok: false, reason: 'invalid_source' };
  }
  if (input.origin !== undefined && input.origin !== 'null') {
    return { ok: false, reason: 'invalid_origin' };
  }
  if (!isPlainRecord(input.data)) {
    return { ok: false, reason: 'invalid_envelope' };
  }
  if (
    input.data.version !== ADVENTURE_PROTOCOL_VERSION ||
    typeof input.data.type !== 'string' ||
    typeof input.data.token !== 'string'
  ) {
    return { ok: false, reason: 'invalid_envelope' };
  }
  if (!input.expectedToken || input.data.token !== input.expectedToken) {
    return { ok: false, reason: 'invalid_token' };
  }

  try {
    const encoded = JSON.stringify(input.data);
    if (typeof encoded !== 'string' || textEncoder.encode(encoded).byteLength > MAX_ADVENTURE_MESSAGE_BYTES) {
      return { ok: false, reason: 'oversized_payload' };
    }
  } catch {
    return { ok: false, reason: 'invalid_envelope' };
  }

  const token = input.data.token;
  const d = input.data;
  const baseKeys = ['version', 'token', 'type'] as const;

  switch (d.type) {
    case 'STUDYVERSE_ADVENTURE_READY':
    case 'STUDYVERSE_ADVENTURE_STARTED':
    case 'STUDYVERSE_ADVENTURE_DISPOSED':
      if (!hasAllowedKeys(d, baseKeys)) return { ok: false, reason: 'invalid_envelope' };
      return { ok: true, message: d as AdventureGuestMessage };

    case 'STUDYVERSE_ADVENTURE_ERROR':
      if (!hasAllowedKeys(d, [...baseKeys, 'message']) || typeof d.message !== 'string') {
        return { ok: false, reason: 'invalid_envelope' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_ERROR',
          message: d.message.slice(0, 1000),
        },
      };

    case 'STUDYVERSE_ADVENTURE_CONSOLE':
      if (
        !hasAllowedKeys(d, [...baseKeys, 'level', 'text']) ||
        (d.level !== 'log' && d.level !== 'info' && d.level !== 'warn' && d.level !== 'error') ||
        typeof d.text !== 'string'
      ) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_CONSOLE',
          level: d.level,
          text: d.text.slice(0, 2000),
        },
      };

    case 'STUDYVERSE_ADVENTURE_DIAGNOSTIC': {
      if (!hasAllowedKeys(d, [...baseKeys, 'payload'])) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      const validated = validateGuestDiagnosticPayload(d.payload);
      if (!validated.ok) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_DIAGNOSTIC',
          payload: validated.payload,
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT': {
      if (!hasAllowedKeys(d, [...baseKeys, 'requestId', 'state']) || !isValidPositiveInt(d.requestId)) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT',
          requestId: d.requestId,
          state: d.state,
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY': {
      if (
        !hasAllowedKeys(d, [...baseKeys, 'requestId'], ['preferredTypes', 'topicLabel']) ||
        !isValidPositiveInt(d.requestId)
      ) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      let preferredTypes: StudyItemType[] | undefined;
      if (d.preferredTypes !== undefined) {
        if (!Array.isArray(d.preferredTypes) || d.preferredTypes.length > 7 || !d.preferredTypes.every(isActiveStudyItemType)) {
          return { ok: false, reason: 'invalid_envelope' };
        }
        preferredTypes = Array.from(new Set(d.preferredTypes));
      }
      let topicLabel: string | undefined;
      if (d.topicLabel !== undefined) {
        if (typeof d.topicLabel !== 'string' || d.topicLabel.length > MAX_ADVENTURE_TOPIC_LABEL_LENGTH) {
          return { ok: false, reason: 'invalid_envelope' };
        }
        const trimmed = d.topicLabel.trim();
        if (trimmed) topicLabel = trimmed;
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY',
          requestId: d.requestId,
          preferredTypes,
          topicLabel,
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_SUBMIT_ANSWER': {
      if (
        !hasAllowedKeys(d, [...baseKeys, 'requestId', 'activityId', 'itemRevision', 'answer']) ||
        !isValidPositiveInt(d.requestId) ||
        !isNonEmptyBoundedString(d.activityId, 128) ||
        typeof d.itemRevision !== 'number' ||
        !Number.isSafeInteger(d.itemRevision) ||
        d.itemRevision < 0
      ) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_SUBMIT_ANSWER',
          requestId: d.requestId,
          activityId: d.activityId.trim(),
          itemRevision: d.itemRevision,
          answer: d.answer,
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_NEXT_ITEM':
    case 'STUDYVERSE_ADVENTURE_PREVIOUS_ITEM':
    case 'STUDYVERSE_ADVENTURE_REOPEN_ANSWER':
    case 'STUDYVERSE_ADVENTURE_FINISH_ACTIVITY':
    case 'STUDYVERSE_ADVENTURE_CANCEL_ACTIVITY': {
      if (
        !hasAllowedKeys(d, [...baseKeys, 'requestId', 'activityId', 'itemRevision']) ||
        !isValidPositiveInt(d.requestId) ||
        !isNonEmptyBoundedString(d.activityId, 128) ||
        typeof d.itemRevision !== 'number' ||
        !Number.isSafeInteger(d.itemRevision) ||
        d.itemRevision < 0
      ) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: d.type,
          requestId: d.requestId,
          activityId: d.activityId.trim(),
          itemRevision: d.itemRevision,
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_ACK_RECEIPT': {
      if (
        !hasAllowedKeys(d, [...baseKeys, 'requestId', 'activityId']) ||
        !isValidPositiveInt(d.requestId) ||
        !isNonEmptyBoundedString(d.activityId, 128)
      ) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_ACK_RECEIPT',
          requestId: d.requestId,
          activityId: d.activityId.trim(),
        },
      };
    }

    case 'STUDYVERSE_ADVENTURE_REQUEST_EXIT': {
      if (!hasAllowedKeys(d, [...baseKeys, 'requestId']) || !isValidPositiveInt(d.requestId)) {
        return { ok: false, reason: 'invalid_envelope' };
      }
      if (d.requestId <= input.lastRequestId) {
        return { ok: false, reason: 'stale_request_id' };
      }
      return {
        ok: true,
        message: {
          version: ADVENTURE_PROTOCOL_VERSION,
          token,
          type: 'STUDYVERSE_ADVENTURE_REQUEST_EXIT',
          requestId: d.requestId,
        },
      };
    }

    default:
      return { ok: false, reason: 'unknown_type' };
  }
}

export interface AdventureCheckpointSaveEvent {
  readonly ok: boolean;
  readonly revision: number | null;
  readonly reason?: GameSaveFailureReason;
  readonly error?: string;
}
