import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isGamesSubmenuItemActive,
  isNavigationActive,
  parseSidebarPreference,
  resolveSelectedGameIntegrationType,
  toggleSidebarCompact,
  toggleSidebarVisibility,
  trySelectGameIntegrationType,
} from './navigationState';

test('missing or malformed sidebar preferences default to expanded', () => {
  for (const raw of [null, '', '{', '{}', '{"mode":"unknown"}', '{"mode":"hidden"}']) {
    assert.deepEqual(parseSidebarPreference(raw), { mode: 'expanded', lastVisible: 'expanded' });
  }
});

test('visible modes normalize and hidden mode restores the prior visible state', () => {
  for (const mode of ['expanded', 'collapsed'] as const) {
    const pref = parseSidebarPreference(JSON.stringify({ mode, lastVisible: 'invalid' }));
    const hidden = toggleSidebarVisibility(pref);
    assert.deepEqual(hidden, { mode: 'hidden', lastVisible: mode });
    assert.deepEqual(toggleSidebarVisibility(parseSidebarPreference(JSON.stringify(hidden))), pref);
    assert.deepEqual(toggleSidebarCompact(hidden), hidden);
  }
});

test('compact toggle is reversible', () => {
  const expanded = parseSidebarPreference(null);
  const collapsed = toggleSidebarCompact(expanded);
  assert.deepEqual(collapsed, { mode: 'collapsed', lastVisible: 'collapsed' });
  assert.deepEqual(toggleSidebarCompact(collapsed), expanded);
});

test('library is active during editing or practice; unrelated routes are not active', () => {
  assert.equal(isNavigationActive('editor', 'library'), true);
  assert.equal(isNavigationActive('practice', 'library'), true);
  assert.equal(isNavigationActive('independent_play', 'games'), false);
  assert.equal(isNavigationActive('games', 'games'), true);
  assert.equal(isNavigationActive('games', 'library'), false);
  assert.equal(isNavigationActive('settings', 'dashboard'), false);
});

test('game category resolution fails closed on unknown IDs and matches active submenu strictly', () => {
  assert.equal(trySelectGameIntegrationType('standard_study'), 'standard_study');
  assert.equal(resolveSelectedGameIntegrationType('standard_study'), 'standard_study');

  assert.equal(trySelectGameIntegrationType('study_session'), 'study_session');
  assert.equal(resolveSelectedGameIntegrationType('study_session'), 'study_session');
  assert.equal(trySelectGameIntegrationType('study_adventure'), 'study_adventure');
  assert.equal(resolveSelectedGameIntegrationType('study_adventure'), 'study_adventure');
  assert.equal(trySelectGameIntegrationType('independent'), 'independent');
  assert.equal(resolveSelectedGameIntegrationType('independent'), 'independent');
  assert.equal(isGamesSubmenuItemActive('games', 'study_adventure', 'study_adventure'), true);
  assert.equal(isGamesSubmenuItemActive('games', 'study_adventure', 'study_session'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'independent', 'independent'), true);
  assert.equal(isGamesSubmenuItemActive('independent_play', 'independent', 'independent'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'independent', 'study_adventure'), false);
  for (const invalid of ['unknown', '', null, 42]) {
    assert.equal(trySelectGameIntegrationType(invalid), null);
    assert.equal(resolveSelectedGameIntegrationType(invalid), 'standard_study');
  }

  assert.equal(isGamesSubmenuItemActive('games', 'standard_study', 'standard_study'), true);
  assert.equal(isGamesSubmenuItemActive('dashboard', 'standard_study', 'standard_study'), false);
  assert.equal(isGamesSubmenuItemActive('library', 'standard_study', 'standard_study'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'standard_study', 'study_session'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'study_session', 'study_session'), true);
});

