import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Pause, BookOpen, Users, Droplets, Minus, Plus, Ship, Compass, ChevronRight } from 'lucide-react';
import { Opening } from '../opening/Opening.jsx';
import { GlowPass } from '../renderer/GlowPass.jsx';
import { AdaptiveResolution } from '../renderer/AdaptiveResolution.jsx';
import { FrameDriver } from '../renderer/FrameDriver.jsx';
import { World } from './World.jsx';
import { rendererFactory, webglFactory } from '../renderer/device.js';
import { useGame } from '../../store/game.js';
import { act } from '../controls/input.js';
import {Gamepad, useTouchControls} from '../controls/Gamepad.jsx';
import { chapters, roman } from '../../../../shared/game-data/chapters.js';
import {useText} from '../../i18n/useText.js';
import {languages} from '../../i18n/text.js';
import {spokenLine} from '../audio/captions.js';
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
function Subtitle({line, language}) {
  const [previous, setPrevious] = useState(line);
  useEffect(() => {
    if (line || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPrevious(line);
      return;
    }
    // Remove the outgoing text even when the renderer delays animation events.
    const timeout = window.setTimeout(() => setPrevious(''), 150);
    return () => window.clearTimeout(timeout);
  }, [line]);
  return <div className="subtitle-region" role="status" lang={language}>
    {(line || previous) && <span className={'speech' + (line ? '' : ' speech-leaving')}
      aria-hidden={line ? undefined : true}
      onAnimationEnd={() => { if (!line) setPrevious(''); }}>
      {spokenLine(line || previous, language)}
    </span>}
  </div>;
}
function keepButtonActivation(event) {
  if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
}
export default function GameView() {
  const t=useText();
  const {
    graphicsFailed,
    runId,
    save,
    settings,
    near, propPrompt, householdPrompt, householdKey, choiceIndex, choiceCount,
    distance,
    bearing,
    room,
    cursorMode,
    ready,
    modal,
    open,
    line, hint,
    atSwitch
  } = useGame();
  const touchControls = useTouchControls();
  const opening=modal==='opening';
  const returnShade=useRef(null);
  useLayoutEffect(()=>{
    if(modal!=='departure') return;
    const shade=returnShade.current;
    return ()=>{shade?.animate?.([{opacity:1},{opacity:0}],{duration:320,easing:'ease-out'});};
  },[modal]);
  const clock=useMemo(()=>({beat:-1, elapsed:0, time:0, sceneTime:0, pulse:0, burst:0, pulseX:0, pulseY:0}),[runId]);
  const chapter = chapters[save.level],
    task = chapter.tasks[save.step];
  const mainPrompt = propPrompt || (near ? task.verb : '');
  useEffect(() => {
    const escape = e => {
      if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented && !useGame.getState().modal) {
        e.preventDefault();
        open('pause');
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const [adaptiveScale, setAdaptiveScale] = useState(1);
  const renderScale = settings.scale * (settings.quality === 'Auto' ? adaptiveScale : 1);
  const ratio = Math.min(devicePixelRatio, settings.quality === 'High' ? 2 : settings.quality === 'Low' ? .8 : 1.4) * renderScale;
  return <main className={'game-view' + (touchControls ? ' game-view-touch' : '')}><div className="game-canvas" inert={opening}><CanvasGuard opening={opening} translate={t}><Canvas frameloop="never" gl={rendererFactory} shadows={settings.quality !== 'Low'} dpr={ratio} camera={{
          fov: 59,
          near: .06,
          far: 60
        }} fallback={<p>{t("Enable WebGL 2 or WebGPU to explore the apartment.")}</p>}><FrameDriver fps={settings.fps}/>
        <AdaptiveResolution enabled={settings.quality === 'Auto'} fps={settings.fps} onChange={setAdaptiveScale}/>
        <Suspense fallback={null}><World key={runId + '-' + (opening ? 'opening' : save.level)} opening={opening ? clock : null} />{settings.quality === 'High' && <GlowPass />}</Suspense></Canvas></CanvasGuard></div><div className="lens-shade" /><div ref={returnShade} className="departure-curtain departure-return" aria-hidden="true"/>
 {opening && <Opening clock={clock}/>}
 {!modal && !graphicsFailed && <div className="game-hud">
   <div className="hud-top">
     <div className="objective">
       <div className="eyebrow">
         <Compass size={12}/>{t('CHAPTER')} {roman[save.level]} · {t(room || 'Living room')}{touchControls && ' · ' + t(save.brother)}
       </div>
       <h3>{t(chapter.title)}</h3>
       <p role="status">{t(hint || (save.free ? 'Free exploration' : task.verb))}</p>
       <small>{save.free ? t('All eight memories collected') : <>
         {save.step + 1} / {chapter.tasks.length} · {distance.toFixed(1)} m
         {save.level === 5 && save.step > 0 && ' · ' + t('Bearing') + ' ' + (bearing || 0) + '°'}
       </>}</small>
     </div>
     <div className="hud-buttons flex items-center">
       <button onClick={() => open('journal')} aria-label={t('Open journal')}><BookOpen size={17}/>{save.treasures.length}/8</button>
       <button onClick={() => open('pause')} aria-label={t('Pause game')}><Pause size={17}/></button>
     </div>
   </div>
   <div className="hud-feedback">
     <Subtitle line={line} language={languages[settings.language]}/>
     {(mainPrompt || householdPrompt) && <div className="interaction-options">
       {mainPrompt && <button className="interact-prompt" type="button" onClick={() => act('interact')}
         onKeyDown={keepButtonActivation} onKeyUp={keepButtonActivation}>
         {!touchControls && <kbd>{settings.keys.interact.replace('Key', '')}</kbd>}{t(mainPrompt)}
       </button>}
       {householdPrompt && <button className="interact-prompt" type="button" onClick={() => act('use:'+householdKey)}
         onKeyDown={keepButtonActivation} onKeyUp={keepButtonActivation}>
         {!touchControls && <kbd>{settings.keys[mainPrompt ? 'household' : 'interact'].replace('Key', '')}</kbd>}{t(householdPrompt)}
       </button>}
       {choiceCount>1 && <button className="interact-prompt next-object" type="button" aria-label={t('Next nearby action')}
         title={t('Next nearby action')} onClick={()=>act('cycleObject')} onKeyDown={keepButtonActivation} onKeyUp={keepButtonActivation}>
         {!touchControls && <kbd>{settings.keys.cycleObject.replace(/^Key|^Digit/,'')}</kbd>}
         <span>{choiceIndex}/{choiceCount}</span><ChevronRight size={15} aria-hidden="true"/>
       </button>}
     </div>}
   </div>
   {touchControls ? <Gamepad hud={settings.hud} save={save} atSwitch={atSwitch}/> :
     <div className="hud-bottom">
       <div>
         <button onClick={() => act('swap')}><Users size={15}/>{t(save.brother)}</button>
         {save.level >= 3 && <button onClick={() => act('board')}><Ship size={15}/>{t(save.sailing ? 'Leave boat' : 'Board')}</button>}
         <span className="mouse-look-hint" role="status">
           {cursorMode !== 'unavailable' && <kbd>{settings.keys.mouseLook.replace(/^Key|^Digit/,'')}</kbd>}
           {t(cursorMode === 'unavailable' ? 'Drag to look' : cursorMode === 'captured' ? 'Release cursor' : 'Mouse look')}
         </span>
       </div>
       {save.level >= 1 && <div>
         <button aria-label={t('Decrease light')} disabled={!atSwitch} onClick={() => act('less')}><Minus size={15}/></button>
         <span className="key"><Droplets size={13} className="inline"/> {save.light}/4</span>
         <button aria-label={t('Increase light')} disabled={!atSwitch} onClick={() => act('more')}><Plus size={15}/></button>
       </div>}
     </div>}
 </div>}
 {!ready && !modal && <div className="game-loading" style={{
      pointerEvents: 'none'
    }}>{t("Entering Madrid…")}</div>}</main>;
}
