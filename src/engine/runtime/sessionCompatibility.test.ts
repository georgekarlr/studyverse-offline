import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS,
  LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
  getStandaloneSessionModeOptions,
  makeContinuousSessionRequirements,
  makeLegacyNormalSessionRequirements,
  parseSessionRequirements,
  resolveEffectiveSessionPolicy,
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

  const legacyNormalized = parseSessionRequirements({
    progressionPolicy: 'any',
    allowedEncounterModes: ['mastery', 'standard', 'completion'],
    defaultEncounterMode: 'standard',
  });
  assert.deepEqual(legacyNormalized, {
    progressionPolicy: 'any',
    allowedEncounterModes: ['standard', 'completion', 'mastery'],
    defaultEncounterMode: 'standard',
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

test('resolveModuleSessionRequirements never infers constraints from mutable names and round-trips presets', () => {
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
  for (const preset of [
    'default',
    'continuous_completion_and_mastery',
    'continuous_completion_only',
    'continuous_mastery_only',
    'legacy_normal_compatible',
    'legacy_normal_only',
  ] as const) {
    assert.equal(
      sessionRequirementsToPresetId(sessionRequirementsFromPresetId(preset)),
      preset
    );
  }
  assert.deepEqual(
    makeLegacyNormalSessionRequirements(['mastery', 'standard', 'completion']),
    LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS
  );
  assert.deepEqual(
    sessionRequirementsFromPresetId('legacy_normal_only'),
    LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS
  );
  assert.equal(
    serializeSessionRequirements(sessionRequirementsFromPresetId('default')),
    null
  );
});

test('resolveSessionSelectionDefaults enforces Completion-first continuous policy for unmarked and continuous games, with no_session separation', () => {
  // Unmarked Session Game defaults to Continuous Completion + After Answering and excludes Normal.
  const unmarkedDefaults = resolveSessionSelectionDefaults({
    requirements: null,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: true,
  });
  assert.equal(unmarkedDefaults.checkMode, 'after_answering');
  assert.equal(unmarkedDefaults.encounterMode, 'completion');
  assert.equal(unmarkedDefaults.lockedCheckMode, 'after_answering');
  assert.deepEqual(unmarkedDefaults.allowedCheckModes, ['after_answering']);
  assert.deepEqual(unmarkedDefaults.allowedEncounterModes, ['completion', 'mastery']);
  assert.equal(unmarkedDefaults.requiresContinuousEncounter, true);

  // Deliberate Mastery selection is preserved on same unmarked module (!preferDefault), and still locks checking.
  const unmarkedMasteryChoice = resolveSessionSelectionDefaults({
    requirements: undefined,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'mastery',
    preferDefault: false,
  });
  assert.equal(unmarkedMasteryChoice.encounterMode, 'mastery');
  assert.equal(unmarkedMasteryChoice.checkMode, 'after_answering');
  assert.equal(unmarkedMasteryChoice.lockedCheckMode, 'after_answering');

  // Even without preferDefault, invalid 'standard' falls back to 'completion' on unmarked Session Game.
  const unmarkedRejectsStandard = resolveSessionSelectionDefaults({
    requirements: undefined,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: false,
  });
  assert.equal(unmarkedRejectsStandard.encounterMode, 'completion');
  assert.equal(unmarkedRejectsStandard.checkMode, 'after_answering');

  // Explicit continuous_only Mastery-only honors its declared allowed mode.
  const masteryOnlyDefaults = resolveSessionSelectionDefaults({
    requirements: makeContinuousSessionRequirements(['mastery'], 'mastery'),
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'completion',
    preferDefault: false,
  });
  assert.equal(masteryOnlyDefaults.encounterMode, 'mastery');
  assert.equal(masteryOnlyDefaults.checkMode, 'after_answering');
  assert.deepEqual(masteryOnlyDefaults.allowedEncounterModes, ['mastery']);

  // Explicit legacy Normal-compatible prefers Completion on default, allows Standard when explicitly picked.
  const legacyCompatibleDefault = resolveSessionSelectionDefaults({
    requirements: LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: true,
  });
  assert.equal(legacyCompatibleDefault.encounterMode, 'completion');
  assert.equal(legacyCompatibleDefault.checkMode, 'after_answering');
  assert.equal(legacyCompatibleDefault.lockedCheckMode, 'after_answering');
  assert.deepEqual(legacyCompatibleDefault.allowedEncounterModes, ['standard', 'completion', 'mastery']);

  const legacyCompatibleNormalChosen = resolveSessionSelectionDefaults({
    requirements: LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: false,
  });
  assert.equal(legacyCompatibleNormalChosen.encounterMode, 'standard');
  assert.equal(legacyCompatibleNormalChosen.checkMode, 'review_at_end');
  assert.equal(legacyCompatibleNormalChosen.lockedCheckMode, null);

  // Explicit legacy Normal-only defaults to standard and preserves checking choice.
  const legacyOnlyDefaults = resolveSessionSelectionDefaults({
    requirements: LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'completion',
    preferDefault: true,
  });
  assert.equal(legacyOnlyDefaults.encounterMode, 'standard');
  assert.equal(legacyOnlyDefaults.checkMode, 'review_at_end');
  assert.equal(legacyOnlyDefaults.lockedCheckMode, null);
  assert.equal(legacyOnlyDefaults.requiresContinuousEncounter, false);

  // Study Standard / no_session stays unaffected.
  const noSession = resolveSessionSelectionDefaults({
    requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
    context: 'no_session',
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'mastery',
    preferDefault: true,
  });
  assert.equal(noSession.encounterMode, 'standard');
  assert.equal(noSession.checkMode, 'review_at_end');
  assert.equal(noSession.lockedCheckMode, null);
  assert.equal(resolveEffectiveSessionPolicy(undefined, 'selected_session').isExplicitLegacyNormal, false);
  assert.equal(resolveEffectiveSessionPolicy(LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS, 'selected_session').isExplicitLegacyNormal, true);
});

test('validateSessionLaunchConfiguration rejects incompatible checkMode/progression/layout combinations for marked and unmarked modules', () => {
  const unmarkedMod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: undefined,
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: unmarkedMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: unmarkedMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'mastery' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: unmarkedMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'standard' }).ok,
    false
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: unmarkedMod, layout: 'one_at_a_time', checkMode: 'review_at_end', encounterMode: 'completion' }).ok,
    false
  );

  const continuousMod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: continuousMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: continuousMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'mastery' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: continuousMod, layout: 'one_at_a_time', checkMode: 'review_at_end', encounterMode: 'completion' }).ok,
    false
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: continuousMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'standard' }).ok,
    false
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: continuousMod, layout: 'paper_mode', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    false
  );

  const legacyCompatibleMod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS,
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: legacyCompatibleMod, layout: 'one_at_a_time', checkMode: 'review_at_end', encounterMode: 'standard' }).ok,
    true
  );
  assert.equal(
    validateSessionLaunchConfiguration({ module: legacyCompatibleMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
    true
  );

  const legacyOnlyMod: Pick<GameModuleRecord, 'game_type' | 'session_requirements'> = {
    game_type: 'study_session',
    session_requirements: LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
  };
  assert.equal(
    validateSessionLaunchConfiguration({ module: legacyOnlyMod, layout: 'one_at_a_time', checkMode: 'after_answering', encounterMode: 'completion' }).ok,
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

test('standalone option resolution defaults unmarked and continuous sessions to Completion and honors explicit legacy Normal declarations', () => {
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
  assert.equal(unmarked.requiresContinuousEncounter, true);
  assert.equal(unmarked.defaultValue, 'encounter_completion');
  assert.deepEqual(unmarked.options.map((o) => o.value), ['encounter_completion', 'encounter_mastery']);

  const legacyOnly = getStandaloneSessionModeOptions(LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS);
  assert.equal(legacyOnly.requiresContinuousEncounter, false);
  assert.equal(legacyOnly.defaultValue, 'review_at_end');
  assert.deepEqual(legacyOnly.options.map((o) => o.value), ['review_at_end', 'after_answering']);
});
