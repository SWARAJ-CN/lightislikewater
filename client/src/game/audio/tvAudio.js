import {asset} from '../../services/assets.js';

let roomBus;
export function connectTelevisionAudio(context, output) {
  roomBus = {context, output};
}

export function createTelevisionAudio(getBus = () => roomBus) {
  let gate, filter, panner, active, source, request, stopped = false, failedAt = -Infinity;
  let resumedAt = 0, offset = 0, buffer, lastGain = -1;
  let lastPan = 0, lastOcclusion = false;
  function disconnectSource() {
    if (!source) return;
    offset += getBus().context.currentTime - resumedAt;
    source.stop();
    source.disconnect();
    source = null;
  }
  function update(id, gain, paused, pictureTime, throughWall = false, pan = 0) {
    const bus = getBus();
    if (!bus || stopped) return pictureTime ?? offset;
    const {context, output} = bus;
    if (!gate) {
      gate = context.createGain();
      gate.gain.value = 0;
      filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = .6;
      filter.frequency.value = 9200;
      panner = context.createStereoPanner?.();
      filter.connect(gate);
      if (panner) gate.connect(panner).connect(output);
      else gate.connect(output);
    }
    if (active !== id) {
      disconnectSource();
      request?.abort();
      request = null;
      active = id;
      offset = 0;
      buffer = null;
      failedAt = -Infinity;
    }
    if (paused || context.state !== 'running') {
      disconnectSource();
      return pictureTime ?? offset;
    }
    if (!buffer && !request && context.currentTime - failedAt > 15) {
      const controller = new AbortController();
      request = controller;
      fetch(asset('/audio/tv-' + id + '.mp3'), {signal:controller.signal})
        .then(response => {
          if (!response.ok) throw new Error('TV sound unavailable');
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .then(decoded => {if (!controller.signal.aborted) buffer = decoded;})
        .catch(() => {if (!controller.signal.aborted) failedAt = context.currentTime;})
        .finally(() => {if (request === controller) request = null;});
    }
    if (buffer && !source) {
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(filter);
      resumedAt = context.currentTime;
      // Move to the visible frame if the first decode or a mute delayed audio.
      // Once started, the hardware clock drives both the mix and the face.
      offset = pictureTime ?? offset;
      source.start(0, offset % buffer.duration);
      gate.gain.setValueAtTime(0, resumedAt);
      lastGain = -1;
    }
    if (source && Math.abs(gain-lastGain) > .002) {
      gate.gain.setTargetAtTime(gain, context.currentTime, .08);
      lastGain = gain;
    }
    if (throughWall !== lastOcclusion) {
      filter.frequency.setTargetAtTime(throughWall ? 1800 : 9200, context.currentTime, .11);
      lastOcclusion = throughWall;
    }
    const stereo = throughWall ? pan*.4 : pan;
    if (panner && Math.abs(stereo-lastPan) > .007) {
      panner.pan.setTargetAtTime(stereo, context.currentTime, .09);
      lastPan = stereo;
    }
    if (source) return (offset + context.currentTime - resumedAt) % buffer.duration;
    return pictureTime ?? offset;
  }
  return {update, dispose() {
    stopped = true;
    request?.abort();
    disconnectSource();
    gate?.disconnect();
    filter?.disconnect();
    panner?.disconnect();
    buffer = null;
  }};
}
