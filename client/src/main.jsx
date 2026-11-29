import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HashRouter,useNavigate} from 'game-router';
import {SiteIntro} from './components/SiteIntro.jsx';
import {InstallInvitation} from './components/InstallInvitation.jsx';
import {FullscreenInvitation, useFullscreenMode} from './components/Fullscreen.jsx';
import {hasScreenChoice, rememberScreenChoice} from './services/fullscreen.js';
import {Welcome} from './components/Welcome.jsx';
import {languages} from './i18n/text.js';
import {Navigation} from './app/Navigation.jsx';
import {Menu} from './components/Menu.jsx';
import {Dialogs} from './components/Dialogs.jsx';
import {useGame} from './store/game.js';
import {connectDialogue} from './game/audio/dialogue.js';
import {startSync} from './services/cloud.js';
import {startActivity} from './services/activity.js';
import './styles/main.css';

const Game=lazy(()=>import('./game/engine/GameView.jsx'));
function App(){
  const [booting,setBooting]=useState(true),[welcomed,enter]=useState(false);
  const [installMode,setInstallMode]=useState(()=>window.lumenInstall?.mode);
  const [screenChosen,setScreenChosen]=useState(hasScreenChoice);
  const screenMode=useFullscreenMode();
  const askFullscreen=!screenChosen && screenMode==='windowed';
  function chooseScreen(){
    rememberScreenChoice();
    setScreenChosen(true);
  }
  const navigate=useNavigate(),playing=useGame(s=>s.playing);
  const language=useGame(s=>s.settings.language);
  useEffect(()=>{document.documentElement.lang=languages[language];},[language]);
  useEffect(startSync,[]);
  useEffect(startActivity,[]);
  useEffect(connectDialogue,[]);
  useEffect(()=>{
    const refresh=()=>setInstallMode(window.lumenInstall?.mode);
    window.addEventListener('lumeninstallchange',refresh);
    refresh();
    return ()=>window.removeEventListener('lumeninstallchange',refresh);
  },[]);
  useEffect(()=>{
    if(!booting || installMode || askFullscreen)return;
    const state=useGame.getState();
    const entry=location.hash.slice(1);
    if(!state.save.openingSeen && state.save.level===0 && ['', '/', '/play'].includes(entry)){
      state.showOpening('startup');
      enter(true);
    }
    setBooting(false);
  },[booting,installMode,askFullscreen]);
  // Cloud restoration can identify a returning player after the local boot check.
  const seen=useGame(s=>s.save.openingSeen),modal=useGame(s=>s.modal),origin=useGame(s=>s.openingOrigin);
  useEffect(()=>{
    if(seen && modal==='opening' && origin==='startup'){
      useGame.getState().home();enter(false);navigate('/',{replace:true});
    }
  },[seen,modal,origin,navigate]);
  useEffect(()=>{
    function hide(){
      const state=useGame.getState();
      if(document.hidden && state.playing && !state.modal)state.open('pause');
    }
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  if(booting)return <SiteIntro>{installMode ? <InstallInvitation mode={installMode}/> :
    askFullscreen && <FullscreenInvitation choose={chooseScreen}/>}</SiteIntro>;
  const overlay=welcomed?<Dialogs/>:!playing && <Welcome enter={()=>enter(true)}/>;
  return <>{welcomed && <Navigation/>}
    {playing?<><Suspense fallback={<SiteIntro/>}><Game/></Suspense>{overlay}</>:<Menu>{overlay}</Menu>}
  </>;
}
createRoot(document.getElementById('root')).render(<HashRouter><App/></HashRouter>);
