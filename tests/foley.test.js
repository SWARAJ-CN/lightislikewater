import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('shoe cues strike on contact and leave silence before the next sprite', () => {
  const wav = readFileSync(new URL('../client/public/audio/shoe-foley.wav', import.meta.url));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt16LE(22), 1, 'mono');
  assert.equal(wav.readUInt16LE(34), 16, '16-bit PCM');
  const frames = Math.round(wav.readUInt32LE(24) * .48);
  const start = wav.indexOf('data', 36) + 8;
  const samples = new Int16Array(wav.buffer, wav.byteOffset + start, (wav.length-start)/2);
  assert.equal(samples.length, 32*frames);
  for (let slot = 0; slot < 32; slot++) {
    const cue = samples.subarray(slot*frames, (slot+1)*frames);
    const attack = cue.findIndex(sample => Math.abs(sample) > 2048);
    assert.ok(attack >= 0 && attack < wav.readUInt32LE(24)*.012, 'heel or toe arrives within 12 ms');
    assert.ok(cue.subarray(-256).every(sample => sample === 0), 'no neighbouring slot bleed');
  }
});
