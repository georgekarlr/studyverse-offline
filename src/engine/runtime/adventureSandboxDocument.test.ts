import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVE_STUDY_ITEM_TYPES } from '../../types/study';
import { createAdventureStarter } from './adventureAuthoring';
import { ADVENTURE_FRAMEWORKS, getAdventureFrameworkContract } from './adventureFrameworkPolicy';
import { buildAdventureSandboxDocument, MAX_ADVENTURE_DOCUMENT_BYTES } from './adventureSandboxDocument';
import { prepareLocalEngineSource } from './localEngineProject';
import { SANDBOX_CSP_POLICY } from './sandboxPolicy';

test('all four adventure frameworks compile cleanly into CSP-hardened sandbox documents within budget', async () => {
  for (const fw of ADVENTURE_FRAMEWORKS) {
    const starter = createAdventureStarter(ACTIVE_STUDY_ITEM_TYPES, fw.id);
    const contract = getAdventureFrameworkContract(fw.id);
    assert.equal(starter.entryFile, contract.entryFile);

    const bundles = await prepareLocalEngineSource({
      framework: fw.id,
      files: starter.files,
      entryFile: starter.entryFile,
      sourceCode: starter.files[0].content,
    });
    const html = buildAdventureSandboxDocument(
      {
        framework: fw.id,
        files: starter.files,
        entryFile: starter.entryFile,
        sourceCode: starter.files[0].content,
        ...bundles,
      },
      `tok-${fw.id}`,
      true
    );

    assert.ok(html.includes(SANDBOX_CSP_POLICY));
    assert.ok(html.includes('STUDYVERSE_ADVENTURE_READY'));
    assert.ok(html.includes(`tok-${fw.id}`));
    assert.equal(html.includes('answer_key'), false);
    assert.ok(new TextEncoder().encode(html).byteLength <= MAX_ADVENTURE_DOCUMENT_BYTES);
  }
});

test('adventure sandbox document builder rejects invalid entry paths and missing tokens', () => {
  const starter = createAdventureStarter(['multiple_choice'], 'vanilla');
  assert.throws(
    () =>
      buildAdventureSandboxDocument(
        {
          framework: 'vanilla',
          files: starter.files,
          entryFile: starter.entryFile,
          sourceCode: '',
        },
        ''
      ),
    /missing token/i
  );

  assert.throws(
    () =>
      buildAdventureSandboxDocument(
        {
          framework: 'vanilla',
          files: [{ path: 'src/main.html', content: '<div></div>' }],
          entryFile: 'src/main.html',
          sourceCode: '',
        },
        'tok'
      ),
    /Invalid source files/i
  );
});
