import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { evaluateStudyItem, normalizeTextForComparison } from './evaluator';
import type {
  FillBlankItem,
  FlashcardItem,
  MatchingItem,
  MultipleChoiceItem,
  MultipleSelectItem,
  OrderingItem,
} from '../types/study';

const [
  flashcard,
  multipleChoice,
  multipleSelect,
  fillBlank,
  matching,
  ordering,
] = CANONICAL_SEED_FIXTURE.items.slice(0,6) as [
  FlashcardItem,
  MultipleChoiceItem,
  MultipleSelectItem,
  FillBlankItem,
  MatchingItem,
  OrderingItem,
];

test('completion strategy handles flashcard review without inflating auto score', () => {
  const unreviewed = evaluateStudyItem(flashcard, { kind: 'flashcard', reviewed: false });
  assert.equal(unreviewed.valid, false);
  assert.equal(unreviewed.score, 0);

  const reviewed = evaluateStudyItem(flashcard, { kind: 'flashcard', reviewed: true });
  assert.equal(reviewed.valid, true);
  assert.equal(reviewed.isCorrect, true);
  assert.equal(reviewed.isCompletionOnly, true);
  assert.equal(reviewed.score, 1);
  assert.equal(reviewed.correctAnswerDisplay, 'Tokyo');
});

test('single_choice strategy evaluates multiple choice accurately', () => {
  const empty = evaluateStudyItem(multipleChoice, { kind: 'single_choice', choiceId: '' });
  assert.equal(empty.valid, false);

  const right = evaluateStudyItem(multipleChoice, { kind: 'single_choice', choiceId: 'b' });
  assert.equal(right.valid, true);
  assert.equal(right.isCorrect, true);
  assert.equal(right.score, 1);
  assert.equal(right.explanation, '5 + 3 = 8.');

  const wrong = evaluateStudyItem(multipleChoice, { kind: 'single_choice', choiceId: 'a' });
  assert.equal(wrong.valid, true);
  assert.equal(wrong.isCorrect, false);
  assert.equal(wrong.score, 0);
});

test('multiple_select proportional scoring rewards correct picks and penalizes selecting all', () => {
  const exact = evaluateStudyItem(multipleSelect, {
    kind: 'multiple_select',
    choiceIds: ['a', 'c'],
  });
  assert.equal(exact.isCorrect, true);
  assert.equal(exact.score, 1);

  const half = evaluateStudyItem(multipleSelect, {
    kind: 'multiple_select',
    choiceIds: ['a'],
  });
  assert.equal(half.isCorrect, false);
  assert.equal(half.score, 0.5);

  const oneRightOneWrong = evaluateStudyItem(multipleSelect, {
    kind: 'multiple_select',
    choiceIds: ['a', 'b'],
  });
  assert.equal(oneRightOneWrong.isCorrect, false);
  assert.equal(oneRightOneWrong.score, 0);

  // Selecting every option must NOT receive full or positive credit when distractors equal correct count
  const selectAll = evaluateStudyItem(multipleSelect, {
    kind: 'multiple_select',
    choiceIds: ['a', 'b', 'c', 'd'],
  });
  assert.equal(selectAll.isCorrect, false);
  assert.equal(selectAll.score, 0);
});

test('exact_text strategy normalizes Unicode, subscripts, case, and whitespace', () => {
  assert.equal(normalizeTextForComparison('  CO₂  '), 'co2');
  assert.equal(normalizeTextForComparison('Carbon   Dioxide'), 'carbon dioxide');

  const resPrimary = evaluateStudyItem(fillBlank, {
    kind: 'exact_text',
    answers: ['  Carbon Dioxide '],
  });
  assert.equal(resPrimary.isCorrect, true);
  assert.equal(resPrimary.score, 1);

  const resCo2Ascii = evaluateStudyItem(fillBlank, {
    kind: 'exact_text',
    answers: ['co2'],
  });
  assert.equal(resCo2Ascii.isCorrect, true);

  const resCo2Sub = evaluateStudyItem(fillBlank, {
    kind: 'exact_text',
    answers: ['CO₂'],
  });
  assert.equal(resCo2Sub.isCorrect, true);

  const wrong = evaluateStudyItem(fillBlank, {
    kind: 'exact_text',
    answers: ['oxygen'],
  });
  assert.equal(wrong.isCorrect, false);
  assert.equal(wrong.score, 0);
});

test('matching_pairs strategy awards proportional credit per matched pair', () => {
  const full = evaluateStudyItem(matching, {
    kind: 'matching_pairs',
    pairs: [
      { left: 'heart', right: 'pump' },
      { left: 'lungs', right: 'breathe' },
    ],
  });
  assert.equal(full.isCorrect, true);
  assert.equal(full.score, 1);

  const swapped = evaluateStudyItem(matching, {
    kind: 'matching_pairs',
    pairs: [
      { left: 'heart', right: 'breathe' },
      { left: 'lungs', right: 'pump' },
    ],
  });
  assert.equal(swapped.isCorrect, false);
  assert.equal(swapped.score, 0);
});

test('sequence_order strategy evaluates exact order and positional score', () => {
  const exact = evaluateStudyItem(ordering, {
    kind: 'sequence_order',
    order: ['mercury', 'venus', 'earth'],
  });
  assert.equal(exact.isCorrect, true);
  assert.equal(exact.score, 1);

  const partial = evaluateStudyItem(ordering, {
    kind: 'sequence_order',
    order: ['mercury', 'earth', 'venus'],
  });
  assert.equal(partial.isCorrect, false);
  assert.equal(Number(partial.score.toFixed(2)), 0.33);
});
