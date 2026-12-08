import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVE_STUDY_ITEM_TYPES, type StudyItemType } from '../types/study';
import {
  assertValidModuleAuthoringSupportedTypes,
  getGameIdePolicy,
  STANDARD_STUDY_IDE_POLICY,
  SESSION_STUDY_IDE_POLICY,
  ADVENTURE_STUDY_IDE_POLICY,
  INDEPENDENT_STUDY_IDE_POLICY,
  tryGetGameIdePolicy,
  validateModuleAuthoringSupportedTypes,
} from './gameIdePolicy';

test('getGameIdePolicy returns standard_study policy and fails closed for disabled or unknown types', () => {
  const policy = getGameIdePolicy('standard_study');
  assert.equal(policy.id, 'standard_study');
  assert.equal(policy.descriptor.label, 'Standard Study Games');
  assert.equal(policy.wizardMode, 'single_item_type');
  assert.equal(policy.frameworks.length, 4);

  for (const unknown of ['unknown', '', null]) {
    const res = tryGetGameIdePolicy(unknown);
    assert.equal(res.ok, false);
    assert.throws(() => getGameIdePolicy(unknown), /Unsupported game integration type/i);
  }
});

test('formatSupportedTypesSummary derives active 7-type count instead of hardcoded 8', () => {
  assert.equal(ACTIVE_STUDY_ITEM_TYPES.length, 7);
  const summary = STANDARD_STUDY_IDE_POLICY.formatSupportedTypesSummary(
    [...ACTIVE_STUDY_ITEM_TYPES],
    (t) => t
  );
  assert.equal(summary, 'All 7 Active Study Item Types');
  assert.equal(summary.includes('8'), false);

  assert.equal(
    STANDARD_STUDY_IDE_POLICY.formatSupportedTypesSummary(['multiple_choice'], (t) => `Label:${t}`),
    'Label:multiple_choice'
  );
});

test('validateModuleAuthoringSupportedTypes enforces bounds without silent truncation', () => {
  assert.deepEqual(
    assertValidModuleAuthoringSupportedTypes('standard_study', ['ordering']),
    ['ordering']
  );

  const emptyRes = validateModuleAuthoringSupportedTypes('standard_study', []);
  assert.equal(emptyRes.ok, false);

  const multiRes = validateModuleAuthoringSupportedTypes('standard_study', [
    'multiple_choice',
    'multiple_select',
  ]);
  assert.equal(multiRes.ok, false);
  if (!multiRes.ok) {
    assert.match(multiRes.error, /at most 1/i);
  }

  const retiredRes = validateModuleAuthoringSupportedTypes('standard_study', [
    'math_numeric' as unknown as StudyItemType,
  ]);
  assert.equal(retiredRes.ok, false);

  const independentEmptyRes = validateModuleAuthoringSupportedTypes('independent', []);
  assert.equal(independentEmptyRes.ok, true);
  const independentNonEmptyRes = validateModuleAuthoringSupportedTypes('independent', ['multiple_choice']);
  assert.equal(independentNonEmptyRes.ok, false);
});

test('inspectStoredModuleForEditing warns clearly for legacy multi-type modules without mutating them', () => {
  const single = STANDARD_STUDY_IDE_POLICY.inspectStoredModuleForEditing({
    name: 'Quiz Game',
    supported_types: ['short_answer'],
  });
  assert.equal(single.compatible, true);
  assert.equal(single.primaryType, 'short_answer');
  assert.equal(single.warningMessage, null);

  const legacyMulti = STANDARD_STUDY_IDE_POLICY.inspectStoredModuleForEditing({
    name: 'Legacy Dual Mode',
    supported_types: ['flashcard', 'multiple_choice'],
  });
  assert.equal(legacyMulti.compatible, false);
  assert.equal(legacyMulti.primaryType, 'flashcard');
  assert.match(legacyMulti.warningMessage ?? '', /edits one item type at a time/i);
});

test('session authoring uses verified shared policy contract and multi-type editing support', () => {
  const p = SESSION_STUDY_IDE_POLICY;
  assert.equal(p.descriptor.ready, true);
  const resolved = tryGetGameIdePolicy('study_session');
  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.policy, SESSION_STUDY_IDE_POLICY);
  }
  assert.equal(p.capabilities.githubTransfer, true);
  assert.equal(p.capabilities.sessionRequirements, true);
  assert.equal(p.capabilities.binaryAssets, false);
  assert.deepEqual(
    assertValidModuleAuthoringSupportedTypes('study_session', ['flashcard', 'multiple_choice']),
    ['flashcard', 'multiple_choice']
  );
  assert.equal(validateModuleAuthoringSupportedTypes('study_session', ['flashcard', 'flashcard']).ok, false);
  assert.equal(p.wizardMode, 'multiple_item_types');
  assert.deepEqual(p.frameworks.map((f) => f.id), ['vanilla', 'react', 'canvas2d', 'web_components']);
  assert.match(p.frameworks[3].entrySignature, /StudySessionElement/);
  assert.match(p.frameworks[2].entrySignature, /ctx.onFrame/);
  assert.match(p.frameworks[1].entrySignature, /SessionGame/);
  assert.match(p.frameworks[0].entrySignature, /renderSession/);
  assert.doesNotMatch(p.frameworks[0].entrySignature, /renderGame/);
  assert.equal(STANDARD_STUDY_IDE_POLICY.frameworks.length, 4);
  assert.match(STANDARD_STUDY_IDE_POLICY.frameworks[0].entrySignature, /renderGame/);
  assert.deepEqual(p.validateSupportedTypes(['flashcard', 'multiple_choice']), ['flashcard', 'multiple_choice']);
  const inspected = p.inspectStoredModuleForEditing({
    name: 'Session Mix',
    supported_types: ['flashcard', 'ordering'],
  });
  assert.equal(inspected.compatible, true);
  assert.deepEqual(inspected.supportedTypes, ['flashcard', 'ordering']);
  assert.equal(inspected.warningMessage, null);
});

test('adventure authoring policy defines verified persistent contracts while public Adventure is enabled', () => {
  const p = ADVENTURE_STUDY_IDE_POLICY;
  assert.equal(p.id, 'study_adventure');
  assert.equal(p.descriptor.ready, true);
  assert.match((tryGetGameIdePolicy('study_adventure') as {ok:false;error:string}).error,/separate adventure authoring policy/);
  assert.equal(p.wizardMode, 'multiple_item_types');
  assert.equal(p.defaultStateVersion, 1);
  assert.deepEqual(p.frameworks.map((f) => f.id), ['vanilla', 'react', 'canvas2d', 'web_components']);
  assert.match(p.frameworks[0].entrySignature, /renderAdventure/);
  assert.match(p.frameworks[1].entrySignature, /AdventureGame/);
  assert.match(p.frameworks[2].entrySignature, /ctx\.onFrame/);
  assert.match(p.frameworks[3].entrySignature, /StudyAdventureElement/);
  assert.deepEqual(p.validateSupportedTypes(['flashcard', 'matching']), ['flashcard', 'matching']);
  assert.deepEqual(assertValidModuleAuthoringSupportedTypes('study_adventure', ['flashcard']), ['flashcard']);
  assert.equal(validateModuleAuthoringSupportedTypes('study_adventure', []).ok, false);
  assert.equal(validateModuleAuthoringSupportedTypes('study_adventure', ['flashcard','flashcard']).ok, false);
});

test('independent authoring policy defines verified study-free persistent contracts while enabled', () => {
  const p = INDEPENDENT_STUDY_IDE_POLICY;
  assert.equal(p.id, 'independent');
  assert.equal(p.descriptor.ready, true);
  assert.equal(p.descriptor.studyContext, 'none');
  assert.match((tryGetGameIdePolicy('independent') as { ok: false; error: string }).error, /separate independent authoring policy/);
  assert.equal(p.wizardMode, 'no_study_items');
  assert.equal(p.defaultStateVersion, 1);
  assert.deepEqual(p.frameworks.map((f) => f.id), ['vanilla', 'react', 'canvas2d', 'web_components']);
  assert.match(p.frameworks[0].entrySignature, /renderIndependent/);
  assert.match(p.frameworks[1].entrySignature, /IndependentGame/);
  assert.match(p.frameworks[2].entrySignature, /ctx\.onFrame/);
  assert.match(p.frameworks[3].entrySignature, /StudyIndependentElement/);
  assert.deepEqual(p.validateSupportedTypes([]), []);
  assert.deepEqual(assertValidModuleAuthoringSupportedTypes('independent', []), []);
  assert.equal(validateModuleAuthoringSupportedTypes('independent', ['flashcard']).ok, false);
});

