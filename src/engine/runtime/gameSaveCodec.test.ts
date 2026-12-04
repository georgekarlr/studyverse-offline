import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCoalescedGameSaveCoordinator,
  decodeGameSaveState,
  encodeGameSaveState,
  GAME_SAVE_LIMITS,
  normalizeGameSaveScope,
  normalizeSaveStateVersion,
} from './gameSaveCodec';

test('codec accepts valid plain JSON state, clones deeply, and normalizes scopes/versions', () => {
  const input = { hero: 'Ayla', level: 3, flags: [true, null, 'north'], bag: { potions: 2 } };
  const encoded = encodeGameSaveState(input);
  assert.equal(encoded.ok, true);
  if (!encoded.ok) return;

  input.bag.potions = 99;
  assert.deepEqual((encoded.cloned as typeof input).bag.potions, 2);

  const decoded = decodeGameSaveState(encoded.json);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual((decoded.state as typeof input).bag.potions, 2);
  }

  assert.deepEqual(normalizeGameSaveScope(' adv_1 ', 'study_adventure'), {
    moduleId: 'adv_1',
    integrationType: 'study_adventure',
  });
  assert.deepEqual(normalizeGameSaveScope(' ind_1 ', 'independent'), {
    moduleId: 'ind_1',
    integrationType: 'independent',
  });
  assert.throws(() => normalizeGameSaveScope('std_1', 'standard_study'), /not supported/i);
  assert.throws(() => normalizeGameSaveScope('ses_1', 'study_session'), /not supported/i);
  assert.throws(() => normalizeGameSaveScope('  ', 'study_adventure'), /valid game module ID/i);

  assert.equal(normalizeSaveStateVersion(1), 1);
  assert.throws(() => normalizeSaveStateVersion(0));
  assert.throws(() => normalizeSaveStateVersion(1.5));
  assert.throws(() => normalizeSaveStateVersion(-1));
});

test('codec rejects cyclic objects, exotic values, dangerous keys, depth > 16, and > 64 KiB UTF-8 payloads', () => {
  const cyclic: Record<string, unknown> = { a: 1 };
  cyclic.self = cyclic;
  assert.equal(encodeGameSaveState(cyclic).ok, false);

  assert.equal(encodeGameSaveState({ bad: NaN }).ok, false);
  assert.equal(encodeGameSaveState({ bad: Infinity }).ok, false);
  assert.equal(encodeGameSaveState({ bad: -0 }).ok, false);
  assert.equal(encodeGameSaveState({ bad: undefined }).ok, false);
  assert.equal(encodeGameSaveState({ bad: () => {} }).ok, false);
  assert.equal(encodeGameSaveState({ bad: new Date() }).ok, false);
  assert.equal(encodeGameSaveState({ bad: new Map() }).ok, false);
  assert.equal(encodeGameSaveState({ [Symbol('x')]: 1 }).ok, false);

  const sparse = [1];
  sparse.length = 3;
  assert.equal(encodeGameSaveState(sparse).ok, false);

  const protoPayload = JSON.parse('{"__proto__": {"admin": true}}');
  const protoRes = encodeGameSaveState(protoPayload);
  assert.equal(protoRes.ok, false);
  if (!protoRes.ok) assert.match(protoRes.error, /reserved property/i);

  const constructorPayload = { constructor: { evil: true } };
  assert.equal(encodeGameSaveState(constructorPayload).ok, false);

  const accessorObj = {};
  Object.defineProperty(accessorObj, 'trap', {
    enumerable: true,
    get: () => 'boom',
  });
  assert.equal(encodeGameSaveState(accessorObj).ok, false);

  // Depth boundary: depth 16 is allowed, depth 17 is rejected
  let nestedOk: unknown = 'leaf';
  for (let i = 0; i < GAME_SAVE_LIMITS.maxDepth; i += 1) {
    nestedOk = { nestedOk };
  }
  assert.equal(encodeGameSaveState(nestedOk).ok, true);
  assert.equal(encodeGameSaveState({ extra: nestedOk }).ok, false);

  // Node cap: 4096 nodes max
  const tooMany = Array.from({ length: GAME_SAVE_LIMITS.maxNodes }, (_, i) => i);
  assert.equal(encodeGameSaveState(tooMany).ok, false);

  // Multi-byte UTF-8 size check (exceeds 64 KiB bytes even if string length < 64*1024)
  const bigUtf8 = 'é'.repeat(GAME_SAVE_LIMITS.maxStateBytes / 2 + 10);
  const byteRes = encodeGameSaveState({ text: bigUtf8 });
  assert.equal(byteRes.ok, false);
  if (!byteRes.ok) assert.match(byteRes.error, /65536 byte limit/);

  assert.equal(decodeGameSaveState('').ok, false);
  assert.equal(decodeGameSaveState('{not json').ok, false);
});

test('coalesced checkpoint coordinator enforces single in-flight write, 2s rate limit, and host flush bypass', async () => {
  let virtualTime = 10_000;
  const writes: Array<{ state: unknown; bypass: boolean; time: number }> = [];
  let timerFn: (() => void) | null = null;
  let timerDelay = 0;
  let handleId = 1;

  const coordinator = createCoalescedGameSaveCoordinator({
    minIntervalMs: 2000,
    now: () => virtualTime,
    setTimeoutFn: (fn, ms) => {
      timerFn = fn;
      timerDelay = ms;
      handleId += 1;
      return handleId as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeoutFn: () => {
      timerFn = null;
    },
    write: async (state, bypass) => {
      writes.push({ state, bypass, time: virtualTime });
      return {
        ok: true,
        record: {
          moduleId: 'adv_1',
          integrationType: 'study_adventure',
          stateVersion: 1,
          revision: writes.length,
          state,
          createdAt: 't',
          updatedAt: 't',
        },
        summary: {
          moduleId: 'adv_1',
          integrationType: 'study_adventure',
          stateVersion: 1,
          revision: writes.length,
          byteLength: 20,
          createdAt: 't',
          updatedAt: 't',
        },
      };
    },
  });

  const r1 = await coordinator.requestSave({ step: 1 });
  assert.equal(r1.ok, true);
  assert.equal(writes.length, 1);

  virtualTime += 400;
  const p2 = coordinator.requestSave({ step: 2 });
  const p3 = coordinator.requestSave({ step: 3 });
  assert.equal(writes.length, 1);
  assert.equal(timerDelay, 1600);
  assert.ok(timerFn);

  virtualTime += 1600;
  (timerFn as () => void)();
  const [r2, r3] = await Promise.all([p2, p3]);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1].state, { step: 3 });

  // Host bypass writes immediately
  virtualTime += 100;
  const r4 = await coordinator.requestSave({ step: 4 }, { bypassRateLimit: true });
  assert.equal(r4.ok, true);
  assert.equal(writes.length, 3);
  assert.equal(writes[2].bypass, true);

  coordinator.dispose();
});
