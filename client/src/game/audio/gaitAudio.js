// Sample layout produced by scripts/locomotion_foley.py. Each impact starts
// at its slot boundary, so the game can trigger it on the animation contact.
const surfaces = ['wood', 'rug', 'tile', 'water'];
const gestures = ['walk', 'run', 'takeoff', 'land'];
const slotSeconds = .48;
const voices = {
  Joel: {rate: 1.12, weight: .89},
  Toto: {rate: 1.04, weight: 1},
  Mother: {rate: 1.01, weight: 1.04},
  Father: {rate: .90, weight: 1.15}
};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function reserveContact(ctx) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .18), ctx.sampleRate);
  const pcm = buffer.getChannelData(0);
  let seed = 746, filtered = 0;
  for (let i = 0; i < pcm.length; i++) {
    const t = i / ctx.sampleRate;
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    filtered += .19 * (seed / 2147483648 - 1 - filtered);
    pcm[i] = (1 - Math.exp(-t * 700)) * (.32 * Math.sin(t * 680) * Math.exp(-t * 44)
      + .62 * filtered * Math.exp(-t * 35));
  }
  return buffer;
}

export function createGaitAudio(ctx, master, url) {
  const reserve = reserveContact(ctx);
  let recording;
  const ready = fetch(url).then(response => {
    if (!response.ok) throw new Error('Footstep recording unavailable');
    return response.arrayBuffer();
  }).then(bytes => ctx.decodeAudioData(bytes)).then(buffer => {
    if (buffer.duration + .001 < slotSeconds * 32) return false;
    recording = buffer;
    return true;
  }).catch(() => false);

  function emit(event, {role, pace, run, floor, depth, force, strength, dx, dz, yaw}) {
    const distance = Math.hypot(dx, dz);
    if (distance > 8 || ctx.state !== 'running') return;
    const person = voices[role];
    if (!person) return;
    const gait = event === 'left' || event === 'right';
    const side = gait ? Number(event === 'right') : Math.floor(Math.random()*2);
    const load = gait ? clamp(.68 + pace*.18, .65, 1.36) : clamp(force/3.4, .65, 1.42);
    const wet = clamp((depth - .012)/.16, 0, 1);
    const gain = ctx.createGain();
    gain.gain.value = .87 * strength * person.weight * load / (1 + .24*distance*distance);
    const pan = ctx.createStereoPanner?.();
    if (pan) {
      pan.pan.value = clamp((dx*Math.cos(yaw) - dz*Math.sin(yaw))*.32, -.86, .86);
      gain.connect(pan).connect(master);
    } else gain.connect(master);

    const now = ctx.currentTime, rate = person.rate * (1 + (Math.random()-.5)*.055);
    let live = 0;
    function layer(surface, gesture, weight) {
      if (weight < .01) return;
      const source = ctx.createBufferSource(), mix = ctx.createGain();
      const index = (surfaces.indexOf(surface)*4 + gestures.indexOf(gesture))*2 + side;
      source.buffer = recording || reserve;
      source.playbackRate.value = rate;
      mix.gain.value = weight;
      source.connect(mix).connect(gain);
      live++;
      source.onended = () => {
        source.disconnect();
        mix.disconnect();
        if (--live === 0) {gain.disconnect();pan?.disconnect();}
      };
      if (recording) source.start(now, index*slotSeconds, slotSeconds);
      else source.start(now);
    }
    if (!recording) {
      layer('wood', gait ? 'walk' : event, 1);
      return;
    }
    function floorAndWater(gesture, amount) {
      layer(floor, gesture, amount*(1-.90*wet));
      layer('water', gesture, amount*.94*wet);
    }
    if (gait) {
      floorAndWater('walk', 1-run);
      floorAndWater('run', run);
    } else floorAndWater(event, 1);
  }
  return {emit, ready};
}
