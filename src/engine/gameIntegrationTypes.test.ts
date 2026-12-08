import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GAME_INTEGRATION_DESCRIPTORS,
  GAME_INTEGRATION_TYPE_IDS,
  filterModulesByIntegrationType,
  getEnabledGameIntegrationDescriptors,
  getGameIntegrationDescriptor,
  isGameIntegrationType,
  isIntegrationTypeEnabled,
  parseGameIntegrationType,
  resolveStoredGameIntegrationType,
  type GameIntegrationType,
} from './gameIntegrationTypes';

test('registry defines canonical IDs and descriptors with all four categories enabled', () => {
  assert.deepEqual(GAME_INTEGRATION_TYPE_IDS, [
    'standard_study',
    'study_session',
    'study_adventure',
    'independent',
  ]);
  assert.equal(GAME_INTEGRATION_DESCRIPTORS.length, 4);

  const enabled = getEnabledGameIntegrationDescriptors();
  assert.deepEqual(
    enabled.map((d) => ({ id: d.id, label: d.label, studyContext: d.studyContext, ready: d.ready })),
    [
      {
        id: 'standard_study',
        label: 'Standard Study Games',
        studyContext: 'item',
        ready: true,
      },
      { id: 'study_session', label: 'Study Session Games', studyContext: 'session', ready: true },
      { id: 'study_adventure', label: 'Study Adventure / RPG', studyContext: 'activity', ready: true },
      { id: 'independent', label: 'Independent Games', studyContext: 'none', ready: true },
    ]
  );

  assert.equal(isIntegrationTypeEnabled('standard_study'), true);
  assert.equal(isIntegrationTypeEnabled('study_session'), true);
  assert.equal(isIntegrationTypeEnabled('study_adventure'), true);
  assert.equal(isIntegrationTypeEnabled('independent'), true);
  assert.equal(isIntegrationTypeEnabled('unknown'), false);

  assert.equal(getGameIntegrationDescriptor('study_session').studyContext, 'session');
  assert.equal(getGameIntegrationDescriptor('study_adventure').studyContext, 'activity');
  assert.equal(getGameIntegrationDescriptor('independent').studyContext, 'none');
  assert.equal(getGameIntegrationDescriptor('independent').maxSupportedTypes, 0);
});

test('explicit ID validation rejects unknown values while missing legacy values default to standard_study', () => {
  for (const id of GAME_INTEGRATION_TYPE_IDS) {
    assert.equal(isGameIntegrationType(id), true);
    assert.equal(parseGameIntegrationType(id), id);
    assert.equal(resolveStoredGameIntegrationType(id), id);
  }

  assert.equal(resolveStoredGameIntegrationType(undefined), 'standard_study');
  assert.equal(resolveStoredGameIntegrationType(null), 'standard_study');

  for (const invalid of ['', ' ', 'standard', 'future_vr', 123, {}]) {
    assert.equal(isGameIntegrationType(invalid), false);
    assert.throws(() => parseGameIntegrationType(invalid), /Unsupported game integration type/i);
    assert.throws(() => resolveStoredGameIntegrationType(invalid), /Unsupported game integration type/i);
  }
});

test('filterModulesByIntegrationType filters strictly by integration type', () => {
  const records: Array<{ id: string; game_type: GameIntegrationType }> = [
    { id: 'std_1', game_type: 'standard_study' },
    { id: 'sess_1', game_type: 'study_session' },
    { id: 'adv_1', game_type: 'study_adventure' },
    { id: 'ind_1', game_type: 'independent' },
    { id: 'std_2', game_type: 'standard_study' },
  ];

  assert.deepEqual(
    filterModulesByIntegrationType(records, 'standard_study').map((m) => m.id),
    ['std_1', 'std_2']
  );
  assert.deepEqual(
    filterModulesByIntegrationType(records, 'study_session').map((m) => m.id),
    ['sess_1']
  );
  assert.throws(
    () => filterModulesByIntegrationType(records, 'bogus' as GameIntegrationType),
    /Unsupported game integration type/i
  );
});
