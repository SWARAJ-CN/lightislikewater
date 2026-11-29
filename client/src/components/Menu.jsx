import { asset } from '../services/assets.js';
import React from 'react';
import { ArrowRight, BookOpen, Settings2, Volume2, VolumeX, UserRound, Play, LockKeyhole, Check, MapPin, Compass, Layers, Keyboard, ScrollText, Palette } from 'lucide-react';
import { motion } from 'framer-motion';
import { useMenuMusic } from '../game/audio/useMenuMusic.js';
import {useText} from '../i18n/useText.js';
import { Brand } from './Brand.jsx';
import {DonateButton} from './donation/Donation.jsx';
import { FullscreenControl } from './Fullscreen.jsx';
import { VoyageArtwork } from './VoyageArtwork.jsx';
import { useGame } from '../store/game.js';
import { chapters } from '../../../shared/game-data/chapters.js';
import { menuClick, sound, unlockAudio } from '../game/audio/sound.js';
export const num = n => String(n + 1).padStart(2, '0');
export function Art({
  i
}) {
  return <img draggable="false" src={asset('/art/chapter-' + i + '.webp')} alt="" />;
}
export function chapterInfo(i) {
  useGame.setState({
    modal: 'chapter',
    selected: i
  });
  if (useGame.getState().playing) sound('ui');
}
export function ChapterCard({
  i
}) {
  const {
    completed
  } = useGame(s => s.save);
  const t=useText();
  const locked = i > completed.length,
    done = completed.includes(i);
  return <button className={'chapter-card ' + (!locked ? 'available' : 'locked')} onClick={() => chapterInfo(i)} aria-label={t(chapters[i].title) + ' — ' + t(locked ? 'locked' : 'open chapter')}><Art i={i} /><span className="chapter-shade" /><span className={'card-status ' + (locked ? '' : 'active-status')}>{locked ? <LockKeyhole size={12} /> : done ? <Check size={13} /> : <Play size={11} fill="currentColor" />}</span><span className="card-info"><small>{t('CHAPTER')} {num(i)}</small><strong>{t(chapters[i].title)}</strong></span></button>;
}
// Use semantic activation so a tap, keyboard press or pointer click sounds once.
function controlClick(event) {
  if (event.target.closest('button:enabled, a[href], input[type="range"]:enabled')) menuClick();
}
function selectionChanged(event) {
  if (event.target.matches('select:enabled')) menuClick();
}
export function Menu({children}) {
  const {
      save,
      start,
      open,
      account, modal
    } = useGame();
  const t=useText();
  const {track,audible,toggle}=useMenuMusic();
  function begin(){unlockAudio();start();}
  return <div className="menu-interface" onClick={controlClick} onChange={selectionChanged}><main className="menu-shell" inert={['donate','developer/donate','developer','credits'].includes(modal)}><audio ref={track} src={asset('/audio/leberch-ambient-cinematic-628167.mp3')} loop preload="metadata" /><section className="hero"><VoyageArtwork /><div className="hero-overlay" /><header className="topbar"><Brand /><nav aria-label={t("Main navigation")}><span className="nav-active" aria-current="page"><Compass size={15} />{t('Adventure')}</span><button onClick={() => open('chapters')}><Layers size={15} />{t('Chapters')}</button><button onClick={() => open('journal')}><BookOpen size={15} />{t('Journal')}</button></nav><div className="header-tools flex items-center"><button className="profile" title={account ? t('Signed in as {name}.', {name: account.username}) : t('Traveler profile')} onClick={() => open('account')}><UserRound size={15} /><span>{account?.username || t('Guest')}</span></button><i /><FullscreenControl compact /><button aria-label={t('Settings')} title={t('Settings')} onClick={() => open('settings')}><Settings2 size={19} /></button></div></header>
 <DonateButton onClick={()=>open('donate')}/>
 <div className="motes" aria-hidden="true">{Array.from({
          length: 16
        }, (_, i) => <i key={i} style={{
          left: i * 37 % 100 + '%',
          top: 18 + i * 19 % 75 + '%',
          animationDelay: -i * .87 + 's'
        }} />)}</div>
 <motion.div className="hero-copy" initial={{
        opacity: 0,
        y: 10
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        duration: .65
      }}>
 <div className="eyebrow"><span className="tiny-rule" /> {t('A STORY ADVENTURE')}</div><h1>Light Is<br /><em>Like Water</em></h1>
 <div className="hero-divider"><span /><b>✦</b><span /></div>
 <p>{t('Two brothers, a Madrid apartment, and a sea hidden in the light.')}</p>
 <div className="hero-actions"><button className="gold-button" onClick={begin}><Play size={16} fill="currentColor" />{save.started ? t('Continue Journey') : t('Begin Journey')}<ArrowRight size={17} /></button><button className="quiet-button" onClick={() => open('controls')}><Keyboard size={17} />{t('Controls')}</button></div>
 </motion.div>
 <div className="scene-caption"><span className="scene-line" /><MapPin size={13} /><span>{t('Crafted with ❤️ in Kasaragod, India')}</span></div>
 </section>
 <section className="atlas"><div className="atlas-heading"><div><div className="eyebrow"><BookOpen size={13} /> {t('STORY ATLAS')}</div><h2>{t('The Chapters')}</h2></div><div className="atlas-controls"><span><b>{String(save.completed.length).padStart(2,'0')}</b> / 08</span></div></div>
 <div className="home-chapters">{chapters.map((_, i) => <ChapterCard key={i} i={i} />)}</div></section>
 <footer className="menu-foot"><span><i className="online-dot" />{t(account ? 'Cloud profile' : 'Local save enabled')}</span><div><button data-menu-sound="" onClick={toggle} aria-pressed={audible}>{audible ? <Volume2 size={14} /> : <VolumeX size={14} />}{audible ? t('Sound on') : t('Enable sound')}</button><button onClick={()=>{unlockAudio();useGame.getState().showOpening();}}><Play size={14} />{t('Replay opening')}</button><button id="home-credits" aria-haspopup="dialog" onClick={() => open('credits')}><ScrollText size={14} />{t('Credits')}</button><button id="home-developer" aria-haspopup="dialog" onClick={()=>open('developer')}><Palette size={14}/>{t('Developer')}</button></div></footer></main>{children}</div>;
}
