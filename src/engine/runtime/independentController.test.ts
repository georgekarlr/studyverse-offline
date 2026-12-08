import assert from 'node:assert/strict';
import test from 'node:test';
import { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';
import { createIndependentController } from './independentController';

const hostWindow = { id: 'host' };
const guestWindow = { id: 'guest' };
const token = 'tok-ind-123';

test('independent controller initializes study-free and enforces optional allowSave flag', () => {
  const controllerWithSave = createIndependentController({
    moduleId: 'ind_1',
    moduleName: 'Starlight Orb',
    token,
    allowSave: true,
    stateVersion: 2,
    resumedFromSave: true,
    initialSavedState: { score: 40 },
    initialSaveRevision: 3,
  });

  const initial = controllerWithSave.getPublicState();
  assert.equal(initial.version, INDEPENDENT_PROTOCOL_VERSION);
  assert.equal(initial.phase, 'loading');
  assert.equal(initial.allowSave, true);
  assert.equal(initial.resumedFromSave, true);
  assert.equal(initial.stateVersion, 2);
  assert.deepEqual(initial.savedState, { score: 40 });
  assert.equal(initial.saveRevision, 3);
  assert.equal(initial.saveStatus, 'saved');
  assert.equal('activity' in initial, false);
  assert.equal('pendingReceipts' in initial, false);

  assert.equal(controllerWithSave.markStarted(), true);
  assert.equal(controllerWithSave.getPhase(), 'playing');

  const checkpoint = controllerWithSave.handleMessage({
    source: guestWindow,
    expectedSource: guestWindow,
    origin: 'null',
    data: {
      version: INDEPENDENT_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT',
      requestId: 1,
      state: { score: 50 },
    },
  });
  assert.equal(checkpoint.accepted, true);
  if (checkpoint.accepted) {
    assert.equal(checkpoint.kind, 'checkpoint_requested');
    assert.deepEqual(checkpoint.checkpointState, { score: 50 });
  }

  const exitReq = controllerWithSave.handleMessage({
    source: guestWindow,
    expectedSource: guestWindow,
    origin: 'null',
    data: {
      version: INDEPENDENT_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT',
      requestId: 2,
    },
  });
  assert.equal(exitReq.accepted, true);
  if (exitReq.accepted) {
    assert.equal(exitReq.kind, 'exit_requested');
    assert.equal(exitReq.state.phase, 'exit_confirm');
  }
  assert.equal(controllerWithSave.cancelExitConfirm(), true);
  assert.equal(controllerWithSave.getPhase(), 'playing');

  const controllerNoSave = createIndependentController({
    moduleId: 'ind_1',
    moduleName: 'Starlight Orb',
    token,
    allowSave: false,
    stateVersion: 2,
    resumedFromSave: true,
    initialSavedState: { score: 40 },
    initialSaveRevision: 3,
  });
  assert.equal(controllerNoSave.getPublicState().allowSave, false);
  assert.equal(controllerNoSave.getPublicState().resumedFromSave, false);
  assert.equal(controllerNoSave.getPublicState().savedState, null);
  assert.equal(controllerNoSave.getPublicState().saveRevision, null);
  assert.equal(controllerNoSave.getPublicState().saveStatus, 'disabled');
  assert.equal(controllerNoSave.markStarted(), true);

  const denied = controllerNoSave.handleMessage({
    source: guestWindow,
    expectedSource: guestWindow,
    origin: 'null',
    data: {
      version: INDEPENDENT_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT',
      requestId: 1,
      state: { score: 60 },
    },
  });
  assert.deepEqual(denied, { accepted: false, reason: 'capability_denied' });

  const badSource = controllerWithSave.handleMessage({
    source: hostWindow,
    expectedSource: guestWindow,
    origin: 'null',
    data: {
      version: INDEPENDENT_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_INDEPENDENT_REQUEST_EXIT',
      requestId: 3,
    },
  });
  assert.deepEqual(badSource, { accepted: false, reason: 'invalid_source' });

  controllerWithSave.dispose();
  assert.equal(controllerWithSave.getPhase(), 'disposed');
});
