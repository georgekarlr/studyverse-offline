import { visualLabel } from './studyImages';
import type {
  CanonicalStudyItem,
  EvaluationResult,
  FillBlankItem,
  LearnerAnswer,
  MatchingItem,
  MultipleChoiceItem,
  MultipleSelectItem,
  OrderingItem,
  ShortAnswerItem,
} from '../types/study';

const SUBSCRIPT_SUPERSCRIPT_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '₊': '+',
  '₋': '-',
  '⁺': '+',
  '⁻': '-',
};

export function normalizeTextForComparison(
  value: string,
  options: { caseSensitive?: boolean; normalizeUnicode?: boolean; trimWhitespace?: boolean } = {}
): string {
  const { caseSensitive = false, normalizeUnicode = true, trimWhitespace = true } = options;
  let result = value;
  if (normalizeUnicode) {
    result = result.normalize('NFKC');
    result = Array.from(result)
      .map((ch) => SUBSCRIPT_SUPERSCRIPT_MAP[ch] ?? ch)
      .join('');
    // Collapse internal multiple spaces to single space
    result = result.replace(/\s+/g, ' ');
  }
  if (trimWhitespace) {
    result = result.trim();
  }
  if (!caseSensitive) {
    result = result.toLowerCase();
  }
  return result;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function evaluateStudyItem(item: CanonicalStudyItem, answer: LearnerAnswer): EvaluationResult {
  switch (item.item_type) {
    case 'flashcard': {
      const reviewed = answer.kind === 'flashcard' && answer.reviewed;
      return {
        valid: reviewed,
        isCorrect: reviewed,
        isCompletionOnly: true,
        score: reviewed ? 1 : 0,
        feedback: reviewed
          ? 'Card marked as reviewed.'
          : 'Flip the card and mark it as reviewed to continue.',
        correctAnswerDisplay: item.content.back || item.content.back_image?.image_alt || 'Image answer',
      };
    }

    case 'multiple_choice':
      return evaluateMultipleChoice(item, answer);

    case 'multiple_select':
      return evaluateMultipleSelect(item, answer);

    case 'short_answer':
      return evaluateShortAnswer(item, answer);

    case 'fill_blank':
      return evaluateFillBlank(item, answer);

    case 'matching':
      return evaluateMatching(item, answer);

    case 'ordering':
      return evaluateOrdering(item, answer);
    default:
      return { valid: false, isCorrect: false, isCompletionOnly: false, score: 0, feedback: 'Unsupported study item type.', correctAnswerDisplay: '' };
  }
}

function evaluateMultipleChoice(item: MultipleChoiceItem, answer: LearnerAnswer): EvaluationResult {
  const correctId = item.answer_key.evaluator.correct_choice_id;
  const correctOpt = item.content.options.find((o) => o.id === correctId);
  const correctDisplay = correctOpt ? visualLabel(correctOpt, item.content.options) : correctId;
  const explanation = item.answer_key.explanation?.general;

  if (answer.kind !== 'single_choice' || !answer.choiceId) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Select an answer choice before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  const isCorrect = answer.choiceId === correctId;
  return {
    valid: true,
    isCorrect,
    isCompletionOnly: false,
    score: isCorrect ? 1 : 0,
    feedback: isCorrect
      ? 'Correct answer.'
      : `Incorrect. The correct answer is "${correctDisplay}".`,
    correctAnswerDisplay: correctDisplay,
    explanation,
  };
}

function evaluateMultipleSelect(item: MultipleSelectItem, answer: LearnerAnswer): EvaluationResult {
  const correctIds = Array.from(new Set(item.answer_key.evaluator.correct_choice_ids));
  const correctSet = new Set(correctIds);
  const correctDisplay = item.content.options
    .filter((o) => correctSet.has(o.id))
    .map((o) => visualLabel(o, item.content.options))
    .join(', ');
  const explanation = item.answer_key.explanation?.general;

  if (answer.kind !== 'multiple_select' || answer.choiceIds.length === 0) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Select at least one option before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  const selectedUnique = Array.from(new Set(answer.choiceIds));
  const selectedSet = new Set(selectedUnique);

  const truePositives = selectedUnique.filter((id) => correctSet.has(id)).length;
  const falsePositives = selectedUnique.filter((id) => !correctSet.has(id)).length;
  const missedIds = correctIds.filter((id) => !selectedSet.has(id));
  const incorrectIds = selectedUnique.filter((id) => !correctSet.has(id));

  const exactMatch = missedIds.length === 0 && incorrectIds.length === 0;
  const mode = item.answer_key.partial_credit_rules?.mode ?? 'proportional';

  // Proportional formula: clamp((TP - FP) / C, 0, 1)
  // Selecting all options when distractors exist yields penalized/0 score, never full credit.
  const rawScore =
    mode === 'exact_only'
      ? exactMatch
        ? 1
        : 0
      : clamp01((truePositives - falsePositives) / Math.max(1, correctIds.length));
  const score = Number(rawScore.toFixed(4));

  let feedback = 'All correct choices selected.';
  if (!exactMatch) {
    const parts: string[] = [];
    if (truePositives > 0) {
      parts.push(`${truePositives}/${correctIds.length} correct selected`);
    }
    if (incorrectIds.length > 0) {
      parts.push(`${incorrectIds.length} incorrect selection(s)`);
    }
    if (missedIds.length > 0) {
      parts.push(`${missedIds.length} missed`);
    }
    feedback = `${parts.join(' · ')}. Score: ${Math.round(score * 100)}%.`;
  }

  return {
    valid: true,
    isCorrect: exactMatch,
    isCompletionOnly: false,
    score,
    feedback,
    correctAnswerDisplay: correctDisplay,
    explanation,
    details: {
      correctCount: truePositives,
      totalCount: correctIds.length,
      missedIds,
      incorrectIds,
    },
  };
}

function evaluateShortAnswer(item: ShortAnswerItem, answer: LearnerAnswer): EvaluationResult {
  const rule=item.answer_key.evaluator;
  const accepted=[rule.expected,...(item.answer_key.accepted_answers??[])].filter(s=>s.trim());
  const options={caseSensitive:rule.case_sensitive,normalizeUnicode:rule.normalize_unicode,trimWhitespace:rule.trim_whitespace};
  const valid=answer.kind==='exact_text'&&answer.answers.length===1&&Boolean(answer.answers[0].trim());
  const correct=valid&&answer.kind==='exact_text'&&accepted.some(s=>normalizeTextForComparison(s,options)===normalizeTextForComparison(answer.answers[0],options));
  return {valid,isCorrect:correct,isCompletionOnly:false,score:correct?1:0,
    feedback:!valid?'Enter your answer before submitting.':correct?'Correct.':'Incorrect.',
    correctAnswerDisplay:accepted.join(' / '),explanation:item.answer_key.explanation?.general};
}

function evaluateFillBlank(item: FillBlankItem, answer: LearnerAnswer): EvaluationResult {
  const { expected, case_sensitive = false, normalize_unicode = true, trim_whitespace = true } =
    item.answer_key.evaluator;
  const explanation = item.answer_key.explanation?.general;

  const blankCount = item.content.blanks.length;
  const acceptedSingle = [expected, ...(item.answer_key.accepted_answers ?? [])].filter(Boolean);

  const correctDisplay =
    blankCount === 1
      ? acceptedSingle.join(' / ')
      : (item.answer_key.blanks_answers ?? [])
          .map((b, i) => `Blank ${i + 1}: ${b.expected}`)
          .join('; ');

  if (answer.kind !== 'exact_text' || answer.answers.length < blankCount) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Fill in all blanks before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  if (answer.answers.slice(0, blankCount).some((val) => !val.trim())) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Enter an answer in every blank before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  const normOpts = {
    caseSensitive: case_sensitive,
    normalizeUnicode: normalize_unicode,
    trimWhitespace: trim_whitespace,
  };

  if (blankCount === 1) {
    const userNorm = normalizeTextForComparison(answer.answers[0], normOpts);
    const matches = acceptedSingle.some(
      (candidate) => normalizeTextForComparison(candidate, normOpts) === userNorm
    );
    return {
      valid: true,
      isCorrect: matches,
      isCompletionOnly: false,
      score: matches ? 1 : 0,
      feedback: matches
        ? 'Correct!'
        : `Incorrect. Accepted answer: ${acceptedSingle.join(' or ')}.`,
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  const blankConfigs = item.answer_key.blanks_answers ?? [];
  let correctBlanks = 0;
  for (let i = 0; i < blankCount; i++) {
    const blankId = item.content.blanks[i].id;
    const cfg = blankConfigs.find((b) => b.blank_id === blankId);
    const accepted = cfg ? [cfg.expected, ...(cfg.accepted_answers ?? [])] : [];
    const userNorm = normalizeTextForComparison(answer.answers[i], normOpts);
    if (accepted.some((c) => normalizeTextForComparison(c, normOpts) === userNorm)) {
      correctBlanks++;
    }
  }

  const score = Number(clamp01(correctBlanks / blankCount).toFixed(4));
  const isCorrect = correctBlanks === blankCount;
  return {
    valid: true,
    isCorrect,
    isCompletionOnly: false,
    score,
    feedback: isCorrect
      ? 'All blanks filled correctly.'
      : `${correctBlanks} of ${blankCount} blanks correct.`,
    correctAnswerDisplay: correctDisplay,
    explanation,
    details: {
      correctCount: correctBlanks,
      totalCount: blankCount,
    },
  };
}

function structuredScore(item: MatchingItem | OrderingItem, correct: number, total: number) {
  // Existing local sets award partial credit. Online sets can explicitly require a perfect match.
  if (item.answer_key.partial_credit_rules?.mode === 'exact_only') return correct === total ? 1 : 0;
  return Number(clamp01(correct / total).toFixed(4));
}

function evaluateMatching(item: MatchingItem, answer: LearnerAnswer): EvaluationResult {
  const correctPairs = item.answer_key.evaluator.correct_pairs;
  const leftLabels = new Map(item.content.left.map((l) => [l.id, visualLabel(l, item.content.left)]));
  const rightLabels = new Map(item.content.right.map((r) => [r.id, visualLabel(r, item.content.right)]));
  const correctDisplay = correctPairs
    .map((p) => `${leftLabels.get(p.left) ?? p.left} → ${rightLabels.get(p.right) ?? p.right}`)
    .join('; ');
  const explanation = item.answer_key.explanation?.general;

  if (answer.kind !== 'matching_pairs' || answer.pairs.length === 0) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Connect pairs before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  const userPairMap = new Map<string, string>();
  for (const p of answer.pairs) {
    userPairMap.set(p.left, p.right);
  }

  if (userPairMap.size < correctPairs.length) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: `Match all ${correctPairs.length} pairs before submitting.`,
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  let matchedCount = 0;
  for (const expected of correctPairs) {
    if (userPairMap.get(expected.left) === expected.right) {
      matchedCount++;
    }
  }

  const score = structuredScore(item, matchedCount, correctPairs.length);
  const isCorrect = matchedCount === correctPairs.length;

  return {
    valid: true,
    isCorrect,
    isCompletionOnly: false,
    score,
    feedback: isCorrect
      ? 'All pairs matched correctly.'
      : `${matchedCount} of ${correctPairs.length} pairs matched correctly.`,
    correctAnswerDisplay: correctDisplay,
    explanation,
    details: {
      correctCount: matchedCount,
      totalCount: correctPairs.length,
    },
  };
}

function evaluateOrdering(item: OrderingItem, answer: LearnerAnswer): EvaluationResult {
  const expectedOrder = item.answer_key.evaluator.correct_order;
  const labelMap = new Map(item.content.choices.map((c) => [c.id, visualLabel(c, item.content.choices)]));
  const correctDisplay = expectedOrder.map((id) => labelMap.get(id) ?? id).join(' → ');
  const explanation = item.answer_key.explanation?.general;

  if (answer.kind !== 'sequence_order' || answer.order.length !== expectedOrder.length) {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: false,
      score: 0,
      feedback: 'Arrange all items before submitting.',
      correctAnswerDisplay: correctDisplay,
      explanation,
    };
  }

  let inPosition = 0;
  for (let i = 0; i < expectedOrder.length; i++) {
    if (answer.order[i] === expectedOrder[i]) {
      inPosition++;
    }
  }

  const isCorrect = inPosition === expectedOrder.length;
  const score = structuredScore(item, inPosition, expectedOrder.length);

  return {
    valid: true,
    isCorrect,
    isCompletionOnly: false,
    score,
    feedback: isCorrect
      ? 'Exact sequence order!'
      : `${inPosition} of ${expectedOrder.length} items in the correct position. Correct order: ${correctDisplay}.`,
    correctAnswerDisplay: correctDisplay,
    explanation,
    details: {
      correctCount: inPosition,
      totalCount: expectedOrder.length,
    },
  };
}
