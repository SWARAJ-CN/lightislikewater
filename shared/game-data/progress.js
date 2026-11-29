import {languages,voiceCodes} from './languages.js';
import { chapters } from './chapters.js';
export const bindings = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  interact: 'KeyE',
  jump: 'Space',
  run: 'ShiftLeft',
  swap: 'KeyQ',
  board: 'KeyB',
  mouseLook: 'KeyV',
  household: 'KeyF',
  cycleObject: 'KeyR'
};
export const frameRateOptions = [30, 60, 90, 120, 'native'];
// Group positions are fractions of the usable travel on each axis, before mirroring.
export const defaultHud = {
  handedness: 'right',
  scale: 1,
  opacity: .9,
  positions: { move: {x: 0, y: 1}, actions: {x: 1, y: 1}, tools: {x: .5, y: 1} }
};
export const defaults = {
  volume: .55,
  muted: false,
  quality: 'Auto',
  fps: 'native',
  scale: 1,
  sensitivity: 1,
  language: 'English',
  voiceLanguage: 'ml',
  hud: defaultHud,
  keys: {
    ...bindings
  }
};
export function fresh(level = 0) {
  return {
    level,
    step: 0,
    started: false,
    openingSeen: false,
    completed: [],
    treasures: [],
    achievements: [],
    light: level < 2 ? 0 : level === 7 ? 4 : 2,
    brother: 'Toto',
    sailing: false,
    free: false,
    pos: [0, 3.5],
    updated: 0
  };
}
export const bound = (n, min, max, fallback) => Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
function cleanHud(hud) {
  const positions = {};
  for (const [group, origin] of Object.entries(defaultHud.positions)) {
    const point = hud?.positions?.[group];
    positions[group] = {x: bound(point?.x, 0, 1, origin.x), y: bound(point?.y, 0, 1, origin.y)};
  }
  return {
    handedness: hud?.handedness === 'left' ? 'left' : 'right',
    scale: bound(hud?.scale, .8, 1.25, defaultHud.scale),
    opacity: bound(hud?.opacity, .4, 1, defaultHud.opacity),
    positions
  };
}
export function cleanSave(input = {}) {
  const s = input || {},
    completed = [];
  for (let i = 0; i < 8 && Array.isArray(s.completed) && s.completed.includes(i); i++) completed.push(i);
  const level = Math.floor(bound(s.level, 0, Math.min(7, completed.length), 0)),
    base = fresh(level);
  const list = Array.isArray(s.treasures) ? s.treasures : [];
  const treasures = chapters.filter((c, i) => i <= completed.length && list.includes(c.treasure)).map(c => c.treasure);
  return {
    ...base,
    level,
    completed,
    treasures,
    achievements: [...(completed.includes(1) ? ['Light keeper'] : []), ...(completed.includes(3) ? ['First mate'] : []), ...(completed.includes(7) ? ['Keeper of memories'] : [])],
    step: Math.floor(bound(s.step, 0, chapters[level].tasks.length - 1, 0)),
    started: s.started === true,
    openingSeen: typeof s.openingSeen === "boolean" ? s.openingSeen : s.started === true || completed.length > 0,
    light: Math.floor(bound(s.light, 0, 4, base.light)),
    brother: s.brother === 'Joel' ? 'Joel' : 'Toto',
    sailing: level >= 3 && s.sailing === true,
    free: completed.length === 8 && s.free === true,
    pos: [bound(s.pos?.[0], -8.2, 8.2, 0), bound(s.pos?.[1], -4.8, 4.8, 3.5)],
    updated: bound(s.updated, 0, Date.now(), 0)
  };
}
export function cleanSettings(raw = {}) {
  const s = raw || {},
    keys = {
      ...bindings
    },
    saved = {...s.keys};
  if (saved.mouseLook===undefined) {
    // Earlier saves may already bind V to a character action.
    const occupied=Object.values(saved);
    saved.mouseLook=Array.from('VCFGRTXYZB',letter=>'Key'+letter).find(code=>!occupied.includes(code));
  }
  if (saved.household === undefined) {
    // Preserve older bindings even when their owner already assigned F.
    const occupied = Object.values(saved);
    saved.household = Array.from('FGHJKLNMUTRXYVC', letter => 'Key' + letter).find(code => !occupied.includes(code));
  }
  if (saved.cycleObject === undefined) {
    const occupied=Object.values(saved);
    saved.cycleObject=Array.from('RTYUIOPASDFGHJKLZXCVBNMQWE', letter=>'Key'+letter).find(code=>!occupied.includes(code));
  }
  const vals = Object.keys(bindings).map(k => saved[k]);
  if (vals.every(v => /^(Key[A-Z]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Digit[0-9])$/.test(v)) && new Set(vals).size === vals.length) Object.keys(keys).forEach((k, i) => keys[k] = vals[i]);
  return {
    keys,
    hud: cleanHud(s.hud),
    quality: ['Low', 'High', 'Auto'].includes(s.quality) ? s.quality : 'Auto',
    fps: frameRateOptions.includes(s.fps) ? s.fps : defaults.fps,
    volume: bound(s.volume, 0, 1, .55),
    scale: bound(s.scale, .5, 1.5, 1),
    sensitivity: bound(s.sensitivity, .4, 2, 1),
    language: typeof s.language==='string' && Object.hasOwn(languages,s.language) ? s.language : defaults.language,
    voiceLanguage: voiceCodes.includes(s.voiceLanguage) ? s.voiceLanguage : defaults.voiceLanguage,
    muted: s.muted === true
  };
}
export function advance(save) {
  const chapter = chapters[save.level],
    task = chapter.tasks[save.step];
  const treasures = task.collect ? [...new Set([...save.treasures, chapter.treasure])] : save.treasures;
  const next = {
    ...save,
    treasures,
    sailing: task.board || save.sailing,
    light: task.light ?? save.light,
    updated: Date.now()
  };
  if (save.step + 1 < chapter.tasks.length) return {
    ...next,
    step: save.step + 1
  };
  const completed = [...new Set([...save.completed, save.level])].sort((a, b) => a - b);
  return cleanSave({
    ...next,
    ...fresh(Math.min(7, save.level + 1)),
    openingSeen: next.openingSeen,
    started: true,
    completed,
    treasures,
    free: save.level === 7,
    updated: Date.now()
  });
}
export function mergeSave(a, b) {
  a = cleanSave(a);
  b = cleanSave(b);
  // Watching the startup movie can write a fresh guest profile before login.
  // Preserve a real Chapter I checkpoint even if the guest movie finished later.
  let winner=a.updated>b.updated ? a : b;
  if(a.completed.length!==b.completed.length) winner=a.completed.length>b.completed.length ? a : b;
  else if(a.started!==b.started) winner=a.started ? a : b;
  return cleanSave({
    ...winner,
    openingSeen: a.openingSeen || b.openingSeen,
    treasures: [...new Set([...a.treasures, ...b.treasures])]
  });
}
