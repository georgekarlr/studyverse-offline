import type {
  CanonicalStudyItem,
  EvaluationResult,
  LearnerAnswer,
  StudyQueueItem,
} from '../types/study';
import { evaluateStudyItem } from './evaluator';
import { deterministicShuffle } from './deterministicShuffle';

export interface EvaluatedSessionAttempt {
  entry: StudyQueueItem;
  usedModuleName: string;
  result: EvaluationResult;
  answer: LearnerAnswer | null;
}

export function buildSessionQueue(
  queue: StudyQueueItem[],
  shuffle: boolean,
  rng: () => number = Math.random
): StudyQueueItem[] {
  const included = queue.filter((q) => q.included);
  return shuffle ? deterministicShuffle(included, rng) : [...included];
}

export function paginateQueue(
  queue: StudyQueueItem[],
  itemsPerPage: number
): StudyQueueItem[][] {
  if (queue.length === 0) return [];
  const size = Math.max(1, Math.floor(itemsPerPage) || 1);
  const pages: StudyQueueItem[][] = [];
  for (let i = 0; i < queue.length; i += size) {
    pages.push(queue.slice(i, i + size));
  }
  return pages;
}

export function getDefaultUnansweredResult(item: CanonicalStudyItem): EvaluationResult {
  if (item.item_type === 'flashcard') {
    return {
      valid: false,
      isCorrect: false,
      isCompletionOnly: true,
      score: 0,
      feedback: 'Not marked as reviewed.',
      correctAnswerDisplay: item.content.back || item.content.back_image?.image_alt || 'Image answer',
    };
  }
  const placeholderAnswer: LearnerAnswer =
    item.item_type === 'multiple_choice'
      ? { kind: 'single_choice', choiceId: '' }
      : item.item_type === 'multiple_select'
      ? { kind: 'multiple_select', choiceIds: [] }
      : item.item_type === 'fill_blank' || item.item_type === 'short_answer'
      ? { kind: 'exact_text', answers: [] }
      : item.item_type === 'matching'
      ? { kind: 'matching_pairs', pairs: [] }
      : { kind: 'sequence_order', order: [] };

  const fallback = evaluateStudyItem(item, placeholderAnswer);
  return {
    ...fallback,
    valid: false,
    isCorrect: false,
    score: 0,
    feedback: 'No response submitted.',
  };
}

export function evaluateSessionResponses(
  queue: StudyQueueItem[],
  savedAnswers: Record<string, LearnerAnswer>,
  moduleNamesById: Map<string, string>,
  forceStandardModule = false,
  existingEvaluations?: Record<string, EvaluationResult>
): EvaluatedSessionAttempt[] {
  return queue.map((entry) => {
    const usedModuleName = forceStandardModule
      ? 'Study Standard'
      : moduleNamesById.get(entry.moduleId) ?? 'Study Standard';
    const answer = savedAnswers[entry.queueKey] ?? null;
    const preEvaluated = existingEvaluations?.[entry.queueKey];

    if (preEvaluated) {
      return {
        entry,
        usedModuleName,
        result: preEvaluated,
        answer,
      };
    }

    if (!answer) {
      return {
        entry,
        usedModuleName,
        result: getDefaultUnansweredResult(entry.item.data),
        answer: null,
      };
    }

    const evaluated = evaluateStudyItem(entry.item.data, answer);
    if (!evaluated.valid) {
      return {
        entry,
        usedModuleName,
        result: {
          ...evaluated,
          isCorrect: false,
          score: 0,
          feedback: evaluated.feedback || 'Incomplete response.',
        },
        answer,
      };
    }

    return {
      entry,
      usedModuleName,
      result: evaluated,
      answer,
    };
  });
}

export function formatRemainingTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function summarizeSessionAttempts(attempts: EvaluatedSessionAttempt[]): {
  completedCount: number;
  gradedCount: number;
  avgAccuracy: number;
  missedCount: number;
} {
  const graded = attempts.filter((a) => !a.result.isCompletionOnly);
  const avgAccuracy =
    graded.length > 0
      ? Math.round(
          (graded.reduce((acc, a) => acc + a.result.score, 0) / graded.length) * 100
        )
      : 100;
  const missedCount = graded.filter((a) => a.result.score < 1).length;
  return {
    completedCount: attempts.length,
    gradedCount: graded.length,
    avgAccuracy,
    missedCount,
  };
}

/** Display-only projection; never alter trusted grading or persistence. */
export function projectAnswerFeedback(result: EvaluationResult, showCorrectAnswer = true): EvaluationResult {
  if (showCorrectAnswer) return result;
  return {
    valid:result.valid,isCorrect:result.isCorrect,isCompletionOnly:result.isCompletionOnly,
    score:result.score,correctAnswerDisplay:'',
    feedback:!result.valid?'Complete your response before submitting.'
      :result.isCompletionOnly?(result.isCorrect?'Reviewed.':'Not reviewed.')
      :result.isCorrect?'Correct.':result.score>0?'Partial credit.':'Incorrect.',
  };
}

/** Only unique, valid graded misses with a submitted response enter a fresh round. */
export function buildIncorrectReviewQueue(attempts: readonly EvaluatedSessionAttempt[]): StudyQueueItem[] {
  const seen = new Set<string>();
  return attempts.filter(a=>{
    if (!a.answer || !a.result.valid || a.result.isCompletionOnly || a.result.score >= 1 || seen.has(a.entry.queueKey)) return false;
    seen.add(a.entry.queueKey);
    return true;
  }).map(a=>({...a.entry,included:true}));
}
