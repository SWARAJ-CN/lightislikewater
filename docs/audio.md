# Audio credits

The home menu loops the supplied file `client/public/audio/leberch-ambient-cinematic-628167.mp3` at the selected master volume. Music pauses when the page is hidden and stops when the player enters the apartment.

The following recordings are listed on Pixabay. The game uses excerpts downloaded from the artists’ original CC0 Freesound releases. The excerpts were trimmed, normalized, faded and converted to mono for playback with game actions.

| In-game cue | Recording | Creator | Sources |
| --- | --- | --- | --- |
| Alternating steps on the apartment floor | Footsteps on wooden floor | PanosA | [Pixabay](https://pixabay.com/sound-effects/household-footsteps-on-wooden-floor-26822/) · [Freesound](https://freesound.org/people/PanosA/sounds/546362/) |
| Bedroom door opening and closing, pantry panel opening | Wooden-Door-opening+closing_mono | hannagreen | [Pixabay](https://pixabay.com/sound-effects/household-wooden-door-openingclosing-mono-104322/) · [Freesound](https://freesound.org/people/hannagreen/sounds/256214/) |
| Alternating paddle strokes | Paddles rowing on a calm water stream | brunoboselli | [Pixabay](https://pixabay.com/sound-effects/film-special-effects-paddles-rowing-on-a-calm-water-stream-74064/) · [Freesound](https://freesound.org/people/brunoboselli/sounds/249707/) |

## Movement Foley

A shoe strike, toe push-off, and two-foot landing each have their own cue. The movement clock triggers the sound at foot contact. The local floor under the shoe selects parquet, the woven rug, or kitchen tile. Ankle-deep light blends in recorded water movement. The mix follows stride speed, shoe side, character, and distance from the player.

The shoe bank uses the credited PanosA step recordings and brunoboselli paddle recordings above. The bake aligns their transients and adds original sole brushes, cloth movement, and material-specific impacts. To rebuild the 32-cue mono PCM bank, run `python scripts/locomotion_foley.py` with NumPy and SciPy installed.

## Character voices

The 57 original English lines are synthesized offline using Kokoro-82M v1.0 through sherpa-onnx. Mother uses af_heart, Father uses am_michael, Toto uses am_puck and Joel uses af_sky. Per-role delivery speeds and pitch adjustments distinguish the family. The shipped game plays local MP3s. Every utterance includes a 25 Hz envelope and frequency-band cues for jaw opening, lip rounding and lip spreading. [Kokoro model card](https://huggingface.co/hexgrad/Kokoro-82M) · [sherpa-onnx speech synthesis](https://github.com/k2-fsa/sherpa-onnx)

To regenerate the clips, install sherpa-onnx, NumPy and soundfile in a Python environment and run the command below with the extracted model directory. Existing performances can be replaced with `--force`. [Kokoro model archive](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2)

```sh
python scripts/voices.py /path/to/kokoro-int8-multi-lang-v1_0
```

### Malayalam dialogue

Malayalam is the default spoken language. **Spoken dialogue** chooses the cast and opening voice independently of **Language**, which chooses the interface and subtitles. All five local dialogue banks each contain 57 lines, including the boys’ cinema farewell. Playback, subtitles and facial animation use the same dialogue key, with separate durations and mouth cues for each performance.

The Malayalam cast uses the native Meera and Arjun Piper models. Mother, Joel and the narrator use Meera. Father and Toto use Arjun. The family speaks conversational Malayalam, including short replies and vocative forms of names. Questions, exclamations and narration have their own breathing space. The children's pitch shift preserves speech duration and vowel formants. The game’s 25 Hz facial cues are computed from each finished performance. [Arjun model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ml/ml_IN/arjun/medium/MODEL_CARD) · [Meera model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ml/ml_IN/meera/medium/MODEL_CARD)

To regenerate the cast, opening and Credits, install piper-tts, onnxruntime, numpy, soundfile and an FFmpeg build with the rubberband filter. Place the medium ONNX models and both JSON configs in one directory. The script reads the displayed Malayalam dialogue, opening and Credits text. It reuses unchanged chapter takes and rebuilds the opening and Credits. Pass `--force` to render all takes or `--ffmpeg /path/to/ffmpeg` to select the executable.

```sh
python scripts/voices_ml.py /path/to/malayalam-models
```

Malayalam captions use a bundled subset of Noto Sans Malayalam under the SIL Open Font License. [Malayalam font license](../client/public/fonts/OFL.txt). Hindi uses a local subset of Noto Sans Devanagari. [Hindi font license](../client/public/licenses/noto-devanagari.txt)

### Credits story reader

The speaker in Credits reads the two paragraphs in `client/src/i18n/creditsStory.js`. Each interface language has a local MP3 in `client/public/voices/`. Kokoro’s Heart, Dora, Alpha and Siwis narrate the English, Spanish, Hindi and French editions. Piper’s Meera narrates the Malayalam edition. The recordings were synthesized offline from the displayed story. [Kokoro voice list](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) · [Meera model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ml/ml_IN/meera/medium/MODEL_CARD)

### Living-room television

The newsreader uses Meera’s Malayalam voice for the greeting, book-fair report, beach report, weather and sign-off. The children’s programme alternates Meera and Arjun in a rescue dialogue, with rain and bird calls. The culture programme gives the emcee and dance teacher separate voices, accompanied by a shruti drone, drums and ankle bells. The nature reporter leaves room for a paddle stroke on the backwater. All scripts, idents and instrumental sounds were created for the game. The paddle is drawn from the credited Freesound recording above.

Run `python scripts/television_audio.py /path/to/piper/models` to render the four MP3s and their picture-edit timings together. The newsreader’s 25 Hz mouth cues come from the isolated speech before the sound mix. The television uses the decoded track’s playhead for picture sync, pans relative to the camera, and muffles speech across walls. The game’s master volume, mute and family-dialogue ducking apply in all editions.

The remote’s guide distinguishes the game-made programmes from the broadcasters. Twentyfour’s official live player and Kairali’s official uploads can be opened inside the guide. Embedded playback depends on the broadcaster, connectivity and region. For Kochu TV the guide offers a Malayalam Happy Kid episode from BMG Animation’s official player and links to authorized [Kochu TV live viewing on JioTV](https://www.jiotv.com/live-channel/kochu-tv/556), subject to the viewer’s subscription and region. [Happy Kid on BMG’s channel](https://www.youtube.com/watch?v=laQhkvVCu0k) The animated Marsupilami vignette is original to the game. It does not use a television episode or a broadcast recording. Naattuvazhi is the game’s own Malayalam nature channel. The optional book-fair and dance cutaways are original AI-generated game artwork. [Twentyfour live](https://www.youtube.com/channel/UCup3etEdjyF1L3sRbU-rKLw/live) · [Kairali TV](https://www.youtube.com/channel/UCqIIigEiYyPnWRxwd3drHwg) · [Sun TV Network’s Kochu TV guide](https://www.sunnetwork.in/tv-channel-details.aspx?Channelid=40&channelname=Kochu+Tv&type=4)

### Spanish, Hindi and French voice packs

Each pack includes the family and both brothers throughout the eight chapters, the opening narrator and a female Credits reading. The bake phonemizes each translated line in its own language, then extracts jaw, lip-rounding and lip-spreading cues from the decoded 24 kHz MP3. The game and installed editions use the same recordings.

| Language | Family cast and narrator |
| --- | --- |
| Spanish | Dora narrates and voices Mother and Joel. Alex plays Toto and Santa plays Father. |
| Hindi | Alpha narrates and voices Mother. Beta plays Joel, Psi plays Toto and Omega plays Father. |
| French | Siwis narrates and voices Mother and Joel. Pierre voices Father and Toto, using separate pacing and registers. |

Kokoro-82M v1.0 supplies the Spanish and Hindi cast and the French Siwis voice. The French male performances use Piper’s French UPMC medium model, trained on the UPMC French corpus. The scripts and recorded performances were made for this game. [Kokoro voice credits](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) · [French Piper model card](https://huggingface.co/rhasspy/piper-voices/blob/main/fr/fr_FR/upmc/medium/MODEL_CARD) · [UPMC Pierre corpus and credits](https://github.com/marytts/upmc-pierre-data) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

To rebuild a pack, run `python scripts/voices_localized.py es /path/to/kokoro-int8-multi-lang-v1_0`, substituting `hi` or `fr` for the language code. For French also pass `--french-upmc /path/to/fr_FR-upmc-medium.onnx` and keep its matching `.onnx.json` beside it.
