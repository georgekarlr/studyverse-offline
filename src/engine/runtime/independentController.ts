import {
  INDEPENDENT_PROTOCOL_VERSION,
  validateIndependentGuestMessage,
  type IndependentGuestMessage,
} from './independentProtocol';
import type {
  IndependentControllerOptions,
  IndependentMessageDecision,
  IndependentPhase,
  IndependentSaveStatus,
  PublicIndependentState,
} from './independentTypes';

export interface IndependentController {
  getPhase(): IndependentPhase;
  getPublicState(): PublicIndependentState;
  markStarted(): boolean;
  setSaveStatus(
    status: IndependentSaveStatus,
    options?: { revision?: number | null; savedState?: unknown; error?: string | null }
  ): void;
  requestHostExitConfirm(): boolean;
  cancelExitConfirm(): boolean;
  beginSavingExit(): boolean;
  handleMessage(input: {
    source: unknown;
    expectedSource: unknown;
    origin?: string;
    data: unknown;
  }): IndependentMessageDecision;
  dispose(): void;
}

export function createIndependentController(
  options: IndependentControllerOptions
): IndependentController {
  if (!options.moduleId.trim() || !options.moduleName.trim() || !options.token) {
    throw new Error('Invalid independent game controller configuration.');
  }
  if (!Number.isSafeInteger(options.stateVersion) || options.stateVersion < 1) {
    throw new Error('Independent game save schema version must be a positive integer.');
  }

  let phase: IndependentPhase = 'loading';
  let worldRevision = 0;
  let lastRequestId = 0;
  let savedState: unknown | null = options.allowSave ? structuredClone(options.initialSavedState) : null;
  let saveRevision: number | null = options.allowSave ? options.initialSaveRevision : null;
  let saveStatus: IndependentSaveStatus = !options.allowSave
    ? 'disabled'
    : options.initialSaveRevision !== null
    ? 'saved'
    : 'new';
  let saveError: string | null = null;

  function getPublicState(): PublicIndependentState {
    return structuredClone({
      version: INDEPENDENT_PROTOCOL_VERSION,
      worldRevision,
      phase,
      allowSave: options.allowSave,
      resumedFromSave: options.allowSave && options.resumedFromSave,
      stateVersion: options.stateVersion,
      savedState,
      saveRevision,
      saveStatus,
      saveError,
    });
  }

  return {
    getPhase: () => phase,
    getPublicState,

    markStarted() {
      if (phase !== 'loading') return false;
      phase = 'playing';
      worldRevision += 1;
      return true;
    },

    setSaveStatus(status, opts) {
      if (!options.allowSave && status === 'saved') return;
      saveStatus = status;
      if (opts && Object.hasOwn(opts, 'revision')) {
        saveRevision = opts.revision ?? null;
      }
      if (opts && Object.hasOwn(opts, 'savedState')) {
        savedState = opts.savedState !== undefined ? structuredClone(opts.savedState) : null;
      }
      if (opts && Object.hasOwn(opts, 'error')) {
        saveError = opts.error ?? null;
      } else if (status !== 'error') {
        saveError = null;
      }
      worldRevision += 1;
    },

    requestHostExitConfirm() {
      if (phase !== 'playing') return false;
      phase = 'exit_confirm';
      worldRevision += 1;
      return true;
    },

    cancelExitConfirm() {
      if (phase !== 'exit_confirm') return false;
      phase = 'playing';
      worldRevision += 1;
      return true;
    },

    beginSavingExit() {
      if (phase !== 'playing' && phase !== 'exit_confirm') return false;
      phase = 'saving';
      worldRevision += 1;
      return true;
    },

    handleMessage({ source, expectedSource, origin, data }): IndependentMessageDecision {
      const checked = validateIndependentGuestMessage({
        source,
        expectedSource,
        origin: origin ?? '',
        expectedToken: options.token,
        lastRequestId,
        allowSave: options.allowSave,
        data,
      });
      if (!checked.ok) {
        return { accepted: false, reason: checked.reason };
      }

      const msg: IndependentGuestMessage = checked.message;
      if ('requestId' in msg) {
        if (phase !== 'playing') {
          return { accepted: false, reason: 'inactive_phase' };
        }
        lastRequestId = msg.requestId;
      }

      switch (msg.type) {
        case 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT': {
          return {
            accepted: true,
            kind: 'checkpoint_requested',
            state: getPublicState(),
            checkpointState: msg.state,
          };
        }

        case 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT': {
          phase = 'exit_confirm';
          worldRevision += 1;
          return {
            accepted: true,
            kind: 'exit_requested',
            state: getPublicState(),
          };
        }

        default:
          return { accepted: false, reason: 'unsupported_message' };
      }
    },

    dispose() {
      phase = 'disposed';
      worldRevision += 1;
    },
  };
}
