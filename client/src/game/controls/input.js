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
export function wheelZoom(distance, delta, mode=0, pageHeight=800) {
  if (!Number.isFinite(delta)) return distance;
  const units = mode===1 ? 16 : mode===2 ? pageHeight : 1;
  const pixels = Math.max(-160,Math.min(160,delta*units));
  return Math.max(1.18,Math.min(6,distance*Math.exp(pixels*.0011)));
}
export function attachInput(canvas) {
  const doc=canvas.ownerDocument;
  let drag=null, requested=false, disposed=false;
  const locked=()=>doc?.pointerLockElement===canvas;
  const playable=()=>useGame.getState().playing && !useGame.getState().modal;
  function cursor(mode) {
    if (!disposed && useGame.getState().cursorMode!==mode) useGame.setState({cursorMode:mode});
  }
  function endDrag() {
    const id=drag?.id;
    drag=null;
    if (id!==undefined && canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  }
  function release() {
    requested=false;
    endDrag();
    if (locked()) doc.exitPointerLock?.();
    cursor('free');
  }
  function failed() {
    if (!requested) return;
    requested=false;
    cursor('unavailable');
  }
  function lockChange() {
    endDrag();
    if (locked() && (!requested || disposed || !playable())) {release();return;}
    requested=locked();
    cursor(requested ? 'captured' : 'free');
  }
  function toggleCapture() {
    if (requested || locked()) {release();return;}
    if (!canvas.requestPointerLock || !doc?.exitPointerLock) {cursor('unavailable');return;}
    endDrag();
    requested=true;
    try {
      // Modern implementations return a promise; older ones only emit events.
      const result=canvas.requestPointerLock();
      result?.then(()=>{
        if (locked() && (disposed || !requested || !playable())) doc.exitPointerLock();
      },failed);
    } catch {failed();}
  }
  function key(e, down) {
    const s = useGame.getState();
    if (!playable() || e.target.closest?.('input,select,textarea,[contenteditable="true"]')) return;
    const keys = s.settings.keys,
      action = Object.keys(keys).find(k => keys[k] === e.code);
    if (!action && !['Minus', 'Equal', 'BracketLeft', 'BracketRight'].includes(e.code)) return;
    if (down && (e.metaKey || e.ctrlKey || e.altKey)) return;
    e.preventDefault();
    if (action==='mouseLook') {
      if (down && !e.repeat) toggleCapture();
      return;
    }
    if (down) {
      input.held.add(e.code);
      if (!e.repeat) {
        if (['jump', 'interact', 'swap', 'board', 'household','cycleObject'].includes(action)) act(action);
        if (['Minus', 'BracketLeft'].includes(e.code)) act('less');
        if (['Equal', 'BracketRight'].includes(e.code)) act('more');
      }
    } else input.held.delete(e.code);
  }
  function orbit(dx,dy) {
    const sens=useGame.getState().settings.sensitivity;
    input.yaw -= dx*.006*sens;
    input.pitch=Math.max(.13,Math.min(1.15,input.pitch+dy*.004*sens));
  }
  const kd = e => key(e, true), ku = e => key(e, false);
  const start = e => {
    if (!playable() || locked() || drag || e.button>0) return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    canvas.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (locked() || !drag || drag.id!==e.pointerId) return;
    orbit(e.clientX-drag.x,e.clientY-drag.y);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  const end = e => {if (drag?.id===e.pointerId) endDrag();};
  const relativeMove = e => {
    if (locked() && playable()) orbit(e.movementX || 0,e.movementY || 0);
  };
  const wheel = e => {
    if (!playable()) return;
    e.preventDefault();
    input.zoom=wheelZoom(input.zoom,e.deltaY,e.deltaMode,canvas.clientHeight || 800);
  };
  const blur=()=>{resetInput();release();};
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', blur);
  doc?.addEventListener('pointerlockchange',lockChange);
  doc?.addEventListener('pointerlockerror',failed);
  doc?.addEventListener('mousemove',relativeMove);
  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', wheel, {passive:false});
  const sub = useGame.subscribe((s,p)=>{
    if (s.modal!==p.modal || s.playing!==p.playing) {
      resetInput();
      if (s.modal || !s.playing) release();
    }
  });
  return () => {
    sub();
    blur();
    disposed=true;
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    window.removeEventListener('blur', blur);
    doc?.removeEventListener('pointerlockchange',lockChange);
    doc?.removeEventListener('pointerlockerror',failed);
    doc?.removeEventListener('mousemove',relativeMove);
    canvas.removeEventListener('pointerdown', start);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', end);
    canvas.removeEventListener('lostpointercapture', end);
    canvas.removeEventListener('pointercancel', end);
    canvas.removeEventListener('wheel', wheel);
  };
}
