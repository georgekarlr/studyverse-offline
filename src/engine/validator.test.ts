import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { validateStudyItem } from './validator';
import {
  parseAndValidateStudySetJson,
  parseStudyItemsJsonImport,
} from '../services/studyService';

test('all seven active sample items pass semantic validation cleanly', () => {
  for (const item of CANONICAL_SEED_FIXTURE.items) {
    const errors = validateStudyItem(item).filter((i) => i.severity === 'error');
    assert.equal(
      errors.length,
      0,
      `Expected no errors for ${item.item_type}, got: ${JSON.stringify(errors)}`
    );
  }
});

test('retired study formats are rejected by active validation and import', () => {
  for(const item_type of ['math_numeric','connect_dots']){
    const item={item_type,content:{},answer_key:{}};
    assert.ok(validateStudyItem(item).some(i=>i.severity==='error'));
    assert.equal(parseStudyItemsJsonImport(JSON.stringify(item)).ok,false);
  }
});

test('fill_blank validator checks prompt {{blank}} count parity', () => {
  const mismatch = {
    item_type: 'fill_blank',
    content: {
      prompt: 'No blank marker here',
      blanks: [{ id: 'blank_1', placeholder: 'Answer' }],
    },
    answer_key: {
      grading_policy: 'auto',
      evaluator: { strategy: 'exact_text', expected: 'hello' },
    },
  };
  const issues = validateStudyItem(mismatch);
  assert.ok(issues.some((i) => i.message.includes('{{blank}}')));
});

test('import parser rejects malformed JSON and reports invalid items safely', () => {
  const badJson = parseAndValidateStudySetJson('{not valid json');
  assert.equal(badJson.ok, false);
  assert.ok(badJson.error?.includes('not valid JSON'));

  const partialBad = parseAndValidateStudySetJson(
    JSON.stringify({
      items: [
        CANONICAL_SEED_FIXTURE.items[0],
        {
          item_type: 'multiple_choice',
          content: { question: 'Bad', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] },
          answer_key: {
            grading_policy: 'auto',
            evaluator: { strategy: 'single_choice', correct_choice_id: 'missing_id' },
          },
        },
      ],
    })
  );
  assert.equal(partialBad.validItems.length, 1);
  assert.equal(partialBad.rejectedItems.length, 1);
});

test('parseStudyItemsJsonImport supports single item, array, bundle, and strict/partial validation', () => {
  const singleRes = parseStudyItemsJsonImport(JSON.stringify(CANONICAL_SEED_FIXTURE.items[1]));
  assert.equal(singleRes.ok, true);
  assert.equal(singleRes.validItems.length, 1);
  assert.equal(singleRes.validItems[0].item_type, 'multiple_choice');

  const arrayRes = parseStudyItemsJsonImport(
    JSON.stringify([CANONICAL_SEED_FIXTURE.items[0], CANONICAL_SEED_FIXTURE.items[3]])
  );
  assert.equal(arrayRes.ok, true);
  assert.equal(arrayRes.validItems.length, 2);

  const bundleRes = parseStudyItemsJsonImport(JSON.stringify(CANONICAL_SEED_FIXTURE));
  assert.equal(bundleRes.ok, true);
  assert.equal(bundleRes.validItems.length, 7);

  const badSyntax = parseStudyItemsJsonImport('{bad json');
  assert.equal(badSyntax.ok, false);
  assert.ok(badSyntax.error?.includes('not valid JSON'));

  const mixedPayload = JSON.stringify([
    CANONICAL_SEED_FIXTURE.items[0],
    {
      item_type: 'multiple_choice',
      content: { question: 'Invalid choice', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] },
      answer_key: {
        grading_policy: 'auto',
        evaluator: { strategy: 'single_choice', correct_choice_id: 'zzz' },
      },
    },
  ]);

  const strictRes = parseStudyItemsJsonImport(mixedPayload, { allowPartial: false });
  assert.equal(strictRes.ok, false);
  assert.equal(strictRes.validItems.length, 1);
  assert.equal(strictRes.rejectedItems.length, 1);

  const partialRes = parseStudyItemsJsonImport(mixedPayload, { allowPartial: true });
  assert.equal(partialRes.ok, true);
  assert.equal(partialRes.validItems.length, 1);
  assert.equal(partialRes.rejectedItems.length, 1);
});
