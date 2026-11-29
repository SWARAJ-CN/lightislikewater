import React, {useLayoutEffect, useRef, useState} from 'react';
import {Check, RotateCcw} from 'lucide-react';
import {defaultHud} from '../../../shared/game-data/progress.js';
import {Gamepad, groupNames} from '../game/controls/Gamepad.jsx';
import {useText} from '../i18n/useText.js';
import {asset} from '../services/assets.js';
import {useGame} from '../store/game.js';

function Range({label, value, min, max, step, onChange}) {
  return <label className="pad-range">
    <span>{label}</span><output>{Math.round(value * 100)}%</output>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}/>
  </label>;
}
export function HUDEditor({onDone}) {
  const t = useText(), settings = useGame(s => s.settings), save = useGame(s => s.save);
  const setSettings = useGame(s => s.setSettings);
  const [draft, setDraft] = useState(() => settings.hud);
  const [selected, select] = useState('move');
  const preview = useRef(null);
  useLayoutEffect(() => {
    const frame = preview.current;
    function resize() {
      // Fit a portrait or landscape field, leaving the same room for the objective as the game.
      const width = Math.min(window.innerWidth, 900);
      const ratio = window.innerWidth / Math.max(1, window.innerHeight - 100);
      frame.style.setProperty('--preview-ratio', Math.max(.42, Math.min(2.8, ratio)));
      frame.style.setProperty('--pad-pixel', (frame.clientWidth / width) + 'px');
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, []);
  function change(key, value) { setDraft(current => ({...current, [key]: value})); }
  function position(id, value) {
    setDraft(current => ({...current, positions: {...current.positions, [id]: value}}));
  }
  const point = draft.positions[selected], mirror = draft.handedness === 'left';
  return <div className="pad-editor">
    <p>{t('Drag a control group in the preview or use the position sliders.')}</p>
    <div className="pad-editor-grid">
      <div className="pad-preview-frame" ref={preview} role="group" aria-label={t('Layout preview')}
        style={{backgroundImage: 'linear-gradient(#0c1516c7,#0a1112d9), url("' + asset('/art/chapter-' + save.level + '.webp') + '")'}}>
        <Gamepad hud={draft} save={save} atSwitch editor={{selected, onSelect: select, onMove: position}}/>
      </div>
      <div className="pad-editor-fields">
        <label className="pad-select"><span>{t('Handedness')}</span>
          <select value={draft.handedness} onChange={e => change('handedness', e.target.value)}>
            <option value="right">{t('Right-handed')}</option><option value="left">{t('Left-handed')}</option>
          </select>
        </label>
        <Range label={t('Control size')} value={draft.scale} min={.8} max={1.25} step={.05} onChange={v => change('scale', v)}/>
        <Range label={t('Control opacity')} value={draft.opacity} min={.4} max={1} step={.05} onChange={v => change('opacity', v)}/>
        <label className="pad-select pad-position-select"><span>{t('Control group')}</span>
          <select value={selected} onChange={e => select(e.target.value)}>
            {Object.entries(groupNames).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
          </select>
        </label>
        <Range label={t('Horizontal position')} value={mirror ? 1 - point.x : point.x} min={0} max={1} step={.01}
          onChange={v => position(selected, {...point, x: mirror ? 1-v : v})}/>
        <Range label={t('Vertical position')} value={point.y} min={0} max={1} step={.01}
          onChange={v => position(selected, {...point, y: v})}/>
      </div>
    </div>
    <div className="dialog-actions">
      <button type="button" className="gold-button" onClick={() => { setSettings({hud: draft}); onDone(); }}>
        <Check aria-hidden="true" size={16}/>{t('Save layout')}
      </button>
      <button type="button" className="secondary" onClick={onDone}>{t('Cancel')}</button>
      <button type="button" className="secondary pad-reset" onClick={() => setDraft(defaultHud)}>
        <RotateCcw aria-hidden="true" size={15}/>{t('Reset layout')}
      </button>
    </div>
  </div>;
}
