"""Bake the Malayalam cast, opening and story reader with native Piper voices.

Usage: python scripts/voices_ml.py /path/to/ml-models [--ffmpeg /path/to/ffmpeg]
FFmpeg needs the rubberband filter for the children's formant-preserving pitch.
"""

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

import numpy as np
import soundfile as sf

from malayalam_speech import load_voice, render_line, trim_phrase
from voices import ROOT, cues

# Voice, native phoneme duration scale, pitch in semitones, pause in seconds.
CAST = {'Father': ('arjun', 1.035, 0, .22), 'Mother': ('meera', 1.025, 0, .22),
        'Toto': ('arjun', .99, 2.2, .16), 'Joel': ('meera', .99, .85, .17),
        'Narrator': ('meera', 1.055, 0, .27)}
FOLDER = ROOT / 'client/public/voices'
OPENING = ROOT / 'client/src/game/opening'


def shift_pitch(pcm, rate, semitones, ffmpeg):
    if not semitones:
        return pcm
    lookahead = round(rate * .16)
    padded = np.pad(pcm, (lookahead, lookahead)).astype('<f4')
    result = subprocess.run([
        ffmpeg, '-nostdin', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', 'pipe:0',
        '-af', f'rubberband=pitch={2 ** (semitones / 12)}:formant=preserved:pitchq=quality:detector=soft',
        '-f', 'f32le', 'pipe:1',
    ], input=padded.tobytes(), capture_output=True, check=True)
    return trim_phrase(np.frombuffer(result.stdout, dtype='<f4'), rate)


def save_clip(path, pcm, rate):
    pcm = pcm.astype(np.float32, copy=True)
    energy = np.sqrt(np.mean(pcm**2))
    pcm *= min(.91 / np.max(np.abs(pcm)), .131 / energy)
    fade = min(len(pcm) // 2, round(.008 * rate))
    ramp = np.linspace(0, 1, fade)
    pcm[:fade] *= ramp
    pcm[-fade:] *= ramp[::-1]
    sf.write(path, pcm, rate, format='MP3', bitrate_mode='VARIABLE', compression_level=.47)
    return {'file': path.name, 'duration': round(len(pcm) / rate, 3), 'mouth': cues(pcm, rate)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--ffmpeg', default=shutil.which('ffmpeg'))
    parser.add_argument('--force', action='store_true', help='Regenerate unchanged chapter performances too.')
    args = parser.parse_args()
    if not args.ffmpeg:
        parser.error('Pass --ffmpeg or install FFmpeg with the rubberband filter.')
    voices = {name: load_voice(args.directory, name) for name in ('arjun', 'meera')}
    source = json.loads((ROOT/'shared/game-data/dialogue-ml.json').read_text())
    index = ROOT/'client/src/game/audio/voice-bank-ml.json'
    previous = json.loads(index.read_text()) if index.exists() else {}
    bank = {}

    def record(role, text, file):
        model, length, semitones, pause = CAST[role]
        voice = voices[model]
        pcm = render_line(voice, text, length, pause)
        pcm = shift_pitch(pcm, voice.config.sample_rate, semitones, args.ffmpeg)
        clip = save_clip(FOLDER/file, pcm, voice.config.sample_rate)
        print(file, clip['duration'], flush=True)
        return clip

    for line, text in source.items():
        role = line.split(': ', 1)[0]
        old = previous.get(line, {})
        # Existing filenames are stable asset URLs, even when a line is rerecorded.
        original = hashlib.sha256(line.encode()).hexdigest()[:10]
        file = old.get('file', f'ml-{role.lower()}-{original}.mp3')
        version = hashlib.sha256(f'2|{text}|{CAST[role]}'.encode()).hexdigest()[:12]
        if args.force or old.get('script') != version or not (FOLDER/file).is_file():
            bank[line] = {**record(role, text, file), 'script': version}
        else:
            bank[line] = old
    index.write_text(json.dumps(bank, indent=1)+'\n')

    performances = []
    for i, row in enumerate(json.loads((OPENING/'story.json').read_text())):
        performances.append(record(row[1], row[4], f'opening-ml-{i:02d}.mp3'))
    (OPENING/'performances-ml.json').write_text(json.dumps(performances,separators=(',', ':'))+'\n')

    paragraphs = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
        "import {creditsStory} from './client/src/i18n/creditsStory.js';console.log(JSON.stringify(creditsStory.ml))"], cwd=ROOT))
    reader = voices['meera']
    pieces = []
    for paragraph in paragraphs:
        pieces.extend([render_line(reader, paragraph, CAST['Narrator'][1], .27),
                       np.zeros(round(reader.config.sample_rate * .48), dtype=np.float32)])
    save_clip(FOLDER/'credits-story-ml.mp3', np.concatenate(pieces[:-1]), reader.config.sample_rate)


if __name__ == '__main__':
    main()
