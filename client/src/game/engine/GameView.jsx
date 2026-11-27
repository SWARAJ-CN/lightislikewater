import React, { Suspense, useEffect, useRef, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { Pause, BookOpen, Users, Droplets, Minus, Plus, Ship, Compass, MapPin } from 'lucide-react';
import { Opening } from '../opening/Opening.jsx';
import { GlowPass } from '../renderer/GlowPass.jsx';
import { World } from './World.jsx';
import { rendererFactory, webglFactory } from '../renderer/device.js';
import { useGame } from '../../store/game.js';
import { act, input } from '../controls/input.js';
import { chapters, roman } from '../../../../shared/game-data/chapters.js';
import {useText} from '../../i18n/useText.js';
import {languages} from '../../i18n/text.js';
function Touch() {
  const t=useText();
  const stick = useRef();
  function drag(e) {
    const b = e.currentTarget.getBoundingClientRect(),
      dx = (e.clientX - b.left - b.width / 2) / 34,
      dz = (e.clientY - b.top - b.height / 2) / 34,
      n = Math.max(1, Math.hypot(dx, dz));
    input.stick = [dx / n, dz / n];
    stick.current.style.transform = 'translate(' + dx / n * 25 + 'px,' + dz / n * 25 + 'px)';
  }
  const end = () => {
    input.stick = [0, 0];
    stick.current.style.transform = 'none';
  };
  return <div className="touch"><div className="stick" role="application" aria-label={t("Movement joystick")} onPointerDown={e => {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag(e);
    }} onPointerMove={e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
    }} onPointerUp={end} onPointerCancel={end}><i ref={stick} /></div><div className="touch-actions"><button onClick={() => act('jump')}>{t("Jump")}</button><button onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        input.running = true;
      }} onPointerUp={() => input.running = false} onPointerCancel={() => input.running = false}>{t("Run")}</button><button onClick={() => act('interact')}>{t("Interact")}</button></div></div>;
}
class CanvasGuard extends React.Component {
  state = {
    error: false, fallback: false
  };
  static getDerivedStateFromError() {
    return {
      error: true
    };
  }
  componentDidUpdate(previous) {
    if (this.state.error && previous.opening && !this.props.opening) {
      this.setState({error:false,fallback:false});
    }
  }
  componentDidCatch() {
    if (!this.state.fallback) {
      // A canvas claimed by WebGPU cannot switch context types. Remount it first.
      this.setState({error: false, fallback: true});
      return;
    }
    useGame.setState({
      ready: true,
      modal: useGame.getState().modal==='opening' ? 'opening' : null,
      graphicsFailed: true
    });
  }
  render() {
    const t=this.props.translate;
    return this.state.error ? <div className="game-loading"><p>{t("3D graphics could not start.")}</p><button className="secondary" onClick={() => {
        const u = new URL(location.href);
        u.searchParams.set('renderer', 'webgl');
        location.assign(u);
      }}>{t("Retry with WebGL")}</button><button className="secondary" onClick={useGame.getState().home}>{t("Main menu")}</button></div> : React.cloneElement(this.props.children, {
      key: this.state.fallback ? 'webgl' : 'auto',
      gl: this.state.fallback ? webglFactory : rendererFactory
    });
  }
}
import {spokenLine} from '../audio/captions.js';
export default function GameView() {
  const t=useText();
  const {
    graphicsFailed,
    runId,
    save,
    settings,
    near, propPrompt,
    distance,
    bearing,
    room,
    ready,
    modal,
    open,
    line,
    atSwitch,
    renderer
  } = useGame();
  const opening=modal==='opening';
  const clock=useMemo(()=>({beat:-1, elapsed:0, time:0, sceneTime:0, pulse:0, burst:0, pulseX:0, pulseY:0}),[runId]);
  const chapter = chapters[save.level],
    task = chapter.tasks[save.step];
  useEffect(() => {
    const escape = e => {
      if (e.key === 'Escape' && !useGame.getState().modal) {
        e.preventDefault();
        open('pause');
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const ratio = Math.min(devicePixelRatio, settings.quality === 'High' ? 2 : settings.quality === 'Low' ? .8 : 1.4) * settings.scale;
  return <main className="game-view"><div className="game-canvas" inert={opening}><CanvasGuard opening={opening} translate={t}><Canvas gl={rendererFactory} shadows={settings.quality !== 'Low'} dpr={ratio} camera={{
          fov: 59,
          near: .06,
          far: 60
        }} fallback={<p>{t("Enable WebGL 2 or WebGPU to explore the apartment.")}</p>}><Suspense fallback={null}><World key={runId + '-' + (opening ? 'opening' : save.level)} opening={opening ? clock : null} />{settings.quality === 'High' && <GlowPass />}</Suspense></Canvas></CanvasGuard></div><div className="lens-shade" />
 {opening && <Opening clock={clock}/>}
 {!modal && !graphicsFailed && <><div className="hud-top"><div className="objective"><div className="eyebrow"><Compass size={12} />{t("CHAPTER")} {roman[save.level]} · {t(room || 'Living room')}</div><h3>{t(chapter.title)}</h3><p>{save.free ? t("Free exploration") : t(task.verb)}</p><small>{save.free ? t("All eight memories collected") : save.step + 1 + ' / ' + chapter.tasks.length + '   ·   ' + distance.toFixed(1) + ' m' + (save.level === 5 && save.step > 0 ? '   ·   '+t('Bearing')+' ' + (bearing || 0) + '°' : '')}</small></div><div className="hud-buttons flex items-center"><button onClick={() => open('journal')} aria-label={t("Open journal")}><BookOpen size={17} />{save.treasures.length}/8</button><button aria-label={t("Pause game")} onClick={() => open('pause')}><Pause size={17} /></button></div></div>
 {line && <div className="speech" aria-live="polite" lang={languages[settings.language]}>{spokenLine(line,languages[settings.language])}</div>}{(near || propPrompt) && <button className="interact-prompt" onClick={() => act('interact')}><kbd>{settings.keys.interact.replace('Key', '')}</kbd>{t(propPrompt || task.verb)}</button>}
 <Touch /><div className="hud-bottom"><div><button onClick={() => act('swap')}><Users size={15} />{t(save.brother)}</button>{save.level >= 3 && <button onClick={() => act('board')}><Ship size={15} />{save.sailing ? t("Leave boat") : t("Board")}</button>}</div>{save.level >= 1 && <div><button aria-label={t("Decrease light")} disabled={!atSwitch} onClick={() => act('less')}><Minus size={15} /></button><span className="key"><Droplets size={13} className="inline" /> {save.light}/4</span><button aria-label={t("Increase light")} disabled={!atSwitch} onClick={() => act('more')}><Plus size={15} /></button></div>}</div></>}
 {!ready && !modal && <div className="game-loading" style={{
      pointerEvents: 'none'
    }}>{t("Entering Madrid…")}</div>}</main>;
}
