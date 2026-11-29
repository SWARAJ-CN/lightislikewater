"""Render the Spanish, Hindi and French voice packs used by the game.

python scripts/voices_localized.py LANGUAGE /path/to/kokoro-int8-multi-lang-v1_0 \
    [--french-upmc /path/to/fr_FR-upmc-medium.onnx]
Build dependencies: Node.js, numpy, onnxruntime, piper-tts and soundfile with MP3 support.
The French cast also uses the Piper fr_FR-upmc-medium ONNX and adjacent .onnx.json.
"""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
import onnxruntime as ort
from piper import PiperVoice, SynthesisConfig
from piper.config import PiperConfig
from piper.phonemize_espeak import EspeakPhonemizer
import soundfile as sf

from voices import ROOT, cues


RATE = 24000
OPENING = ROOT / 'client/src/game/opening'
AUDIO = ROOT / 'client/src/game/audio'
DEST = ROOT / 'client/public/voices'

# Native model speaker, articulation speed and pitch multiplier.
CAST = {
    'es': {
        'Mother': ('ef_dora', .98, 1.), 'Father': ('em_santa', 1., .99),
        'Toto': ('em_alex', .97, 1.11), 'Joel': ('ef_dora', 1.01, 1.11),
        'Narrator': ('ef_dora', .96, 1.)
    },
    'fr': {
        'Mother': ('ff_siwis', .99, 1.), 'Father': ('piper:pierre', .97, .98),
        'Toto': ('piper:pierre', 1.01, 1.10), 'Joel': ('ff_siwis', 1.01, 1.10),
        'Narrator': ('ff_siwis', .96, 1.)
    },
    'hi': {
        'Mother': ('hf_alpha', .99, 1.), 'Father': ('hm_omega', 1., .99),
        'Toto': ('hm_psi', .98, 1.10), 'Joel': ('hf_beta', .99, 1.08),
        'Narrator': ('hf_alpha', .96, 1.)
    },
}


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')


def trim(samples, rate):
    signal = np.asarray(samples, dtype=np.float32).flatten()
    voiced = np.flatnonzero(abs(signal) > .003)
    if len(voiced) == 0 or not np.isfinite(signal).all():
        raise ValueError('Empty or non-finite performance')
    signal = signal[max(0, voiced[0]-round(.025*rate)):voiced[-1]+round(.075*rate)].copy()
    fade = min(round(.006*rate), len(signal)//2)
    if fade:
        signal[:fade] *= np.linspace(0, 1, fade)
        signal[-fade:] *= np.linspace(1, 0, fade)
    return signal


class CastReader:
    def __init__(self, lang, directory, french, threads):
        self.lang = lang
        self.phones = EspeakPhonemizer()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = threads
        opts.inter_op_num_threads = 1
        self.model = ort.InferenceSession(str(directory/'model.int8.onnx'), opts, providers=['CPUExecutionProvider'])
        mapping = self.model.get_modelmeta().custom_metadata_map['speaker2id']
        self.speakers = {s: int(i) for s, i in (entry.split('->') for entry in mapping.split(','))}
        self.styles = np.memmap(directory/'voices.bin', dtype='<f4', mode='r').reshape(-1, 510, 256)
        self.vocab = {s: int(i) for s, i in (row.rsplit(' ', 1) for row in (directory/'tokens.txt').read_text().splitlines())}
        if lang == 'fr':
            if not french:
                raise ValueError('Pass --french-upmc with the native French male voice model')
            cfg = PiperConfig.from_dict(read(Path(str(french)+'.json')))
            self.french = PiperVoice(config=cfg, session=ort.InferenceSession(str(french), opts, providers=['CPUExecutionProvider']))

    def say(self, text, role):
        speaker, speed, pitch = CAST[self.lang][role]
        # Danda marks a sentence break. eSpeak's Hindi backend otherwise strips
        # it, which can fuse adjacent sentences in the narrator's paragraphs.
        words = text.replace('।', '.').replace('…', '...').replace('\u202f', ' ')
        if speaker.startswith('piper:'):
            native = self.french
            sid = native.config.speaker_id_map[speaker.removeprefix('piper:')]
            config = SynthesisConfig(speaker_id=sid, length_scale=1/speed)
            chunks = [part.audio_float_array for part in native.synthesize(words, config)]
            rate = native.config.sample_rate
        else:
            chunks = []
            sid = self.speakers[speaker]
            rate = RATE
            for sentence in self.phones.phonemize(self.lang, words):
                # Map eSpeak's split affricates to Kokoro's single IPA tokens.
                # The French '-' is a liaison boundary emitted by eSpeak.
                ipa = ''.join(sentence).replace('tʃ', 'ʧ').replace('dʒ', 'ʤ').replace('-', '')
                if not ipa.strip():
                    continue
                tokens = [self.vocab[ch] for ch in ipa]
                if len(tokens) >= self.styles.shape[1]:
                    raise ValueError(f'Overlong phrase: {text}')
                inputs = {'tokens': np.array([[0, *tokens, 0]], dtype=np.int64),
                          'style': self.styles[sid, len(tokens)].reshape(1, 256),
                          'speed': np.array([speed], dtype=np.float32)}
                chunks.append(self.model.run(['audio'], inputs)[0])
        parts = []
        for chunk in chunks:
            signal = trim(chunk, rate)
            if parts:
                parts.append(np.zeros(round(RATE*.17)))
            step = pitch*rate/RATE
            parts.append(np.interp(np.arange(0, len(signal), step), np.arange(len(signal)), signal))
        if not parts:
            raise ValueError(f'No speech generated for {text}')
        return np.concatenate(parts)


def save_clip(file, pcm, animated=True):
    pcm *= min(.90/np.max(abs(pcm)), .122/np.sqrt(np.mean(pcm**2)))
    sf.write(DEST/file, pcm, RATE, format='MP3', bitrate_mode='VARIABLE', compression_level=.46)
    if animated:
        # Measure the decoded recording so the face and the playback clock share the MP3 timeline.
        signal, rate = sf.read(DEST/file, dtype='float32')
        return {'file': file, 'duration': round(len(signal)/rate, 3), 'mouth': cues(signal, rate)}
    return None


def render(args):
    lang = args.language
    reader = CastReader(lang, args.model, args.french_upmc, args.threads)
    game = read(ROOT/f'shared/game-data/dialogue-{lang}.json')
    lines = json.loads(subprocess.check_output(['node', str(ROOT/'scripts/voice-lines.mjs')]))
    if set(game) != set(lines):
        raise ValueError('Gameplay script differs from the spoken line inventory')
    bank = {}
    for line in lines:
        role = line.split(': ', 1)[0]
        stem = hashlib.sha256(line.encode()).hexdigest()[:10]
        name = f'{lang}-{role.lower()}-{stem}.mp3'
        bank[line] = save_clip(name, reader.say(game[line], role))
        print(name, bank[line]['duration'], flush=True)
    write(AUDIO/f'voice-bank-{lang}.json', bank)
    performances = []
    subtitles = read(OPENING/f'story-{lang}.json') if lang != 'es' else {}
    for i, (_, role, english, spanish, *_) in enumerate(read(OPENING/'story.json')):
        line = spanish if lang == 'es' else subtitles[english]
        name = f'opening-{lang}-{i:02d}.mp3'
        performances.append(save_clip(name, reader.say(line, role)))
        print(name, performances[-1]['duration'], flush=True)
    write(OPENING/f'performances-{lang}.json', performances)
    module = "import {creditsStory} from './client/src/i18n/creditsStory.js'; console.log(JSON.stringify(creditsStory.es));"
    paragraphs = (json.loads(subprocess.check_output(['node', '--input-type=module', '-e', module], cwd=ROOT)) if lang == 'es'
                  else read(ROOT/'client/src/i18n/credits-extra.json')[lang])
    narration = []
    for part in paragraphs:
        if narration:
            narration.append(np.zeros(round(.25*RATE)))
        narration.append(reader.say(part, 'Narrator'))
    save_clip(f'credits-story-{lang}.mp3', np.concatenate(narration), animated=False)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('language', choices=CAST)
    parser.add_argument('model', type=Path)
    parser.add_argument('--french-upmc', type=Path)
    parser.add_argument('--threads', type=int, default=3)
    render(parser.parse_args())
