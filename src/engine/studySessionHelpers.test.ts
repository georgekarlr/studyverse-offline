import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import type { LearnerAnswer, StudyQueueItem } from '../types/study';
import {
  buildSessionQueue,
  buildIncorrectReviewQueue,
  projectAnswerFeedback,
  evaluateSessionResponses,
  formatRemainingTime,
  paginateQueue,
  summarizeSessionAttempts,
} from './studySessionHelpers';

function makeQueue(): StudyQueueItem[] {
  const now = '2026-11-24T00:00:00.000Z';
  return CANONICAL_SEED_FIXTURE.items.slice(0, 5).map((data, idx) => ({
    queueKey: `set_1::item_${idx}`,
    studySetId: 'set_1',
    studySetTitle: 'Sampler Set',
    included: true,
    moduleId: 'standard',
    item: {
      id: `item_${idx}`,
      study_set_id: 'set_1',
      position: idx,
      item_type: data.item_type,
      data,
      created_at: now,
      updated_at: now,
    },
  }));
}

test('buildSessionQueue preserves arranged order when shuffle is false and keeps original untouched when shuffled', () => {
  const raw = makeQueue();
  raw[2].included = false;

  const arranged = buildSessionQueue(raw, false);
  assert.equal(arranged.length, 4);
  assert.deepEqual(
    arranged.map((q) => q.queueKey),
    ['set_1::item_0', 'set_1::item_1', 'set_1::item_3', 'set_1::item_4']
  );

  const shuffled = buildSessionQueue(raw, true, () => 0.1);
  assert.equal(shuffled.length, 4);
  assert.equal(raw.length, 5);
  assert.equal(raw[0].queueKey, 'set_1::item_0');
});

test('paginateQueue splits queue into Paper Mode pages cleanly', () => {
  const queue = makeQueue(); // 5 items
  const pagesOf2 = paginateQueue(queue, 2);
  assert.equal(pagesOf2.length, 3);
  assert.equal(pagesOf2[0].length, 2);
  assert.equal(pagesOf2[1].length, 2);
  assert.equal(pagesOf2[2].length, 1);

  const pagesOf5 = paginateQueue(queue, 5);
  assert.equal(pagesOf5.length, 1);
  assert.equal(pagesOf5[0].length, 5);
  assert.deepEqual(paginateQueue([], 5), []);
});

test('evaluateSessionResponses grades saved answers and marks unanswered items as 0 without revealing mid-session', () => {
  const queue = makeQueue(); // flashcard, mc (5+3=8 -> b), ms (2,5 -> a,c), fill_blank (carbon dioxide), matching
  const savedAnswers: Record<string, LearnerAnswer> = {
    [queue[0].queueKey]: { kind: 'flashcard', reviewed: true },
    [queue[1].queueKey]: { kind: 'single_choice', choiceId: 'b' }, // correct
    [queue[2].queueKey]: { kind: 'multiple_select', choiceIds: ['a'] }, // 1/2 = 0.5
    [queue[3].queueKey]: { kind: 'exact_text', answers: ['oxygen'] }, // incorrect
    // queue[4] left unanswered
  };

  const moduleNames = new Map([['standard', 'Study Standard']]);
  const attempts = evaluateSessionResponses(queue, savedAnswers, moduleNames, true);

  assert.equal(attempts.length, 5);
  assert.equal(attempts[0].result.isCompletionOnly, true);
  assert.equal(attempts[0].result.isCorrect, true);

  assert.equal(attempts[1].result.isCorrect, true);
  assert.equal(attempts[1].result.score, 1);

  assert.equal(attempts[2].result.isCorrect, false);
  assert.equal(attempts[2].result.score, 0.5);

  assert.equal(attempts[3].result.isCorrect, false);
  assert.equal(attempts[3].result.score, 0);

  assert.equal(attempts[4].result.isCorrect, false);
  assert.equal(attempts[4].result.score, 0);
  assert.equal(attempts[4].result.feedback, 'No response submitted.');

  const summary = summarizeSessionAttempts(attempts);
  assert.equal(summary.completedCount, 5);
  assert.equal(summary.gradedCount, 4);
  assert.equal(summary.missedCount, 3);
  assert.equal(summary.avgAccuracy, 38); // (1 + 0.5 + 0 + 0) / 4 = 0.375 -> 38%
});

test('formatRemainingTime formats mm:ss with zero padding and clamps negatives', () => {
  assert.equal(formatRemainingTime(125), '02:05');
  assert.equal(formatRemainingTime(60), '01:00');
  assert.equal(formatRemainingTime(9), '00:09');
  assert.equal(formatRemainingTime(-4), '00:00');
});

test('results-only projection removes answer-bearing feedback, explanation and per-answer details without changing the grade',()=>{
  const grade={valid:true,isCorrect:false,isCompletionOnly:false,score:.5,feedback:'Correct answer: secret',correctAnswerDisplay:'secret',explanation:'secret',details:{correctCount:1,missedIds:['secret']}};
  assert.deepEqual(projectAnswerFeedback(grade,false),{valid:true,isCorrect:false,isCompletionOnly:false,score:.5,feedback:'Partial credit.',correctAnswerDisplay:''});
  assert.equal(projectAnswerFeedback(grade),grade);
  assert.equal(projectAnswerFeedback({...grade,score:0},false).feedback,'Incorrect.');
  assert.equal(projectAnswerFeedback({...grade,score:1,isCorrect:true},false).feedback,'Correct.');
  assert.equal(grade.correctAnswerDisplay,'secret');
});

test('incorrect review rounds preserve order and module assignments, exclude completion, correct, skipped and invalid items, and deduplicate',()=>{
  const queue=makeQueue();
  queue[2].moduleId='custom-module';
  const answers:Record<string,LearnerAnswer>={
    [queue[0].queueKey]:{kind:'flashcard',reviewed:true},
    [queue[1].queueKey]:{kind:'single_choice',choiceId:'b'},
    [queue[2].queueKey]:{kind:'multiple_select',choiceIds:['a']},
    [queue[3].queueKey]:{kind:'exact_text',answers:['oxygen']},
  };
  const attempts=evaluateSessionResponses(queue,answers,new Map());
  const next=buildIncorrectReviewQueue([...attempts,attempts[2]]);
  assert.deepEqual(next.map(q=>q.queueKey),[queue[2].queueKey,queue[3].queueKey]);
  assert.equal(next[0].moduleId,'custom-module');
  assert.equal(next[0].included,true);
  assert.equal(buildIncorrectReviewQueue(attempts.map(a=>({...a,result:{...a.result,valid:false}}))).length,0);
  assert.equal(buildIncorrectReviewQueue(attempts.map(a=>({...a,result:{...a.result,score:1}}))).length,0);
});
