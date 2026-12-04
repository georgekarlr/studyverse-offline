import {
  decodeGameSaveState,
  encodeGameSaveState,
  GAME_SAVE_LIMITS,
  normalizeGameSaveScope,
  normalizeSaveStateVersion,
  utf8ByteLength,
} from '../engine/runtime/gameSaveCodec';
import type {
  GameSaveIntegrationType,
  GameSavePort,
  GameSaveRecord,
  GameSaveResetResult,
  GameSaveScope,
  GameSaveSummary,
  GameSaveWriteInput,
  GameSaveWriteResult,
} from '../engine/runtime/gameSaveTypes';
import type { ActivityCompletionReceipt, AdventureRewardSummary } from '../types/study';
import { LocalLibraryConflictError } from './sqliteDatabase';
import type { RecordAdventureActivityCompletionInput, StudyRepository } from './repository';

export {ACTIVITY_RECEIPT_LIMITS,InMemoryGameSaveStore,InMemoryActivityReceiptStore,type ActivityCompletionPort} from './inMemoryGameSaveStore';

export class SqliteGameSavePort implements GameSavePort {
  constructor(
    private readonly repo: StudyRepository,
    private readonly defaultLaunchToken: string | null = null
  ) {}

  read(scope: GameSaveScope): Promise<GameSaveRecord | null> {
    return this.repo.readGameSave(scope);
  }

  readSummary(scope: GameSaveScope): Promise<GameSaveSummary | null> {
    return this.repo.readGameSaveSummary(scope);
  }

  verifyLaunchToken(moduleId: string, expectedLaunchToken: string): boolean {
    return this.repo.getAdventureLaunchToken(moduleId) === expectedLaunchToken;
  }

  async write(input: GameSaveWriteInput): Promise<GameSaveWriteResult> {
    try {
      return await this.repo.writeGameSave({
        ...input,
        expectedLaunchToken: input.expectedLaunchToken ?? this.defaultLaunchToken ?? undefined,
      });
    } catch (error) {
      if (error instanceof LocalLibraryConflictError) {
        return {
          ok: false,
          reason: 'conflict',
          error: error.message,
          currentSummary: await this.repo.readGameSaveSummary(input.scope),
        };
      }
      throw error;
    }
  }

  async reset(input: {
    readonly scope: GameSaveScope;
    readonly expectedRevision?: number | null;
    readonly expectedLaunchToken?: string | null;
  }): Promise<GameSaveResetResult> {
    try {
      return await this.repo.resetGameSave({
        ...input,
        expectedLaunchToken: input.expectedLaunchToken ?? this.defaultLaunchToken ?? undefined,
      });
    } catch (error) {
      if (error instanceof LocalLibraryConflictError) {
        return {
          ok: false,
          reason: 'conflict',
          error: error.message,
        };
      }
      throw error;
    }
  }
}

export function decodeStoredGameSaveRow(row: {
  module_id: string;
  game_type: string;
  state_version: number;
  revision: number;
  state_json: string;
  created_at: string;
  updated_at: string;
}): { record: GameSaveRecord; summary: GameSaveSummary } {
  const scope = normalizeGameSaveScope(row.module_id, row.game_type);
  const stateVersion = normalizeSaveStateVersion(Number(row.state_version));
  const revision = Number(row.revision);
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('Stored game save revision is invalid.');
  }
  const decoded = decodeGameSaveState(row.state_json);
  if (!decoded.ok) {
    throw new Error(decoded.error);
  }
  return {
    record: {
      moduleId: scope.moduleId,
      integrationType: scope.integrationType,
      stateVersion,
      revision,
      state: decoded.state,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
    summary: {
      moduleId: scope.moduleId,
      integrationType: scope.integrationType,
      stateVersion,
      revision,
      byteLength: decoded.byteLength,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
  };
}
