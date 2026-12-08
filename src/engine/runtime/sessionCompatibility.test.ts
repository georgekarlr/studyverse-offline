import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  getStandaloneSessionModeOptions,
  makeContinuousSessionRequirements,
  parseSessionRequirements,
  resolveModuleSessionRequirements,
  resolveSessionSelectionDefaults,
  resolveStandaloneSessionLaunchMode,
  sameSessionRequirements,
  serializeSessionRequirements,
  sessionRequirementsFromPresetId,
  sessionRequirementsToPresetId,
  validateSessionLaunchConfiguration,
} from './sessionCompatibility';
import type { GameModuleRecord } from '../../types/study';

test('parseSessionRequirements validates allowlisted shapes and rejects malformed metadata', () => {
  assert.equal(parseSessionRequirements(undefined), undefined);
  assert.equal(parseSessionRequirements(null), undefined);

  const normalized = parseSessionRequirements({
    progressionPolicy: 'continuous_only',
    allowedEncounterModes: ['mastery', 'completion'],
    defaultEncounterMode: 'completion',
    requiredCheckMode: 'after_answering',
  });
  assert.deepEqual(normalized, {
    progressionPolicy: 'continuous_only',
    allowedEncounterModes: ['completion', 'mastery'],
    defaultEncounterMode: 'completion',
    requiredCheckMode: 'after_answering',
  });

  for (const invalid of [
    'continuous_only',
    [],
    { progressionPolicy: 'continuous_only', allowedEncounterModes: ['standard', 'completion'], defaultEncounterMode: 'completion', requiredCheckMode: 'after_answering' },
    { progressionPolicy: 'continuous_only', allowedEncounterModes: ['completion'], defaultEncounterMode: 'completion' },
    { progressionPolicy: 'continuous_only', allowedEncounterModes: ['completion'], defaultEncounterMode: 'mastery', requiredCheckMode: 'after_answering' },
    { progressionPolicy: 'any', allowedEncounterModes: ['completion'], defaultEncounterMode: 'completion' },
    { progressionPolicy: 'any', allowedEncounterModes: ['standard', 'standard'], defaultEncounterMode: 'standard' },
    { progressionPolicy: 'any', allowedEncounterModes: ['standard'], defaultEncounterMode: 'standard', requiredCheckMode: 'after_answering' },
    { progressionPolicy: 'any', allowedEncounterModes: ['standard'], defaultEncounterMode: 'standard', extraKey: true },
  ]) {
    assert.throws(() => parseSessionRequirements(invalid));
  }
});

test('resolveModuleSessionRequirements never infers constraints from mutable names', () => {
  const unmarkedBossNamed: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> & { name: string } = {
    name: 'Boss Arena 3D.studyverse-app.html',
    game_type: 'study_session',
    session_requirements: undefined,
  };
  assert.equal(resolveModuleSessionRequirements(unmarkedBossNamed), null);

  const declared: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> & { name: string } = {
    name: 'Renamed Custom Title',
    game_type: 'study_session',
    session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  };
  assert.deepEqual(resolveModuleSessionRequirements(declared), CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(
    sameSessionRequirements(declared.session_requirements, makeContinuousSessionRequirements(['mastery', 'completion'], 'completion')),
    true
  );
  assert.equal(
    serializeSessionRequirements(sessionRequirementsFromPresetId(sessionRequirementsToPresetId(CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS))),
    serializeSessionRequirements(CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS)
  );
});

test('resolveSessionSelectionDefaults produces atomic compatible defaults for continuous-only vs standard games', () => {
  const continuousDefaults = resolveSessionSelectionDefaults({
    requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: true,
  });
  assert.equal(continuousDefaults.checkMode, 'after_answering');
  assert.equal(continuousDefaults.encounterMode, 'completion');
  assert.deepEqual(continuousDefaults.allowedCheckModes, ['after_answering']);
  assert.deepEqual(continuousDefaults.allowedEncounterModes, ['completion', 'mastery']);
  assert.equal(continuousDefaults.requiresContinuousEncounter, true);

  const userMasteryChoice = resolveSessionSelectionDefaults({
    requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
    currentCheckMode: 'after_answering',
    currentEncounterMode: 'mastery',
    preferDefault: false,
  });
  assert.equal(userMasteryChoice.checkMode, 'after_answering');
  assert.equal(userMasteryChoice.encounterMode, 'mastery');

  const unmarkedDefaults = resolveSessionSelectionDefaults({
    requirements: null,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'mastery',
    preferDefault: true,
  });
  assert.equal(unmarkedDefaults.checkMode, 'review_at_end');
  assert.equal(unmarkedDefaults.encounterMode, 'standard');
  assert.equal(unmarkedDefaults.lockedCheckMode, null);
});

test('validateSessionLaunchConfiguration rejects incompatible checkMode/progression/layout combinations', () => {
  const mod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: mod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: mod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'mastery' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: mod, layout: 'one_at_a_time', checkMode: 'review_at_end', encounterMode: 'completion' }).ok,
    false
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: mod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'standard' }).ok,
    false
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: mod, layout: 'paper_mode', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    false
  );
  const completionOnlyMod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: makeContinuousSessionRequirements(['completion'], 'completion'),
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: completionOnlyMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'mastery' }).ok,
    false
  );
});

test('standalone option resolution filters incompatible modes and locks valid continuous defaults', () => {
  const continuous = getStandaloneSessionModeOptions(CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(continuous.requiresContinuousEncounter, true);
  assert.equal(continuous.defaultValue, 'encounter_completion');
  assert.deepEqual(continuous.options.map((o) => o.value), ['encounter_completion', 'encounter_mastery']);

  const resolvedFallback = resolveStandaloneSessionLaunchMode('review_at_end', CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(resolvedFallback.value, 'encounter_completion');
  assert.equal(resolvedFallback.checkMode, 'after_answering');
  assert.equal(resolvedFallback.encounterMode, 'completion');

  const resolvedMastery = resolveStandaloneSessionLaunchMode('encounter_mastery', CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(resolvedMastery.value, 'encounter_mastery');
  assert.equal(resolvedMastery.encounterMode, 'mastery');

  const unmarked = getStandaloneSessionModeOptions(null);
  assert.equal(unmarked.defaultValue, 'review_at_end');
  assert.equal(unmarked.options.length, 4);
});
