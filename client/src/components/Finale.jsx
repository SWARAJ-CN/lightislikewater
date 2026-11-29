import React,{useEffect,useRef,useState} from 'react';
import {useGame} from '../store/game.js';
import {scenes} from '../../../shared/game-data/scenes.js';
import {departureLines} from '../../../shared/game-data/departure.js';
import {caption} from '../game/audio/captions.js';
import {take} from '../game/engine/take.js';
import {departureClock,exitDuration} from '../game/engine/departureClock.js';
import {playVoice,stopVoice,voiceTime} from '../game/audio/dialogue.js';
import {resetInput} from '../game/controls/input.js';
import {languages} from '../i18n/text.js';
import {useText} from '../i18n/useText.js';

const chapterLines=scenes.map(beats=>beats.map(([role,,text])=>role+': '+text));

export function Finale({scene}) {
  const t=useText();
  const ready=useGame(s=>s.ready), failed=useGame(s=>s.graphicsFailed);
  const lang=useGame(s=>languages[s.settings.language]);
  const [index,setIndex]=useState(0);
  const curtain=useRef(null), dialog=useRef(null);
  const farewell=scene==='departure', lines=farewell ? departureLines : chapterLines[scene];
  const finish=()=>useGame.getState().open(scene===8 ? 'ending' : null);
  useEffect(()=>{
    if (!ready || failed) return;
    resetInput();
    if(farewell) dialog.current?.focus({preventScroll:true});
    const clock=farewell ? departureClock : take;
    let frame,beat=0,track,previousTime=performance.now();
    function startLine() {
      track=playVoice(lines[beat]);
      Object.assign(clock,{beat,time:0,duration:track?.duration || 3});
      if(farewell) clock.phase='line';
      else clock.scene=scene;
      setIndex(beat);
    }
    function update(now) {
      const dt=Math.min(.25,(now-previousTime)/1000);
      previousTime=now;
      if(!document.hidden) {
        clock.time=track ? voiceTime(track) : clock.time+dt;
        if(beat===lines.length) {
          if(curtain.current) curtain.current.style.opacity=Math.max(0,1-(exitDuration-clock.time)/.38);
          if(clock.time>=exitDuration){finish();return;}
        } else if(clock.time>clock.duration+.28) {
          beat++;
          if(beat<lines.length) startLine();
          else if(farewell) {
            stopVoice();track=null;
            Object.assign(clock,{phase:'exit',beat,time:0,duration:exitDuration});
            setIndex(beat);
          } else {finish();return;}
        }
      }
      frame=requestAnimationFrame(update);
    }
    startLine();
    frame=requestAnimationFrame(update);
    return ()=>{
      cancelAnimationFrame(frame);stopVoice();resetInput();
      if(farewell) Object.assign(departureClock,{phase:'line',beat:0,time:0,duration:0});
      else take.scene=-1;
    };
  },[scene,ready,failed,lines,farewell]);
  const line=lines[index], words=line && caption(line,lang);
  return <div ref={dialog} tabIndex={-1} className="cinema" role="dialog" aria-modal="true" aria-label={t("Story scene")}>
    {farewell && <div ref={curtain} className="departure-curtain" aria-hidden="true" />}
    {(!ready || words) && <div key={index} aria-live="polite" className="cinema-caption" lang={lang}>
      {ready && !failed ? <><div className="eyebrow">{words.speaker}</div><p>{words.text}</p></> : <p>{t("Entering Madrid…")}</p>}
    </div>}
    <button onClick={finish}>{t('Skip scene')} →</button>
  </div>;
}
