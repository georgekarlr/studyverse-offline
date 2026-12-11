import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPracticeFrameLoadGuard, PRACTICE_FRAME_INTERRUPTED } from '../practiceFrameLoadGuard';
import { presentPlayerRuntimeFailure } from '../graphicsDiagnostics';

test('a duplicate document load never silently starts another practice attempt', () => {
  const guard = createPracticeFrameLoadGuard<object>();
  const attempt = {};
  assert.equal(guard.observe(attempt, 'mounted'), 'initial');
  assert.equal(guard.observe(attempt, 'active'), 'interrupted');
  assert.equal(guard.observe(attempt, 'error'), 'ignore');
  assert.equal(guard.observe(attempt, 'disposed'), 'ignore');
});

test('an explicit retry or a different item gets an independent first load', () => {
  const guard = createPracticeFrameLoadGuard<object>();
  assert.equal(guard.observe({}, 'mounted'), 'initial');
  assert.equal(guard.observe({}, 'active'), 'initial');
  assert.equal(guard.observe({}, 'submitted'), 'ignore');
});

test('unexpected frame reload has a distinct recoverable player error', () => {
  const error = presentPlayerRuntimeFailure({rawMessage:PRACTICE_FRAME_INTERRUPTED});
  assert.equal(error.code, 'runtime_interrupted');
  assert.equal(error.recoverable, true);
});
