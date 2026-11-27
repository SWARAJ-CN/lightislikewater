import React,{useEffect,useState} from 'react';
import {useGame} from '../store/game.js';
import {scenes} from '../../../shared/game-data/scenes.js';
import {caption} from '../game/audio/captions.js';
import {take} from '../game/engine/take.js';
import {playVoice,stopVoice,voiceTime} from '../game/audio/dialogue.js';
import {resetInput} from '../game/controls/input.js';

import {languages} from '../i18n/text.js';
import {useText} from '../i18n/useText.js';
export function Finale({scene}) {
  const t=useText();
  const ready=useGame(s=>s.ready), failed=useGame(s=>s.graphicsFailed);
  const [index,setIndex]=useState(0);
  const finish=()=>useGame.getState().open(scene===8 ? 'ending' : null);
  useEffect(()=>{
    if (!ready || failed) return;
    resetInput();
    let frame, beat=0,track,previousTime=performance.now();
    function start() {
      const [role,,text]=scenes[scene][beat];
      track=playVoice(role+': '+text);
      Object.assign(take,{scene,beat,time:0,duration:track?.duration || 3});
      setIndex(beat);
    }
    function update() {
      const now=performance.now(), dt=Math.min(.25,(now-previousTime)/1000);
      previousTime=now;
      if (track) take.time=voiceTime(track);
      else if (!document.hidden) take.time+=dt;
      if (take.time>take.duration+.36) {
        if (++beat===scenes[scene].length) {finish();return;}
        start();
      }
      frame=requestAnimationFrame(update);
    }
    start();
    frame=requestAnimationFrame(update);
    return ()=>{cancelAnimationFrame(frame);stopVoice();take.scene=-1;resetInput();};
  },[scene,ready,failed]);
  const lang=useGame(s=>languages[s.settings.language]);
  const [role,,line]=scenes[scene][index];
  const {speaker,text}=caption(role+': '+line,lang);
  return <div className="cinema" role="dialog" aria-label={t("Story scene")}><div key={index} aria-live="polite" className="cinema-caption" lang={lang}>
    {ready && !failed ? <><div className="eyebrow">{speaker}</div><p>{text}</p></> : <p>{t("Entering Madrid…")}</p>}
  </div><button onClick={finish}>{t('Skip scene')} →</button></div>;
}
