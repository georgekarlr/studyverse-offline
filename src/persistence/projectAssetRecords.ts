import type { Database } from 'sql.js';
import type { AssetRevision } from './assetRevisionStore';

export interface ProjectAssetMutation {
  readonly moduleId: string;
  readonly expectedRevision: string | null;
  readonly next: AssetRevision | null;
}

export function copyAssetRevision(value: AssetRevision | null): AssetRevision | null {
  return value && {revision:value.revision,assets:value.assets.map(({descriptor,bytes})=>({
    descriptor:{...descriptor},bytes:Uint8Array.from(bytes),
  }))};
}

export function projectAssetKey(storageKey: string, moduleId: string): [string,string,string] {
  if (!storageKey.startsWith('account:') || storageKey.length === 8 ||
      !moduleId || moduleId.length > 256 || /[\u0000-\u001f\u007f]/u.test(moduleId)) {
    throw new Error('Binary assets require an account-scoped project.');
  }
  return ['game-assets',storageKey,moduleId];
}

export function readAssetRevision(value: unknown): AssetRevision | null {
  if (value === undefined) return null;
  if (!value || typeof value !== 'object') throw new Error('Invalid saved binary revision.');
  const entry = value as AssetRevision;
  if (typeof entry.revision !== 'string' || !entry.revision ||
      !Array.isArray(entry.assets) || entry.assets.some(asset=>
        !asset || !asset.descriptor || !(asset.bytes instanceof Uint8Array))) {
    throw new Error('Invalid saved binary revision.');
  }
  return copyAssetRevision(entry);
}

export function getAssetReference(db: Database, moduleId: string): string | null {
  const rows = db.exec('SELECT revision FROM game_asset_refs WHERE module_id = ?', [moduleId]);
  return (rows[0]?.values[0]?.[0] as string | undefined) ?? null;
}

export function hasProjectAssetReferences(db: Database): boolean {
  return Boolean(db.exec('SELECT 1 FROM game_asset_refs LIMIT 1')[0]?.values.length);
}

export function assetReferenceSignature(db: Database): string {
  return JSON.stringify(db.exec('SELECT module_id, revision FROM game_asset_refs ORDER BY module_id')[0]?.values ?? []);
}
