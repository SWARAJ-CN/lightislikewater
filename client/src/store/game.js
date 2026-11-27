import { create } from 'zustand';
import { advance, cleanSave, cleanSettings, defaults, fresh } from '../../../shared/game-data/progress.js';
import { chapters } from '../../../shared/game-data/chapters.js';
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
const session = read('account', null);
const slot = account => 'save.' + (account?.id || 'guest');
export const useGame = create((set, get) => ({
  screen: 'menu',
  modal: null,
  playing: false,
  runId: 0,
  openingPaused: false,
  openingOrigin: 'chapter',
  save: cleanSave(read(slot(session), fresh())),
  settings: cleanSettings(read('settings', defaults)),
  account: session,
  notice: '',
  propPrompt: '',
  near: false,
  distance: 0,
  renderer: '',
  ready: false,
  sync: '',
  line: '',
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
      ready: false,
      propPrompt: '',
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
    get().patchSave(next);
    set({
      line: t.line,
      propPrompt: '',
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
      save
    });
  }
}));
