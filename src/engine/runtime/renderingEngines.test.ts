import assert from 'node:assert/strict';
import test from 'node:test';
import { getReadyRenderingEngines, requireReadyRenderingEngine, resolveRenderingEngine } from './renderingEngines';

test('legacy rendering remains available for each existing source framework', () => {
  for (const framework of ['vanilla', 'react', 'canvas2d', 'web_components'] as const) {
    assert.equal(requireReadyRenderingEngine(undefined, framework).id, 'legacy');
    assert.deepEqual(getReadyRenderingEngines(framework).map((engine) => engine.id), ['legacy']);
  }
});

test('unknown and unverified rendering engines fail closed without becoming visible options', () => {
  for (const id of ['webgl', 'three', 'babylon'] as const) {
    assert.equal(resolveRenderingEngine(id).ready, false);
    assert.throws(() => requireReadyRenderingEngine(id, 'vanilla'), /not available/i);
  }
  for (const value of [null, '', 'unknown', 123]) {
    assert.throws(() => resolveRenderingEngine(value), /unsupported/i);
  }
});
