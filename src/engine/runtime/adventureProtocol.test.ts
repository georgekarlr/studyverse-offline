import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADVENTURE_PROTOCOL_VERSION,
  MAX_ADVENTURE_MESSAGE_BYTES,
  validateAdventureGuestMessage,
} from './adventureProtocol';

const frameWin = { id: 'guest-frame' };
const token = 'tok_secret_123';

test('adventure protocol accepts valid lifecycle and request messages with monotonic requestIds', () => {
  const ready = validateAdventureGuestMessage({
    source: frameWin,
    expectedSource: frameWin,
    origin: 'null',
    expectedToken: token,
    lastRequestId: 0,
    data: { version: ADVENTURE_PROTOCOL_VERSION, token, type: 'STUDYVERSE_ADVENTURE_READY' },
  });
  assert.equal(ready.ok, true);

  const req = validateAdventureGuestMessage({
    source: frameWin,
    expectedSource: frameWin,
    origin: 'null',
    expectedToken: token,
    lastRequestId: 0,
    data: {
      version: ADVENTURE_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY',
      requestId: 1,
      preferredTypes: ['flashcard', 'multiple_choice'],
      topicLabel: 'Courtyard',
    },
  });
  assert.equal(req.ok, true);

  const checkpoint = validateAdventureGuestMessage({
    source: frameWin,
    expectedSource: frameWin,
    origin: 'null',
    expectedToken: token,
    lastRequestId: 1,
    data: {
      version: ADVENTURE_PROTOCOL_VERSION,
      token,
      type: 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT',
      requestId: 2,
      state: { step: 5 },
    },
  });
  assert.equal(checkpoint.ok, true);
});

test('adventure protocol rejects wrong source, non-null origin, bad token, stale requestId, extra keys, unknown type, and oversize payload', () => {
  const base = {
    source: frameWin,
    expectedSource: frameWin,
    origin: 'null',
    expectedToken: token,
    lastRequestId: 5,
  };

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      source: { id: 'other' },
      data: { version: 1, token, type: 'STUDYVERSE_ADVENTURE_READY' },
    }),
    { ok: false, reason: 'invalid_source' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      origin: 'https://evil.example',
      data: { version: 1, token, type: 'STUDYVERSE_ADVENTURE_READY' },
    }),
    { ok: false, reason: 'invalid_origin' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      data: { version: 1, token: 'wrong', type: 'STUDYVERSE_ADVENTURE_READY' },
    }),
    { ok: false, reason: 'invalid_token' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      data: {
        version: 1,
        token,
        type: 'STUDYVERSE_ADVENTURE_REQUEST_EXIT',
        requestId: 5,
      },
    }),
    { ok: false, reason: 'stale_request_id' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      data: {
        version: 1,
        token,
        type: 'STUDYVERSE_ADVENTURE_READY',
        extraField: true,
      },
    }),
    { ok: false, reason: 'invalid_envelope' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      data: {
        version: 1,
        token,
        type: 'STUDYVERSE_SESSION_SUBMIT',
        requestId: 6,
      },
    }),
    { ok: false, reason: 'unknown_type' }
  );

  assert.deepEqual(
    validateAdventureGuestMessage({
      ...base,
      data: {
        version: 1,
        token,
        type: 'STUDYVERSE_ADVENTURE_SAVE_CHECKPOINT',
        requestId: 6,
        state: { big: 'a'.repeat(MAX_ADVENTURE_MESSAGE_BYTES + 100) },
      },
    }),
    { ok: false, reason: 'oversized_payload' }
  );
});
