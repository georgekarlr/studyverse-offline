import { encodeAssetBackupEntries, decodeAssetBackupEntries } from './assetBackupEntries';
import {
  prepareUniversalProjectAssets,
  prepareUniversalSessionDraft,
  UNIVERSAL_PROJECT_DRAFT_BUDGET,
  UNIVERSAL_SESSION_DRAFT_BUDGET,
  type UniversalDraftAsset,
} from './assets/universalSessionDraft';
import type { PreparedCandidateAsset } from './assetPreflight';
import {
  parseEditableModuleJsonImport,
  type EditableModuleJsonExportPayload,
  type ParsedEditableModuleJson,
  type TransferTargetPolicy,
} from '../sharedIdeTransfers';

export const MAX_SESSION_PROJECT_TRANSFER_BYTES = 96 * 1024 * 1024;
const budget = { ...UNIVERSAL_SESSION_DRAFT_BUDGET, maxTotalBytes: 64 * 1024 * 1024 };
const universalBudget = { ...UNIVERSAL_PROJECT_DRAFT_BUDGET, maxTotalBytes: 64 * 1024 * 1024 };

interface UniversalJsonTransferAsset {
  path: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
  dataBase64: string;
  width?: number;
  height?: number;
}

function assertSize(raw: string): void {
  if (
    raw.length > MAX_SESSION_PROJECT_TRANSFER_BYTES ||
    new TextEncoder().encode(raw).byteLength > MAX_SESSION_PROJECT_TRANSFER_BYTES
  ) {
    throw Error('Project JSON exceeds the 96 MiB transfer limit. Export a .studyverse-package.zip instead.');
  }
}

function encodeBytesBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + CHUNK)));
  }
  return btoa(binary);
}

function decodeBytesBase64(raw: string): Uint8Array {
  const clean = raw.replace(/\s+/g, '');
  if (!clean || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw Error('Invalid base64 binary data inside project JSON transfer.');
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function encodeSessionProjectTransfer(
  payload: EditableModuleJsonExportPayload,
  assets: readonly PreparedCandidateAsset[]
) {
  if (payload.game_type !== 'study_session' || payload.framework !== 'vanilla' || !assets.length) {
    throw Error('Choose an editable Vanilla Session asset project.');
  }
  const paths = [...payload.files.map((f) => f.path), payload.entry_file];
  const entries = await encodeAssetBackupEntries(assets, paths, budget);
  // Legacy importers reject the top-level assets field rather than silently omitting binary data.
  const result = { ...payload, asset_format_version: 1 as const, assets: entries };
  assertSize(JSON.stringify(result, null, 2));
  return result;
}

export async function encodeUniversalProjectTransfer(
  payload: EditableModuleJsonExportPayload,
  assets: readonly UniversalDraftAsset[]
) {
  if (payload.framework !== 'vanilla' || !assets.length) {
    throw Error('Only editable Vanilla JS projects support embedded binary assets.');
  }
  const totalBytes = assets.reduce((sum, a) => sum + a.descriptor.byteLength, 0);
  if (totalBytes > universalBudget.maxTotalBytes) {
    throw Error('Embedded binary assets exceed 64 MiB JSON transfer limit. Export a .studyverse-package.zip instead.');
  }
  const encodedAssets: UniversalJsonTransferAsset[] = assets.map((asset) => ({
    path: asset.descriptor.path,
    mimeType: asset.descriptor.mimeType,
    byteLength: asset.descriptor.byteLength,
    sha256: asset.descriptor.sha256,
    dataBase64: encodeBytesBase64(asset.bytes),
    ...(asset.descriptor.width !== undefined ? { width: asset.descriptor.width } : {}),
    ...(asset.descriptor.height !== undefined ? { height: asset.descriptor.height } : {}),
  }));
  const result = {
    ...payload,
    asset_format_version: 2 as const,
    assets: encodedAssets,
  };
  assertSize(JSON.stringify(result, null, 2));
  return result;
}

export async function parseSessionProjectTransfer(
  raw: string,
  policy: TransferTargetPolicy
): Promise<{ ok: true; parsed: ParsedEditableModuleJson } | { ok: false; error: string }> {
  try {
    assertSize(raw);
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw Error('Invalid module JSON.');
    }
    const data = value as Record<string, unknown>;
    if (!Object.hasOwn(data, 'asset_format_version')) {
      return parseEditableModuleJsonImport(raw, policy);
    }

    if (data.asset_format_version === 1) {
      if (
        data.game_type !== 'study_session' ||
        policy.id !== 'study_session' ||
        data.framework !== 'vanilla' ||
        !Array.isArray(data.assets) ||
        !data.assets.length ||
        Object.hasOwn(data, 'binary_assets')
      ) {
        throw Error('Unsupported asset project transfer. Open Study Session Games and choose a compatible asset project.');
      }
      const { assets, asset_format_version: _v, ...source } = data;
      const parsed = parseEditableModuleJsonImport(JSON.stringify(source), policy);
      if (!parsed.ok) return parsed;
      const paths = [...parsed.parsed.files.map((f) => f.path), parsed.parsed.entryFile];
      const decoded = await decodeAssetBackupEntries(assets, paths, budget);
      await prepareUniversalSessionDraft(
        decoded.map((a) => ({ path: a.descriptor.path, bytes: a.bytes })),
        paths
      );
      return { ok: true, parsed: { ...parsed.parsed, assets: decoded } };
    }

    if (data.asset_format_version === 2) {
      if (
        data.framework !== 'vanilla' ||
        !Array.isArray(data.assets) ||
        !data.assets.length ||
        Object.hasOwn(data, 'binary_assets')
      ) {
        throw Error('Unsupported universal asset project transfer.');
      }
      const { assets, asset_format_version: _v, ...source } = data;
      const parsed = parseEditableModuleJsonImport(JSON.stringify(source), policy);
      if (!parsed.ok) return parsed;
      const paths = [...parsed.parsed.files.map((f) => f.path), parsed.parsed.entryFile];
      const inputs: Array<{ path: string; bytes: Uint8Array; expectedSha?: string; expectedLen?: number }> = [];
      for (const rawAsset of assets) {
        if (!rawAsset || typeof rawAsset !== 'object') {
          throw Error('Malformed universal asset entry inside JSON transfer.');
        }
        const rec = rawAsset as Record<string, unknown>;
        if (typeof rec.path !== 'string' || typeof rec.dataBase64 !== 'string') {
          throw Error('Each universal asset entry must contain string path and dataBase64.');
        }
        const bytes = decodeBytesBase64(rec.dataBase64);
        if (typeof rec.byteLength === 'number' && rec.byteLength !== bytes.byteLength) {
          throw Error(`Asset "${rec.path}" byte length does not match encoded data.`);
        }
        inputs.push({
          path: rec.path,
          bytes,
          expectedSha: typeof rec.sha256 === 'string' ? rec.sha256 : undefined,
        });
      }
      const prepared = await prepareUniversalProjectAssets(
        inputs.map((i) => ({ path: i.path, bytes: i.bytes })),
        paths,
        {
          strictSessionGlb: policy.id === 'study_session',
          maxTotalBytes: universalBudget.maxTotalBytes,
        }
      );
      for (const expected of inputs) {
        if (expected.expectedSha) {
          const actual = prepared.find((a) => a.descriptor.path === expected.path);
          if (!actual || actual.descriptor.sha256 !== expected.expectedSha) {
            throw Error(`SHA-256 digest mismatch for asset "${expected.path}" inside project transfer.`);
          }
        }
      }
      return { ok: true, parsed: { ...parsed.parsed, universalAssets: prepared } };
    }

    throw Error(`Unsupported project transfer version (${String(data.asset_format_version)}).`);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Unable to read asset project.',
    };
  }
}

export const parseProjectModuleTransfer = parseSessionProjectTransfer;
