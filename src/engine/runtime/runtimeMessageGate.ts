import { normalizeGameAnswer } from '../localHtmlModuleSdk';
import type { CanonicalStudyItem } from '../../types/study';
import {
  LEGACY_INBOUND_MESSAGE_TYPES,
  type InboundMessageDecision,
  type LegacyInboundMessageType,
  type RuntimeConsoleLevel,
  type RuntimeContext,
  type RuntimeLifecyclePhase,
} from './runtimeTypes';
import { validateGuestDiagnosticPayload } from './graphicsDiagnostics';

export const MAX_RUNTIME_CONSOLE_TEXT_LENGTH = 2000;
export const MAX_RUNTIME_ERROR_MESSAGE_LENGTH = 1000;
export const MAX_RUNTIME_CONSOLE_MESSAGES = 200;
export const DEFAULT_SANDBOX_EXPECTED_ORIGIN = 'null';

const VALID_CONSOLE_LEVELS = new Set<RuntimeConsoleLevel>(['log', 'info', 'warn', 'error']);
const INBOUND_TYPE_SET = new Set<string>(LEGACY_INBOUND_MESSAGE_TYPES);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeRuntimeText(raw: string, maxLength: number): string {
  // Strip non-printable control characters while keeping tabs/newlines; never interpret as HTML.
  const cleaned = raw.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

export interface ValidateInboundMessageOptions {
  context: RuntimeContext;
  item: CanonicalStudyItem;
  phase: RuntimeLifecyclePhase;
  disabled?: boolean;
  source: unknown;
  expectedSource: unknown;
  origin?: string;
  expectedOrigin?: string;
  data: unknown;
}

export function validateInboundRuntimeMessage(
  options: ValidateInboundMessageOptions
): InboundMessageDecision {
  const {
    context,
    item,
    phase,
    disabled = false,
    source,
    expectedSource,
    origin,
    expectedOrigin = DEFAULT_SANDBOX_EXPECTED_ORIGIN,
    data,
  } = options;

  if (!expectedSource || source !== expectedSource) {
    return { accepted: false, reason: 'invalid_source' };
  }

  if (origin !== undefined && expectedOrigin !== '*' && origin !== expectedOrigin) {
    return { accepted: false, reason: 'invalid_origin' };
  }

  if (phase === 'disposed' || phase === 'preparing' || phase === 'error') {
    return { accepted: false, reason: 'inactive_phase' };
  }

  if (!isPlainObject(data) || typeof data.type !== 'string') {
    return { accepted: false, reason: 'invalid_envelope' };
  }

  if (typeof data.token !== 'string' || data.token.length === 0 || data.token !== context.token) {
    return { accepted: false, reason: 'invalid_token' };
  }

  if (!INBOUND_TYPE_SET.has(data.type)) {
    return { accepted: false, reason: 'unknown_type' };
  }

  const msgType = data.type as LegacyInboundMessageType;

  switch (msgType) {
    case 'STUDYVERSE_CONSOLE': {
      if (!context.allowedCapabilities.has('console_log')) {
        return { accepted: false, reason: 'capability_denied' };
      }
      if (typeof data.text !== 'string') {
        return { accepted: false, reason: 'malformed_payload' };
      }
      if (data.level !== undefined && (typeof data.level !== 'string' || !VALID_CONSOLE_LEVELS.has(data.level as RuntimeConsoleLevel))) {
        return { accepted: false, reason: 'malformed_payload' };
      }
      const level: RuntimeConsoleLevel = (data.level as RuntimeConsoleLevel | undefined) ?? 'log';
      return {
        accepted: true,
        kind: 'console',
        level,
        text: sanitizeRuntimeText(data.text, MAX_RUNTIME_CONSOLE_TEXT_LENGTH),
      };
    }

    case 'STUDYVERSE_ERROR': {
      if (!context.allowedCapabilities.has('report_error')) {
        return { accepted: false, reason: 'capability_denied' };
      }
      if (data.message !== undefined && typeof data.message !== 'string') {
        return { accepted: false, reason: 'malformed_payload' };
      }
      const rawMessage =
        data.message !== undefined && data.message.trim().length > 0
          ? data.message
          : 'Unknown runtime error inside custom game module.';
      return {
        accepted: true,
        kind: 'error',
        message: sanitizeRuntimeText(rawMessage, MAX_RUNTIME_ERROR_MESSAGE_LENGTH),
      };
    }

    case 'STUDYVERSE_GRAPHICS_DIAGNOSTIC': {
      if (!context.allowedCapabilities.has('report_error')) {
        return { accepted: false, reason: 'capability_denied' };
      }
      const validated = validateGuestDiagnosticPayload(data.payload);
      if (!validated.ok) {
        return { accepted: false, reason: 'malformed_payload' };
      }
      return {
        accepted: true,
        kind: 'diagnostic',
        payload: validated.payload,
      };
    }

    case 'STUDYVERSE_EXIT': {
      if (!context.allowedCapabilities.has('exit_to_standard')) {
        return { accepted: false, reason: 'capability_denied' };
      }
      if (disabled || phase === 'submitted') {
        return { accepted: false, reason: 'inactive_phase' };
      }
      return { accepted: true, kind: 'exit' };
    }

    case 'STUDYVERSE_SUBMIT': {
      if (!context.allowedCapabilities.has('submit_answer')) {
        return { accepted: false, reason: 'capability_denied' };
      }
      if (disabled || phase === 'submitted') {
        return { accepted: false, reason: 'duplicate_submission' };
      }
      try {
        const answer = normalizeGameAnswer(item, data.answer);
        return { accepted: true, kind: 'submit', answer };
      } catch (error) {
        return {
          accepted: false,
          reason: 'invalid_answer',
          error: error instanceof Error ? error.message : 'Invalid game answer.',
        };
      }
    }
  }
}

export interface RuntimeMessageSession {
  getPhase(): RuntimeLifecyclePhase;
  markActive(): void;
  markError(): void;
  dispose(): void;
  handleMessage(input: {
    source: unknown;
    expectedSource: unknown;
    origin?: string;
    expectedOrigin?: string;
    data: unknown;
    disabled?: boolean;
  }): InboundMessageDecision;
}

export function createRuntimeMessageSession(options: {
  context: RuntimeContext;
  item: CanonicalStudyItem;
  initialPhase?: RuntimeLifecyclePhase;
}): RuntimeMessageSession {
  let phase: RuntimeLifecyclePhase = options.initialPhase ?? 'mounted';
  let consoleCount = 0;
  let diagnosticCount = 0;

  return {
    getPhase() {
      return phase;
    },
    markActive() {
      if (phase === 'mounted') {
        phase = 'active';
      }
    },
    markError() {
      if (phase !== 'disposed') {
        phase = 'error';
      }
    },
    dispose() {
      phase = 'disposed';
    },
    handleMessage(input) {
      const decision = validateInboundRuntimeMessage({
        context: options.context,
        item: options.item,
        phase,
        disabled: input.disabled,
        source: input.source,
        expectedSource: input.expectedSource,
        origin: input.origin,
        expectedOrigin: input.expectedOrigin,
        data: input.data,
      });

      if (decision.accepted) {
        if (decision.kind === 'console') {
          if (consoleCount >= MAX_RUNTIME_CONSOLE_MESSAGES) {
            return { accepted: false, reason: 'console_limit_exceeded' };
          }
          consoleCount += 1;
        }
        if (decision.kind === 'diagnostic') {
          if (diagnosticCount >= 500) {
            return { accepted: false, reason: 'console_limit_exceeded' };
          }
          diagnosticCount += 1;
        }
        if (decision.kind === 'submit') {
          phase = 'submitted';
        } else if (decision.kind === 'error') {
          phase = 'error';
        } else if (decision.kind === 'exit') {
          phase = 'disposed';
        } else if (phase === 'mounted') {
          phase = 'active';
        }
      }

      return decision;
    },
  };
}
