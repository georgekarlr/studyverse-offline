import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import {
  BUILTIN_GAME_MODULES,
  assignModuleToQueueItem,
  buildStudyQueue,
  bulkAssignModuleToQueue,
  isModuleCompatibleWithItem,
  reorderQueueItem,
  toggleQueueItemIncluded,
} from './gameRegistry';
import type { GameModuleRecord, StudySetWithItems } from '../types/study';

function toModuleRecords(): GameModuleRecord[] {
  const now = '2026-11-22T00:00:00.000Z';
  return BUILTIN_GAME_MODULES.map((m) => ({
    ...m,
    created_at: now,
    updated_at: now,
  }));
}

function makeTestSets(): StudySetWithItems[] {
  const now = '2026-11-22T00:00:00.000Z';
  const mcData = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice')!;
  const msData = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_select')!;
  const fcData = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'flashcard')!;

  return [
    {
      id: 'set_a',
      title: 'Set A',
      description: '',
      subject: 'Science',
      tags: [],
      created_at: now,
      updated_at: now,
      last_studied_at: null,
      items: [
        { id: 'a1', study_set_id: 'set_a', position: 0, item_type: 'flashcard', data: fcData, created_at: now, updated_at: now },
        { id: 'a2', study_set_id: 'set_a', position: 1, item_type: 'multiple_choice', data: mcData, created_at: now, updated_at: now },
        { id: 'a3', study_set_id: 'set_a', position: 2, item_type: 'multiple_choice', data: mcData, created_at: now, updated_at: now },
      ],
    },
    {
      id: 'set_b',
      title: 'Set B',
      description: '',
      subject: 'Math',
      tags: [],
      created_at: now,
      updated_at: now,
      last_studied_at: null,
      items: [
        { id: 'b1', study_set_id: 'set_b', position: 0, item_type: 'multiple_select', data: msData, created_at: now, updated_at: now },
        { id: 'b2', study_set_id: 'set_b', position: 1, item_type: 'multiple_choice', data: mcData, created_at: now, updated_at: now },
        { id: 'b3', study_set_id: 'set_b', position: 2, item_type: 'multiple_choice', data: mcData, created_at: now, updated_at: now },
        { id: 'b4', study_set_id: 'set_b', position: 3, item_type: 'flashcard', data: fcData, created_at: now, updated_at: now },
      ],
    },
  ];
}

function makeCustomIdeModule(
  id: string,
  name: string,
  supportedTypes: GameModuleRecord['supported_types'],
  installed = true,
  framework: GameModuleRecord['framework'] = 'vanilla',
  gameType: GameModuleRecord['game_type'] = 'standard_study'
): GameModuleRecord {
  const now = '2026-11-22T00:00:00.000Z';
  return {
    id,
    name,
    bundle_name: 'Custom Bundle',
    description: 'User created IDE module',
    game_type: gameType,
    framework,
    supported_types: supportedTypes,
    installed,
    is_builtin: false,
    source_code: 'function renderGame() {}',
    created_at: now,
    updated_at: now,
  };
}

test('built-in registry includes only Study Standard with zero pre-seeded games', () => {
  const modules = toModuleRecords();
  assert.deepEqual(
    modules.map((m) => m.id),
    ['standard']
  );

  const standard = modules[0];
  assert.equal(standard.name, 'Study Standard');
  assert.equal(standard.game_type, 'standard_study');
  assert.equal(standard.framework, 'vanilla');
  assert.equal(isModuleCompatibleWithItem(standard, 'multiple_select'), true);
  assert.equal(isModuleCompatibleWithItem(standard, 'multiple_choice'), true);
  assert.equal(isModuleCompatibleWithItem(standard, 'flashcard'), true);
});

test('multi-set queue defaults to standard and supports bulk + individual assignment with custom IDE modules, ordering, and exclusion', () => {
  const standard = toModuleRecords()[0];
  const customMc = makeCustomIdeModule('ide_mc', 'Custom Quiz Arena', ['multiple_choice'], true, 'react');
  const customMs = makeCustomIdeModule('ide_ms', 'Custom Multi Target', ['multiple_select'], true, 'canvas2d');
  const sets = makeTestSets();

  // 1. Default queue starts all 7 items on 'standard'
  let queue = buildStudyQueue(sets);
  assert.equal(queue.length, 7);
  assert.ok(queue.every((q) => q.moduleId === 'standard' && q.included === true));

  // 2. Bulk assign custom module to multiple_choice leaves flashcards & multiple_select on standard
  queue = bulkAssignModuleToQueue(queue, customMc, 'multiple_choice');
  assert.equal(queue[0].moduleId, 'standard'); // a1 flashcard
  assert.equal(queue[1].moduleId, 'ide_mc'); // a2 mc
  assert.equal(queue[2].moduleId, 'ide_mc'); // a3 mc
  assert.equal(queue[3].moduleId, 'standard'); // b1 ms
  assert.equal(queue[4].moduleId, 'ide_mc'); // b2 mc
  assert.equal(queue[5].moduleId, 'ide_mc'); // b3 mc
  assert.equal(queue[6].moduleId, 'standard'); // b4 flashcard

  // 3. Configure per-item mix (standard, single-type custom IDE modules)
  queue = assignModuleToQueueItem(queue, queue[2].queueKey, standard);
  queue = assignModuleToQueueItem(queue, queue[3].queueKey, customMs);
  // Incompatible single-type module (customMs only supports multiple_select) cannot be assigned to multiple_choice
  queue = assignModuleToQueueItem(queue, queue[5].queueKey, customMs);

  assert.deepEqual(
    queue.map((q) => q.moduleId),
    ['standard', 'ide_mc', 'standard', 'ide_ms', 'ide_mc', 'ide_mc', 'standard']
  );

  // 4. Uninstalled modules cannot be assigned
  const uninstalled = makeCustomIdeModule('ide_off', 'Disabled Mod', ['multiple_choice'], false);
  const unchanged = assignModuleToQueueItem(queue, queue[1].queueKey, uninstalled);
  assert.equal(unchanged[1].moduleId, 'ide_mc');

  // 5. Reordering moves chosen item first
  const reordered = reorderQueueItem(queue, 3, 0);
  assert.equal(reordered[0].item.id, 'b1');
  assert.equal(reordered[0].moduleId, 'ide_ms');

  // 6. Exclusion filters items cleanly
  const excluded = toggleQueueItemIncluded(reordered, reordered[0].queueKey, false);
  assert.equal(excluded.filter((q) => q.included).length, 6);
});


test('all seven active types can use installed custom games, including Question and Answer',()=>{
  const standard=toModuleRecords()[0];assert.equal(standard.supported_types.length,7);
  for(const type of standard.supported_types){assert.equal(isModuleCompatibleWithItem(makeCustomIdeModule('test','Game',[type]),type),true);}
  for(const retired of ['math_numeric','connect_dots'])assert.equal(isModuleCompatibleWithItem(standard,retired as never),false);
});

test('non-Standard integration types are never eligible for individual items even when supported_types match', () => {
  const sets = makeTestSets();
  const baseQueue = buildStudyQueue(sets);

  for (const futureType of ['study_session', 'study_adventure', 'independent'] as const) {
    const mod = makeCustomIdeModule(
      `mod_${futureType}`,
      `Future ${futureType}`,
      ['multiple_choice', 'flashcard'],
      true,
      'vanilla',
      futureType
    );

    assert.equal(isModuleCompatibleWithItem(mod, 'multiple_choice'), false);
    assert.equal(isModuleCompatibleWithItem(mod, 'flashcard'), false);

    const afterSingleAssign = assignModuleToQueueItem(baseQueue, baseQueue[1].queueKey, mod);
    assert.equal(afterSingleAssign[1].moduleId, 'standard');

    const afterBulkAssign = bulkAssignModuleToQueue(baseQueue, mod, 'multiple_choice');
    assert.ok(afterBulkAssign.every((entry) => entry.moduleId === 'standard'));
  }
});
