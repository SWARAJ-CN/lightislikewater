import React, {useEffect, useRef, useState} from 'react';
import {ExternalLink, Radio, Tv} from 'lucide-react';
import {languages} from '../i18n/text.js';
import {useText} from '../i18n/useText.js';
import {useGame} from '../store/game.js';
import {tvChannels} from '../game/environments/tvProgrammes.js';

const embedOrigin='https://www.youtube-nocookie.com';

export function TVGuide() {
  const t=useText();
  const id=useGame(s=>s.tvKey), settings=useGame(s=>s.settings);
  const channel=tvChannels.find(entry=>entry.id===id) || tvChannels[0];
  const [watch,setWatch]=useState(false), [ready,setReady]=useState(false);
  const player=useRef(null);
  function command(func,args=[]) {
    player.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func,args}),embedOrigin);
  }
  useEffect(()=>{
    if(!watch)return;
    const state=event=>{
      if(event.origin!==embedOrigin || event.source!==player.current?.contentWindow)return;
      try {
        const data=typeof event.data==='string'?JSON.parse(event.data):event.data;
        if(data?.event==='onReady' || data?.event==='infoDelivery')setReady(true);
      } catch {/* The broadcaster may send other player messages. */}
    };
    const onVisibility=()=>{if(document.hidden)command('pauseVideo');};
    window.addEventListener('message',state);document.addEventListener('visibilitychange',onVisibility);
    return ()=>{window.removeEventListener('message',state);document.removeEventListener('visibilitychange',onVisibility);};
  },[watch]);
  useEffect(()=>{
    if(!ready)return;
    command('setVolume',[Math.round(settings.volume*100)]);
    command(settings.muted || settings.volume<=0?'mute':'unMute');
  },[ready,settings.volume,settings.muted]);
  const embed=channel.embed && new URL('/embed/'+channel.embed,embedOrigin);
  if(embed){
    for(const [key,value] of Object.entries({hl:languages[settings.language],cc_lang_pref:'ml',playsinline:'1',enablejsapi:'1',rel:'0',mute:settings.muted || !settings.volume?'1':'0'}))embed.searchParams.set(key,value);
    if(/^https?:$/.test(location.protocol))embed.searchParams.set('origin',location.origin);
  }
  return <div className="tv-guide">
    <div className="row" lang="ml" style={{fontFamily:'"Noto Malayalam", sans-serif'}}><span><Tv size={16} className="inline"/> {channel.name}</span><strong>{channel.title}</strong></div>
    <p>{t('The apartment TV plays Malayalam programmes made for this game.')}</p>
    {channel.id==='cartoon' && <p>{t('The nest rescue is an original cartoon. Watch Kochu TV’s Happy Kid in the producer’s player.')}</p>}
    {watch && embed && <iframe ref={player} title={channel.name} width="100%" style={{aspectRatio:'16 / 9',border:0,background:'#0b1316'}} src={embed.href}
      referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen
      onLoad={()=>player.current?.contentWindow?.postMessage(JSON.stringify({event:'listening',id:'living-room-tv'}),embedOrigin)}/>}
    <div className="dialog-actions flex flex-wrap items-center gap-2.5">
      {embed && !watch && <button className="gold-button" onClick={()=>setWatch(true)}><Radio size={16}/>{t(channel.id==='news'?'Watch live news':channel.id==='cartoon'?'Watch Happy Kid':'Watch Kairali programmes')}</button>}
      {channel.source && <a className="secondary" href={channel.source} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>{t(channel.id==='cartoon'?'Watch on the producer’s channel':'Open official channel')}</a>}
      {channel.live && <a className="secondary" href={channel.live} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>{t('Watch live on JioTV')}</a>}
    </div>
  </div>;
}
