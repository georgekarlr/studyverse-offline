import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import { generateModuleStarterFiles } from '../multiFileBundler';
import { buildRunnableAppHtml } from '../runnableAppBuilder';
import type { CanonicalStudyItem, GameModuleRecord } from '../../types/study';
import {
  SANDBOX_CSP_POLICY,
  applySandboxCsp,
  injectViewportBridgeIntoHtml,
  createRuntimeContext,
  prepareStandardStudyRuntime,
  verifyPortableRuntimePackage,
} from './prepareRuntime';

function makeSourceModule(overrides: Partial<GameModuleRecord> = {}): GameModuleRecord {
  const starter = generateModuleStarterFiles('vanilla', 'multiple_choice');
  return {
    id: 'gmod_test',
    name: 'Test Game',
    bundle_name: null,
    description: 'Unit test module',
    game_type: 'standard_study',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    installed: true,
    is_builtin: false,
    source_code: starter.files[0].content,
    files: starter.files,
    entry_file: starter.entryFile,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makePortableRawPackage(
  itemType: CanonicalStudyItem['item_type'] = 'multiple_choice',
  gameId = '12345678-1234-4234-8234-123456789abc',
  version = 2
): string {
  const artifactContent = JSON.stringify({
    contract: 'studyverse-local-compiled-preview-v1',
    schema_version: 1,
    compiler: 'esbuild-wasm-0.25.12',
    sdk_protocol: 'studyverse-module-learner-v1',
    item_type: itemType,
    entry_path: 'src/index.js',
    source_sha256_hex: 'a'.repeat(64),
    preview_only: true,
    independently_signed: false,
    installable_game_package: false,
    official_grading_enabled: false,
    sections: {
      logic: 'console.log("portable");',
      markup: '<div>Portable Game</div>',
      style: '.box {}',
      settings: JSON.stringify({ gameMode: 'general', previewOnly: true }),
    },
  });
  const packageHash = createHash('sha256').update(artifactContent).digest('hex');
  return JSON.stringify({
    contract: 'studyverse-playable-game-v1',
    game_id: gameId,
    version,
    item_type: itemType,
    package_sha256_hex: packageHash,
    artifact_content: artifactContent,
  });
}

const MC_ITEM = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice')!;

test('createRuntimeContext separates preview vs practice persistence and exit capabilities', () => {
  const previewCtx = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'preview',
    moduleId: 'gmod_1',
    moduleName: 'Preview Game',
    item: MC_ITEM,
    allowExitToStandard: true,
  });
  assert.equal(previewCtx.allowPersistence, false);
  assert.equal(previewCtx.allowedCapabilities.has('submit_answer'), true);
  assert.equal(previewCtx.allowedCapabilities.has('exit_to_standard'), false);
  assert.equal('answer_key' in previewCtx.publicItem, false);

  const practiceCtx = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'practice',
    moduleId: 'gmod_1',
    moduleName: 'Practice Game',
    item: MC_ITEM,
    checkMode: 'review_at_end',
    allowExitToStandard: true,
  });
  assert.equal(practiceCtx.allowPersistence, true);
  assert.equal(practiceCtx.checkMode, 'review_at_end');
  assert.equal(practiceCtx.allowedCapabilities.has('exit_to_standard'), true);
});

test('createRuntimeContext fails closed on inactive integration types', () => {
  for (const inactive of ['study_session', 'study_adventure', 'independent'] as const) {
    assert.throws(
      () =>
        createRuntimeContext({
          integrationType: inactive,
          purpose: 'practice',
          moduleId: 'gmod_future',
          moduleName: 'Future Game',
          item: MC_ITEM,
        }),
      /not active yet/i
    );
  }
});

test('prepareStandardStudyRuntime compiles all 4 frameworks cleanly and strips answer keys', () => {
  const secretMarker = 'SECRET_EXPLANATION_SHOULD_NOT_LEAK_123';
  const itemWithSecret: CanonicalStudyItem = {
    ...MC_ITEM,
    answer_key: {
      ...MC_ITEM.answer_key,
      explanation: { general: secretMarker },
    },
  };

  for (const fw of ['vanilla', 'react', 'canvas2d', 'web_components'] as const) {
    const starter = generateModuleStarterFiles(fw, 'multiple_choice');
    const mod = makeSourceModule({
      framework: fw,
      files: starter.files,
      entry_file: starter.entryFile,
      source_code: starter.files[0].content,
    });
    const res = prepareStandardStudyRuntime({
      module: mod,
      item: itemWithSecret,
      purpose: 'preview',
    });
    assert.equal(res.ok, true);
    if (!res.ok) continue;
    assert.equal(res.prepared.transport, 'source_html');
    if (res.prepared.transport !== 'source_html') continue;
    assert.equal(res.prepared.framework, fw);
    assert.equal(res.prepared.srcDoc.includes(SANDBOX_CSP_POLICY), true);
    assert.equal(res.prepared.srcDoc.includes('STUDYVERSE_VIEWPORT'), true);
    assert.equal(res.prepared.srcDoc.includes('</script>'), true);
    assert.equal(res.prepared.srcDoc.includes('<\\/script>\';'), false);
    assert.equal(res.prepared.srcDoc.includes(secretMarker), false);
    assert.equal(res.prepared.srcDoc.includes('"answer_key"'), false);
  }
});

test('prepareStandardStudyRuntime supports local index.html HTML Module SDK entries', () => {
  const mod = makeSourceModule({
    framework: 'vanilla',
    entry_file: 'index.html',
    source_code: 'export {};',
    files: [
      {
        path: 'index.html',
        content:
          '<!doctype html><html><head><link rel="stylesheet" href="./style.css"></head><body><main id="app">Hi</main><script type="module" src="./main.js"></script></body></html>',
      },
      {
        path: 'main.js',
        content: 'window.GameSDK.module.getItem().then((it) => { console.log(it.item_type); });',
      },
      {
        path: 'style.css',
        content: 'body { color: white; }',
      },
    ],
  });

  const res = prepareStandardStudyRuntime({
    module: mod,
    item: MC_ITEM,
    purpose: 'practice',
    allowExitToStandard: true,
  });
  assert.equal(res.ok, true);
  if (!res.ok || res.prepared.transport !== 'source_html') return;
  assert.equal(res.prepared.context.allowedCapabilities.has('exit_to_standard'), true);
  assert.equal(res.prepared.srcDoc.includes('GameSDK'), true);
  assert.equal(res.prepared.srcDoc.includes(SANDBOX_CSP_POLICY), true);
});

test('prepareStandardStudyRuntime injects item/token into compiled runnable HTML without recompiling', () => {
  const starter = generateModuleStarterFiles('react', 'multiple_choice');
  const compiledHtml = buildRunnableAppHtml({
    name: 'Compiled React Game',
    framework: 'react',
    supportedType: 'multiple_choice',
    files: starter.files,
    entryFile: starter.entryFile,
    sourceCode: starter.files[0].content,
  });

  const mod = makeSourceModule({
    id: 'gapp_1',
    name: 'Compiled React Game',
    framework: 'react',
    is_compiled_app: true,
    compiled_html: compiledHtml,
    source_code: '',
    files: undefined,
    entry_file: undefined,
  });

  const res = prepareStandardStudyRuntime({
    module: mod,
    item: MC_ITEM,
    purpose: 'practice',
    token: 'tok_custom_runnable',
  });
  assert.equal(res.ok, true);
  if (!res.ok || res.prepared.transport !== 'compiled_html') return;
  assert.equal(res.prepared.framework, 'react');
  assert.equal(res.prepared.srcDoc.includes('tok_custom_runnable'), true);
  assert.equal(res.prepared.srcDoc.includes(MC_ITEM.content.question), true);
  assert.equal(res.prepared.srcDoc.includes('"answer_key"'), false);
  assert.equal(res.prepared.srcDoc.includes(SANDBOX_CSP_POLICY), true);
});

test('prepareStandardStudyRuntime fails closed on damaged compiled HTML, built-ins, inactive categories, empty projects, and mismatched types', () => {
  const damagedCompiled = prepareStandardStudyRuntime({
    module: makeSourceModule({
      id: 'gapp_bad',
      is_compiled_app: true,
      compiled_html: '{"name":"source json"}',
    }),
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(damagedCompiled.ok, false);
  if (!damagedCompiled.ok) assert.equal(damagedCompiled.code, 'invalid_compiled_app');

  const builtinAttempt = prepareStandardStudyRuntime({
    module: makeSourceModule({ id: 'standard', is_builtin: true }),
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(builtinAttempt.ok, false);
  if (!builtinAttempt.ok) assert.equal(builtinAttempt.code, 'builtin_not_custom_runtime');

  const inactiveAttempt = prepareStandardStudyRuntime({
    module: makeSourceModule({ game_type: 'study_session' }),
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(inactiveAttempt.ok, false);
  if (!inactiveAttempt.ok) assert.equal(inactiveAttempt.code, 'unsupported_integration_type');

  const emptyAttempt = prepareStandardStudyRuntime({
    module: makeSourceModule({ files: [], source_code: '   ' }),
    item: MC_ITEM,
    purpose: 'preview',
  });
  assert.equal(emptyAttempt.ok, false);
  if (!emptyAttempt.ok) assert.equal(emptyAttempt.code, 'empty_project');

  const wrongTypeAttempt = prepareStandardStudyRuntime({
    module: makeSourceModule({ supported_types: ['flashcard'] }),
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(wrongTypeAttempt.ok, false);
  if (!wrongTypeAttempt.ok) assert.equal(wrongTypeAttempt.code, 'unsupported_item_type');
});

test('prepareStandardStudyRuntime and verifyPortableRuntimePackage preserve portable package isolation and reject ambiguity', async () => {
  const gameId = '12345678-1234-4234-8234-123456789abc';
  const raw = makePortableRawPackage('multiple_choice', gameId, 2);

  const portableMod = makeSourceModule({
    id: `online_${gameId}_v2`,
    is_compiled_app: true,
    compiled_html: undefined,
    portable_package: raw,
    source_code: '',
    files: undefined,
  });

  const snapshotBefore = JSON.stringify(portableMod);
  const res = prepareStandardStudyRuntime({
    module: portableMod,
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(JSON.stringify(portableMod), snapshotBefore);
  assert.equal(res.ok, true);
  if (!res.ok || res.prepared.transport !== 'portable_package') return;

  const verified = await verifyPortableRuntimePackage(res.prepared);
  assert.equal(verified.gameId, gameId);
  assert.equal(verified.version, 2);
  assert.equal(verified.itemType, 'multiple_choice');

  const mismatchIdRes = prepareStandardStudyRuntime({
    module: { ...portableMod, id: `online_${gameId}_v99` },
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(mismatchIdRes.ok, true);
  if (mismatchIdRes.ok && mismatchIdRes.prepared.transport === 'portable_package') {
    const mismatched = mismatchIdRes.prepared;
    await assert.rejects(() => verifyPortableRuntimePackage(mismatched), /did not match/i);
  }

  const ambiguous = prepareStandardStudyRuntime({
    module: { ...portableMod, compiled_html: '<html></html>' },
    item: MC_ITEM,
    purpose: 'practice',
  });
  assert.equal(ambiguous.ok, false);
  if (!ambiguous.ok) assert.equal(ambiguous.code, 'ambiguous_transport');
});

test('sandbox policy is inserted at the real generated document head before guest scripts', () => {
  const html = '<!doctype html>\n<html lang="en">\n<head>\n<script>console.log("startup")</script></head><body></body></html>';
  const secured = applySandboxCsp(injectViewportBridgeIntoHtml(html, 'tok_startup'));
  assert.ok(secured.indexOf(SANDBOX_CSP_POLICY) < secured.indexOf('<script>'));
  for (const invalid of [
    '<!-- <head> --><html><head></head></html>',
    '<!doctype html><html><script>console.log("early")</script><head></head></html>',
    '<!doctype html><html><body><head></head></body></html>',
  ]) {
    assert.throws(() => applySandboxCsp(invalid), /document header/i);
  }
});

test('compiled runtime rejects a malformed document prologue without throwing into the workspace', () => {
  const starter = generateModuleStarterFiles('vanilla', 'multiple_choice');
  const compiled = buildRunnableAppHtml({ name: 'Test', framework: 'vanilla', supportedType: 'multiple_choice', files: starter.files, entryFile: starter.entryFile, sourceCode: '' });
  const invalid = compiled.replace('<head>', '<body><head>');
  const result = prepareStandardStudyRuntime({ module: makeSourceModule({ is_compiled_app: true, compiled_html: invalid }), item: MC_ITEM, purpose: 'practice' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, 'invalid_compiled_app');
});
