import test from 'node:test';
import assert from 'node:assert/strict';
import type { GameModuleRecord } from '../../types/study';
import { createIndependentStarter } from './independentAuthoring';
import { independentGameLaunchEligibility } from './independentEligibility';
import type { GameSaveSummary } from './gameSaveTypes';

const starter = createIndependentStarter('vanilla');
const baseMod: GameModuleRecord = {
  id: 'ind_1',
  name: 'Starlight Orb',
  bundle_name: null,
  description: 'Self-contained arcade game.',
  game_type: 'independent',
  framework: 'vanilla',
  supported_types: [],
  installed: true,
  is_builtin: false,
  source_code: starter.files[0].content,
  files: starter.files,
  entry_file: starter.entryFile,
  state_version: 2,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const cleanSave: GameSaveSummary = {
  moduleId: 'ind_1',
  integrationType: 'independent',
  stateVersion: 2,
  revision: 4,
  byteLength: 256,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

test('independentGameLaunchEligibility handles fresh, compatible, incompatible, uninstalled, and wrong-category saves', () => {
  const fresh = independentGameLaunchEligibility(baseMod, null);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.canPlayNew, true);
  assert.equal(fresh.canContinue, false);
  assert.equal(fresh.saveCompatibility, 'new');

  const resumed = independentGameLaunchEligibility(baseMod, cleanSave);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.canPlayNew, true);
  assert.equal(resumed.canContinue, true);
  assert.equal(resumed.saveCompatibility, 'compatible');

  const incompatible = independentGameLaunchEligibility(baseMod, { ...cleanSave, stateVersion: 1 });
  assert.equal(incompatible.ok, false);
  assert.equal(incompatible.canPlayNew, false);
  assert.equal(incompatible.canContinue, false);
  assert.equal(incompatible.saveCompatibility, 'incompatible');
  assert.match(incompatible.reason ?? '', /incompatible with v2/i);

  assert.equal(independentGameLaunchEligibility({ ...baseMod, installed: false }, null).ok, false);
  assert.equal(independentGameLaunchEligibility({ ...baseMod, game_type: 'study_adventure' }, null).ok, false);
  assert.equal(independentGameLaunchEligibility({ ...baseMod, supported_types: ['multiple_choice'] }, null).ok, false);
  assert.equal(independentGameLaunchEligibility(baseMod, null, ['ind_1']).ok, false);
  assert.equal(independentGameLaunchEligibility(baseMod, { ...cleanSave, moduleId: 'other' }).ok, false);
});
