import assert from 'node:assert/strict';
import test from 'node:test';
import { createIndependentStarter } from './independentAuthoring';
import {
  getIndependentFrameworkContract,
  INDEPENDENT_FRAMEWORKS,
} from './independentFrameworkPolicy';
import {
  buildIndependentSandboxDocument,
  MAX_INDEPENDENT_DOCUMENT_BYTES,
} from './independentSandboxDocument';
import { prepareLocalEngineSource } from './localEngineProject';
import { SANDBOX_CSP_POLICY } from './sandboxPolicy';

test('all four independent frameworks compile into CSP-hardened study-free sandbox documents within budget', async () => {
  for (const fw of INDEPENDENT_FRAMEWORKS) {
    const starter = createIndependentStarter(fw.id);
    const contract = getIndependentFrameworkContract(fw.id);
    assert.equal(starter.entryFile, contract.entryFile);

    const bundles = await prepareLocalEngineSource({
      framework: fw.id,
      files: starter.files,
      entryFile: starter.entryFile,
      sourceCode: starter.files[0].content,
    });
    const html = buildIndependentSandboxDocument(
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
    assert.ok(html.includes('STUDYVERSE_INDEPENDENT_READY'));
    assert.ok(html.includes(`tok-${fw.id}`));
    assert.equal(html.includes('answer_key'), false);
    assert.equal(html.includes('requestActivity'), false);
    assert.equal(html.includes('submitAnswer'), false);
    assert.ok(new TextEncoder().encode(html).byteLength <= MAX_INDEPENDENT_DOCUMENT_BYTES);
  }
});

test('independent sandbox document builder rejects invalid entry paths and missing tokens', () => {
  const starter = createIndependentStarter('vanilla');
  assert.throws(
    () =>
      buildIndependentSandboxDocument(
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
      buildIndependentSandboxDocument(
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
