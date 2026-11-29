import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {padIcons} from './padIcons.js';
import {useText} from '../../i18n/useText.js';
import {act, input} from './input.js';
import './gamepad.css';

const appQuery = '(display-mode: standalone), (display-mode: window-controls-overlay)';
const touchQuery = '(any-pointer: coarse), ' + appQuery;
// Fullscreen temporarily replaces the display mode of an installed app window.
const launchedInApp = typeof window !== 'undefined' && window.matchMedia(appQuery).matches;
const touchMode = () => window.matchMedia(touchQuery).matches || navigator.standalone === true ||
  (launchedInApp && window.matchMedia('(display-mode: fullscreen)').matches);
function watchTouchMode(update) {
  const query = window.matchMedia(touchQuery);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}
export function useTouchControls() {
  return useSyncExternalStore(watchTouchMode, touchMode, () => false);
}

export const groupNames = {move: 'Movement', actions: 'Action buttons', tools: 'Utility buttons'};
const clamp = n => Math.min(1, Math.max(0, n));
const arrowVectors = {ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0]};

function PadIcon({icon, className = '', style}) {
  return <img className={'pad-icon ' + className} src={icon.image} alt="" aria-hidden="true"
    draggable={false} style={style}/>;
}

function Joystick({preview}) {
  const t = useText();
  const knob = useRef(null), pointer = useRef(null), arrows = useRef(new Set());
  const Element = preview ? 'span' : 'div';
  function move(x, z) {
    const magnitude = Math.max(1, Math.hypot(x, z));
    input.stick = [x / magnitude, z / magnitude];
    knob.current?.style.setProperty('--stick-x', (x / magnitude * 52) + '%');
    knob.current?.style.setProperty('--stick-z', (z / magnitude * 52) + '%');
  }
  function reset() {
    pointer.current = null;
    arrows.current.clear();
    move(0, 0);
  }
  useEffect(() => {
    if (preview) return;
    window.addEventListener('blur', reset);
    return () => { window.removeEventListener('blur', reset); reset(); };
  }, [preview]);
  function drag(event) {
    if (pointer.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = rect.width * .37;
    move((event.clientX - rect.left - rect.width / 2) / radius,
      (event.clientY - rect.top - rect.height / 2) / radius);
  }
  function end(event) {
    if (pointer.current === event.pointerId) reset();
  }
  function arrow(event, down) {
    if (!Object.hasOwn(arrowVectors, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (pointer.current !== null) return;
    if (down) arrows.current.add(event.key);
    else arrows.current.delete(event.key);
    let x = 0, z = 0;
    for (const key of arrows.current) { x += arrowVectors[key][0]; z += arrowVectors[key][1]; }
    move(x, z);
  }
  const handlers = preview ? {} : {
    role: 'group', tabIndex: 0, 'aria-label': t('Movement joystick'),
    'aria-keyshortcuts': 'ArrowUp ArrowRight ArrowDown ArrowLeft',
    onKeyDown: e => arrow(e, true), onKeyUp: e => arrow(e, false),
    onBlur: () => { if (pointer.current === null) reset(); },
    onPointerDown: e => {
      if (pointer.current !== null || e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      pointer.current = e.pointerId;
      drag(e);
    },
    onPointerMove: drag, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end
  };
  return <Element className="pad-stick" {...handlers}>
    {[0, 90, 180, 270].map(angle => <PadIcon key={angle} icon={padIcons.up} className="pad-direction" style={{'--angle': angle + 'deg'}}/>)}
    <span className="pad-knob" ref={knob}><PadIcon icon={padIcons.move}/></span>
    <span className="pad-stick-label">{t('Move')}</span>
  </Element>;
}

function actionKeys(event) {
  if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
}
function PadButton({icon, label, name, onClick, preview, className = '', ...props}) {
  const Element = preview ? 'span' : 'button';
  const handlers = preview ? {} : {
    type: 'button', 'aria-label': name || label, title: name || label,
    onClick, onKeyDown: actionKeys, onKeyUp: actionKeys, ...props
  };
  return <Element className={'pad-key ' + className} {...handlers}>
    <PadIcon icon={icon}/><span>{label}</span>
  </Element>;
}
function Sprint({preview, disabled}) {
  const t = useText();
  const [pressed, setPressed] = useState(false);
  const pointer = useRef(null);
  function press(value) { input.running = value; setPressed(value); }
  function reset() { pointer.current = null; press(false); }
  function finish(e) { if (pointer.current === e.pointerId) reset(); }
  function key(e, down) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (pointer.current === null) press(down);
  }
  useEffect(() => {
    if (preview) return;
    if (disabled) reset();
    window.addEventListener('blur', reset);
    return () => { window.removeEventListener('blur', reset); input.running = false; };
  }, [preview, disabled]);
  return <PadButton icon={padIcons.sprint} label={t('Sprint')} name={t('Hold to sprint')} preview={preview}
    disabled={disabled} aria-pressed={pressed}
    onKeyDown={e => key(e, true)} onKeyUp={e => key(e, false)}
    onBlur={() => { if (pointer.current === null) reset(); }}
    onPointerDown={e => {
      if (pointer.current !== null || e.button !== 0) return;
      pointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      press(true);
    }} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    onClick={e => { if (e.detail === 0) press(!input.running); }}/>;
}

function PadGroup({id, hud, editor, children}) {
  const t = useText(), drag = useRef(null);
  const position = hud.positions[id];
  const mirror = hud.handedness === 'left';
  const x = mirror ? 1 - position.x : position.x, y = position.y;
  const Element = editor ? 'button' : 'div';
  const style = {left: (x * 100) + '%', top: (y * 100) + '%', transform: 'translate(' + (-100*x) + '%, ' + (-100*y) + '%)'};
  function place(nextX, nextY) {
    editor.onMove(id, {x: clamp(mirror ? 1 - nextX : nextX), y: clamp(nextY)});
  }
  function reposition(e) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    place(start.x + (e.clientX - start.clientX) / start.travelX, start.y + (e.clientY - start.clientY) / start.travelY);
  }
  const controls = editor ? {
    type: 'button', 'aria-label': t(groupNames[id]), 'aria-pressed': editor.selected === id,
    onClick: () => editor.onSelect(id),
    onPointerDown: e => {
      if (e.button !== 0 || drag.current) return;
      editor.onSelect(id);
      const group = e.currentTarget.getBoundingClientRect();
      const zone = e.currentTarget.parentElement.getBoundingClientRect();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = {id: e.pointerId, clientX: e.clientX, clientY: e.clientY, x, y,
        travelX: Math.max(1, zone.width-group.width), travelY: Math.max(1, zone.height-group.height)};
    },
    onPointerMove: reposition,
    onPointerUp: e => { reposition(e); drag.current = null; },
    onLostPointerCapture: () => { drag.current = null; },
    onKeyDown: e => {
      const direction = arrowVectors[e.key];
      if (!direction) return;
      e.preventDefault();
      editor.onSelect(id);
      place(x + direction[0]*.02, y + direction[1]*.02);
    }
  } : {role: 'group', 'aria-label': t(groupNames[id])};
  return <div className={'pad-zone pad-zone-' + id}><Element className={'pad-group pad-' + id} style={style} {...controls}>
    {children}
  </Element></div>;
}

// The preview uses the same dimensions, placement and controls as the live gamepad.
export function Gamepad({hud, save, atSwitch, editor}) {
  const t = useText(), preview = !!editor;
  const lightControls = preview || save.level >= 1;
  const board = save.sailing ? 'Leave boat' : 'Board';
  const group = {hud, editor};
  return <div className={'pad-field' + (preview ? ' pad-preview' : '')} style={{'--pad-scale': hud.scale, '--pad-opacity': hud.opacity}}>
    <PadGroup id="move" {...group}><Joystick preview={preview}/></PadGroup>
    <PadGroup id="actions" {...group}>
      <Sprint preview={preview} disabled={save.sailing}/>
      <PadButton icon={padIcons.jump} label={t('Jump')} preview={preview} disabled={save.sailing}
        onPointerDown={e => { if (e.button === 0) act('jump'); }} onClick={e => { if (e.detail === 0) act('jump'); }}/>
      <PadButton icon={padIcons.interact} label={t('Interact')} className="pad-interact" preview={preview} onClick={() => act('interact')}/>
    </PadGroup>
    <PadGroup id="tools" {...group}>
      <PadButton icon={padIcons.swap} label={t('Swap')} name={t('Switch brother') + ' · ' + t(save.brother)} preview={preview} onClick={() => act('swap')}/>
      {(preview || save.level >= 3) && <PadButton icon={padIcons.boat} label={t(board)} preview={preview} onClick={() => act('board')}/>}
      {lightControls && <>
        <PadButton icon={padIcons.dim} label={t('Dim')} name={t('Decrease light')} disabled={!atSwitch || !save.light} preview={preview} onClick={() => act('less')}/>
        <span className="pad-light" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={save.light} aria-label={t('Light level {level} of 4', {level:save.light})}>{save.light}/4</span>
        <PadButton icon={padIcons.brighten} label={t('Brighten')} name={t('Increase light')} disabled={!atSwitch || save.light === 4} preview={preview} onClick={() => act('more')}/>
      </>}
    </PadGroup>
  </div>;
}
