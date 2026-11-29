import React,{useEffect,useRef,useState} from 'react';
import {Compass,UserRound,ArrowRight} from 'lucide-react';
import {Account} from './Dialogs.jsx';
import {useGame} from '../store/game.js';
import {LanguagePreferences} from './LanguagePreferences.jsx';
import {useText} from '../i18n/useText.js';
import {logout} from '../services/cloud.js';
import {unlockAudio} from '../game/audio/sound.js';

export function Welcome({enter}) {
  const seen=useGame(s=>s.save.openingSeen);
  const t=useText(),account=useGame(s=>s.account),[login,setLogin]=useState(false),box=useRef();
  const choices=useRef({});
  useEffect(()=>{const dialog=box.current;dialog.showModal();return ()=>dialog.close();},[]);
  function finish(){unlockAudio();enter();}
  return <dialog ref={box} className="welcome dialog" aria-labelledby="welcome-title" onCancel={e=>e.preventDefault()}>
    <div className="eyebrow"><Compass size={15}/>Light Is Like Water</div>
    <h2 id="welcome-title">{t(login?'Traveler profile':'Welcome aboard')}</h2>
    <p>{t('Choose a language for the menus, story and subtitles.')}</p>
    <LanguagePreferences onChoice={(key,value)=>{choices.current[key]=value;}}/>
    {login ? <><Account onSuccess={finish} languageChoices={choices.current}/><button className="secondary" onClick={()=>setLogin(false)}>{t('Back')}</button></> :
    <div className="welcome-actions">
      {account ? <button className="gold-button" onClick={finish}><UserRound size={16}/>{t('Continue as {name}',{name:account.username})}</button> :
        <button className="gold-button" onClick={()=>setLogin(true)}><UserRound size={16}/>{t('Sign in')}</button>}
      <button className="secondary" onClick={()=>{if(account)logout();finish();}}>{t('Continue as guest')}<ArrowRight size={16}/></button>
    </div>}
    {!login && seen && <button className="quiet-button" onClick={()=>{unlockAudio();useGame.getState().showOpening();}}>{t('Replay opening')}</button>}
    {!login && <small>{t('Guest progress is saved on this device.')}</small>}
  </dialog>;
}
