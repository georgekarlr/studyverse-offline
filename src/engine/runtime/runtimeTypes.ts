import type { GameIntegrationType } from '../gameIntegrationTypes';
import type {
  AnswerCheckMode,
  GameFrameworkId,
  LearnerAnswer,
  StudyItemType,
} from '../../types/study';
import type { projectPublicGameItem } from '../localHtmlModuleSdk';
import type { GuestGraphicsDiagnosticPayload } from './graphicsDiagnostics';

export type RuntimePurpose = 'preview' | 'practice';

export type RuntimeTransport = 'source_html' | 'compiled_html' | 'portable_package';

export type RuntimeCapability =
  | 'submit_answer'
  | 'console_log'
  | 'report_error'
  | 'viewport_sync'
  | 'exit_to_standard';

export type RuntimeLifecyclePhase =
  | 'preparing'
  | 'mounted'
  | 'active'
  | 'submitted'
  | 'error'
  | 'disposed';

export const LEGACY_INBOUND_MESSAGE_TYPES = [
  'STUDYVERSE_SUBMIT',
  'STUDYVERSE_ERROR',
  'STUDYVERSE_CONSOLE',
  'STUDYVERSE_GRAPHICS_DIAGNOSTIC',
  'STUDYVERSE_EXIT',
] as const;

export type LegacyInboundMessageType = (typeof LEGACY_INBOUND_MESSAGE_TYPES)[number];

export type LegacyOutboundMessageType = 'STUDYVERSE_VIEWPORT';

export type RuntimeConsoleLevel = 'log' | 'info' | 'warn' | 'error';

export type RuntimePublicItem = ReturnType<typeof projectPublicGameItem>;

export interface RuntimeContext {
  readonly integrationType: GameIntegrationType;
  readonly purpose: RuntimePurpose;
  readonly moduleId: string;
  readonly moduleName: string;
  readonly instanceId: string;
  readonly token: string;
  readonly publicItem: RuntimePublicItem;
  readonly checkMode?: AnswerCheckMode;
  readonly allowPersistence: boolean;
  readonly allowedCapabilities: ReadonlySet<RuntimeCapability>;
}

export type PreparedRuntime =
  | {
      readonly transport: 'source_html';
      readonly context: RuntimeContext;
      readonly framework: GameFrameworkId;
      readonly srcDoc: string;
    }
  | {
      readonly transport: 'compiled_html';
      readonly context: RuntimeContext;
      readonly framework: GameFrameworkId;
      readonly srcDoc: string;
    }
  | {
      readonly transport: 'portable_package';
      readonly context: RuntimeContext;
      readonly rawPackage: string;
      readonly portablePublicItem: { readonly id: string } & RuntimePublicItem;
    };

export type RuntimeFailureCode =
  | 'unsupported_integration_type'
  | 'builtin_not_custom_runtime'
  | 'unsupported_item_type'
  | 'empty_project'
  | 'ambiguous_transport'
  | 'invalid_compiled_app'
  | 'invalid_portable_package'
  | 'invalid_runtime_assets'
  | 'compile_error';

export type RuntimePreparationResult =
  | {
      readonly ok: true;
      readonly prepared: PreparedRuntime;
    }
  | {
      readonly ok: false;
      readonly code: RuntimeFailureCode;
      readonly error: string;
    };

export type InboundRejectionReason =
  | 'invalid_source'
  | 'invalid_origin'
  | 'inactive_phase'
  | 'invalid_envelope'
  | 'invalid_token'
  | 'unknown_type'
  | 'capability_denied'
  | 'console_limit_exceeded'
  | 'malformed_payload'
  | 'duplicate_submission'
  | 'invalid_answer';

export type InboundMessageDecision =
  | {
      readonly accepted: true;
      readonly kind: 'submit';
      readonly answer: LearnerAnswer;
    }
  | {
      readonly accepted: true;
      readonly kind: 'error';
      readonly message: string;
    }
  | {
      readonly accepted: true;
      readonly kind: 'console';
      readonly level: RuntimeConsoleLevel;
      readonly text: string;
    }
  | {
      readonly accepted: true;
      readonly kind: 'diagnostic';
      readonly payload: GuestGraphicsDiagnosticPayload;
    }
  | {
      readonly accepted: true;
      readonly kind: 'exit';
    }
  | {
      readonly accepted: false;
      readonly reason: InboundRejectionReason;
      readonly error?: string;
    };

export interface RuntimeSupportedItemSummary {
  readonly itemType: StudyItemType;
}
