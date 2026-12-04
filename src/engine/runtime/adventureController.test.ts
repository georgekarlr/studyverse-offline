import assert from 'node:assert/strict';
import test from 'node:test';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import { ACTIVE_STUDY_ITEM_TYPES, type LearnerAnswer, type StudyQueueItem } from '../../types/study';
import { createAdventureController, MAX_ADVENTURE_ACTIVITY_ITEMS } from './adventureController';
import { ADVENTURE_PROTOCOL_VERSION } from './adventureProtocol';

function fullQueue(): StudyQueueItem[] {
  return ACTIVE_STUDY_ITEM_TYPES.map((type, idx) => {
    const data = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === type)!;
    return {
      queueKey: `k_${idx}`,
      studySetId: 'set_main',
      studySetTitle: 'Main Set',
      included: true,
      moduleId: 'adv_1',
      item: {
        id: `item_${idx}`,
        study_set_id: 'set_main',
        position: idx,
        item_type: type,
        data: structuredClone(data),
        created_at: 't',
        updated_at: 't',
      },
    };
  });
}

function correctAnswerFor(type: (typeof ACTIVE_STUDY_ITEM_TYPES)[number]): LearnerAnswer {
  const item = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === type)!;
  switch (item.item_type) {
    case 'flashcard':
      return { kind: 'flashcard', reviewed: true };
    case 'multiple_choice':
      return { kind: 'single_choice', choiceId: item.answer_key.evaluator.correct_choice_id };
    case 'multiple_select':
      return { kind: 'multiple_select', choiceIds: [...item.answer_key.evaluator.correct_choice_ids] };
    case 'fill_blank':
      return {
        kind: 'exact_text',
        answers: [item.answer_key.evaluator.expected],
      };
    case 'short_answer':
      return { kind: 'exact_text', answers: [item.answer_key.evaluator.expected] };
    case 'matching':
      return {
        kind: 'matching_pairs',
        pairs: item.answer_key.evaluator.correct_pairs.map((p) => ({ ...p })),
      };
    case 'ordering':
      return { kind: 'sequence_order', order: [...item.answer_key.evaluator.correct_order] };
  }
}

test('adventure controller handles empty exploration queue, host activity approval/decline, all 7 types, and rewards', () => {
  const expectedSource = { frame: 1 };
  const token = 'tok_adv';

  // Exploration without study sets: opening activity returns empty cleanly
  const emptyCtrl = createAdventureController({
    moduleId: 'adv_1',
    moduleName: 'Starlight Quest',
    token,
    checkMode: 'after_answering',
    supportedTypes: ACTIVE_STUDY_ITEM_TYPES,
    stateVersion: 1,
    resumedFromSave: false,
    initialSavedState: null,
    initialSaveRevision: null,
    availableQueue: [],
  });
  emptyCtrl.markStarted();
  assert.equal(emptyCtrl.requestHostActivity(), 'empty');
  assert.equal(emptyCtrl.getPhase(), 'world');

  // Full 7-type controller
  let seq = 0;
  const ctrl = createAdventureController({
    moduleId: 'adv_1',
    moduleName: 'Starlight Quest',
    token,
    checkMode: 'after_answering',
    supportedTypes: ACTIVE_STUDY_ITEM_TYPES,
    stateVersion: 1,
    resumedFromSave: false,
    initialSavedState: null,
    initialSaveRevision: null,
    availableQueue: fullQueue(),
    activityIdFactory: () => `act_${++seq}`,
    nowIso: () => '2026-12-04T00:00:00Z',
  });
  assert.equal(ctrl.getPhase(), 'loading');
  assert.equal(ctrl.markStarted(), true);
  assert.equal(ctrl.getPhase(), 'world');

  // Guest requests activity -> host declines -> back to world
  const req1 = ctrl.handleMessage({
    source: expectedSource,
    expectedSource,
    origin: 'null',
    data: {
      version: ADVENTURE_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY',
      requestId: 1,
    },
  });
  assert.equal(req1.accepted, true);
  assert.equal(ctrl.getPhase(), 'activity_requested');
  assert.equal(ctrl.declineActivityRequest(), true);
  assert.equal(ctrl.getPhase(), 'world');

  // Checkpoint blocked while activity requested/active; allowed in world
  const req2 = ctrl.handleMessage({
    source: expectedSource,
    expectedSource,
    origin: 'null',
    data: {
      version: ADVENTURE_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY',
      requestId: 2,
    },
  });
  assert.equal(req2.accepted, true);
  assert.equal(ctrl.approveActivityRequest(), 'opened');
  assert.equal(ctrl.getPhase(), 'activity_active');

  const blockedSave = ctrl.handleMessage({
    source: expectedSource,
    expectedSource,
    origin: 'null',
    data: {
      version: ADVENTURE_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT',
      requestId: 3,
      state: { cheat: true },
    },
  });
  assert.equal(blockedSave.accepted, false);

  // Check cancel discards without reward snapshot
  assert.equal(ctrl.cancelActivity(), true);
  assert.equal(ctrl.getPhase(), 'world');
  assert.equal(ctrl.getPendingCompletionSnapshot(), null);

  // Start second activity and complete all 7 types
  assert.equal(ctrl.requestHostActivity(), 'opened');
  const actState = ctrl.getPublicState().activity!;
  assert.equal(actState.total, ACTIVE_STUDY_ITEM_TYPES.length);
  // Public state never contains answer_key
  assert.equal(JSON.stringify(actState).includes('answer_key'), false);

  for (let i = 0; i < ACTIVE_STUDY_ITEM_TYPES.length; i += 1) {
    const s = ctrl.getPublicState().activity!;
    assert.equal(s.currentIndex, i);
    const ans = correctAnswerFor(ACTIVE_STUDY_ITEM_TYPES[i]);
    const res = ctrl.submitHostAnswer(ans);
    assert.equal(res.ok, true);

    // Submitting invalid replacement while reopened retains previous valid answer
    if (i === 1) {
      assert.equal(ctrl.reopenActivityAnswer(), true);
      const invalidReplace = ctrl.submitHostAnswer({ kind: 'single_choice', choiceId: '' });
      assert.equal(invalidReplace.ok, false);
      assert.deepEqual(ctrl.getPublicState().activity?.answer, ans);
      assert.equal(ctrl.submitHostAnswer(ans).ok, true);
    }

    if (i < ACTIVE_STUDY_ITEM_TYPES.length - 1) {
      assert.equal(ctrl.navigateActivity(i + 1), true);
    }
  }

  assert.equal(ctrl.finishHostActivityToReview(), true);
  assert.equal(ctrl.getPhase(), 'review_pending');
  const snapshot = ctrl.confirmFinishActivity();
  assert.ok(snapshot);
  assert.equal(snapshot?.attempts.length, 7);
  // Flashcard is completion-only (not graded), 6 others are graded and all 6 correct
  assert.equal(snapshot?.summary.completedCount, 7);
  assert.equal(snapshot?.summary.gradedCount, 6);
  assert.equal(snapshot?.summary.correctCount, 6);
  assert.equal(snapshot?.summary.completionUnits, 7);
  assert.equal(snapshot?.summary.gradedUnits, 6);

  ctrl.applyCompletionCommitted({
    activityId: snapshot!.activityId,
    moduleId: 'adv_1',
    integrationType: 'study_adventure',
    sessionId: 'sess_1',
    completionFingerprint: snapshot!.completionFingerprint,
    completedAt: '2026-12-04T00:01:00Z',
    acknowledgedAt: null,
    summary: snapshot!.summary,
  });
  assert.equal(ctrl.getPhase(), 'world');
  assert.equal(ctrl.getPublicState().pendingReceipts.length, 1);

  assert.equal(ctrl.markReceiptAcknowledged(snapshot!.activityId), true);
  assert.equal(ctrl.getPublicState().pendingReceipts.length, 0);
});

test('review_at_end withholds correctness feedback until finish and caps activities at 50 items', () => {
  const bigQueue: StudyQueueItem[] = Array.from({ length: 75 }, (_, i) => {
    const mc = CANONICAL_SEED_FIXTURE.items.find((it) => it.item_type === 'multiple_choice')!;
    return {
      queueKey: `q_${i}`,
      studySetId: 'set_big',
      studySetTitle: 'Big Set',
      included: true,
      moduleId: 'adv_1',
      item: {
        id: `it_${i}`,
        study_set_id: 'set_big',
        position: i,
        item_type: 'multiple_choice',
        data: structuredClone(mc),
        created_at: 't',
        updated_at: 't',
      },
    };
  });

  const ctrl = createAdventureController({
    moduleId: 'adv_1',
    moduleName: 'Deferred World',
    token: 'tok',
    checkMode: 'review_at_end',
    supportedTypes: ['multiple_choice'],
    stateVersion: 1,
    resumedFromSave: false,
    initialSavedState: null,
    initialSaveRevision: null,
    availableQueue: bigQueue,
  });
  ctrl.markStarted();
  assert.equal(ctrl.requestHostActivity(), 'opened');
  assert.equal(ctrl.getPublicState().activity?.total, MAX_ADVENTURE_ACTIVITY_ITEMS);

  // Submit wrong choice -> no correctness feedback leaked in review_at_end
  const res = ctrl.submitHostAnswer({ kind: 'single_choice', choiceId: 'a' });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.state.activity?.feedback, null);
  }
});
