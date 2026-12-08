import type { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';

export type IndependentPhase = 'loading' | 'playing' | 'exit_confirm' | 'saving' | 'disposed';

export type IndependentSaveStatus = 'new' | 'disabled' | 'saving' | 'saved' | 'error';

export interface PublicIndependentState {
  readonly version: typeof INDEPENDENT_PROTOCOL_VERSION;
  readonly worldRevision: number;
  readonly phase: IndependentPhase;
  readonly allowSave: boolean;
  readonly resumedFromSave: boolean;
  readonly stateVersion: number;
  readonly savedState: unknown | null;
  readonly saveRevision: number | null;
  readonly saveStatus: IndependentSaveStatus;
  readonly saveError: string | null;
}

export interface IndependentControllerOptions {
  readonly moduleId: string;
  readonly moduleName: string;
  readonly token: string;
  readonly allowSave: boolean;
  readonly stateVersion: number;
  readonly resumedFromSave: boolean;
  readonly initialSavedState: unknown | null;
  readonly initialSaveRevision: number | null;
}

export type IndependentMessageDecision =
  | {
      readonly accepted: true;
      readonly kind: 'checkpoint_requested' | 'exit_requested';
      readonly state: PublicIndependentState;
      readonly checkpointState?: unknown;
    }
  | {
      readonly accepted: false;
      readonly reason: string;
    };
