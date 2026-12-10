import { MAX_RUNNABLE_APP_BYTES } from '../runnableAppBuilder';
import {
  MAX_INDEPENDENT_DOCUMENT_BYTES,
  INDEPENDENT_DOCUMENT_PREFIX,
} from './independentSandboxDocument';
import { isIndependentFrameworkSupported } from './independentFrameworkPolicy';
import { validateIndependentSupportedTypes } from './independentAuthoring';
import { normalizeSaveStateVersion } from './gameSaveCodec';
import { detectCrossCategoryRunnableMismatch } from './runnableCrossCategoryGuard';
import {
  INDEPENDENT_RUNNABLE_FORMAT,
  INDEPENDENT_RUNNABLE_VERSION,
  INDEPENDENT_MANIFEST_TAG,
  INDEPENDENT_CONFIG_TAG,
  instantiateIndependentGuest,
  type IndependentRunnableManifest,
} from './independentRunnableContract';
import type { StoredGameModuleRecord } from '../../types/study';

const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));

function block(raw: string, tag: string): unknown {
  const start = raw.indexOf(tag);
  if (start < 0 || raw.indexOf(tag, start + tag.length) !== -1) {
    throw Error('Missing or duplicate Independent game metadata block.');
  }
  const end = raw.indexOf('</script>', start + tag.length);
  if (end < 0) throw Error('Incomplete Independent game metadata.');
  try {
    return JSON.parse(raw.slice(start + tag.length, end));
  } catch {
    throw Error('Invalid Independent game metadata JSON.');
  }
}

function manifest(v: unknown): IndependentRunnableManifest {
  if (
    !exact(v, [
      'format',
      'version',
      'game_type',
      'name',
      'bundle_name',
      'description',
      'framework',
      'supported_types',
      'state_version',
      'built_at',
    ]) ||
    v.format !== INDEPENDENT_RUNNABLE_FORMAT ||
    v.version !== 1 ||
    v.game_type !== 'independent' ||
    typeof v.name !== 'string' ||
    !v.name.trim() ||
    v.name.length > 256 ||
    !(v.bundle_name === null || (typeof v.bundle_name === 'string' && v.bundle_name.length <= 256)) ||
    typeof v.description !== 'string' ||
    v.description.length > 16384 ||
    !isIndependentFrameworkSupported(v.framework) ||
    typeof v.built_at !== 'string' ||
    !Number.isFinite(Date.parse(v.built_at))
  ) {
    throw Error('Invalid Independent game runnable manifest.');
  }
  return {
    format: INDEPENDENT_RUNNABLE_FORMAT,
    version: INDEPENDENT_RUNNABLE_VERSION,
    game_type: 'independent',
    name: v.name,
    bundle_name: v.bundle_name,
    description: v.description,
    framework: v.framework,
    supported_types: validateIndependentSupportedTypes(v.supported_types),
    state_version: normalizeSaveStateVersion(v.state_version),
    built_at: v.built_at,
  };
}

export function parseIndependentRunnableApp(raw: string) {
  if (
    typeof raw !== 'string' ||
    !raw.trim() ||
    raw.length > MAX_RUNNABLE_APP_BYTES ||
    new TextEncoder().encode(raw).byteLength > MAX_RUNNABLE_APP_BYTES
  ) {
    throw Error('Independent runnable exceeds the 14 MiB HTML limit or is empty.');
  }
  const crossCategoryError = detectCrossCategoryRunnableMismatch(raw, 'independent');
  if (crossCategoryError) {
    throw Error(crossCategoryError);
  }
  const metadata = manifest(block(raw, INDEPENDENT_MANIFEST_TAG));
  const config = block(raw, INDEPENDENT_CONFIG_TAG);
  if (
    !exact(config, ['manifest', 'guestDocument']) ||
    JSON.stringify(manifest(config.manifest)) !== JSON.stringify(metadata)
  ) {
    throw Error('Independent runnable manifest and configuration do not match.');
  }
  const guest = config.guestDocument;
  if (
    typeof guest !== 'string' ||
    guest.length > MAX_INDEPENDENT_DOCUMENT_BYTES ||
    new TextEncoder().encode(guest).byteLength > MAX_INDEPENDENT_DOCUMENT_BYTES ||
    !guest.startsWith(INDEPENDENT_DOCUMENT_PREFIX) ||
    !guest.endsWith('</script></body></html>')
  ) {
    throw Error('Invalid isolated Independent guest document.');
  }
  instantiateIndependentGuest(guest, 'independent-validation');
  return { manifest: metadata, guestDocument: guest };
}

export function assertIndependentRunnableRecord(mod: StoredGameModuleRecord) {
  if (
    mod.game_type !== 'independent' ||
    mod.id === 'standard' ||
    mod.is_builtin ||
    !mod.is_compiled_app ||
    typeof mod.compiled_html !== 'string' ||
    mod.source_code !== '' ||
    mod.files !== undefined ||
    mod.entry_file !== undefined ||
    mod.portable_package !== undefined
  ) {
    throw Error('Invalid compiled Independent game record.');
  }
  const parsed = parseIndependentRunnableApp(mod.compiled_html);
  const m = parsed.manifest;
  if (
    mod.name !== m.name ||
    mod.bundle_name !== m.bundle_name ||
    mod.description !== m.description ||
    mod.framework !== m.framework ||
    normalizeSaveStateVersion(mod.state_version ?? 1) !== m.state_version ||
    JSON.stringify(validateIndependentSupportedTypes(mod.supported_types)) !== JSON.stringify(m.supported_types)
  ) {
    throw Error('Saved Independent game metadata does not match the runnable manifest.');
  }
  return parsed;
}

export async function readIndependentRunnableFile(file: Pick<File, 'size' | 'arrayBuffer'>): Promise<string> {
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_RUNNABLE_APP_BYTES) {
    throw Error('Independent runnable must be nonempty UTF-8 HTML no larger than 14 MiB.');
  }
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size) throw Error('File changed during read.');
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  parseIndependentRunnableApp(raw);
  return raw;
}
