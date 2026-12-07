import assert from 'node:assert/strict';
import test from 'node:test';
import { validateIndependentGuestMessage, INDEPENDENT_PROTOCOL_VERSION, type IndependentMessageContext } from './independentProtocol';
import { GAME_SAVE_LIMITS } from './gameSaveCodec';

const frame = {};
const token = 'independent-instance-token';
const base: IndependentMessageContext = { source: frame, expectedSource: frame, origin: 'null', expectedToken: token, lastRequestId: 0, allowSave: true, data: null };
const msg = (type: string, fields: Record<string, unknown> = {}) => ({ version: INDEPENDENT_PROTOCOL_VERSION, token, type, ...fields });
const check = (data: unknown, overrides: Partial<IndependentMessageContext> = {}) =>
  validateIndependentGuestMessage({ ...base, ...overrides, data });

test('Independent gate accepts only named lifecycle and bounded diagnostics', () => {
  for (const type of ['READY', 'STARTED', 'DISPOSED']) assert.equal(check(msg('STUDYVERSE_INDEPENDENT_' + type)).ok, true);
  assert.equal(check(msg('STUDYVERSE_INDEPENDENT_ERROR', { message: 'test error' })).ok, true);
  assert.equal(check(msg('STUDYVERSE_INDEPENDENT_CONSOLE', { level: 'info', text: 'test log' })).ok, true);
  assert.deepEqual(check(msg('STUDYVERSE_INDEPENDENT_CONSOLE', { level: 'debug', text: 'test' })), { ok: false, reason: 'invalid_envelope' });
  assert.deepEqual(check(msg('STUDYVERSE_INDEPENDENT_ERROR', { message: 'x'.repeat(1001) })), { ok: false, reason: 'invalid_envelope' });
});
test('Independent gate rejects wrong source, nonopaque origin, missing or wrong token and wrong version', () => {
  const ready = msg('STUDYVERSE_INDEPENDENT_READY');
  assert.deepEqual(check(ready, { source: {} }), { ok: false, reason: 'invalid_source' });
  assert.deepEqual(check(ready, { origin: 'https://example.test' }), { ok: false, reason: 'invalid_origin' });
  assert.deepEqual(check(ready, { expectedToken: '' }), { ok: false, reason: 'invalid_token' });
  assert.deepEqual(check({ ...ready, token: 'other' }), { ok: false, reason: 'invalid_token' });
  assert.deepEqual(check({ ...ready, version: 2 }), { ok: false, reason: 'invalid_envelope' });
});
test('Independent gate has no study, grading, receipt or arbitrary host command', () => {
  for (const type of ['STUDYVERSE_SUBMIT','STUDYVERSE_SESSION_SUBMIT','STUDYVERSE_ADVENTURE_REQUEST_ACTIVITY','STUDYVERSE_ADVENTURE_ACK_RECEIPT','STUDYVERSE_INDEPENDENT_REQUEST_STUDY','STUDYVERSE_INDEPENDENT_WRITE_DATABASE'])
    assert.deepEqual(check(msg(type)), { ok: false, reason: 'unknown_type' });
  assert.deepEqual(check(msg('STUDYVERSE_INDEPENDENT_READY', { studySetId: 'set' })), { ok: false, reason: 'invalid_envelope' });
});
test('Independent gate rejects replay and malformed request IDs, while exit is not a save capability', () => {
  const exit = msg('STUDYVERSE_INDEPENDENT_REQUEST_EXIT', { requestId: 2 });
  assert.equal(check(exit, { lastRequestId: 1, allowSave: false }).ok, true);
  assert.deepEqual(check(exit, { lastRequestId: 2 }), { ok: false, reason: 'stale_request_id' });
  for (const requestId of [0, -1, 1.5, '2', Infinity]) assert.deepEqual(check({ ...exit, requestId }), { ok: false, reason: 'invalid_envelope' });
});
test('Independent checkpoint requires trusted save capability and clones bounded JSON', () => {
  const state = { points: 7, items: ['gem'] };
  const save = msg('STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT', { requestId: 1, state });
  assert.deepEqual(check(save, { allowSave: false }), { ok: false, reason: 'capability_denied' });
  const accepted = check(save);
  assert.equal(accepted.ok, true);
  state.points = 99;
  if (accepted.ok && accepted.message.type === 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT')
    assert.deepEqual(accepted.message.state, { points: 7, items: ['gem'] });
  else assert.fail('Expected validated checkpoint');
});
test('Independent checkpoint rejects invalid, oversized and cyclic state', () => {
  const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
  for (const state of [cyclic, { value: NaN }, { text: 'x'.repeat(GAME_SAVE_LIMITS.maxStateBytes) }, JSON.parse('{"__proto__":{}}')])
    assert.deepEqual(check(msg('STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT', { requestId: 1, state })), { ok: false, reason: 'invalid_state' });
});
test('Independent gate rejects extra fields, accessor envelopes and nonplain records', () => {
  const ready = msg('STUDYVERSE_INDEPENDENT_READY');
  const accessor = { ...ready }; Object.defineProperty(accessor, 'token', { get() { throw new Error('must not invoke'); }, enumerable: true });
  for (const invalid of [null, [], Object.create(ready), accessor, { ...ready, [Symbol('extra')]: true }])
    assert.deepEqual(check(invalid), { ok: false, reason: 'invalid_envelope' });
  assert.deepEqual(check(msg('STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT', { requestId: 1, state: {}, moduleId: 'other' })), { ok: false, reason: 'invalid_envelope' });
});
