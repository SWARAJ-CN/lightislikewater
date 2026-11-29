// A fully local score: soft mallets, bowed sine harmonics and a filtered noise bed.
import { useGame } from '../../store/game.js';
import { Howl } from 'game-audio';
import {unlockDialogue} from './dialogue.js';
import {connectTelevisionAudio} from './tvAudio.js';
import {createGaitAudio} from './gaitAudio.js';
import { asset } from '../../services/assets.js';
const clips = {};
let movement;
let foleyNoise;
const surfaceSounds = {
  'fruit-bite': {duration:.17, frequency:2350, end:650, gain:.22},
  'lime-press': {duration:.20, frequency:1420, end:610, gain:.13},
  'soft-bite': {duration:.13, frequency:830, end:380, gain:.15},
  'fish-sizzle': {duration:.40, frequency:4150, end:2630, gain:.19},
  'toy-wind': {duration:.18, frequency:2210, end:970, gain:.15},
  'globe-spin': {duration:.29, frequency:930, end:510, gain:.11},
  'bag-clasp': {duration:.09, frequency:2090, end:570, gain:.18},
  cloth: {duration:.17, frequency:760, end:440, gain:.14},
  page: {duration:.24, frequency:1900, end:440, gain:.14},
  tap: {duration:.38, frequency:2400, end:1300, gain:.22}
};
const clipGain = {
  oar: .28, 'paddle-left': .36, 'paddle-right': .36,
  'door-open': .37, 'door-close': .32, switch: .32
};
let ctx,
  master,
  bed,
  roomNoise,
  tick = 0;
function tone(hz, duration, level = .08, type = 'sine', end = hz, delay = 0, output = master) {
  if (!ctx || !output) return;
  const t = ctx.currentTime + delay,
    o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + Math.min(.05, duration * .18));
  g.gain.exponentialRampToValueAtTime(.0001, t + duration);
  o.connect(g).connect(output);
  o.start(t);
  o.stop(t + duration + .02);
  o.onended = () => {
    o.disconnect();
    g.disconnect();
  };
}
function volume() {
  const { settings, playing, modal } = useGame.getState();
  const silent = !playing || modal === "opening" || settings.muted || document.hidden;
  for (const [id, clip] of Object.entries(clips)) {
    clip.volume(settings.volume * clipGain[id]);
    clip.mute(silent);
  }
  if (master) master.gain.setTargetAtTime(silent ? 0 : settings.volume * .63, ctx.currentTime, .075);
}
function ensureContext() {
  if (!ctx) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) ctx = new Audio();
  }
  return ctx;
}
// A short wood tap with a brass overtone. The menu has its own music and
// keeps the apartment audio bus silent until gameplay starts.
export function menuClick() {
  const {muted, volume: level} = useGame.getState().settings;
  if (muted || level <= 0 || document.hidden || !ensureContext()) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  tone(520, .038, level * .15, 'triangle', 215, 0, ctx.destination);
  tone(1120, .085, level * .057, 'sine', 845, .003, ctx.destination);
}
export function unlockAudio() {
  if (!ensureContext()) {unlockDialogue();return;}
  if (!master) {
    for (const id of Object.keys(clipGain)) clips[id] = new Howl({
      src: [asset('/audio/' + id + '.wav')],
      format: ['wav'],
      volume: .1
    });
    master = ctx.createGain();
    master.connect(ctx.destination);
    connectTelevisionAudio(ctx, master);
    movement = createGaitAudio(ctx, master, asset('/audio/shoe-foley.wav'));
    volume();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate),
      samples = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) {
      last = (last + (Math.random() - .5) * .065) / 1.022;
      samples[i] = last;
    }
    const noise = ctx.createBufferSource();
    roomNoise = buf;
    noise.buffer = buf;
    noise.loop = true;
    bed = ctx.createGain();
    bed.gain.value = .13;
    noise.connect(bed).connect(master);
    noise.start();
    const melody = [62, 69, 74, 76, 69, 65, 72, 69, 60, 67, 72, 74, 67, 64, 69, 67];
    setInterval(() => {
      if (document.hidden || !useGame.getState().playing || useGame.getState().modal==='opening') return;
      const f = 440 * 2 ** ((melody[tick % 16] - 69) / 12);
      tone(f, 2.4, .033);
      tone(f * 2, 1.27, .009);
      if (tick % 4 === 0) tone(f / 4, 3.5, .05);
      tick++;
    }, 850);
    document.addEventListener('visibilitychange', volume);
    useGame.subscribe((s, p) => {
      if (s.settings !== p.settings || s.playing !== p.playing || s.modal !== p.modal) volume();
      if (s.save.light !== p.save.light) bed.gain.setTargetAtTime(.13 + s.save.light * .08, ctx.currentTime, .5);
    });
  }
  unlockDialogue(ctx);
}
export function toggleGameSound() {
  unlockAudio();
  const {settings,setSettings}=useGame.getState();
  if(settings.muted || settings.volume===0) setSettings({muted:false,volume:settings.volume || .55});
  else setSettings({muted:true});
}
export function sound(id,strength=1) {
  if (!master) return;
  const surface=surfaceSounds[id];
  if (surface) {
    if (!foleyNoise) {
      foleyNoise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.42),ctx.sampleRate);
      const samples=foleyNoise.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=2*Math.random()-1;
    }
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
    source.buffer=foleyNoise;
    filter.type='bandpass';
    const at=ctx.currentTime, duration=surface.duration;
    filter.frequency.setValueAtTime(surface.frequency,at);
    filter.frequency.exponentialRampToValueAtTime(surface.end,at+duration);
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0001,surface.gain*strength),at+.035);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    source.connect(filter).connect(gain).connect(master);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
    source.start(at);source.stop(at+duration);
    return;
  }
  if (id==='lift-chime') {
    tone(988,.56,.046,'sine',986);tone(740,.85,.055,'sine',739,.21);return;
  }
  if (id === 'clock') {
    for(const delay of [0,.42]) {
      tone(698,.79,.078,'sine',697,delay);
      tone(1742,.29,.032,'sine',1740,delay);
    }
    return;
  }
  if (id === 'china' || id === 'pot' || id === 'frame') {
    const hz=id==='china'?1270:id==='pot'?385:148;
    tone(hz,id==='frame' ? .095 : .39,.068,'triangle',hz*.98);
    if(id!=='frame') tone(hz*2.69,.18,.026);
    return;
  }
  if (id==='shell') {
    const wash=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
    const time=ctx.currentTime;
    wash.buffer=roomNoise;filter.type='bandpass';filter.Q.value=1.1;
    filter.frequency.setValueAtTime(530,time);
    filter.frequency.exponentialRampToValueAtTime(850,time+.75);
    filter.frequency.exponentialRampToValueAtTime(390,time+2.2);
    gain.gain.setValueAtTime(.001,time);
    gain.gain.exponentialRampToValueAtTime(.66,time+.55);
    gain.gain.exponentialRampToValueAtTime(.001,time+2.35);
    wash.connect(filter).connect(gain).connect(master);
    wash.onended=()=>{wash.disconnect();filter.disconnect();gain.disconnect();};
    wash.start(time,0,2.4);
    return;
  }
  if (id==='paddle-left' || id==='paddle-right') {
    clips[id].play();
    return;
  }
  if (id === 'board' || id === 'door-open' || id === 'door-close') {
    clips[id === 'board' ? 'oar' : id].play();
    return;
  }
  if (id === 'switch') {
    clips.switch?.play();
    tone(330, 1, .05, 'sine', 660);
    return;
  }
  if (id === 'bubble') {
    tone(340, .16, .032, 'sine', 730);
    return;
  }
  if (id === 'complete') {
    [0, 4, 7, 12].forEach((n, i) => tone(294 * 2 ** (n / 12), 1.55, .06, 'sine', 294 * 2 ** (n / 12), i * .15));
    return;
  }
  tone(id === 'ui' ? 440 : 587, .22, .055);
  if (id !== 'ui') tone(880, .45, .035, 'sine', 880, .12);
}

export function movementSound(event, contact, scene=null) {
  if (!movement || !event) return;
  const {settings, playing, modal} = useGame.getState();
  if (playing && (!modal || scene==='departure' && modal===scene) && !settings.muted && settings.volume > 0 && !document.hidden) {
    movement.emit(event, contact);
  }
}

export function impactSound(object) {
  if (object==='ceramic vase') tone(670,.14,.035,'sine',520);
  else if (object==='copper kettle') {
    tone(390,.22,.034,'triangle',287);
    tone(833,.19,.015,'sine',730);
  } else tone(108,.08,.07,'triangle',52);
}

// Opening music shares the context unlocked by the menu gesture.
export const audioContext = () => ctx;
