import { encodeGameSaveState } from './gameSaveCodec';
import {
  validateGuestDiagnosticPayload,
  type GuestGraphicsDiagnosticPayload,
} from './graphicsDiagnostics';

export const INDEPENDENT_PROTOCOL_VERSION = 1 as const;
type Envelope = { readonly version: typeof INDEPENDENT_PROTOCOL_VERSION; readonly token: string };
export type IndependentGuestMessage = Envelope & (
  | { readonly type: 'STUDYVERSE_INDEPENDENT_READY' | 'STUDYVERSE_INDEPENDENT_STARTED' | 'STUDYVERSE_INDEPENDENT_DISPOSED' }
  | { readonly type: 'STUDYVERSE_INDEPENDENT_ERROR'; readonly message: string }
  | { readonly type: 'STUDYVERSE_INDEPENDENT_CONSOLE'; readonly level: 'log' | 'info' | 'warn' | 'error'; readonly text: string }
  | { readonly type: 'STUDYVERSE_INDEPENDENT_DIAGNOSTIC'; readonly payload: GuestGraphicsDiagnosticPayload }
  | { readonly type: 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT'; readonly requestId: number; readonly state: unknown }
  | { readonly type: 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT'; readonly requestId: number }
);
export type IndependentMessageRejection = 'invalid_source' | 'invalid_origin' | 'invalid_token' |
  'invalid_envelope' | 'unknown_type' | 'stale_request_id' | 'capability_denied' | 'invalid_state';
export type IndependentMessageResult =
  | { readonly ok: true; readonly message: IndependentGuestMessage }
  | { readonly ok: false; readonly reason: IndependentMessageRejection };

export interface IndependentMessageContext {
  readonly source: unknown;
  readonly expectedSource: unknown;
  readonly origin: string;
  readonly expectedToken: string;
  readonly lastRequestId: number;
  readonly allowSave: boolean;
  readonly data: unknown;
}

function exactKeys(value: Record<string, unknown>, fields: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value);
  return keys.length === fields.length && fields.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return !!descriptor && Object.hasOwn(descriptor, 'value') && descriptor.enumerable;
  });
}
function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) &&
    Reflect.ownKeys(value).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return typeof key === 'string' && !!descriptor && Object.hasOwn(descriptor, 'value') && descriptor.enumerable;
    });
}
const baseKeys = ['version', 'token', 'type'] as const;
const reject = (reason: IndependentMessageRejection): IndependentMessageResult => ({ ok: false, reason });

/** Study-free boundary. No queue, grading, activity, reward, account or database capability.
 * The future host owns lifecycle, launch identity and persistence; this gate validates guest input only.
 */
export function validateIndependentGuestMessage(ctx: IndependentMessageContext): IndependentMessageResult {
  if (!ctx.expectedSource || ctx.source !== ctx.expectedSource) return reject('invalid_source');
  if (ctx.origin !== 'null') return reject('invalid_origin');
  const d = ctx.data;
  if (!plainRecord(d) || d.version !== INDEPENDENT_PROTOCOL_VERSION || typeof d.type !== 'string' ||
      typeof d.token !== 'string') return reject('invalid_envelope');
  if (!ctx.expectedToken || d.token !== ctx.expectedToken) return reject('invalid_token');
  const envelope = { version: INDEPENDENT_PROTOCOL_VERSION, token: d.token };
  switch (d.type) {
    case 'STUDYVERSE_INDEPENDENT_READY':
    case 'STUDYVERSE_INDEPENDENT_STARTED':
    case 'STUDYVERSE_INDEPENDENT_DISPOSED':
      if (!exactKeys(d, baseKeys)) return reject('invalid_envelope');
      return { ok: true, message: { ...envelope, type: d.type } };
    case 'STUDYVERSE_INDEPENDENT_ERROR':
      if (!exactKeys(d, [...baseKeys, 'message']) || typeof d.message !== 'string' || d.message.length > 1000)
        return reject('invalid_envelope');
      return { ok: true, message: { ...envelope, type: d.type, message: d.message } };
    case 'STUDYVERSE_INDEPENDENT_CONSOLE':
      if (!exactKeys(d, [...baseKeys, 'level', 'text']) || typeof d.text !== 'string' || d.text.length > 2000 ||
          (d.level !== 'log' && d.level !== 'info' && d.level !== 'warn' && d.level !== 'error'))
        return reject('invalid_envelope');
      return { ok: true, message: { ...envelope, type: d.type, level: d.level, text: d.text } };
    case 'STUDYVERSE_INDEPENDENT_DIAGNOSTIC': {
      if (!exactKeys(d, [...baseKeys, 'payload'])) return reject('invalid_envelope');
      const validated = validateGuestDiagnosticPayload(d.payload);
      if (!validated.ok) return reject('invalid_envelope');
      return { ok: true, message: { ...envelope, type: d.type, payload: validated.payload } };
    }
    case 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT':
    case 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT': {
      const save = d.type === 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT';
      if (!exactKeys(d, [...baseKeys, 'requestId', ...(save ? ['state'] : [])]) ||
          typeof d.requestId !== 'number' || !Number.isSafeInteger(d.requestId) || d.requestId < 1 ||
          !Number.isSafeInteger(ctx.lastRequestId) || ctx.lastRequestId < 0) return reject('invalid_envelope');
      if (d.requestId <= ctx.lastRequestId) return reject('stale_request_id');
      if (!save) return { ok: true, message: { ...envelope, type: 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT', requestId: d.requestId } };
      if (ctx.allowSave !== true) return reject('capability_denied');
      const encoded = encodeGameSaveState(d.state);
      if (!encoded.ok) return reject('invalid_state');
      return { ok: true, message: { ...envelope, type: 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT', requestId: d.requestId, state: encoded.cloned } };
    }
    default:
      return reject('unknown_type');
  }
}
