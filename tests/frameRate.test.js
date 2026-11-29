import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { monitorDisplay, startFrameLoop } from '../client/src/game/renderer/frameLoop.js';
import { motor, moveCharacter } from '../client/src/game/mechanics/locomotion.js';
import { cleanSettings, frameRateOptions } from '../shared/game-data/progress.js';

function fakeDisplay() {
  let next = 1;
  const queue = new Map();
  const doc = new EventTarget();
  const win = {
    requestAnimationFrame(fn) { const id = next++; queue.set(id, fn); return id; },
    cancelAnimationFrame(id) { queue.delete(id); }
  };
  return { doc, win, queue, tick(now) {
    const callbacks = Array.from(queue.values());
    queue.clear();
    callbacks.forEach(fn => fn(now));
  }};
}

test('frame caps preserve elapsed game time and movement across native refresh rates', () => {
  for (const displayHz of [30, 60, 90, 120, 144]) {
    for (const fps of frameRateOptions) {
      const display = fakeDisplay();
      const position = new Vector3(), motion = motor();
      let last = 15, count = 0, measured;
      const stop = startFrameLoop(fps, last, elapsed => {
        const dt = elapsed - last;
        assert.ok(dt > 0 && dt < .06);
        moveCharacter(position, motion, 1, 0, 2, dt, []);
        count++;
        last = elapsed;
      }, monitorDisplay(hz => { measured = hz; }), display.win, display.doc);
      for (let i = 0; i <= displayHz * 2; i++) display.tick(i * 1000 / displayHz);
      stop();
      const expectedFps = fps === 'native' ? displayHz : Math.min(displayHz, fps);
      assert.equal(count, expectedFps * 2, displayHz + ' Hz / ' + fps);
      assert.ok(Math.abs(last - 17) < 1e-7);
      assert.ok(Math.abs(position.x - (4 - 2 / 8.5)) < 1e-7);
      assert.equal(measured, displayHz);
      assert.equal(display.queue.size, 0);
    }
  }
});

test('hidden tabs freeze and resume the scene clock without simulating the gap', () => {
  const display = fakeDisplay(), times = [];
  const stop = startFrameLoop(30, 1, t => times.push(t), () => {}, display.win, display.doc);
  display.tick(20);
  display.tick(54);
  display.doc.hidden = true;
  display.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(display.queue.size, 0);
  display.tick(6000);
  display.doc.hidden = false;
  display.doc.dispatchEvent(new Event('visibilitychange'));
  display.tick(10000);
  display.tick(10034);
  display.tick(10134);
  assert.deepEqual(times.map(seconds => Math.round(seconds * 1000)), [1034, 1068, 1168]);
  stop();
  display.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(display.queue.size, 0);
});

test('unstable or heavy frames cannot lower an established display refresh estimate', () => {
  let hz;
  const sample = monitorDisplay(value => { hz = value; });
  for (let i = 0; i < 16; i++) sample(i % 2 ? 7 : 25);
  assert.equal(hz, 60);
  for (let i = 0; i < 16; i++) sample(1000 / 120);
  for (let i = 0; i < 16; i++) sample(1000 / 30);
  assert.equal(hz, 120);
});

test('frame-rate settings round-trip and migrate old or unsupported preferences', () => {
  for (const fps of frameRateOptions) {
    assert.equal(cleanSettings(JSON.parse(JSON.stringify(cleanSettings({fps})))).fps, fps);
  }
  for (const fps of [undefined, -1, 1000, 'max', {}]) assert.equal(cleanSettings({fps}).fps, 'native');
});
