import test from 'node:test';
import assert from 'node:assert/strict';
import { attachInput, resetInput, input } from '../client/src/game/controls/input.js';
import { useGame } from '../client/src/store/game.js';
test('keyboard, rebinds, orbit, zoom, pause and input cleanup', () => {
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  const canvas = new EventTarget();
  const game = useGame.getState(),
    settings = game.settings;
  useGame.setState({
    playing: true,
    modal: null
  });
  resetInput();
  const detach = attachInput(canvas);
  const send = (dest, type, values) => {
    const e = new Event(type, {
      cancelable: true
    });
    Object.assign(e, values);
    dest.dispatchEvent(e);
  };
  try {
    send(window, 'keydown', {
      code: 'KeyW'
    });
    assert.ok(input.held.has('KeyW'));
    send(window, 'keyup', {
      code: 'KeyW'
    });
    assert.equal(input.held.size, 0);
    game.setSettings({
      keys: {
        ...settings.keys,
        interact: 'KeyF'
      }
    });
    send(window, 'keydown', {
      code: 'KeyF'
    });
    assert.deepEqual(input.actions, ['interact']);
    send(canvas, 'pointerdown', {
      clientX: 10,
      clientY: 10,
      pointerId: 1
    });
    const yaw = input.yaw;
    send(canvas, 'pointermove', {
      clientX: 35,
      clientY: 30,
      pointerId: 1
    });
    assert.notEqual(input.yaw, yaw);
    const zoom = input.zoom;
    send(canvas, 'wheel', {
      deltaY: 50
    });
    assert.ok(input.zoom > zoom);
    game.open('pause');
    assert.equal(input.actions.length, 0);
    send(window, 'keydown', {
      code: 'Space'
    });
    assert.equal(input.actions.length, 0);
  } finally {
    detach();
    useGame.setState({
      playing: false,
      modal: null,
      settings
    });
    input.yaw = 0;
    input.pitch = .37;
    input.zoom = 4.2;
    globalThis.window = old;
  }
});
