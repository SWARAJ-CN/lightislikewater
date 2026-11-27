# Audio credits

The home menu loops the supplied file `client/public/audio/leberch-ambient-cinematic-628167.mp3` at the selected master volume. Music pauses when the page is hidden and stops when the player enters the apartment.

The following recordings are listed on Pixabay. The game uses excerpts downloaded from the artists’ original CC0 Freesound releases. The excerpts were trimmed, normalized, faded and converted to mono for playback with game actions.

| In-game cue | Recording | Creator | Sources |
| --- | --- | --- | --- |
| Alternating steps on the apartment floor | Footsteps on wooden floor | PanosA | [Pixabay](https://pixabay.com/sound-effects/household-footsteps-on-wooden-floor-26822/) · [Freesound](https://freesound.org/people/PanosA/sounds/546362/) |
| Bedroom door opening and closing, pantry panel opening | Wooden-Door-opening+closing_mono | hannagreen | [Pixabay](https://pixabay.com/sound-effects/household-wooden-door-openingclosing-mono-104322/) · [Freesound](https://freesound.org/people/hannagreen/sounds/256214/) |
| Alternating paddle strokes | Paddles rowing on a calm water stream | brunoboselli | [Pixabay](https://pixabay.com/sound-effects/film-special-effects-paddles-rowing-on-a-calm-water-stream-74064/) · [Freesound](https://freesound.org/people/brunoboselli/sounds/249707/) |

## Character voices

The 55 original English lines are synthesized offline using Kokoro-82M v1.0 through sherpa-onnx. Mother uses af_heart, Father uses am_michael, Toto uses am_puck and Joel uses af_sky. Per-role delivery speeds and pitch adjustments distinguish the family. The shipped game plays local MP3s. Every utterance includes a 25 Hz envelope and frequency-band cues for jaw opening, lip rounding and lip spreading. [Kokoro model card](https://huggingface.co/hexgrad/Kokoro-82M) · [sherpa-onnx speech synthesis](https://github.com/k2-fsa/sherpa-onnx)

To regenerate the clips, install sherpa-onnx, NumPy and soundfile in a Python environment and run the command below with the extracted model directory. Existing performances can be replaced with `--force`. [Kokoro model archive](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2)

```sh
python scripts/voices.py /path/to/kokoro-int8-multi-lang-v1_0
```

### Malayalam dialogue

Malayalam is the default spoken language. **Settings → Dialogue and subtitles** changes both voices and captions. The local Malayalam and English banks each contain 55 lines. Playback, subtitles and facial animation use the same dialogue key, with separate durations and mouth cues for each performance.

The Malayalam dub was synthesized offline with Piper's Arjun and Meera voice models. Mother and Joel use Meera. Father and Toto use Arjun. The pitch and pace vary by role. The two upstream model cards link to the source corpus. The distribution includes the rendered performances. [Arjun model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ml/ml_IN/arjun/medium/MODEL_CARD) · [Meera model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ml/ml_IN/meera/medium/MODEL_CARD)

To regenerate, install piper-tts, onnxruntime, numpy and soundfile and put the two medium ONNX files and their JSON configs in one directory. The script reads the Malayalam script from `shared/game-data/dialogue-ml.json`.

```sh
python scripts/voices_ml.py /path/to/malayalam-models
```

Malayalam captions use a bundled subset of Noto Sans Malayalam under the SIL Open Font License. [Font license](../client/public/fonts/OFL.txt)
