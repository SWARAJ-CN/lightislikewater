import {useText} from '../i18n/useText.js';
import {languages} from '../i18n/text.js';
import { asset } from '../services/assets.js';
import React, { useEffect, useRef, useState } from 'react';
import { X, Compass, LockKeyhole, BookOpen, Gem, Check, ArrowRight, Keyboard, Settings2, LogOut, Play, Maximize, RotateCcw } from 'lucide-react';
import { motion } from 'framer-motion';
import { chapters, roman } from '../../../shared/game-data/chapters.js';
import { bindings, fresh } from '../../../shared/game-data/progress.js';
import { useGame } from '../store/game.js';
import { authenticate, logout } from '../services/cloud.js';
import { ChapterCard, num } from './Menu.jsx';
import { Brand } from './Brand.jsx';
import { Sextant } from './Sextant.jsx';
import { Finale } from './Finale.jsx';
import { unlockAudio, sound, toggleGameSound } from '../game/audio/sound.js';
const keyName = v => v?.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'L Shift').replace('ShiftRight', 'R Shift');
export function Controls() {
  const t=useText();
  const {
      settings,
      setSettings
    } = useGame(),
    [editing, edit] = useState(''),
    [error, err] = useState('');
  useEffect(() => {
    if (!editing) return;
    const handler = e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        edit('');
        return;
      }
      if (!/^(Key[A-Z]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Digit[0-9])$/.test(e.code)) {
        err('Choose a letter, digit, arrow, Shift or Space.');
        return;
      }
      const used = Object.entries(settings.keys).find(([k, v]) => v === e.code && k !== editing);
      if (used) {
        err('That key controls ' + used[0] + '. Choose another.');
        return;
      }
      setSettings({
        keys: {
          ...settings.keys,
          [editing]: e.code
        }
      });
      edit('');
      err('');
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [editing, settings]);
  return <><p>{t("Drag to orbit the camera. Scroll to zoom. Select any key below to rebind it.")}</p>{Object.entries(settings.keys).map(([k, v]) => <div className="row" key={k}><span>{t({
          forward: 'Move forward',
          back: 'Move backward',
          left: 'Move left',
          right: 'Move right',
          interact: 'Interact',
          jump: 'Jump',
          run: 'Run',
          swap: 'Switch brother',
          board: 'Board / leave boat'
        }[k])}</span><button onClick={() => edit(k)} aria-label={'Rebind ' + k}>{editing === k ? t("Press a key…") : keyName(v)}</button></div>)}<div className="row"><span>{t("Adjust light at switch")}</span><kbd>− / +</kbd></div><div className="row"><span>{t("Pause")}</span><kbd>Esc</kbd></div>{error && <p role="alert">{t(error)}</p>}<p>{t("On a touchscreen, drag the left stick to move and swipe the room to look around. Aboard the boat, hold forward to row, pull back to reverse, and steer sideways. Release to glide.")}</p><button className="secondary" onClick={() => setSettings({
      keys: {
        ...bindings
      }
    })}>{t("Restore keys")}</button></>;
}
function Settings() {
  const t=useText();
  const {
      settings: s,
      setSettings: set,
      open
    } = useGame(),
    [message, msg] = useState('');
  return <>
 <label className="row">{t("Graphics quality")}<select value={s.quality} onChange={e => set({
        quality: e.target.value
      })}>{['Auto', 'High', 'Low'].map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
 {[['Resolution scale', 'scale', .5, 1.5], ['Camera sensitivity', 'sensitivity', .4, 2], ['Master volume', 'volume', 0, 1]].map(([label, k, min, max]) => <label className="row" key={k}>{t(label)} <small>{Math.round(s[k] * 100)}%</small><input aria-label={t(label)} type="range" min={min} max={max} step=".05" value={s[k]} onChange={e => {
        unlockAudio();
        set({
          [k]: +e.target.value
        });
      }} /></label>)}
 <div className="row">{t("Sound")}<button onClick={toggleGameSound}>{s.muted || !s.volume ? t("Muted") : t("On")}</button></div><label className="row">{t("Spoken dialogue")}<select value={s.voiceLanguage} onChange={e => set({voiceLanguage:e.target.value})}><option value="ml">മലയാളം · Malayalam</option><option value="en">English</option></select></label><label className="row">{t("Language")}<select aria-label={t('Language')} value={s.language} onChange={e => set({
        language: e.target.value
      })}>{Object.keys(languages).map(lang=><option key={lang} value={lang}>{lang}</option>)}</select></label>
 <div className="row">{t("Display")}<button onClick={async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();else msg('Fullscreen is unavailable in this browser.');
        } catch {
          msg('Fullscreen is unavailable in this window.');
        }
      }}><Maximize size={13} className="inline" /> {t("Fullscreen")}</button></div><div className="dialog-actions flex flex-wrap items-center gap-2.5"><button className="secondary" onClick={() => open('controls')}><Keyboard size={16} />{t("Customize controls")}</button></div>{message && <p>{t(message)}</p>}</>;
}
export function Account({onSuccess}) {
  const t=useText();
  const {
      account,
      sync
    } = useGame(),
    [mode, setMode] = useState('login'),
    [pending, busy] = useState(false),
    [error, err] = useState('');
  if (account) return <><p>{t('Signed in as {name}.',{name:account.username})}</p><p>{t(sync || 'Progress is saved on this device.')}</p><button className="secondary" onClick={logout}><LogOut size={15} />{t("Return to guest profile")}</button></>;
  return <><p>{t("Your guest adventure saves on this device. Connect an account to carry your journal between devices.")}</p><div className="tabs">{['login', 'register'].map(m => <button className={'tab-btn ' + (mode === m ? 'current' : '')} key={m} onClick={() => {
        setMode(m);
        err('');
      }}>{m === 'login' ? t("Sign in") : t("Register")}</button>)}</div>
 <form className="auth-form" onSubmit={async e => {
      e.preventDefault();
      busy(true);
      err('');
      try {
        await authenticate(mode, Object.fromEntries(new FormData(e.currentTarget)),onSuccess && useGame.getState().settings.language);
        onSuccess?.();
      } catch (ex) {
        err(ex.message);
      } finally {
        busy(false);
      }
    }}>{mode === 'register' && <label>{t("Username")}<input name="username" minLength={2} maxLength={32} required autoComplete="username" /></label>}<label>{t("Email")}<input name="email" type="email" required autoComplete="email" /></label><label>{t("Password")}<input name="password" type="password" minLength={mode === 'register' ? 10 : 1} maxLength={72} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></label>{error && <p role="alert" className="error-text">{t(error)}</p>}<button className="gold-button" disabled={pending}>{pending ? t("Connecting…") : mode === 'login' ? t("Sign in") : t("Create account")}</button></form></>;
}
const titles = {
  sextant: 'Take a star sight',
  settings: 'Settings',
  controls: 'Field controls',
  account: 'Traveler profile',
  chapters: 'The Chapters',
  journal: 'The Journal',
  credits: 'Credits',
  pause: 'Adventure paused',
  restart: 'Begin a new journey?',
  ending: 'The Golden Memory'
};
import {caption} from '../game/audio/captions.js';
export function Dialogs() {
  const t=useText();
  const {
      modal: m,
      settings: {language},
      open,
      close,
      save,
      start,
      playing,
      home,
      selected = 0,
      completion,
      patchSave
    } = useGame(),
    box = useRef();
  const voiceLanguage=languages[language];
  function dismiss() {
    if (m === 'cinematic') {
      open('ending');
      return;
    }
    if (m === 'sequence' || m === 'intro') {
      close();
      return;
    }
    if (m === 'complete') {
      open(save.free ? 'cinematic' : 'intro');
      return;
    }
    if (m === 'ending') {
      close();
      return;
    }
    if (m === 'restart') {
      open('pause');
      return;
    }
    if (playing && m !== 'pause') open('pause');else close();
  }
  useEffect(() => {
    if (!m || m === 'opening') return;
    const last = document.activeElement;
    const id = setTimeout(() => box.current?.focus(), 0);
    const keys = e => {
      if (e.key === 'Tab') {
        const els = box.current?.querySelectorAll('button:not(:disabled), input,select,[tabindex="0"]');
        if (!els?.length) return;
        const first = els[0],
          end = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
          end.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === end) {
          first.focus();
          e.preventDefault();
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', keys);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', keys);
      last?.focus?.();
    };
  }, [m]);
  if (!m || m === 'opening') return null;
  if (m === 'cinematic' || m === 'sequence') return <Finale key={m} scene={m==='cinematic' ? 8 : save.level} />;
  const index = m === 'chapter' ? selected : m === 'complete' ? completion ?? 0 : save.level,
    c = chapters[index],
    locked = index > save.completed.length;
  const title = ['intro', 'chapter', 'complete'].includes(m) ? c.title : titles[m];
  const image = ['intro', 'chapter', 'complete', 'ending'].includes(m);
  return <div className="dialog-back" onMouseDown={e => {
    if (e.target === e.currentTarget && !(m === 'intro' || m === 'complete')) dismiss();
  }}><motion.section key={m} ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dialog-title" className={'dialog ' + (m === 'chapters' ? 'wide' : '')} initial={{
      opacity: 0,
      y: 8
    }} animate={{
      opacity: 1,
      y: 0
    }} transition={{
      duration: .18
    }}>
 {image && <img className="chapter-cover" src={asset('/art/chapter-' + index + '.webp')} alt="" />}<button className="icon-button dismiss" aria-label={t("Close dialog")} onClick={dismiss}><X size={16} /></button>
 <div className="eyebrow"><Compass size={13} />{m === 'complete' ? t("CHAPTER COMPLETE") : image ? t('CHAPTER')+' ' + roman[index] : m === 'chapters' ? t("STORY ATLAS") : 'LIGHT IS LIKE WATER'}</div><h2 id="dialog-title">{t(title)}</h2>
 {m === 'sextant' && <Sextant />}{m === 'settings' && <Settings />}{m === 'controls' && <Controls />}{m === 'account' && <Account />}
 {m === 'chapters' && <div className="chapter-grid">{chapters.map((_, i) => <ChapterCard i={i} key={i} />)}</div>}
 {m === 'chapter' && <><p>{t(c.intro)}</p><div className="row"><span>{t("Chapter treasure")}</span><span>{t(c.treasure)}</span></div><div className="dialog-actions flex flex-wrap items-center gap-2.5">{locked ? <p><LockKeyhole size={14} className="inline" /> {t('Complete “{title}” to unlock.',{title:t(chapters[index-1].title)})}</p> : <button className="gold-button" onClick={() => {
            unlockAudio();
            start(index === save.level ? undefined : index);
          }}><Play size={15} />{index === save.level && save.started ? t("Continue chapter") : t("Explore chapter")}</button>}<button className="secondary" onClick={() => open('chapters')}>{t("Story atlas")}</button></div></>}
 {m === 'intro' && <><p>{t(c.intro)}</p><p className="quote" lang={voiceLanguage}>“{caption(c.speaker+': '+c.line,voiceLanguage).text}”</p><div className="eyebrow" lang={voiceLanguage}>{caption(c.speaker+': '+c.line,voiceLanguage).speaker}</div><h3>{t("Next objective")}</h3><p>{save.free ? t("Explore the apartment with your brother.") : t(c.tasks[save.step].verb)}</p>{index === 0 && <div className="list-controls"><span><kbd>W A S D</kbd> {t("Move")}</span><span><kbd>{t("Drag")}</kbd> {t("Look")}</span><span><kbd>{keyName(useGame.getState().settings.keys.interact)}</kbd> {t("Interact")}</span></div>}<div className="dialog-actions flex flex-wrap items-center gap-2.5"><button className="gold-button" onClick={() => {
            unlockAudio();
            sound('ui');
            if (save.step===0 && !save.free) open('sequence'); else close();
          }}>{t("Enter the apartment")} <ArrowRight size={16} /></button></div></>}
 {m === 'complete' && <><p className="quote" lang={voiceLanguage}>“{caption(c.tasks.at(-1).line,voiceLanguage).text}”</p><div className="row"><Gem size={16} /><span>{t(c.treasure)}</span><Check size={16} /></div><div className="dialog-actions flex flex-wrap items-center gap-2.5"><button className="gold-button" onClick={() => open(save.free ? 'cinematic' : 'intro')}>{save.free ? t("Open the memory box") : t("Next chapter")}<ArrowRight size={16} /></button><button className="secondary" onClick={home}>{t("Main menu")}</button></div></>}
 {m === 'ending' && <><p>{t("Eight treasures lie in the box. Somewhere beneath their feet, the boards still remember the waves.")}</p><div className="treasures">{save.treasures.map(item => <span className="treasure" key={item}><Gem size={14} />{t(item)}</span>)}</div><p>{t("Free exploration unlocked.")}</p><button className="gold-button" onClick={close}>{t("Sail again")} <ArrowRight size={15} /></button></>}
 {m === 'journal' && <>{(save.completed.includes(0) || save.level===0 && save.step>0) && <figure className="family-print"><img src={asset('/interior/family-portrait.webp')} alt={t("Toto and Joel with their parents in the courtyard of their former home")}/><figcaption>{t("Our old courtyard")}</figcaption></figure>}<p>{t('{count} of 8 chapters completed · {treasures} treasures found',{count:save.completed.length,treasures:save.treasures.length})}</p><div className="treasures">{chapters.map((ch, i) => <span className="treasure" key={i}>{save.treasures.includes(ch.treasure) ? <Gem size={15} /> : <LockKeyhole size={13} />} {save.treasures.includes(ch.treasure) ? t(ch.treasure) : t('Chapter')+' ' + roman[i]}</span>)}</div><h3>{t("Achievements")}</h3><p>{save.achievements.map(item=>t(item)).join(' · ') || t("Discover light, learn to sail, and finish the voyage to earn your first honors.")}</p></>}
 {m === 'credits' && <><Brand /><p>{t("An original interactive adaptation of the brothers’ voyage in Gabriel García Márquez’s “Light Is Like Water.”")}</p><p>{t("Apartment design, character models, dialogue and the in-game score were created for this game. Original character textures, chapter illustrations and title artwork were generated for this edition. The facial meshes incorporate adapted MediaPipe landmarks under Apache License 2.0.")}</p><p>{t("Menu music: “Ambient Cinematic” by Leberch. Wooden footsteps by PanosA, door recordings by hannagreen and paddle strokes by brunoboselli, via Freesound and Pixabay.")}</p><p>{t("Malayalam dialogue uses the Arjun and Meera Piper voices. English dialogue uses Kokoro. Room materials and scanned furnishings are from Poly Haven. The Madrid photograph is by Zarateman. The paintings are by Antonio Joli and Pieter de Hooch. The carpet reproduction comes from the Cleveland Museum of Art. The game animates each performance from its recorded sound.")}</p><p>{t("Built with React, Three.js, React Three Fiber and the MERN stack.")}</p></>}
 {m === 'pause' && <><p>{t("Chapter")} {roman[save.level]} · {t(chapters[save.level].title)}</p><div className="dialog-actions flex flex-wrap items-center gap-2.5"><button className="gold-button" onClick={close}><Play size={15} />{t("Resume")}</button><button className="secondary" onClick={() => open('settings')}><Settings2 size={15} />{t("Settings")}</button><button className="secondary" onClick={() => open('journal')}><BookOpen size={15} />{t("Journal")}</button><button className="secondary" onClick={() => open('sequence')}>{t("Replay chapter scene")}</button><button className="secondary" onClick={() => open('restart')}><RotateCcw size={15} />{t("New game")}</button><button className="secondary" onClick={home}>{t("Save & exit")}</button></div></>}
 {m === 'restart' && <><p>{t("This replaces the current profile’s local adventure and starts at Chapter I.")}</p><div className="dialog-actions flex flex-wrap items-center gap-2.5"><button className="gold-button" onClick={() => {
            patchSave({...fresh(), openingSeen:save.openingSeen});
            home();
            start(0);
          }}>{t("Start over")}</button><button className="secondary" onClick={() => open('pause')}>{t("Keep journey")}</button></div></>}
 </motion.section></div>;
}
