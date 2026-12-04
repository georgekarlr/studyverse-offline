import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import type { GameModuleRecord, StudySetWithItems } from '../../types/study';
import { createAdventureStarter } from './adventureAuthoring';
import {
  adventureGameLaunchEligibility,
  buildAdventureStudySelection,
} from './adventureEligibility';
import type { GameSaveSummary } from './gameSaveTypes';

const starter = createAdventureStarter(['multiple_choice', 'flashcard'], 'vanilla');
const baseMod: GameModuleRecord = {
  id: 'adv_1',
  name: 'Citadel Quest',
  bundle_name: null,
  description: 'Explore ancient study halls.',
  game_type: 'study_adventure',
  framework: 'vanilla',
  supported_types: ['multiple_choice', 'flashcard'],
  installed: true,
  is_builtin: false,
  source_code: starter.files[0].content,
  files: starter.files,
  entry_file: starter.entryFile,
  state_version: 2,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const compatibleSave: GameSaveSummary = {
  moduleId: 'adv_1',
  integrationType: 'study_adventure',
  stateVersion: 2,
  revision: 4,
  byteLength: 256,
  createdAt: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
} as unknown as GameSaveSummary;
const cleanSave: GameSaveSummary = {
  moduleId: 'adv_1',
  integrationType: 'study_adventure',
  stateVersion: 2,
  revision: 4,
  byteLength: 256,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};
void compatibleSave;

test('adventureGameLaunchEligibility handles new, compatible, incompatible, uninstalled, and wrong-category saves', () => {
  const fresh = adventureGameLaunchEligibility(baseMod, null);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.canPlayNew, true);
  assert.equal(fresh.canContinue, false);
  assert.equal(fresh.saveCompatibility, 'new');

  const resumed = adventureGameLaunchEligibility(baseMod, cleanSave);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.canPlayNew, true);
  assert.equal(resumed.canContinue, true);
  assert.equal(resumed.saveCompatibility, 'compatible');

  const incompatible = adventureGameLaunchEligibility(baseMod, { ...cleanSave, stateVersion: 1 });
  assert.equal(incompatible.ok, false);
  assert.equal(incompatible.canPlayNew, false);
  assert.equal(incompatible.canContinue, false);
  assert.equal(incompatible.saveCompatibility, 'incompatible');
  assert.match(incompatible.reason ?? '', /incompatible with v2/i);

  assert.equal(adventureGameLaunchEligibility({ ...baseMod, installed: false }, null).ok, false);
  assert.equal(adventureGameLaunchEligibility({ ...baseMod, game_type: 'study_session' }, null).ok, false);
  assert.equal(adventureGameLaunchEligibility(baseMod, null, ['adv_1']).ok, false);
  assert.equal(adventureGameLaunchEligibility(baseMod, { ...cleanSave, moduleId: 'other' }).ok, false);
});

test('buildAdventureStudySelection filters to matching active types and allows zero-set exploration mode', () => {
  const sets: StudySetWithItems[] = [
    {
      id: 'set_1',
      title: 'Bio Basics',
      description: '',
      subject: 'Biology',
      tags: [],
      created_at: '',
      updated_at: '',
      last_studied_at: null,
      items: CANONICAL_SEED_FIXTURE.items.map((data, idx) => ({
        id: `it_${idx}`,
        study_set_id: 'set_1',
        position: idx,
        item_type: data.item_type,
        data,
        created_at: '',
        updated_at: '',
      })),
    },
  ];

  const none = buildAdventureStudySelection(sets, [], ['multiple_choice'], 'adv_1');
  assert.equal(none.selectedSetCount, 0);
  assert.equal(none.eligibleItemCount, 0);
  assert.equal(none.explorationOnly, true);

  const selected = buildAdventureStudySelection(
    sets,
    ['set_1'],
    ['multiple_choice', 'flashcard'],
    'adv_1'
  );
  assert.equal(selected.selectedSetCount, 1);
  assert.equal(selected.explorationOnly, false);
  assert.ok(selected.eligibleItemCount >= 2);
  assert.ok(selected.ineligibleSelectedItemCount >= 5);
  assert.ok(
    selected.eligibleQueue.every(
      (q) => q.item.item_type === 'multiple_choice' || q.item.item_type === 'flashcard'
    )
  );
});
