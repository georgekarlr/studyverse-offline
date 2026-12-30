import {assertOrdinaryProjectIdentity} from '../../marketplace/moduleIdentity';
import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import type { GameModuleRecord } from '../../types/study';
import { MAX_RUNNABLE_APP_BYTES } from '../runnableAppBuilder';
import { prepareLocalEngineSource } from './localEngineProject';
import { createLocalEngineCapability } from './localEngineBundle';
import { buildIndependentSandboxDocument } from './independentSandboxDocument';
import { validateIndependentSupportedTypes } from './independentAuthoring';
import { normalizeSaveStateVersion } from './gameSaveCodec';
import { assertIndependentRunnableRecord, parseIndependentRunnableApp } from './independentRunnableImport';
import {
  INDEPENDENT_RUNNABLE_FORMAT,
  INDEPENDENT_RUNNABLE_VERSION,
  INDEPENDENT_MANIFEST_TAG,
  INDEPENDENT_CONFIG_TAG,
  INDEPENDENT_TOKEN_SLOT,
  type IndependentRunnableManifest,
  type IndependentStandaloneConfig,
} from './independentRunnableContract';
import { standaloneHostPolicy } from './universal/sandboxBootstrap';
import { STANDALONE_PRESENTATION_CSS, standalonePresentationMarkup } from './standalonePresentation';

const host = createLocalEngineCapability({
  version: '1',
  path: '/assets/studyverse-independent-host-v1.js',
  globalName: 'StudyVerseIndependentStandalone',
  moduleId: '__host:independent',
  label: 'Independent game host',
});

const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
const htmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function buildSavedIndependentRunnableApp(input: GameModuleRecord,codeOptimizer?:RunnableCodeOptimizer): Promise<string> {
  assertOrdinaryProjectIdentity(input.id);
  const mod = structuredClone(input);
  if (mod.game_type !== 'independent' || mod.is_builtin || mod.portable_package !== undefined) {
    throw Error('Choose a saved Independent game.');
  }
  let manifest: IndependentRunnableManifest;
  let guestDocument: string;
  if (mod.is_compiled_app) {
    ({ manifest, guestDocument } = assertIndependentRunnableRecord(mod));
  } else {
    const source = {
      framework: mod.framework,
      files: mod.files,
      entryFile: mod.entry_file,
      sourceCode: mod.source_code,
    };
    const bundles = await prepareLocalEngineSource(source);
    guestDocument = buildIndependentSandboxDocument({ ...source, ...bundles,codeOptimizer }, INDEPENDENT_TOKEN_SLOT);
    manifest = {
      format: INDEPENDENT_RUNNABLE_FORMAT,
      version: INDEPENDENT_RUNNABLE_VERSION,
      game_type: 'independent',
      name: mod.name,
      bundle_name: mod.bundle_name,
      description: mod.description,
      framework: mod.framework,
      supported_types: validateIndependentSupportedTypes(mod.supported_types),
      state_version: normalizeSaveStateVersion(mod.state_version ?? 1),
      built_at: new Date().toISOString(),
    };
  }
  const config: IndependentStandaloneConfig = { manifest, guestDocument };
  const code = host.scriptFor(await host.load());
  const controls = [
    ['save', 'Save Sample Checkpoint'],
    ['reload', 'Continue Sample'],
    ['reset', 'Reset Sample Save'],
  ]
    .map(([id, label]) => '<button type="button" id="sv-ind-' + id + '" disabled>' + label + '</button>')
    .join('');
  const menu =
    '<h1>' +
    htmlEscape(manifest.name) +
    '</h1><p>Offline disposable Independent game export. Optional checkpoints live only in memory for this page; no account saves or study history.</p>' +
    '<label><input type="checkbox" id="sv-ind-allow-save" checked> Allow optional sample checkpoints</label>' +
    '<p id="sv-ind-status" role="status">Preparing game…</p>' +
    '<div class="controls">' +
    controls +
    '</div><p id="sv-ind-feedback" role="status"></p>';
  const raw =
    '<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="' +
    standaloneHostPolicy(guestDocument) +
    " frame-src 'self' about:;" +
    '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    htmlEscape(manifest.name) +
    '</title><style>' +
    STANDALONE_PRESENTATION_CSS +
    '</style></head><body>' +
    standalonePresentationMarkup('sv-ind-stage', menu) +
    INDEPENDENT_MANIFEST_TAG +
    json(manifest) +
    '</script>' +
    INDEPENDENT_CONFIG_TAG +
    json(config) +
    '</script><script>' +
    code +
    '\nStudyVerseIndependentStandalone.startStandaloneIndependent();</script></body></html>';
  if (new TextEncoder().encode(raw).byteLength > MAX_RUNNABLE_APP_BYTES) {
    throw Error('Independent runnable exceeds the 14 MiB HTML limit. Export a .studyverse-package.zip package for larger projects.');
  }
  parseIndependentRunnableApp(raw);
  return raw;
}
