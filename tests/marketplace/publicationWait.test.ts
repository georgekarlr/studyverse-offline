import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import test from 'node:test';
import {MarketplaceApiError, readPublicationBlocker} from '../../src/marketplace/marketplaceError';
import {beginWhenAvailable, type PublicationWait} from '../../src/marketplace/publicationWait';

const pending = new MarketplaceApiError(409, 'offline_game_transfer_limit', 'Busy', {title:'Arena', reason:'upload'});

test('Retry now and the automatic timer share one attempt and ignore stale taps', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:0});
  let attempts = 0;
  const states: Array<PublicationWait | null> = [];
  const result = beginWhenAvailable(async () => {
    if (++attempts < 3) throw pending;
    return 'admitted';
  }, undefined, state => states.push(state));
  await setImmediate();
  const first = states[0]!;
  assert.deepEqual(first.blocker, pending.blocker);
  assert.equal(first.retryAt, 45000);
  t.mock.timers.tick(44999);
  assert.equal(attempts, 1);
  first.retryNow!();
  first.retryNow!();
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(attempts, 2);
  assert.equal(states[1]?.retryNow, null);
  first.retryNow!();
  t.mock.timers.tick(45000);
  assert.equal(await result, 'admitted');
  assert.equal(attempts, 3);
  assert.equal(states.at(-1), null);
});

test('pause preserves the submission and disables the button and timer', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout']});
  const c = new AbortController();
  let calls = 0;
  const waits: Array<PublicationWait|null> = [];
  const request = beginWhenAvailable(async () => { calls++; throw pending; }, c.signal, w => waits.push(w));
  await setImmediate();
  c.abort();
  waits[0]?.retryNow?.();
  await assert.rejects(request, {name:'AbortError'});
  t.mock.timers.tick(90000);
  assert.equal(calls, 1);
  assert.equal(waits.at(-1), null);
});

test('only temporary storage pressure attributed to cleanup waits', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:0});
  const storage = new MarketplaceApiError(409, 'offline_game_staging_quota_exceeded', 'Full', {reason:'storage',title:'Race'});
  let calls = 0;
  const result = beginWhenAvailable(async () => {if (++calls === 1) throw storage; return 'ready';}, undefined,
    state => {if (state) assert.deepEqual(state.blocker, storage.blocker);});
  await setImmediate();
  t.mock.timers.tick(45000);
  assert.equal(await result,'ready');
  for (const error of [new MarketplaceApiError(409,storage.code,'Too large'),
    new MarketplaceApiError(409,'storage_quota_exceeded','Full',storage.blocker),
    new MarketplaceApiError(409,'game_title_taken','Used'),new TypeError('Connection lost')]) {
    await assert.rejects(beginWhenAvailable(async () => {throw error;},undefined,
      wait => assert.equal(wait,null)), e => e === error);
  }
});

test('manual retries do not extend the wait deadline', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:0});
  const waits: Array<PublicationWait|null> = [];
  const result = beginWhenAvailable(async () => {throw pending;},undefined,w => waits.push(w));
  await setImmediate();
  t.mock.timers.setTime(13*60000 - 100);
  waits[0]?.retryNow?.();
  await setImmediate();
  assert.equal(waits.at(-1)?.retryAt,13*60000);
  t.mock.timers.tick(100);
  await assert.rejects(result,/Arena/);
  assert.equal(waits.at(-1),null);
});

test('blocker details use a bounded title and a known reason only', () => {
  assert.deepEqual(readPublicationBlocker({title:'Game',reason:'paused',objectKey:'hidden'}),{title:'Game',reason:'paused'});
  for (const value of [null,{}, {reason:'unknown',title:'Game'},{reason:'upload',title:'x'.repeat(121)},
    {reason:'storage',title:'one\ntwo'}]) assert.equal(readPublicationBlocker(value),null);
});
