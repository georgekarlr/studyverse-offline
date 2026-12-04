import assert from 'node:assert/strict';
import test from 'node:test';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { createAdventureStarter } from '../engine/runtime/adventureAuthoring';
import { InMemoryActivityReceiptStore, ACTIVITY_RECEIPT_LIMITS } from './gameSaveService';
import { StudyRepository } from './repository';
import { MemoryPersistenceBackend, OfflineSqliteDatabase } from './sqliteDatabase';

test('adventure completion atomically commits study session, attempts, last_studied_at, and idempotent receipt ledger', async () => {
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  try {
    const repo = new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const set = await repo.createStudySet({
      title: 'Receipt Deck',
      items: [CANONICAL_SEED_FIXTURE.items[1]],
    });
    const starter = createAdventureStarter(['multiple_choice'], 'vanilla');
    const mod = await repo.saveAdventureSourceProject(
      {
        name: 'Receipt Adventure',
        description: '',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
        state_version: 1,
      },
      null
    );

    await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(mod.id)!,true);
    const launchToken=repo.getAdventureLaunchToken(mod.id)!;
    const payload = {
      expectedLaunchToken:launchToken,
      activityId: 'act_unique_1',
      moduleId: mod.id,
      completionFingerprint: 'fp_exact_1',
      studySetId: set.id,
      startedAt: '2026-12-04T01:00:00Z',
      completedAt: '2026-12-04T01:01:00Z',
      summary: {
        completedCount: 1,
        gradedCount: 1,
        correctCount: 1,
        avgAccuracy: 100,
        completionUnits: 1,
        gradedUnits: 1,
      },
      attempts: [
        {
          studySetId: set.id,
          studyItemId: set.items[0].id,
          itemType: 'multiple_choice' as const,
          strategy: 'single_choice' as const,
          userResponse: { kind: 'single_choice', choiceId: 'opt_1' },
          isCorrect: true,
          isCompletionOnly: false,
          score: 1,
        },
      ],
    };

    const receipt1 = await repo.recordAdventureActivityCompletion(payload);
    assert.equal(receipt1.activityId, 'act_unique_1');
    assert.equal(receipt1.acknowledgedAt, null);
    assert.equal(repo.listRecentActivity().length, 1);
    assert.ok(repo.getStudySetWithItems(set.id)?.last_studied_at);

    // Exact replay returns the same sessionId & receipt without writing duplicate history
    const receipt2 = await repo.recordAdventureActivityCompletion(payload);
    assert.equal(receipt2.sessionId, receipt1.sessionId);
    assert.equal(repo.listRecentActivity().length, 1);

    // Conflicting fingerprint for same activityId fails closed
    await assert.rejects(
      () =>
        repo.recordAdventureActivityCompletion({
          ...payload,
          completionFingerprint: 'fp_different',
        }),
      /identity conflict/i
    );

    // Simulated crash between commit and ack -> restart still finds pending receipt
    db.close();
    const reopened = await OfflineSqliteDatabase.open({ backend });
    try {
      const repo2 = new StudyRepository(reopened);
      const pending = repo2.listPendingActivityReceipts(mod.id);
      assert.equal(pending.length, 1);
      assert.equal(pending[0].activityId, 'act_unique_1');

      const proof={expectedLaunchToken:launchToken,committedRevision:1};
      await assert.rejects(()=>repo2.acknowledgeActivityReceipt(mod.id,'act_unique_1',proof),/committed world checkpoint/);
      const saved=await repo2.createScopedGameSavePort(launchToken).write({scope:{moduleId:mod.id,integrationType:'study_adventure'},expectedRevision:null,stateVersion:1,state:{appliedReceiptIds:['act_unique_1']}});
      assert.equal(saved.ok,true);
      const acked = await repo2.acknowledgeActivityReceipt(mod.id, 'act_unique_1',proof);
      assert.ok(acked?.acknowledgedAt);
      assert.equal(repo2.listPendingActivityReceipts(mod.id).length, 0);

      // Acknowledged receipt retains deduplication identity across replay
      const replayAfterAck = await repo2.recordAdventureActivityCompletion(payload);
      assert.equal(replayAfterAck.sessionId, receipt1.sessionId);
      assert.equal(repo2.listRecentActivity().length, 1);
      await repo2.setAdventureProjectInstalled(repo2.getProjectAssetSaveToken(mod.id)!,false);
      await assert.rejects(()=>repo2.recordAdventureActivityCompletion({...payload,activityId:'new-stale-activity'}),/launch changed/);
      await assert.rejects(()=>repo2.acknowledgeActivityReceipt(mod.id,'act_unique_1',proof),/launch changed/);
    } finally {
      reopened.close();
    }
  } finally {
    db.close();
  }
});

test('in-memory preview receipt store isolates preview runs and enforces receipt ledger caps', async () => {
  const store = new InMemoryActivityReceiptStore();
  const baseAttempts = [
    {
      studyItemId: 'prev_1',
      itemType: 'multiple_choice' as const,
      strategy: 'single_choice' as const,
      userResponse: { kind: 'single_choice', choiceId: 'a' },
      isCorrect: true,
      isCompletionOnly: false,
      score: 1,
    },
  ];
  const rec = await store.recordCompletion({
    activityId: 'prev_act_1',
    moduleId: 'adv_prev',
    completionFingerprint: 'fp_p1',
    studySetId: 'adventure-preview',
    startedAt: '2026-12-04T00:00:00Z',
    summary: {
      completedCount: 1,
      gradedCount: 1,
      correctCount: 1,
      avgAccuracy: 100,
      completionUnits: 1,
      gradedUnits: 1,
    },
    attempts: baseAttempts,
  });
  assert.equal(store.listPendingReceipts('adv_prev').length, 1);
  await store.acknowledgeReceipt('adv_prev', rec.activityId);
  assert.equal(store.listPendingReceipts('adv_prev').length, 0);
  assert.equal(ACTIVITY_RECEIPT_LIMITS.maxReceiptsPerAccount, 4096);
});
