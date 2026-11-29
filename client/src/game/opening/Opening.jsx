import React,{useEffect,useRef,useState} from 'react';
import {useProgress} from '@react-three/drei/core/Progress.js';
import {ArrowRight,Pause,Play,SkipForward,Volume2,VolumeX} from 'lucide-react';
import {useGame} from '../../store/game.js';
import {useText} from '../../i18n/useText.js';
import {languages} from '../../i18n/text.js';
import {SiteIntro} from '../../components/SiteIntro.jsx';
import {LanguagePreferences} from '../../components/LanguagePreferences.jsx';
import {asset} from '../../services/assets.js';
import {audioContext,unlockAudio,toggleGameSound} from '../audio/sound.js';
import {playStudioSignature,playVoice,stopVoice,voiceTime} from '../audio/dialogue.js';
import {resetInput} from '../controls/input.js';
import {openingScore} from './score.js';
import story from './story.json';
import {openingText} from './openingText.js';
import {openingVoices} from './openingVoices.js';
import './opening.css';

const headings=['','A Quiet Evening','A Strange Discovery','The Impossible','The Adventure Begins'];
const studioLength=3.65;
const finish=()=>useGame.getState().finishOpening();
function togglePause() {unlockAudio();useGame.setState(s=>({openingPaused:!s.openingPaused}));}
function Studio(){
  return <div className="opening-studio"><svg viewBox="0 0 360 76" aria-hidden="true">
    <defs><linearGradient id="studio-ink"><stop stopColor="#6f502f" stopOpacity=".1"/><stop offset=".53" stopColor="#fff0c3"/><stop offset="1" stopColor="#ba894e" stopOpacity=".15"/></linearGradient></defs>
    <path className="opening-trail" d="M8 60 C84 61 115 52 156 40 S186 17 178 15 C160 12 159 54 195 48 S253 37 352 42"/>
    <circle className="opening-seed" cx="0" cy="0" r="2.8"/>
  </svg><h1>VEYLUVO STUDIOS</h1><p>Dream. Play. Explore.</p></div>;
}
export function Opening({clock}){
  const t=useText(),ready=useGame(s=>s.ready),failed=useGame(s=>s.graphicsFailed);
  const paused=useGame(s=>s.openingPaused),settings=useGame(s=>s.settings);
  const [beat,setBeat]=useState(-1),[fallback,setFallback]=useState(false);
  const {loaded,total}=useProgress(),root=useRef(),actions=useRef({}),flash=useRef(),progress=useRef();
  const available=ready || failed || fallback, useArt=failed || (available && !ready);
  const scene=story[beat]?.[0] ?? (beat<0?0:5),lang=languages[settings.language];
  useEffect(()=>{
    if(ready || failed)return;
    const id=setTimeout(()=>setFallback(true),18000);return()=>clearTimeout(id);
  },[ready,failed]);
  useEffect(()=>{
    root.current?.focus();resetInput();
    function visibility(){if(document.hidden)useGame.setState({openingPaused:true});}
    document.addEventListener('visibilitychange',visibility);
    return ()=>{document.removeEventListener('visibilitychange',visibility);resetInput();};
  },[]);
  useEffect(()=>{
    if(!available){
      // A tap during asset loading can authorize both audio transports in advance.
      window.addEventListener('click',unlockAudio,true);
      window.addEventListener('keydown',unlockAudio,true);
      return ()=>{window.removeEventListener('click',unlockAudio,true);window.removeEventListener('keydown',unlockAudio,true);};
    }
    let id,previous=performance.now(),track,local=-1,sceneIndex=0,duration=studioLength,voiceDelay=0;
    let score;
    function music(){
      if(audioContext()?.state!=='running')return null;
      if(!score)score=openingScore();
      return score;
    }
    let clips=openingVoices[useGame.getState().settings.voiceLanguage];
    Object.assign(clock,{beat:-1,elapsed:0,time:0,sceneTime:0,burst:0});
    unlockAudio();
    const signature=playStudioSignature();
    function change(next){
      stopVoice(); track=null;local=next;clock.beat=next;clock.time=0;
      const incoming=story[next]?.[0] ?? 5;
      voiceDelay=incoming!==sceneIndex?.56:.14;
      if(incoming!==sceneIndex){clock.sceneTime=0;sceneIndex=incoming;}
      duration=story[next]?clips[next].duration+voiceDelay+(next===10?1.55:.5):Infinity;
      setBeat(next);
    }
    actions.current={
      advance(){if(local>=0 && local<story.length && clock.time>.75 && !useGame.getState().openingPaused)change(local+1);},
      touch(x,y){
        if(sceneIndex<2 || sceneIndex>4 || useGame.getState().openingPaused)return;
        Object.assign(clock,{pulse:clock.elapsed,pulseX:x,pulseY:y,burst:clock.burst+1});music()?.chime();
      }
    };
    const update=now=>{
      const dt=Math.min(.25,(now-previous)/1000);previous=now;
      const state=useGame.getState();
      const halt=state.openingPaused || document.hidden;
      if(!halt){
        clock.elapsed+=dt;clock.sceneTime+=dt;
        if(local===-1 && !state.settings.muted && state.settings.volume>0)clock.time=voiceTime(signature);
        else if(track)clock.time=voiceDelay+voiceTime(track);
        else clock.time+=dt;
        if(!track && story[local] && clock.time>=voiceDelay) {
          track=playVoice(story[local][1]+': '+story[local][2],clips[local]);
        }
        if(clock.time>=duration)change(local+1);
      }
      music()?.update(clock.elapsed,sceneIndex,state.settings,halt);
      if(progress.current){
        const fraction=(Math.max(0,local)+Math.min(1,clock.time/duration))/story.length;
        progress.current.style.transform='scaleX('+Math.min(1,fraction)+')';
      }
      if(flash.current){
        const last=local>=0 && local<story.length && story[local+1]?.[0]!==sceneIndex;
        const fadeIn=sceneIndex>0?1-Math.min(1,clock.sceneTime/.55):0;
        const fadeOut=last?Math.max(0,(clock.time-duration+.42)/.42):0;
        const studioFade=sceneIndex===0?(clock.time-studioLength+.38)/.38:0;
        flash.current.style.opacity=String(Math.min(1,Math.max(fadeIn,fadeOut,studioFade)));
      }
      id=requestAnimationFrame(update);
    };
    const syncVolume=()=>{const s=useGame.getState();music()?.volume(s.settings,s.openingPaused);};
    const unsub=useGame.subscribe((s,p)=>{
      if(s.settings.voiceLanguage!==p.settings.voiceLanguage){
        clips=openingVoices[s.settings.voiceLanguage];
        if(story[local])change(local);
      }
      if(s.settings!==p.settings || s.openingPaused!==p.openingPaused)syncVolume();
    });
    document.addEventListener('visibilitychange',syncVolume);
    id=requestAnimationFrame(update);
    return ()=>{unsub();document.removeEventListener('visibilitychange',syncVolume);cancelAnimationFrame(id);actions.current={};stopVoice();score?.dispose();};
  },[available,clock]);
  useEffect(()=>{
    const key=e=>{
      if(e.repeat || e.ctrlKey || e.metaKey || e.altKey)return;
      if(e.key==='Tab') {
        const buttons=[...root.current.querySelectorAll('button:not(:disabled),select:not(:disabled)')];
        if(buttons.length && ((e.shiftKey && [root.current,buttons[0]].includes(document.activeElement)) || (!e.shiftKey && document.activeElement===buttons.at(-1)))){
          e.preventDefault();buttons[e.shiftKey?buttons.length-1:0].focus();
        }
        return;
      }
      if(!available || e.target.closest?.('select')) return;
      if(beat===story.length && !paused && clock.time>.55 && !['Shift','Control','Meta','Alt'].includes(e.key)){
        e.preventDefault();finish();return;
      }
      if(e.code==='Escape' || (e.code==='Space' && !e.target.closest?.('button'))){e.preventDefault();togglePause();}
      if(e.code==='ArrowRight') {e.preventDefault();actions.current.advance?.();}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[beat,available,paused,clock]);
  const row=story[beat], silent=settings.muted || settings.volume===0;
  function touch(e){
    if(e.target.closest('button,select,label') || !available || paused)return;
    if(scene===5){if(clock.time>.55)finish();return;}
    const bounds=root.current.getBoundingClientRect();
    actions.current.touch?.(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height);
  }
  return <div className={'opening-player '+(paused?'is-paused':'')} role="dialog" aria-modal="true" aria-label={t('Story opening')} tabIndex={-1} ref={root} onPointerDown={touch} data-scene={available?scene:'loading'}>
    {useArt && scene>0 && <img className="opening-fallback" src={asset('/art/chapter-'+[0,0,1,2,3,7][scene]+'.webp')} alt=""/>}
    <div className="opening-matte" aria-hidden="true"/>
    {!available ? <SiteIntro loaded={loaded} total={total}/> :
      scene===0 ? <Studio/> : scene===5 ? <div className="opening-title"><span className="opening-diamond">✧</span><h1>Light Is<br/><em>Like Water</em></h1><p>{t('A MAGICAL ADVENTURE')}</p><button onClick={()=>{if(!paused && clock.time>.55)finish();}}>{t('PRESS ANY KEY TO CONTINUE')} <ArrowRight size={15}/></button></div> :
      <><div className="opening-slug" key={'scene-'+scene}><i/>{t(headings[scene])}</div><div className="opening-caption" key={'line-'+beat} aria-live="polite" lang={lang}><span>{t(row[1])}</span><p>{openingText(row,lang)}</p></div></>}
    <div className="opening-fade" ref={flash}/>
    {available && <div className="opening-tools">
      <button aria-label={t(paused?'Resume':'Pause opening')} title={t(paused?'Resume':'Pause opening')} onClick={togglePause}>{paused?<Play/>:<Pause/>}</button>
      <button aria-label={t(silent?'Enable sound':'Mute sound')} title={t(silent?'Enable sound':'Mute sound')} onClick={toggleGameSound}>{silent?<VolumeX/>:<Volume2/>}</button>
      <button className="opening-skip" onClick={finish}>{t('Skip intro')}<SkipForward/></button>
    </div>}
    {available && paused && <div className="opening-pause"><div className="opening-languages"><LanguagePreferences/></div><button className="gold-button" onClick={togglePause}><Play size={16}/>{t('Resume')}</button></div>}
    {scene>=1 && scene<=4 && !paused && <button className="opening-next" onClick={()=>actions.current.advance?.()}>{t('Next line')} <ArrowRight size={15}/></button>}
    {available && <div className="opening-progress" aria-hidden="true"><i ref={progress}/></div>}
  </div>;
}
