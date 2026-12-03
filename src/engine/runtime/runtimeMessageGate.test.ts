import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import type { CanonicalStudyItem } from '../../types/study';
import { createRuntimeContext } from './prepareRuntime';
import {
  MAX_RUNTIME_CONSOLE_TEXT_LENGTH,
  MAX_RUNTIME_ERROR_MESSAGE_LENGTH,
  createRuntimeMessageSession,
} from './runtimeMessageGate';

const MC_ITEM = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice')!;

function validAnswerForItem(item: CanonicalStudyItem): unknown {
  switch (item.item_type) {
    case 'flashcard':
      return { kind: 'flashcard', reviewed: true };
    case 'multiple_choice':
      return { kind: 'single_choice', choiceId: item.content.options[0].id };
    case 'multiple_select':
      return { kind: 'multiple_select', choiceIds: [item.content.options[0].id] };
    case 'short_answer':
      return { kind: 'exact_text', answers: ['sample'] };
    case 'fill_blank':
      return {
        kind: 'exact_text',
        answers: item.content.blanks.map((_, i) => `blank_${i + 1}`),
      };
    case 'matching':
      return {
        kind: 'matching_pairs',
        pairs: item.content.left.map((l, i) => ({
          left: l.id,
          right: item.content.right[i].id,
        })),
      };
    case 'ordering':
      return {
        kind: 'sequence_order',
        order: item.content.choices.map((c) => c.id),
      };
  }
}

test('runtimeMessageGate rejects wrong source, missing/wrong token, unknown types, and inactive phases', () => {
  const frameWindow = { name: 'sandbox_frame' };
  const otherWindow = { name: 'other_frame' };
  const context = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'preview',
    moduleId: 'gmod_1',
    moduleName: 'Game',
    item: MC_ITEM,
    token: 'tok_active_1',
  });

  const session = createRuntimeMessageSession({ context, item: MC_ITEM });

  // Wrong source
  const wrongSrc = session.handleMessage({
    source: otherWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok_active_1', level: 'log', text: 'hi' },
  });
  assert.deepEqual(wrongSrc, { accepted: false, reason: 'invalid_source' });

  // Malformed envelope
  const badEnv = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: ['not-an-object'],
  });
  assert.deepEqual(badEnv, { accepted: false, reason: 'invalid_envelope' });

  // Missing or wrong token
  const wrongTok = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_SUBMIT', token: 'tok_stale', answer: validAnswerForItem(MC_ITEM) },
  });
  assert.deepEqual(wrongTok, { accepted: false, reason: 'invalid_token' });

  // Unknown message type
  const unknownType = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_WRITE_DB', token: 'tok_active_1', score: 100 },
  });
  assert.deepEqual(unknownType, { accepted: false, reason: 'unknown_type' });

  // Exit capability denied in preview mode
  const exitInPreview = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_EXIT', token: 'tok_active_1' },
  });
  assert.deepEqual(exitInPreview, { accepted: false, reason: 'capability_denied' });

  // Dispose locks session permanently against late messages
  session.dispose();
  assert.equal(session.getPhase(), 'disposed');
  const afterDispose = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok_active_1', level: 'log', text: 'late' },
  });
  assert.deepEqual(afterDispose, { accepted: false, reason: 'inactive_phase' });
});

test('runtimeMessageGate bounds console and error text and locks on runtime error', () => {
  const frameWindow = { name: 'sandbox' };
  const context = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'practice',
    moduleId: 'gmod_1',
    moduleName: 'Game',
    item: MC_ITEM,
    token: 'tok_diag',
    allowExitToStandard: true,
  });

  const session = createRuntimeMessageSession({ context, item: MC_ITEM });

  // Rejects bad console level or non-string text
  const badLevel = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok_diag', level: 'debug', text: 'x' },
  });
  assert.deepEqual(badLevel, { accepted: false, reason: 'malformed_payload' });

  // Truncates long console message and strips control chars
  const longText = '\u0000' + 'a'.repeat(MAX_RUNTIME_CONSOLE_TEXT_LENGTH + 50);
  const okConsole = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_CONSOLE', token: 'tok_diag', level: 'warn', text: longText },
  });
  assert.equal(okConsole.accepted, true);
  if (okConsole.accepted && okConsole.kind === 'console') {
    assert.equal(okConsole.level, 'warn');
    assert.equal(okConsole.text.length, MAX_RUNTIME_CONSOLE_TEXT_LENGTH);
    assert.equal(okConsole.text.includes('\u0000'), false);
  }

  // Long error message is bounded and transitions session to error phase
  const longErr = 'e'.repeat(MAX_RUNTIME_ERROR_MESSAGE_LENGTH + 40);
  const okErr = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_ERROR', token: 'tok_diag', message: longErr },
  });
  assert.equal(okErr.accepted, true);
  if (okErr.accepted && okErr.kind === 'error') {
    assert.equal(okErr.message.length, MAX_RUNTIME_ERROR_MESSAGE_LENGTH);
  }
  assert.equal(session.getPhase(), 'error');

  // Cannot submit once in error phase
  const submitAfterError = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_SUBMIT', token: 'tok_diag', answer: validAnswerForItem(MC_ITEM) },
  });
  assert.deepEqual(submitAfterError, { accepted: false, reason: 'inactive_phase' });
});

test('runtimeMessageGate validates all 7 active item types, blocks duplicate submit, and allows fresh retry session', () => {
  const frameWindow = { name: 'sandbox' };
  const uniqueByType = new Map<CanonicalStudyItem['item_type'], CanonicalStudyItem>();
  for (const item of CANONICAL_SEED_FIXTURE.items) {
    if (!uniqueByType.has(item.item_type)) {
      uniqueByType.set(item.item_type, item);
    }
  }
  assert.equal(uniqueByType.size, 7);

  for (const item of uniqueByType.values()) {
    const ctx = createRuntimeContext({
      integrationType: 'standard_study',
      purpose: 'practice',
      moduleId: 'gmod_all',
      moduleName: 'Multi Item',
      item,
      token: `tok_${item.item_type}`,
      allowExitToStandard: true,
    });
    const session = createRuntimeMessageSession({ context: ctx, item });

    // Invalid answer fails without locking the session
    const badSubmit = session.handleMessage({
      source: frameWindow,
      expectedSource: frameWindow,
      data: { type: 'STUDYVERSE_SUBMIT', token: ctx.token, answer: { kind: 'bogus', val: 1 } },
    });
    assert.equal(badSubmit.accepted, false);
    if (!badSubmit.accepted) assert.equal(badSubmit.reason, 'invalid_answer');
    assert.equal(session.getPhase(), 'mounted');

    // Valid answer succeeds once
    const goodSubmit = session.handleMessage({
      source: frameWindow,
      expectedSource: frameWindow,
      data: { type: 'STUDYVERSE_SUBMIT', token: ctx.token, answer: validAnswerForItem(item) },
    });
    assert.equal(goodSubmit.accepted, true);
    assert.equal(session.getPhase(), 'submitted');

    // Duplicate submit on same instance is blocked
    const dupSubmit = session.handleMessage({
      source: frameWindow,
      expectedSource: frameWindow,
      data: { type: 'STUDYVERSE_SUBMIT', token: ctx.token, answer: validAnswerForItem(item) },
    });
    assert.deepEqual(dupSubmit, { accepted: false, reason: 'duplicate_submission' });

    // Legitimate retry spawns a fresh runtime session with a fresh token
    const retryCtx = createRuntimeContext({
      integrationType: 'standard_study',
      purpose: 'practice',
      moduleId: 'gmod_all',
      moduleName: 'Multi Item',
      item,
      token: `tok_${item.item_type}_retry`,
      allowExitToStandard: true,
    });
    const retrySession = createRuntimeMessageSession({ context: retryCtx, item });
    const retrySubmit = retrySession.handleMessage({
      source: frameWindow,
      expectedSource: frameWindow,
      data: { type: 'STUDYVERSE_SUBMIT', token: retryCtx.token, answer: validAnswerForItem(item) },
    });
    assert.equal(retrySubmit.accepted, true);
  }
});

test('runtimeMessageGate accepts STUDYVERSE_EXIT only in practice with capability and transitions to disposed', () => {
  const frameWindow = { name: 'sandbox' };
  const practiceCtx = createRuntimeContext({
    integrationType: 'standard_study',
    purpose: 'practice',
    moduleId: 'gmod_html',
    moduleName: 'HTML SDK',
    item: MC_ITEM,
    token: 'tok_exit',
    allowExitToStandard: true,
  });
  const session = createRuntimeMessageSession({ context: practiceCtx, item: MC_ITEM });

  const exitDecision = session.handleMessage({
    source: frameWindow,
    expectedSource: frameWindow,
    data: { type: 'STUDYVERSE_EXIT', token: 'tok_exit' },
  });
  assert.deepEqual(exitDecision, { accepted: true, kind: 'exit' });
  assert.equal(session.getPhase(), 'disposed');
});

test('legacy startup messages are accepted before frame load and disposed instances reject later events', () => {
  const source = {};
  const context = createRuntimeContext({ integrationType: 'standard_study', purpose: 'practice', moduleId: 'gmod_startup', moduleName: 'Startup', item: MC_ITEM, token: 'tok_startup' });
  const early = createRuntimeMessageSession({ context, item: MC_ITEM, initialPhase: 'mounted' });
  assert.equal(early.handleMessage({ source, expectedSource: source, data: { type: 'STUDYVERSE_SUBMIT', token: context.token, answer: validAnswerForItem(MC_ITEM) } }).accepted, true);
  early.markActive();
  assert.equal(early.getPhase(), 'submitted');
  early.dispose();
  assert.equal(early.handleMessage({ source, expectedSource: source, data: { type: 'STUDYVERSE_CONSOLE', token: context.token, text: 'late' } }).accepted, false);
  const failing = createRuntimeMessageSession({ context, item: MC_ITEM, initialPhase: 'mounted' });
  assert.equal(failing.handleMessage({ source, expectedSource: source, data: { type: 'STUDYVERSE_ERROR', token: context.token, message: 'startup error' } }).accepted, true);
  failing.markActive();
  assert.equal(failing.getPhase(), 'error');
});
