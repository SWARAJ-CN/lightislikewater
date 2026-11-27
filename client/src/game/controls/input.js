import { useGame } from '../../store/game.js';
export const input = {
  held: new Set(),
  stick: [0, 0],
  yaw: 0,
  pitch: .37,
  zoom: 3.4,
  actions: [],
  running: false
};
export function act(name) {
  input.actions.push(name);
}
export function resetInput() {
  input.held.clear();
  input.stick = [0, 0];
  input.actions.length = 0;
  input.running = false;
}
export function attachInput(canvas) {
  let drag = null;
  function key(e, down) {
    const s = useGame.getState();
    if (!s.playing || s.modal || e.target.closest?.('input,select,textarea')) return;
    const keys = s.settings.keys,
      action = Object.keys(keys).find(k => keys[k] === e.code);
    if (!action && !['Minus', 'Equal', 'BracketLeft', 'BracketRight'].includes(e.code)) return;
    e.preventDefault();
    if (down) {
      input.held.add(e.code);
      if (!e.repeat) {
        if (['jump', 'interact', 'swap', 'board'].includes(action)) act(action);
        if (['Minus', 'BracketLeft'].includes(e.code)) act('less');
        if (['Equal', 'BracketRight'].includes(e.code)) act('more');
      }
    } else input.held.delete(e.code);
  }
  const kd = e => key(e, true),
    ku = e => key(e, false);
  const start = e => {
    if (useGame.getState().modal) return;
    drag = [e.clientX, e.clientY, e.pointerId];
    canvas.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (!drag || drag[2] !== e.pointerId) return;
    const sens = useGame.getState().settings.sensitivity;
    input.yaw -= (e.clientX - drag[0]) * .006 * sens;
    input.pitch = Math.max(.13, Math.min(1.15, input.pitch + (e.clientY - drag[1]) * .004 * sens));
    drag = [e.clientX, e.clientY, e.pointerId];
  };
  const end = () => {
      drag = null;
    },
    wheel = e => {
      e.preventDefault();
      input.zoom = Math.max(1.18, Math.min(6, input.zoom + e.deltaY * .004));
    };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', resetInput);
  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', wheel, {
    passive: false
  });
  const sub = useGame.subscribe((s, p) => {
    if (s.modal !== p.modal) resetInput();
  });
  return () => {
    sub();
    resetInput();
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    window.removeEventListener('blur', resetInput);
    canvas.removeEventListener('pointerdown', start);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', end);
    canvas.removeEventListener('pointercancel', end);
    canvas.removeEventListener('wheel', wheel);
  };
}
