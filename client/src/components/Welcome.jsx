import React,{useEffect,useRef,useState} from 'react';
import {Compass,UserRound,ArrowRight} from 'lucide-react';
import {Account} from './Dialogs.jsx';
import {useGame} from '../store/game.js';
import {languages} from '../i18n/text.js';
import {useText} from '../i18n/useText.js';
import {logout} from '../services/cloud.js';
import {unlockAudio} from '../game/audio/sound.js';

export function LanguageSelector() {
  const t=useText(),language=useGame(s=>s.settings.language);
  return <label className="row">{t('Language')}<select aria-label={t('Language')} value={language} onChange={e=>useGame.getState().setSettings({language:e.target.value})}>
    {Object.keys(languages).map(name=><option key={name} lang={languages[name]}>{name}</option>)}
  </select></label>;
}
export function Welcome({enter}) {
  const seen=useGame(s=>s.save.openingSeen);
  const t=useText(),account=useGame(s=>s.account),[login,setLogin]=useState(false),box=useRef();
  useEffect(()=>{const dialog=box.current;dialog.showModal();return ()=>dialog.close();},[]);
  function finish(){unlockAudio();enter();}
  return <dialog ref={box} className="welcome dialog" aria-labelledby="welcome-title" onCancel={e=>e.preventDefault()}>
    <div className="eyebrow"><Compass size={15}/>Light Is Like Water</div>
    <h2 id="welcome-title">{t(login?'Traveler profile':'Welcome aboard')}</h2>
    <p>{t('Choose a language for the menus, story and subtitles.')}</p>
    <LanguageSelector/>
    {login ? <><Account onSuccess={finish}/><button className="secondary" onClick={()=>setLogin(false)}>{t('Back')}</button></> :
    <div className="welcome-actions">
      {account ? <button className="gold-button" onClick={finish}><UserRound size={16}/>{t('Continue as {name}',{name:account.username})}</button> :
        <button className="gold-button" onClick={()=>setLogin(true)}><UserRound size={16}/>{t('Sign in')}</button>}
      <button className="secondary" onClick={()=>{if(account)logout();finish();}}>{t('Continue as guest')}<ArrowRight size={16}/></button>
    </div>}
    {!login && seen && <button className="quiet-button" onClick={()=>{unlockAudio();useGame.getState().showOpening();}}>{t('Replay opening')}</button>}
    {!login && <small>{t('Guest progress is saved on this device.')}</small>}
  </dialog>;
}
