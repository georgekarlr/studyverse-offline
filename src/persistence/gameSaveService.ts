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

export const ACTIVITY_RECEIPT_LIMITS = Object.freeze({
  maxReceiptsPerAccount: 4096,
  maxTotalReceiptBytes: 512 * 1024,
});

interface RegisteredModuleSpec {
  readonly integrationType: GameSaveIntegrationType;
  readonly stateVersion: number;
  readonly launchToken: string | null;
}

interface StoredMemorySave {
  readonly record: GameSaveRecord;
  readonly json: string;
  readonly byteLength: number;
}

/**
 * Isolated in-memory save port for preview/tests. Enforces the exact same
 * codec, byte/depth/node limits, capacity caps, and CAS revision semantics as
 * SQLite without touching account storage.
 */
export class InMemoryGameSaveStore implements GameSavePort {
  private readonly saves = new Map<string, StoredMemorySave>();
  private readonly modules = new Map<string, RegisteredModuleSpec>();
  private clock = 0;

  private nextTimestamp(): string {
    this.clock += 1;
    return new Date(1700000000000 + this.clock * 1000).toISOString();
  }

  registerModule(
    moduleId: string,
    integrationType: GameSaveIntegrationType,
    stateVersion: number,
    launchToken: string | null = null
  ): void {
    const scope = normalizeGameSaveScope(moduleId, integrationType);
    const version = normalizeSaveStateVersion(stateVersion);
    this.modules.set(scope.moduleId, {
      integrationType: scope.integrationType,
      stateVersion: version,
      launchToken,
    });
  }

  async read(scopeInput: GameSaveScope): Promise<GameSaveRecord | null> {
    const scope = normalizeGameSaveScope(scopeInput.moduleId, scopeInput.integrationType);
    const entry = this.saves.get(scope.moduleId);
    if (!entry || entry.record.integrationType !== scope.integrationType) {
      return null;
    }
    return structuredClone(entry.record);
  }

  async readSummary(scopeInput: GameSaveScope): Promise<GameSaveSummary | null> {
    const scope = normalizeGameSaveScope(scopeInput.moduleId, scopeInput.integrationType);
    const entry = this.saves.get(scope.moduleId);
    if (!entry || entry.record.integrationType !== scope.integrationType) {
      return null;
    }
    const { moduleId, integrationType, stateVersion, revision, createdAt, updatedAt } = entry.record;
    return {
      moduleId,
      integrationType,
      stateVersion,
      revision,
      byteLength: entry.byteLength,
      createdAt,
      updatedAt,
    };
  }

  verifyLaunchToken(moduleId: string, expectedLaunchToken: string): boolean {
    const spec = this.modules.get(moduleId);
    if (!spec) return true;
    return spec.launchToken === expectedLaunchToken;
  }

  async write(input: GameSaveWriteInput): Promise<GameSaveWriteResult> {
    let scope: GameSaveScope;
    let stateVersion: number;
    try {
      scope = normalizeGameSaveScope(input.scope.moduleId, input.scope.integrationType);
      stateVersion = normalizeSaveStateVersion(input.stateVersion);
    } catch (error) {
      return {
        ok: false,
        reason: 'invalid_state',
        error: error instanceof Error ? error.message : 'Invalid save scope.',
      };
    }

    const spec = this.modules.get(scope.moduleId);
    if (spec) {
      if (spec.integrationType !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Game module "${scope.moduleId}" does not match "${scope.integrationType}".`,
        };
      }
      if (
        input.expectedLaunchToken !== undefined &&
        input.expectedLaunchToken !== null &&
        spec.launchToken !== null &&
        spec.launchToken !== input.expectedLaunchToken
      ) {
        return {
          ok: false,
          reason: 'stale_launch',
          error: 'The game version or installation changed since launch. Save was blocked.',
        };
      }
      if (spec.stateVersion !== stateVersion) {
        return {
          ok: false,
          reason: 'version_mismatch',
          error: `Save state version ${stateVersion} does not match module schema version ${spec.stateVersion}.`,
        };
      }
    }

    const encoded = encodeGameSaveState(input.state);
    if (!encoded.ok) {
      return {
        ok: false,
        reason: 'invalid_state',
        error: encoded.error,
      };
    }

    const existing = this.saves.get(scope.moduleId) ?? null;
    if (existing && existing.record.integrationType !== scope.integrationType) {
      return {
        ok: false,
        reason: 'wrong_category',
        error: `Saved state for "${scope.moduleId}" belongs to a different category.`,
      };
    }

    const currentRevision = existing ? existing.record.revision : null;
    if (currentRevision !== input.expectedRevision) {
      return {
        ok: false,
        reason: 'conflict',
        error: 'Game save changed concurrently. Reload current saved state before saving.',
        currentSummary: existing ? await this.readSummary(scope) : null,
      };
    }

    if (!existing && this.saves.size >= GAME_SAVE_LIMITS.maxSavesPerAccount) {
      return {
        ok: false,
        reason: 'quota_exceeded',
        error: `Account save limit (${GAME_SAVE_LIMITS.maxSavesPerAccount} saves) reached.`,
      };
    }

    let otherBytes = 0;
    for (const [key, item] of this.saves.entries()) {
      if (key !== scope.moduleId) {
        otherBytes += item.byteLength;
      }
    }
    if (otherBytes + encoded.byteLength > GAME_SAVE_LIMITS.maxAccountBytes) {
      return {
        ok: false,
        reason: 'quota_exceeded',
        error: `Total saved game data exceeds ${GAME_SAVE_LIMITS.maxAccountBytes} bytes.`,
      };
    }

    const now = this.nextTimestamp();
    const record: GameSaveRecord = {
      moduleId: scope.moduleId,
      integrationType: scope.integrationType,
      stateVersion,
      revision: (currentRevision ?? 0) + 1,
      state: structuredClone(encoded.cloned),
      createdAt: existing?.record.createdAt ?? now,
      updatedAt: now,
    };

    this.saves.set(scope.moduleId, {
      record,
      json: encoded.json,
      byteLength: encoded.byteLength,
    });

    return {
      ok: true,
      record: structuredClone(record),
      summary: {
        moduleId: record.moduleId,
        integrationType: record.integrationType,
        stateVersion: record.stateVersion,
        revision: record.revision,
        byteLength: encoded.byteLength,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    };
  }

  async reset(input: {
    readonly scope: GameSaveScope;
    readonly expectedRevision?: number | null;
    readonly expectedLaunchToken?: string | null;
  }): Promise<GameSaveResetResult> {
    const scope = normalizeGameSaveScope(input.scope.moduleId, input.scope.integrationType);
    const spec = this.modules.get(scope.moduleId);
    if (spec) {
      if (spec.integrationType !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Game module "${scope.moduleId}" does not match "${scope.integrationType}".`,
        };
      }
      if (
        input.expectedLaunchToken !== undefined &&
        input.expectedLaunchToken !== null &&
        spec.launchToken !== null &&
        spec.launchToken !== input.expectedLaunchToken
      ) {
        return {
          ok: false,
          reason: 'stale_launch',
          error: 'The game changed since launch. Reload before resetting saved state.',
        };
      }
    }
    const existing = this.saves.get(scope.moduleId);
    if (!existing) {
      return { ok: true, deleted: false };
    }
    if (existing.record.integrationType !== scope.integrationType) {
      return {
        ok: false,
        reason: 'wrong_category',
        error: `Saved state for "${scope.moduleId}" belongs to a different category.`,
      };
    }
    if (
      input.expectedRevision !== undefined &&
      existing.record.revision !== input.expectedRevision
    ) {
      return {
        ok: false,
        reason: 'conflict',
        error: 'Game save changed concurrently before reset.',
      };
    }
    this.saves.delete(scope.moduleId);
    return { ok: true, deleted: true };
  }

  getStats(): { count: number; totalBytes: number } {
    let totalBytes = 0;
    for (const item of this.saves.values()) {
      totalBytes += item.byteLength;
    }
    return { count: this.saves.size, totalBytes };
  }
}

export interface ActivityCompletionPort {
  recordCompletion(input: RecordAdventureActivityCompletionInput): Promise<ActivityCompletionReceipt>;
  acknowledgeReceipt(moduleId: string, activityId: string): Promise<ActivityCompletionReceipt | null>;
  listPendingReceipts(moduleId: string): ActivityCompletionReceipt[];
}

/**
 * Isolated in-memory completion/receipt store for IDE preview & unit tests.
 * Never persists official study history or SQLite receipts.
 */
export class InMemoryActivityReceiptStore implements ActivityCompletionPort {
  private readonly receipts = new Map<string, ActivityCompletionReceipt>();
  private clock = 0;

  async recordCompletion(
    input: RecordAdventureActivityCompletionInput
  ): Promise<ActivityCompletionReceipt> {
    if (!input.attempts.length) {
      throw new Error('Activity completion requires at least one reviewed item.');
    }
    const existing = this.receipts.get(input.activityId);
    if (existing) {
      if (existing.moduleId !== input.moduleId) {
        throw new Error('Activity receipt belongs to a different game module.');
      }
      if (existing.completionFingerprint !== input.completionFingerprint) {
        throw new Error('Activity completion identity conflict. Existing receipt preserved.');
      }
      return structuredClone(existing);
    }

    if (this.receipts.size >= ACTIVITY_RECEIPT_LIMITS.maxReceiptsPerAccount) {
      throw new Error('Preview receipt ledger limit reached.');
    }

    this.clock += 1;
    const completedAt = input.completedAt ?? new Date(1700000000000 + this.clock * 1000).toISOString();
    const summary: AdventureRewardSummary = structuredClone(input.summary);
    const receipt: ActivityCompletionReceipt = {
      activityId: input.activityId,
      moduleId: input.moduleId,
      integrationType: 'study_adventure',
      sessionId: `preview_sess_${this.clock}`,
      completionFingerprint: input.completionFingerprint,
      completedAt,
      acknowledgedAt: null,
      summary,
    };

    const byteLength = utf8ByteLength(JSON.stringify(receipt));
    let existingBytes = 0;
    for (const r of this.receipts.values()) {
      existingBytes += utf8ByteLength(JSON.stringify(r));
    }
    if (existingBytes + byteLength > ACTIVITY_RECEIPT_LIMITS.maxTotalReceiptBytes) {
      throw new Error('Preview receipt ledger byte budget exceeded.');
    }

    this.receipts.set(input.activityId, structuredClone(receipt));
    return structuredClone(receipt);
  }

  async acknowledgeReceipt(
    moduleId: string,
    activityId: string
  ): Promise<ActivityCompletionReceipt | null> {
    const existing = this.receipts.get(activityId);
    if (!existing || existing.moduleId !== moduleId) return null;
    if (existing.acknowledgedAt) return structuredClone(existing);
    this.clock += 1;
    const updated: ActivityCompletionReceipt = {
      ...existing,
      acknowledgedAt: new Date(1700000000000 + this.clock * 1000).toISOString(),
    };
    this.receipts.set(activityId, structuredClone(updated));
    return structuredClone(updated);
  }

  listPendingReceipts(moduleId: string): ActivityCompletionReceipt[] {
    return Array.from(this.receipts.values())
      .filter((r) => r.moduleId === moduleId && r.acknowledgedAt === null)
      .map((r) => structuredClone(r));
  }

  listAllReceipts(): ActivityCompletionReceipt[] {
    return Array.from(this.receipts.values()).map((r) => structuredClone(r));
  }
}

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
