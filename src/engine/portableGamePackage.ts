import { isActiveStudyItemType, type StudyItemType } from '../types/study';
export const PORTABLE_GAME_SUFFIX = '.studyverse-game.json';
export const MAX_PORTABLE_GAME_BYTES = 3_300_512;

const PACKAGE_CONTRACT = 'studyverse-playable-game-v1';
const ARTIFACT_CONTRACT = 'studyverse-local-compiled-preview-v1';
const MAX_ARTIFACT_BYTES = 1_650_000;
const MAX_SECTION_BYTES = 1_500_000;
const MAX_VERSION = 1_000_000_000;
const GAME_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const ENCODER = new TextEncoder();

export interface PortableGamePackage {
  readonly gameId: string;
  readonly version: number;
  readonly itemType: StudyItemType;
  readonly artifactSha256: string;
  readonly raw: string;
  readonly sections: Readonly<{ logic: string; markup: string; style: string; settings: string }>;
}

function hasFields(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key));
}

function decodeJson(text: string, errorMessage: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(errorMessage);
  }
}

function readCompiledSections(text: string, itemType: string): PortableGamePackage['sections'] {
  const message = 'The saved Game artifact is incompatible or damaged.';
  const artifact = decodeJson(text, message);
  if (!hasFields(artifact, [
    'contract', 'schema_version', 'compiler', 'sdk_protocol', 'item_type', 'entry_path',
    'source_sha256_hex', 'preview_only', 'independently_signed', 'installable_game_package',
    'official_grading_enabled', 'sections',
  ]) || artifact.contract !== ARTIFACT_CONTRACT || artifact.schema_version !== 1 ||
    artifact.compiler !== 'esbuild-wasm-0.25.12' ||
    artifact.sdk_protocol !== 'studyverse-module-learner-v1' || artifact.item_type !== itemType ||
    typeof artifact.entry_path !== 'string' || artifact.entry_path.length > 240 ||
    typeof artifact.source_sha256_hex !== 'string' || !SHA256.test(artifact.source_sha256_hex) ||
    artifact.preview_only !== true || artifact.independently_signed !== false ||
    artifact.installable_game_package !== false || artifact.official_grading_enabled !== false ||
    !hasFields(artifact.sections, ['logic', 'markup', 'style', 'settings'])) {
    throw new Error(message);
  }

  const { logic, markup, style, settings } = artifact.sections;
  if (typeof logic !== 'string' || !logic.trim() || typeof markup !== 'string' || !markup.trim() ||
    typeof style !== 'string' || typeof settings !== 'string' ||
    ENCODER.encode(logic + markup + style + settings).byteLength > MAX_SECTION_BYTES) {
    throw new Error(message);
  }

  const options = decodeJson(settings, message);
  if (!hasFields(options, ['gameMode', 'previewOnly']) || options.gameMode !== 'general' ||
    options.previewOnly !== true) {
    throw new Error(message);
  }
  return Object.freeze({ logic, markup, style, settings });
}

/** Decodes inert package data. The artifact hash checks its bytes; it does not establish authority to run them. */
export async function parsePortableGamePackage(raw: string): Promise<PortableGamePackage> {
  if (!raw || raw.length > MAX_PORTABLE_GAME_BYTES ||
    ENCODER.encode(raw).byteLength > MAX_PORTABLE_GAME_BYTES) {
    throw new Error('The Game package is empty or exceeds the supported size.');
  }

  const invalidPackage = 'Choose a valid StudyVerse Game package.';
  const data = decodeJson(raw, invalidPackage);
  if (!hasFields(data, ['contract', 'game_id', 'version', 'item_type', 'package_sha256_hex', 'artifact_content']) ||
    data.contract !== PACKAGE_CONTRACT || typeof data.game_id !== 'string' || !GAME_ID.test(data.game_id) ||
    typeof data.version !== 'number' || !Number.isSafeInteger(data.version) || data.version < 1 ||
    data.version > MAX_VERSION || typeof data.package_sha256_hex !== 'string' ||
    !SHA256.test(data.package_sha256_hex) || typeof data.artifact_content !== 'string') {
    throw new Error(invalidPackage);
  }
  if (!isActiveStudyItemType(data.item_type)) {
    throw new Error('This Game uses an unsupported Study Item type.');
  }

  const artifactBytes = ENCODER.encode(data.artifact_content);
  if (artifactBytes.byteLength === 0 || artifactBytes.byteLength > MAX_ARTIFACT_BYTES) {
    throw new Error('The saved Game artifact is empty or exceeds the supported size.');
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', artifactBytes));
  const digest = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (digest !== data.package_sha256_hex) {
    throw new Error('The saved Game artifact does not match its checksum. Download it again.');
  }

  return Object.freeze({
    gameId: data.game_id,
    version: data.version,
    itemType: data.item_type,
    artifactSha256: data.package_sha256_hex,
    raw,
    sections: readCompiledSections(data.artifact_content, data.item_type),
  });
}
