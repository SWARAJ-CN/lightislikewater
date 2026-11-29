"""Native Malayalam sentence rendering shared by the cast, story reader and TV."""

import json
import re
import unicodedata
from pathlib import Path

import numpy as np
import onnxruntime as ort
from piper import PiperVoice, SynthesisConfig
from piper.config import PiperConfig


def load_voice(directory, name):
    model = Path(directory) / f'ml_IN-{name}-medium.onnx'
    config = PiperConfig.from_dict(json.loads(Path(str(model) + '.json').read_text()))
    if config.espeak_voice != 'ml':
        raise ValueError(f'{model} must use the native Malayalam phonemizer')
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(model), options, providers=['CPUExecutionProvider'])
    return PiperVoice(config=config, session=session)


def speech_text(text):
    # Legacy Malayalam encodes a chillu as consonant + virama + joiner.
    # Atomic and legacy spellings should produce the same pronunciation.
    text = unicodedata.normalize('NFC', text)
    for old, modern in zip('ണനരലളക', 'ൺൻർൽൾൿ'):
        text = text.replace(old + '്\u200d', modern)
    return text.replace('...', '…').strip()


def trim_phrase(pcm, rate):
    # Keep breathy onsets and word-final consonants outside the detected core.
    active = np.flatnonzero(np.abs(pcm) > .003)
    if not active.size:
        raise ValueError('Synthesizer returned an empty phrase')
    first = max(0, active[0] - round(.04 * rate))
    stop = min(len(pcm), active[-1] + round(.065 * rate) + 1)
    return pcm[first:stop]


def render_line(voice, text, length, pause=.21):
    rate = voice.config.sample_rate
    config = SynthesisConfig(length_scale=length, noise_scale=.58, noise_w_scale=.69,
                             normalize_audio=False)
    parts = []
    for sentence in re.findall(r'[^.!?…]+[.!?…]*', speech_text(text)):
        sentence = sentence.strip()
        if not sentence:
            continue
        chunks = list(voice.synthesize(sentence, config))
        for chunk in chunks:
            missing = set(chunk.phonemes) - voice.config.phoneme_id_map.keys()
            if missing:
                raise ValueError(f'Unvoiced phonemes in {sentence!r}: {missing}')
        if not chunks:
            raise ValueError(f'No audio for {sentence!r}')
        raw = np.concatenate([chunk.audio_float_array for chunk in chunks])
        parts.append(trim_phrase(raw, rate))
        rest = pause + (.10 if sentence.endswith(('?', '…')) else 0)
        parts.append(np.zeros(round(rest * rate), dtype=np.float32))
    if not parts:
        raise ValueError(f'Empty line: {text!r}')
    return np.concatenate(parts[:-1])
