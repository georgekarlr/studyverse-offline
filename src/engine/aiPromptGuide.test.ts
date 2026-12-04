import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStudyItemsJsonImport } from '../services/studyService';
import type { GameFrameworkId, StudyItemType } from '../types/study';
import {
  ALL_STUDY_ITEM_TYPES,
  buildAdventureGameAiPrompt,
  buildSelectedItemsReferenceJson,
  buildStudyItemJsonAiPrompt,
  buildStudyVerseAiPrompt,
  getFrameworkContractSummary,
  ITEM_CONTRACT_SPECS,
} from './aiPromptGuide';

test('buildStudyVerseAiPrompt covers all 4 frameworks and all seven study item contracts accurately', () => {
  const frameworks: GameFrameworkId[] = ['vanilla', 'react', 'canvas2d', 'web_components'];
  const itemTypes = Object.keys(ITEM_CONTRACT_SPECS) as StudyItemType[];

  for (const framework of frameworks) {
    const fwContract = getFrameworkContractSummary(framework);
    for (const supportedType of itemTypes) {
      const prompt = buildStudyVerseAiPrompt({
        framework,
        supportedType,
        gameConcept: 'Harbor Boat Delivery',
      });
      assert.ok(prompt.includes(fwContract.entryFile), `${framework} prompt includes entry file`);
      assert.ok(prompt.includes(fwContract.signature), `${framework} prompt includes signature`);
      assert.ok(
        prompt.includes(ITEM_CONTRACT_SPECS[supportedType].submitPayload),
        `${supportedType} prompt includes exact submit payload`
      );
      assert.ok(prompt.includes('Harbor Boat Delivery'), 'includes custom game concept');
      assert.ok(prompt.includes('never expect `item.id`'), 'warns against requiring item.id');
    }
  }
});

test('buildStudyItemJsonAiPrompt includes context-first instructions and all seven selected types', () => {
  const prompt = buildStudyItemJsonAiPrompt({
    selectedTypes: ALL_STUDY_ITEM_TYPES,
    itemsPerType: 1,
  });
  assert.ok(prompt.includes('CONTEXT-FIRST SOURCE INSTRUCTIONS'));
  assert.ok(prompt.includes('earlier in THIS SAME AI conversation'));
  assert.ok(prompt.includes('Generate EXACTLY 1 distinct item of EACH selected type (7 items total)'));
  assert.ok(
    prompt.includes(
      'flashcard, multiple_choice, multiple_select, fill_blank, short_answer, matching, ordering'
    )
  );
  assert.ok(prompt.includes('FLASHCARD EXCEPTION'));

  const refJson = buildSelectedItemsReferenceJson(ALL_STUDY_ITEM_TYPES);
  const parsed = parseStudyItemsJsonImport(refJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.validItems.length, 7);
});

test('buildStudyItemJsonAiPrompt and buildSelectedItemsReferenceJson filter dynamically to selected types only', () => {
  const prompt = buildStudyItemJsonAiPrompt({
    selectedTypes: ['multiple_choice', 'fill_blank'],
    itemsPerType: 2,
    focusNote: 'Focus on cellular respiration definitions',
  });
  assert.ok(prompt.includes('using ONLY these registered study item types: multiple_choice, fill_blank.'));
  assert.ok(prompt.includes('Generate EXACTLY 2 distinct items of EACH selected type (4 items total)'));
  assert.ok(prompt.includes('Focus on cellular respiration definitions'));
  assert.ok(prompt.includes('- multiple_choice (Multiple Choice):'));
  assert.ok(prompt.includes('- fill_blank (Fill in the Blank):'));
  assert.ok(!prompt.includes('- connect_dots (Connect the Dots):'));
  assert.ok(!prompt.includes('- ordering (Ordering):'));

  const refJson = buildSelectedItemsReferenceJson(['multiple_choice', 'fill_blank']);
  const parsed = parseStudyItemsJsonImport(refJson);
  assert.equal(parsed.ok, true);
  assert.deepEqual(
    parsed.validItems.map((i) => i.item_type),
    ['multiple_choice', 'fill_blank']
  );
});


test('universal HTML entry works for every supported Study Item type',()=>{
  for(const type of ALL_STUDY_ITEM_TYPES){
    const prompt=buildStudyVerseAiPrompt({framework:'vanilla',supportedType:type,profile:'html_module'});
    assert.ok(prompt.includes('GameSDK.module.submitAnswer'));
    assert.ok(prompt.includes('all seven supported Study Item types'));
  }
});

test('buildAdventureGameAiPrompt includes schema version, checkpoint rules, and all selected item types', () => {
  const prompt = buildAdventureGameAiPrompt({
    framework: 'react',
    supportedTypes: ALL_STUDY_ITEM_TYPES,
    stateVersion: 3,
    gameConcept: 'Clockwork Abbey Chronicles',
  });
  assert.ok(prompt.includes('Save Schema v3'));
  assert.ok(prompt.includes('AdventureGame'));
  assert.ok(prompt.includes('Clockwork Abbey Chronicles'));
  assert.ok(prompt.includes('pendingReceipts'));
  assert.ok(prompt.includes('requestSaveCheckpoint'));
  for (const type of ALL_STUDY_ITEM_TYPES) {
    assert.ok(prompt.includes(ITEM_CONTRACT_SPECS[type].submitPayload));
  }
});
