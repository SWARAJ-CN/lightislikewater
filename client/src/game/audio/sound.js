// A fully local score: soft mallets, bowed sine harmonics and a filtered noise bed.
import { useGame } from '../../store/game.js';
import { Howl } from 'game-audio';
import {unlockDialogue} from './dialogue.js';
import { asset } from '../../services/assets.js';
const clips = {};
const shoes = {};
const clipGain = {
  footstep: .24, 'wood-left': .27, 'wood-right': .27,
  oar: .28, 'paddle-left': .36, 'paddle-right': .36,
  'door-open': .37, 'door-close': .32, switch: .32
};
let ctx,
  master,
  bed,
  tick = 0;
function tone(hz, duration, level = .08, type = 'sine', end = hz, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay,
    o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + Math.min(.05, duration * .18));
  g.gain.exponentialRampToValueAtTime(.0001, t + duration);
  o.connect(g).connect(master);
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
  if (ctx) master.gain.setTargetAtTime(silent ? 0 : settings.volume * .63, ctx.currentTime, .075);
}
export function unlockAudio() {
  if (!ctx) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) {unlockDialogue();return;}
    for (const id of Object.keys(clipGain)) clips[id] = new Howl({
      src: [asset('/audio/' + id + '.wav')],
      format: ['wav'],
      volume: .1
    });
    ctx = new Audio();
    for (const id of ['wood-left','wood-right']) {
      fetch(asset('/audio/'+id+'.wav')).then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data))
        .then(buffer=>{shoes[id]=buffer;}).catch(()=>{});
    }
    master = ctx.createGain();
    master.connect(ctx.destination);
    volume();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate),
      samples = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) {
      last = (last + (Math.random() - .5) * .065) / 1.022;
      samples[i] = last;
    }
    const noise = ctx.createBufferSource();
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
export function sound(id) {
  if (!ctx) return;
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
  if (id === 'land') {
    clips.footstep.play();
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

// Use independent sources so two people can land a foot at the same instant.
export function footfall(id, strength=1, dx=0, dz=0, yaw=0) {
  if (!ctx || !id) return;
  const distance=Math.hypot(dx,dz);
  if (distance>8) return;
  if (!shoes[id]) { if (strength===1) clips[id]?.play();return; }
  const sample=ctx.createBufferSource(), gain=ctx.createGain(), pan=ctx.createStereoPanner?.();
  sample.buffer=shoes[id];
  gain.gain.value=.40*strength/(1+.27*distance*distance);
  sample.connect(gain);
  if (pan) {
    pan.pan.value=Math.max(-.82,Math.min(.82,(dx*Math.cos(yaw)-dz*Math.sin(yaw))*.27));
    gain.connect(pan).connect(master);
  } else gain.connect(master);
  sample.onended=()=>{sample.disconnect();gain.disconnect();pan?.disconnect();};
  sample.start();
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
