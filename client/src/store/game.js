import { create } from 'zustand';
import { advance, cleanSave, cleanSettings, defaults, fresh } from '../../../shared/game-data/progress.js';
import { chapters } from '../../../shared/game-data/chapters.js';
import { gameActivity } from '../services/activityEvents.js';
import {deviceLanguage,languages} from '../i18n/text.js';
export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('lumen.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function write(key, v) {
  try {
    localStorage.setItem('lumen.' + key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}
export function isPlayerAccount(account) {
  return ['id', 'username', 'token'].every(key => typeof account?.[key] === 'string' && account[key].trim());
}
const storedAccount = read('account', null);
const session = isPlayerAccount(storedAccount) ? storedAccount : null;
const slot = account => 'save.' + (account?.id || 'guest');
const storedSettings = read('settings', {});
const browser = globalThis.navigator;
const browserLanguages = browser?.languages?.length ? browser.languages : [browser?.language];
const initialLanguage = Object.hasOwn(languages, storedSettings.language) ? storedSettings.language : deviceLanguage(browserLanguages);
export const useGame = create((set, get) => ({
  screen: 'menu',
  modal: null,
  playing: false,
  runId: 0,
  openingPaused: false,
  openingOrigin: 'chapter',
  save: cleanSave(read(slot(session), fresh())),
  settings: cleanSettings({...defaults, ...storedSettings, language: initialLanguage}),
  readingStory: false,
  account: session,
  notice: '',
  propPrompt: '',
  householdPrompt: '',
  householdKey: '', choiceIndex:0, choiceCount:0,
  near: false,
  distance: 0,
  renderer: '',
  ready: false,
  sync: '',
  line: '',
  hint: '',
  completion: null,
  patchSave(changes) {
    const save = {
      ...get().save,
      ...changes,
      updated: Date.now()
    };
    const ok = write(slot(get().account), save);
    set({
      save,
      ...(!ok ? {
        sync: 'Device storage unavailable'
      } : {})
    });
  },
  setSettings(changes) {
    const settings = cleanSettings({
      ...get().settings,
      ...changes
    });
    write('settings', settings);
    set({
      settings
    });
  },
  start(level) {
    const old = get().save;
    if (level !== undefined) {
      if (level > old.completed.length) return;
      get().patchSave({
        ...fresh(level),
        openingSeen: old.openingSeen,
        completed: old.completed,
        treasures: old.treasures,
        achievements: old.achievements,
        started: true
      });
    } else get().patchSave({
      started: true
    });
    set({
      screen: 'game',
      playing: true,
      runId: get().runId + 1,
      graphicsFailed: false,
      modal: (level ?? old.level) === 0 && !old.openingSeen ? 'opening' : 'intro',
      openingPaused: false, openingOrigin: 'chapter',
      completion: null,
      line: '',
      hint: '',
      ready: false,
      propPrompt: '',
      householdPrompt: '',
      householdKey: '', choiceIndex:0, choiceCount:0,
      near: false
    });
  },
  showOpening(origin = 'menu') {
    set({screen:'game', playing:true, ready:false, graphicsFailed:false, runId:get().runId+1,
      modal:'opening', openingOrigin:origin, openingPaused:false});
  },
  finishOpening() {
    if (get().modal !== 'opening') return;
    const origin=get().openingOrigin;
    if (origin==='menu') { get().home(); return; }
    get().patchSave({openingSeen:true,started:true});
    set({modal:'intro', openingOrigin:'chapter', ready:false, graphicsFailed:false, openingPaused:false});
  },
  home() {
    set({
      screen: 'menu',
      playing: false,
      modal: null,
      ready: false,
      completion: null
    });
  },
  open(modal) {
    set({
      modal
    });
  },
  close() {
    set({
      modal: null
    });
  },
  finishStep() {
    const s = get().save,
      t = chapters[s.level].tasks[s.step],
      done = s.step === chapters[s.level].tasks.length - 1;
    const next = advance(s);
    gameActivity('objective_completed', s, t.target);
    if (done) gameActivity('chapter_completed', s);
    for (const item of next.treasures) {
      if (!s.treasures.includes(item)) gameActivity('treasure_collected', s, item);
    }
    for (const name of next.achievements) {
      if (!s.achievements.includes(name)) gameActivity('achievement_unlocked', s, name);
    }
    if (t.board && !s.sailing) gameActivity('boat_changed', s, true);
    if (t.light !== undefined && t.light !== s.light) gameActivity('light_changed', s, t.light);
    get().patchSave(next);
    set({
      line: t.scene==='departure' ? '' : t.line,
      ...(t.scene==='departure' ? {modal:'departure'} : {}),
      hint: '',
      propPrompt: '',
      householdPrompt: '',
      householdKey: '', choiceIndex:0, choiceCount:0,
      near: false,
      ...(done ? {
        completion: s.level,
        modal: 'complete'
      } : {})
    });
  },
  setAccount(account, save) {
    write('account', account);
    write(slot(account), save);
    set({
      account,
      save,
      ...(account !== get().account ? {sync: ''} : {})
    });
  }
}));
