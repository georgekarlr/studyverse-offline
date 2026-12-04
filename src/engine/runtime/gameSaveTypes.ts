export type GameSaveIntegrationType = 'study_adventure' | 'independent';

export interface GameSaveScope {
  readonly moduleId: string;
  readonly integrationType: GameSaveIntegrationType;
}

export interface GameSaveRecord {
  readonly moduleId: string;
  readonly integrationType: GameSaveIntegrationType;
  readonly stateVersion: number;
  readonly revision: number;
  readonly state: unknown;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GameSaveSummary {
  readonly moduleId: string;
  readonly integrationType: GameSaveIntegrationType;
  readonly stateVersion: number;
  readonly revision: number;
  readonly byteLength: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GameSaveWriteInput {
  readonly scope: GameSaveScope;
  readonly expectedRevision: number | null;
  readonly stateVersion: number;
  readonly state: unknown;
  readonly expectedLaunchToken?: string | null;
}

export type GameSaveFailureReason =
  | 'conflict'
  | 'invalid_state'
  | 'quota_exceeded'
  | 'version_mismatch'
  | 'not_found'
  | 'wrong_category'
  | 'stale_launch'
  | 'storage_error';

export type GameSaveWriteResult =
  | {
      readonly ok: true;
      readonly record: GameSaveRecord;
      readonly summary: GameSaveSummary;
    }
  | {
      readonly ok: false;
      readonly reason: GameSaveFailureReason;
      readonly error: string;
      readonly currentSummary?: GameSaveSummary | null;
    };

export type GameSaveResetResult =
  | {
      readonly ok: true;
      readonly deleted: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: 'conflict' | 'not_found' | 'wrong_category' | 'stale_launch';
      readonly error: string;
    };

export interface GameSavePort {
  read(scope: GameSaveScope): Promise<GameSaveRecord | null>;
  readSummary(scope: GameSaveScope): Promise<GameSaveSummary | null>;
  write(input: GameSaveWriteInput): Promise<GameSaveWriteResult>;
  reset(input: {
    readonly scope: GameSaveScope;
    readonly expectedRevision?: number | null;
    readonly expectedLaunchToken?: string | null;
  }): Promise<GameSaveResetResult>;
  verifyLaunchToken?(moduleId: string, expectedLaunchToken: string): boolean;
}
