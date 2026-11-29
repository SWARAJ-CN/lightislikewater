import test from 'node:test';
import assert from 'node:assert/strict';
import { createResolutionMonitor } from '../client/src/game/renderer/adaptiveResolution.js';

function frames(monitor, count, delta, target) {
  const changes = [];
  for (let i = 0; i < count; i++) {
    const scale = monitor.sample(typeof delta === 'number' ? delta : delta(i), target);
    if (scale !== undefined) changes.push(scale);
  }
  return changes;
}

test('Auto resolution responds to sustained missed frames and restores detail gradually', () => {
  const monitor = createResolutionMonitor();
  assert.deepEqual(frames(monitor, 800, 1/60, 60), []);
  assert.deepEqual(frames(monitor, 42, 1/20, 60), [.9]);
  assert.deepEqual(frames(monitor, 240, 1/60, 60), []);
  assert.deepEqual(frames(monitor, 720, 1/60, 60), [1]);
  assert.deepEqual(frames(monitor, 260, 1/15, 60), [.9,.8,.7,.6]);
  assert.deepEqual(frames(monitor, 180, 1/15, 60), []);
});

test('Auto resolution accepts a 30 FPS cap, alternating presentation intervals and a background gap', () => {
  const monitor = createResolutionMonitor();
  assert.deepEqual(frames(monitor, 360, 1/30, 30), []);
  monitor.resetSamples();
  assert.deepEqual(frames(monitor, 900, i => (i%3 === 0 ? 2 : 1)/120, 90), []);
  assert.equal(monitor.sample(12, 90), undefined);
  assert.deepEqual(frames(monitor, 120, 1/120, 120), []);
});
